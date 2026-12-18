import type { H3Event } from 'h3';
import { setHeader, setResponseStatus } from 'h3';
import { logger } from '../logs';
import { getPersistentBlockedUntil, registerStrike } from '../services/abuse-block.service';
import {
    abuseGuard,
    getAbuseIpKey,
    isIgnoredAbusePath,
    type AbuseBlockReason,
    type AbuseDecision
} from '../utils/abuse-guard';
import { ABUSE_GUARD_ENABLED } from '../utils/abuse-limits';
import { hashRateLimitKey } from '../utils/rate-limit';
import { getClientIp } from '../utils/request-metadata';

function reportNewBlock(ipKey: string, reason: AbuseBlockReason, blockedUntil: number): void {
    const ipHash = hashRateLimitKey(ipKey);
    const blockedUntilIso = new Date(blockedUntil).toISOString();

    logger.info('Bloqueio temporário de IP por abuso', {
        event: 'abuse.guard.blocked',
        reason,
        ip_hash: ipHash,
        blocked_until: blockedUntilIso
    });

    void registerStrike(ipKey, { reason }).catch(error => {
        logger.warn('Falha ao registrar strike persistente de abuso', {
            event: 'abuse.blocklist.strike_failed',
            ip_hash: ipHash,
            error
        });
    });
}

function scheduleNotFoundCounting(event: H3Event, ipKey: string, path: string): void {
    event.node.res.once('finish', () => {
        if (event.node.res.statusCode !== 404) {
            return;
        }

        const result = abuseGuard.recordNotFound(ipKey, path);

        if (result.blocked && result.reason && result.blockedUntil !== undefined) {
            reportNewBlock(ipKey, result.reason, result.blockedUntil);
        }
    });
}

function endSuppressed(
    event: H3Event,
    status: number,
    reason: NonNullable<H3Event['context']['abuse']>['reason'],
    retryAfterSeconds?: number
): string {
    setResponseStatus(event, status);

    if (retryAfterSeconds !== undefined) {
        setHeader(event, 'retry-after', String(retryAfterSeconds));
    }

    setHeader(event, 'cache-control', 'private, no-store');
    event.context.abuse = { suppressed: true, reason };
    return '';
}

/**
 * Guard anti-scanner: blocklist persistente, bloqueio temporário local,
 * assinatura de scanner (404 direto) e limitadores em memória. IPs
 * desconhecidos não entram em nenhum limitador.
 */
export default defineEventHandler(async (event: H3Event) => {
    if (!ABUSE_GUARD_ENABLED) {
        return;
    }

    const ipKey = getAbuseIpKey(getClientIp(event));

    if (!ipKey) {
        return;
    }

    const path = event.path.split('?')[0] ?? '/';
    const isAuthenticated = Boolean(event.context.auth?.user?.id);

    if (isAuthenticated) {
        const genericDecision = abuseGuard.checkGenericOnly(ipKey, path);

        if (genericDecision.action === 'rate_limited') {
            return endSuppressed(event, 429, 'rate_limited', genericDecision.retryAfterSeconds ?? 1);
        }

        return;
    }

    const persistentUntil = getPersistentBlockedUntil(ipKey);

    if (persistentUntil !== null) {
        const retryAfter = Math.max(1, Math.ceil((persistentUntil - Date.now()) / 1000));
        return endSuppressed(event, 429, 'persistent_block', retryAfter);
    }

    const decision: AbuseDecision = abuseGuard.check(path, ipKey);

    if (decision.action === 'scanner') {
        return endSuppressed(event, 404, 'scanner');
    }

    if (decision.action === 'blocked' || decision.action === 'rate_limited') {
        if (decision.newlyBlocked && decision.reason && decision.reason !== 'temp_block' && decision.blockedUntil) {
            reportNewBlock(ipKey, decision.reason, decision.blockedUntil);
        }

        const reason = decision.action === 'rate_limited' ? 'rate_limited' : 'temp_block';
        return endSuppressed(event, 429, reason, decision.retryAfterSeconds ?? 1);
    }

    if (!isIgnoredAbusePath(path)) {
        scheduleNotFoundCounting(event, ipKey, path);
    }
});
