import type { H3Event } from 'h3';
import type { MacroDetail, MacroErrorResponse } from '~~/shared/types/macro';
import { resolveMacroError } from '../../services/macro-errors';
import { macroService } from '../../services/macro.service';
import { getAuthUser } from '../../utils/auth-context';
import { logger } from '../../logs';

export default defineEventHandler(async (event: H3Event): Promise<MacroDetail | MacroErrorResponse> => {
    const user = getAuthUser(event);

    if (!user) {
        setResponseStatus(event, 401);
        return { message: 'Não autenticado.', code: 'unauthenticated' };
    }

    const macroId = Number(getRouterParam(event, 'id'));

    if (!Number.isInteger(macroId) || macroId <= 0) {
        setResponseStatus(event, 404);
        return { message: 'Macro não encontrado.', code: 'macro_not_found' };
    }

    try {
        const macro = await macroService.getMacro(user.id, macroId);
        return { ...macro, isOwner: true };
    } catch (error) {
        const failure = resolveMacroError(error);

        if (failure) {
            setResponseStatus(event, failure.statusCode);
            return failure.response;
        }

        logger.error('Falha ao carregar documento Macro', {
            event: 'macro.read_failed',
            error,
            user_id: user.id,
            macro_id: macroId
        });
        setResponseStatus(event, 503);
        return { message: 'Macro indisponível. Tente novamente em instantes.' };
    }
});
