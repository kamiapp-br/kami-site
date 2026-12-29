import type { H3Event } from 'h3';
import type { MacroDetail, MacroErrorResponse } from '~~/shared/types/macro';
import { cloneMacroSchema } from '../../../schemas/macro';
import { resolveMacroError } from '../../../services/macro-errors';
import { macroService } from '../../../services/macro.service';
import { getAuthUser } from '../../../utils/auth-context';
import { logger } from '../../../logs';
import { hasMacroAccess } from '../../../utils/macro-access';
import { enforceMacroWriteLimit } from '../../../utils/macro-write-limit';
import { readLimitedJsonBody, RequestBodyTooLargeError } from '../../../utils/request-body';
import { assertSameOrigin } from '../../../utils/request-origin';

export default defineEventHandler(async (event: H3Event): Promise<MacroDetail | MacroErrorResponse> => {
    assertSameOrigin(event);

    const user = getAuthUser(event);

    if (!user) {
        setResponseStatus(event, 401);
        return { message: 'Não autenticado.', code: 'unauthenticated' };
    }

    const log = logger.forRequest(event);
    const writeLimit = enforceMacroWriteLimit(event, user.id);

    if (writeLimit) {
        return writeLimit;
    }

    const macroId = Number(getRouterParam(event, 'id'));

    if (!Number.isInteger(macroId) || macroId <= 0) {
        setResponseStatus(event, 404);
        return { message: 'Macro não encontrado.', code: 'macro_not_found' };
    }

    let body: unknown = undefined;

    try {
        body = await readLimitedJsonBody(event);
    } catch (error) {
        if (error instanceof RequestBodyTooLargeError) {
            setResponseStatus(event, 413);
            return { message: 'Requisição grande demais.', code: 'invalid_macro' };
        }

        body = undefined;
    }

    const parsed = cloneMacroSchema.safeParse(body ?? {});

    if (!parsed.success) {
        setResponseStatus(event, 400);
        return {
            message: parsed.error.issues[0]?.message ?? 'Confira o nome da cópia.',
            code: 'invalid_macro'
        };
    }

    try {
        const source = await macroService.getCloneSource(user.id, macroId);

        if (source.isOwner) {
            const macro = await macroService.cloneMacro(user.id, user.isPremium, source, {
                name: parsed.data.name
            });
            setResponseStatus(event, 201);
            log.info('Documento Macro clonado', {
                event: 'macro.cloned',
                user_id: user.id,
                macro_id: macro.id,
                source_macro_id: macroId,
                kind: 'own'
            });
            return { ...macro, isOwner: true };
        }

        if (source.row.password_hash && !hasMacroAccess(event, source.row.id, source.row.password_hash)) {
            setResponseStatus(event, 401);
            return { message: 'Este macro precisa de senha.', code: 'macro_password_required' };
        }

        const macro = await macroService.cloneMacro(user.id, user.isPremium, source, {
            name: parsed.data.name
        });
        setResponseStatus(event, 201);
        log.info('Documento Macro de terceiro clonado', {
            event: 'macro.cloned',
            user_id: user.id,
            macro_id: macro.id,
            source_macro_id: macroId,
            kind: 'public'
        });
        return { ...macro, isOwner: true };
    } catch (error) {
        const failure = resolveMacroError(error);

        if (failure) {
            log.warn('Documento Macro não clonado', {
                event: 'macro.clone_failed',
                user_id: user.id,
                macro_id: macroId,
                error_code: failure.response.code
            });
            setResponseStatus(event, failure.statusCode);
            return failure.response;
        }

        log.error('Falha ao clonar documento Macro', {
            event: 'macro.clone_failed',
            error,
            user_id: user.id,
            macro_id: macroId
        });
        setResponseStatus(event, 503);
        return { message: 'Não foi possível clonar o macro. Tente novamente em instantes.' };
    }
});
