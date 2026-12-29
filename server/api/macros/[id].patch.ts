import type { H3Event } from 'h3';
import { MACRO_BODY_MAX_BYTES } from '~~/shared/constants/macro';
import type { MacroDetail, MacroErrorResponse } from '~~/shared/types/macro';
import { updateMacroSchema } from '../../schemas/macro';
import { resolveMacroError } from '../../services/macro-errors';
import { macroService } from '../../services/macro.service';
import { getAuthUser } from '../../utils/auth-context';
import { logger } from '../../logs';
import { enforceMacroWriteLimit } from '../../utils/macro-write-limit';
import { readLimitedJsonBody, RequestBodyTooLargeError } from '../../utils/request-body';
import { assertSameOrigin } from '../../utils/request-origin';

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

    let body: unknown = null;

    try {
        body = await readLimitedJsonBody(event, MACRO_BODY_MAX_BYTES + 4096);
    } catch (error) {
        if (error instanceof RequestBodyTooLargeError) {
            setResponseStatus(event, 413);
            return { message: 'O documento Macro passa do limite de 512 KB.', code: 'invalid_macro' };
        }

        body = null;
    }

    const parsed = updateMacroSchema.safeParse(body);

    if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const path = issue?.path.length ? `${issue.path.join('.')}: ` : '';

        setResponseStatus(event, 400);
        return {
            message: `${path}${issue?.message ?? 'Confira os dados do macro.'}`,
            code: 'invalid_macro'
        };
    }

    try {
        const macro = await macroService.updateMacro(user.id, macroId, {
            ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
            ...(parsed.data.document !== undefined ? { document: parsed.data.document } : {}),
            version: parsed.data.version
        });
        const buttons = macro.document.buttons.length;

        log.info('Documento Macro atualizado', {
            event: 'macro.updated',
            user_id: user.id,
            macro_id: macro.id,
            buttons
        });
        return { ...macro, isOwner: true };
    } catch (error) {
        const failure = resolveMacroError(error);

        if (failure) {
            log.warn('Documento Macro não atualizado', {
                event: 'macro.update_failed',
                user_id: user.id,
                macro_id: macroId,
                error_code: failure.response.code
            });
            setResponseStatus(event, failure.statusCode);
            return failure.response;
        }

        log.error('Falha ao atualizar documento Macro', {
            event: 'macro.update_failed',
            error,
            user_id: user.id,
            macro_id: macroId
        });
        setResponseStatus(event, 503);
        return { message: 'Não foi possível salvar o macro. Tente novamente em instantes.' };
    }
});
