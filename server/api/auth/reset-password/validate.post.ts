import type { H3Event } from 'h3';
import type { AuthErrorResponse, ResetPasswordValidateResponse } from '~~/shared/types/auth';
import { resetPasswordValidateSchema } from '../../../schemas/auth';
import { passwordResetService } from '../../../services/password-reset.service';
import { logger } from '../../../logs';
import { consumePasswordResetConfirmIp } from '../../../utils/rate-limit';
import { getClientIp } from '../../../utils/request-metadata';
import { assertSameOrigin } from '../../../utils/request-origin';

function tooManyAttempts(event: H3Event, retryAfterSeconds: number): AuthErrorResponse {
    setHeader(event, 'retry-after', retryAfterSeconds);
    setResponseStatus(event, 429);

    return { message: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' };
}

export default defineEventHandler(
    async (event: H3Event): Promise<ResetPasswordValidateResponse | AuthErrorResponse> => {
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

        const parsed = resetPasswordValidateSchema.safeParse(body);

        if (!parsed.success) {
            return { valid: false };
        }

        try {
            const valid = await passwordResetService.validateToken(parsed.data.token);
            return { valid };
        } catch (error) {
            log.error('Falha ao validar token de redefinição de senha', {
                event: 'auth.password_reset.validate_failed',
                error_code: 'password_reset_unavailable',
                error
            });
            setResponseStatus(event, 503);
            return { message: 'Serviço indisponível. Tente novamente em instantes.' };
        }
    }
);
