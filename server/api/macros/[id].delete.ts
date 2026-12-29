import { sendNoContent, type H3Event } from 'h3';
import type { MacroErrorResponse } from '~~/shared/types/macro';
import { deleteMacroSchema } from '../../schemas/macro';
import { resolveMacroError } from '../../services/macro-errors';
import { macroService } from '../../services/macro.service';
import { getAuthUser } from '../../utils/auth-context';
import { logger } from '../../logs';
import { enforceMacroWriteLimit } from '../../utils/macro-write-limit';
import { readLimitedJsonBody } from '../../utils/request-body';
import { assertSameOrigin } from '../../utils/request-origin';

export default defineEventHandler(async (event: H3Event): Promise<MacroErrorResponse | void> => {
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
    } catch {
        body = null;
    }

    const parsed = deleteMacroSchema.safeParse(body);

    if (!parsed.success) {
        setResponseStatus(event, 400);
        return { message: 'Confira a versão do macro.', code: 'invalid_macro' };
    }

    try {
        await macroService.deleteMacro(user.id, macroId, {
            version: parsed.data.version,
            confirmReferences: parsed.data.confirmReferences
        });
        log.info('Documento Macro excluído', {
            event: 'macro.deleted',
            user_id: user.id,
            macro_id: macroId,
            confirmed_references: parsed.data.confirmReferences === true
        });
        sendNoContent(event);
        return;
    } catch (error) {
        const failure = resolveMacroError(error);

        if (failure) {
            log.warn('Documento Macro não excluído', {
                event: 'macro.delete_failed',
                user_id: user.id,
                macro_id: macroId,
                error_code: failure.response.code
            });
            setResponseStatus(event, failure.statusCode);
            return failure.response;
        }

        log.error('Falha ao excluir documento Macro', {
            event: 'macro.delete_failed',
            error,
            user_id: user.id,
            macro_id: macroId
        });
        setResponseStatus(event, 503);
        return { message: 'Não foi possível excluir o macro. Tente novamente em instantes.' };
    }
});
