import type { H3Event } from 'h3';
import { z } from 'zod';
import { findPublicMacro, macroRequiresPassword, verifyMacroPassword } from '../../../../services/public-macro.service';
import { logger } from '../../../../logs';
import { consumeMacroAccess } from '../../../../utils/rate-limit';
import { consumeMacroAccessGlobal } from '../../../../services/rate-limit.service';
import { readLimitedJsonBody, RequestBodyTooLargeError } from '../../../../utils/request-body';
import { getClientIp } from '../../../../utils/request-metadata';
import { assertSameOrigin } from '../../../../utils/request-origin';
import { setMacroAccessCookie } from '../../../../utils/macro-access';

const accessSchema = z.object({
    password: z.string().min(1).max(128)
});

interface AccessErrorResponse {
    message: string;
    code?: 'invalid_password' | 'macro_not_found' | 'macro_password_required';
    retryAfterSeconds?: number;
}

function readMacroName(event: H3Event): string {
    const raw = getRouterParam(event, 'macroName') ?? '';

    try {
        return decodeURIComponent(raw);
    } catch {
        return raw;
    }
}

function readPreferredId(event: H3Event): number | null {
    const raw = getQuery(event).id;

    if (typeof raw !== 'string' || raw.length === 0) {
        return null;
    }

    const id = Number(raw);

    return Number.isInteger(id) && id > 0 ? id : null;
}

export default defineEventHandler(async (event: H3Event): Promise<void | AccessErrorResponse> => {
    assertSameOrigin(event);
    setHeader(event, 'X-Robots-Tag', 'noindex, nofollow');
    setHeader(event, 'Cache-Control', 'private, no-store');

    const log = logger.forRequest(event);
    const userId = Number(getRouterParam(event, 'userId'));
    const macroName = readMacroName(event);
    const preferredId = readPreferredId(event);

    if (!Number.isInteger(userId) || userId <= 0 || !macroName) {
        setResponseStatus(event, 404);
        return { message: 'Macro não encontrado.', code: 'macro_not_found' };
    }

    let body: unknown = null;

    try {
        body = await readLimitedJsonBody(event);
    } catch (error) {
        if (error instanceof RequestBodyTooLargeError) {
            setResponseStatus(event, 413);
            return { message: 'Requisição grande demais.' };
        }

        body = null;
    }

    const parsed = accessSchema.safeParse(body);

    if (!parsed.success) {
        setResponseStatus(event, 400);
        return { message: 'Informe a senha do macro.' };
    }

    try {
        const row = await findPublicMacro(userId, macroName, preferredId);

        if (!row) {
            log.warn('Macro público não encontrado no acesso', {
                event: 'macro.public.access.denied',
                error_code: 'macro_not_found',
                auth_method: 'anonymous',
                macro_owner_id: userId
            });
            setResponseStatus(event, 404);
            return { message: 'Macro não encontrado.', code: 'macro_not_found' };
        }

        if (!macroRequiresPassword(row)) {
            log.info('Acesso ao macro público liberado', {
                event: 'macro.public.access.granted',
                auth_method: 'anonymous',
                has_password: false,
                macro_owner_id: userId,
                macro_id: row.id
            });
            setResponseStatus(event, 204);
            return;
        }

        const ipLimit = consumeMacroAccess(getClientIp(event), row.id);
        const globalLimit = ipLimit.allowed
            ? await consumeMacroAccessGlobal(row.id)
            : { allowed: false, retryAfterSeconds: ipLimit.retryAfterSeconds };

        if (!ipLimit.allowed || !globalLimit.allowed) {
            const retryAfterSeconds = !ipLimit.allowed ? ipLimit.retryAfterSeconds : globalLimit.retryAfterSeconds;

            log.warn('Acesso ao macro público limitado', {
                event: 'macro.public.access.denied',
                error_code: 'rate_limited',
                auth_method: 'password',
                has_password: true,
                macro_owner_id: userId,
                macro_id: row.id,
                rate_limit_scope: !ipLimit.allowed ? 'ip' : 'global'
            });
            setHeader(event, 'Retry-After', retryAfterSeconds);
            setResponseStatus(event, 429);
            return {
                message: 'Muitas tentativas. Tente novamente mais tarde.',
                retryAfterSeconds
            };
        }

        const valid = await verifyMacroPassword(row.password_hash, parsed.data.password);

        if (!valid) {
            log.warn('Senha do macro público recusada', {
                event: 'macro.public.access.denied',
                error_code: 'invalid_password',
                auth_method: 'password',
                has_password: true,
                macro_owner_id: userId,
                macro_id: row.id
            });
            setResponseStatus(event, 403);
            return { message: 'Senha incorreta.', code: 'invalid_password' };
        }

        setMacroAccessCookie(event, row.id, row.password_hash);
        log.info('Acesso ao macro público liberado', {
            event: 'macro.public.access.granted',
            auth_method: 'password',
            has_password: true,
            macro_owner_id: userId,
            macro_id: row.id
        });
        setResponseStatus(event, 204);
    } catch (error) {
        log.error('Falha ao liberar acesso ao macro público', {
            event: 'macro.public.access.failed',
            error,
            macro_owner_id: userId
        });
        setResponseStatus(event, 503);
        return { message: 'Macro indisponível. Tente novamente em instantes.' };
    }
});
