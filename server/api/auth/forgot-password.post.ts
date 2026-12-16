import type { H3Event } from 'h3';
import type { AuthErrorResponse } from '~~/shared/types/auth';
import { forgotPasswordSchema } from '../../schemas/auth';
import { passwordResetService } from '../../services/password-reset.service';
import { nextUtcDayStart } from '../../services/rate-limit.service';
import { logger } from '../../logs';
import { consumePasswordResetRequestIp } from '../../utils/rate-limit';
import { getClientIp } from '../../utils/request-metadata';
import { assertSameOrigin } from '../../utils/request-origin';

const unavailableMessage = 'Serviço indisponível. Tente novamente em instantes.';
const genericAcceptedMessage = 'Se o e-mail estiver cadastrado, enviaremos as instruções para redefinir a senha.';

function tooManyAttempts(event: H3Event, retryAfterSeconds: number): AuthErrorResponse {
    setHeader(event, 'retry-after', retryAfterSeconds);
    setResponseStatus(event, 429);

    return { message: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' };
}

export default defineEventHandler(async (event: H3Event): Promise<AuthErrorResponse> => {
    assertSameOrigin(event);

    const log = logger.forRequest(event);
    const ipRate = consumePasswordResetRequestIp(getClientIp(event));

    if (!ipRate.allowed) {
        return tooManyAttempts(event, ipRate.retryAfterSeconds);
    }

    let body: unknown = null;

    try {
        body = await readBody(event);
    } catch {
        body = null;
    }

    const parsed = forgotPasswordSchema.safeParse(body);

    if (!parsed.success) {
        setResponseStatus(event, 400);
        return { message: 'Informe um e-mail válido.' };
    }

    if (!passwordResetService.isEmailConfigured()) {
        setResponseStatus(event, 503);
        return { message: unavailableMessage };
    }

    try {
        const outcome = await passwordResetService.requestReset(parsed.data.email);

        if (outcome === 'accepted') {
            return { message: genericAcceptedMessage };
        }

        if (outcome === 'rate_limited') {
            const retryAfterSeconds = Math.max(
                1,
                Math.ceil((nextUtcDayStart(new Date()).getTime() - Date.now()) / 1000)
            );
            setHeader(event, 'retry-after', retryAfterSeconds);
            setResponseStatus(event, 429);
            return {
                message:
                    'Você atingiu o limite diário de pedidos de redefinição para este e-mail. Tente novamente amanhã ou fale com o suporte no Discord.',
                code: 'password_reset_daily_limit'
            };
        }

        setResponseStatus(event, 429);
        return {
            message:
                'O limite de envio de e-mails foi atingido no momento. Tente novamente mais tarde ou fale com o suporte no Discord.',
            code: 'email_limit_reached'
        };
    } catch (error) {
        log.error('Falha ao solicitar recuperação de senha', {
            event: 'auth.password_reset.failed',
            error_code: 'password_reset_unavailable',
            error
        });
        setResponseStatus(event, 503);
        return { message: unavailableMessage };
    }
});
