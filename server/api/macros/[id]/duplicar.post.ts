import type { H3Event } from 'h3';
import type { MacroDetail, MacroErrorResponse } from '~~/shared/types/macro';
import { resolveMacroError } from '../../../services/macro-errors';
import { macroService } from '../../../services/macro.service';
import { getAuthUser } from '../../../utils/auth-context';
import { logger } from '../../../logs';
import { enforceMacroWriteLimit } from '../../../utils/macro-write-limit';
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

    try {
        const macro = await macroService.duplicateMacro(user.id, macroId, user.isPremium);
        setResponseStatus(event, 201);
        log.info('Documento Macro duplicado', {
            event: 'macro.cloned',
            user_id: user.id,
            macro_id: macro.id,
            source_macro_id: macroId,
            kind: 'duplicate'
        });
        return { ...macro, isOwner: true };
    } catch (error) {
        const failure = resolveMacroError(error);

        if (failure) {
            log.warn('Documento Macro não duplicado', {
                event: 'macro.duplicate_failed',
                user_id: user.id,
                macro_id: macroId,
                error_code: failure.response.code
            });
            setResponseStatus(event, failure.statusCode);
            return failure.response;
        }

        log.error('Falha ao duplicar documento Macro', {
            event: 'macro.duplicate_failed',
            error,
            user_id: user.id,
            macro_id: macroId
        });
        setResponseStatus(event, 503);
        return { message: 'Não foi possível duplicar o macro. Tente novamente em instantes.' };
    }
});
