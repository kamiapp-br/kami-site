import type { H3Event } from 'h3';
import type { AccountDeleteResponse } from '~~/shared/types/privacy';
import { deleteAccountSchema } from '../../schemas/account';
import { accountService } from '../../services/account.service';
import { privacyService } from '../../services/privacy.service';
import { disconnectUserSessions } from '../../services/realtime.service';
import { AccountNotFoundError, InvalidCurrentPasswordError } from '../../services/user-errors';
import { getAuthUser } from '../../utils/auth-context';
import { logger } from '../../logs';
import { consumeAccountDelete } from '../../utils/rate-limit';
import { assertSameOrigin } from '../../utils/request-origin';
import { clearSessionCookie } from '../../utils/session-cookie';

export default defineEventHandler(async (event: H3Event): Promise<AccountDeleteResponse | { message: string }> => {
    setHeader(event, 'cache-control', 'private, no-store');

    assertSameOrigin(event);

    const user = getAuthUser(event);

    if (!user) {
        setResponseStatus(event, 401);
        return { message: 'Não autenticado.' };
    }

    const log = logger.forRequest(event);
    const rate = consumeAccountDelete(user.id);

    if (!rate.allowed) {
        setHeader(event, 'retry-after', rate.retryAfterSeconds);
        setResponseStatus(event, 429);
        return { message: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' };
    }

    let body: unknown = null;

    try {
        body = await readBody(event);
    } catch {
        body = null;
    }

    const parsed = deleteAccountSchema.safeParse(body);

    if (!parsed.success) {
        setResponseStatus(event, 400);
        return { message: 'Digite EXCLUIR para confirmar e informe sua senha atual.' };
    }

    try {
        await accountService.verifyCurrentPassword(user.id, parsed.data.currentPassword);
        await privacyService.deleteAccount(user.id);
    } catch (error) {
        if (error instanceof InvalidCurrentPasswordError) {
            log.warn('Senha atual incorreta na exclusão de conta', {
                event: 'privacy.delete_denied',
                error_code: 'invalid_current_password',
                user_id: user.id
            });
            setResponseStatus(event, 400);
            return { message: 'Senha atual incorreta.' };
        }

        if (error instanceof AccountNotFoundError) {
            setResponseStatus(event, 404);
            return { message: 'Conta não encontrada.' };
        }

        log.error('Falha ao excluir a conta', {
            event: 'privacy.delete_failed',
            error,
            user_id: user.id
        });
        setResponseStatus(event, 503);
        return { message: 'Não foi possível excluir a conta. Tente novamente em instantes.' };
    }

    try {
        clearSessionCookie(event);
    } catch (error) {
        log.warn('Falha ao limpar cookie de sessão após exclusão', {
            event: 'privacy.session_cookie_clear_failed',
            error,
            user_id: user.id
        });
    }

    try {
        await disconnectUserSessions(user.id);
    } catch (error) {
        log.warn('Falha ao desconectar sessões após exclusão', {
            event: 'privacy.sessions_disconnect_failed',
            error,
            user_id: user.id
        });
    }

    log.info('Conta excluída', { event: 'privacy.account_deleted', user_id: user.id });

    return { message: 'Conta excluída.' };
});
