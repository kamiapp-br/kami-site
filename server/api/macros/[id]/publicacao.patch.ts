import type { H3Event } from 'h3';
import { MACRO_PASSWORD_MAX_LENGTH, MACRO_PASSWORD_MIN_LENGTH } from '~~/shared/constants/macro';
import type { MacroDetail, MacroErrorResponse } from '~~/shared/types/macro';
import { macroSharingSchema } from '../../../schemas/macro';
import { resolveMacroError } from '../../../services/macro-errors';
import { macroService } from '../../../services/macro.service';
import { getAuthUser } from '../../../utils/auth-context';
import { logger } from '../../../logs';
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

    let body: unknown = null;

    try {
        body = await readLimitedJsonBody(event);
    } catch (error) {
        if (error instanceof RequestBodyTooLargeError) {
            setResponseStatus(event, 413);
            return { message: 'Requisição grande demais.', code: 'invalid_macro' };
        }

        body = null;
    }

    const parsed = macroSharingSchema.safeParse(body);

    if (!parsed.success) {
        setResponseStatus(event, 400);
        return {
            message: `Confira o compartilhamento: a senha deve ter de ${MACRO_PASSWORD_MIN_LENGTH} a ${MACRO_PASSWORD_MAX_LENGTH} caracteres.`,
            code: 'invalid_password'
        };
    }

    try {
        const macro = await macroService.updateMacroSharing(user.id, macroId, {
            version: parsed.data.version,
            isPublic: parsed.data.isPublic,
            password: parsed.data.password
        });

        log.info('Compartilhamento do macro atualizado', {
            event: 'macro.shared',
            user_id: user.id,
            macro_id: macro.id,
            is_public: macro.isPublic,
            has_password: macro.hasPassword,
            password_changed: parsed.data.password !== undefined
        });
        return { ...macro, isOwner: true };
    } catch (error) {
        const failure = resolveMacroError(error);

        if (failure) {
            log.warn('Compartilhamento do macro não atualizado', {
                event: 'macro.publication.update_failed',
                user_id: user.id,
                macro_id: macroId,
                error_code: failure.response.code
            });
            setResponseStatus(event, failure.statusCode);
            return failure.response;
        }

        log.error('Falha ao alterar compartilhamento do macro', {
            event: 'macro.publication.update_failed',
            error,
            user_id: user.id,
            macro_id: macroId
        });
        setResponseStatus(event, 503);
        return { message: 'Não foi possível alterar o compartilhamento. Tente novamente em instantes.' };
    }
});
