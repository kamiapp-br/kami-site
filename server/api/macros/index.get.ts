import type { H3Event } from 'h3';
import type { MacroErrorResponse, MacroListItem } from '~~/shared/types/macro';
import { macroService } from '../../services/macro.service';
import { getAuthUser } from '../../utils/auth-context';
import { logger } from '../../logs';

export default defineEventHandler(async (event: H3Event): Promise<MacroListItem[] | MacroErrorResponse> => {
    const user = getAuthUser(event);

    if (!user) {
        setResponseStatus(event, 401);
        return { message: 'Não autenticado.', code: 'unauthenticated' };
    }

    try {
        return await macroService.list(user.id);
    } catch (error) {
        logger.error('Falha ao listar macros do usuário', { event: 'macro.list_failed', error, user_id: user.id });
        setResponseStatus(event, 503);
        return { message: 'Macros indisponíveis. Tente novamente em instantes.' };
    }
});
