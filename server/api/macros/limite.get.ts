import type { H3Event } from 'h3';
import type { MacroErrorResponse, MacroQuota } from '~~/shared/types/macro';
import { macroService } from '../../services/macro.service';
import { getAuthUser } from '../../utils/auth-context';
import { logger } from '../../logs';

export default defineEventHandler(async (event: H3Event): Promise<MacroQuota | MacroErrorResponse> => {
    const user = getAuthUser(event);

    if (!user) {
        setResponseStatus(event, 401);
        return { message: 'Não autenticado.', code: 'unauthenticated' };
    }

    try {
        return await macroService.getQuota(user.id, user.isPremium);
    } catch (error) {
        logger.error('Falha ao consultar o limite de macros', {
            event: 'macro.limit.read_failed',
            error,
            user_id: user.id
        });
        setResponseStatus(event, 503);
        return { message: 'Não foi possível consultar o limite de macros. Tente novamente em instantes.' };
    }
});
