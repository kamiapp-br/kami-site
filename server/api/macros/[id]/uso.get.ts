import type { H3Event } from 'h3';
import type { MacroErrorResponse, MacroUseResponse } from '~~/shared/types/macro';
import { resolveMacroError } from '../../../services/macro-errors';
import { macroService } from '../../../services/macro.service';
import { getAuthUser } from '../../../utils/auth-context';
import { logger } from '../../../logs';

export default defineEventHandler(async (event: H3Event): Promise<MacroUseResponse | MacroErrorResponse> => {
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
        const references = await macroService.getReferences(user.id, macroId);
        return { references };
    } catch (error) {
        const failure = resolveMacroError(error);

        if (failure) {
            setResponseStatus(event, failure.statusCode);
            return failure.response;
        }

        logger.error('Falha ao consultar uso do macro', {
            event: 'macro.usage.read_failed',
            error,
            user_id: user.id,
            macro_id: macroId
        });
        setResponseStatus(event, 503);
        return { message: 'Não foi possível consultar as referências do macro. Tente novamente.' };
    }
});
