import type { H3Event } from 'h3';
import type { AuthErrorResponse } from '~~/shared/types/auth';
import { resetPasswordSchema } from '../../schemas/auth';
import { InvalidPasswordResetTokenError, passwordResetService } from '../../services/password-reset.service';
import { disconnectUserSessions } from '../../services/realtime.service';
import { logger } from '../../logs';
import { consumePasswordResetConfirmIp } from '../../utils/rate-limit';
import { getClientIp } from '../../utils/request-metadata';
import { assertSameOrigin } from '../../utils/request-origin';
import { clearSessionCookie } from '../../utils/session-cookie';

function tooManyAttempts(event: H3Event, retryAfterSeconds: number): AuthErrorResponse {
    setHeader(event, 'retry-after', retryAfterSeconds);
    setResponseStatus(event, 429);

    return { message: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' };
}

export default defineEventHandler(async (event: H3Event): Promise<AuthErrorResponse> => {
    assertSameOrigin(event);

    const log = logger.forRequest(event);
    const ipRate = consumePasswordResetConfirmIp(getClientIp(event));

    if (!ipRate.allowed) {
        return tooManyAttempts(event, ipRate.retryAfterSeconds);
    }

    let body: unknown = null;

    try {
        body = await readBody(event);
    } catch {
        body = null;
    }

    const parsed = resetPasswordSchema.safeParse(body);

    if (!parsed.success) {
        setResponseStatus(event, 400);
        return { message: 'Confira a nova senha (mínimo de 8 caracteres) e a confirmação.' };
    }

    try {
        const result = await passwordResetService.resetPassword(parsed.data.token, parsed.data.password);

        clearSessionCookie(event);

        try {
            await disconnectUserSessions(result.userId);
        } catch (error) {
            log.warn('Falha ao desconectar sessões após redefinição de senha', {
                event: 'auth.sessions.disconnect_failed',
                user_id: result.userId,
                error
            });
        }

        log.info('Senha redefinida por recuperação', {
            event: 'auth.password_reset.completed',
            user_id: result.userId
        });

        return { message: 'Senha redefinida.' };
    } catch (error) {
        if (error instanceof InvalidPasswordResetTokenError) {
            setResponseStatus(event, 400);
            return { message: 'Link inválido ou expirado. Solicite uma nova redefinição.' };
        }

        log.error('Falha ao redefinir senha', {
            event: 'auth.password_reset.failed',
            error_code: 'password_reset_unavailable',
            error
        });
        setResponseStatus(event, 503);
        return { message: 'Não foi possível redefinir a senha. Tente novamente em instantes.' };
    }
});
