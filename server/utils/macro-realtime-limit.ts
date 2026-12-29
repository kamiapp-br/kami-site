import { MACRO_REALTIME_EVENTS_PER_SECOND } from '~~/shared/constants/macro';
import { createRateLimiter } from './rate-limit';

const macroExecutionLimiter = createRateLimiter({
    limit: MACRO_REALTIME_EVENTS_PER_SECOND,
    windowMs: 1000
});
const macroExecutionRateLogLimiter = createRateLimiter({
    limit: 1,
    windowMs: 5000
});

/** Consome um evento de execução de macro por usuário (compartilhado entre sockets). */
export function consumeMacroExecutionRate(userId: number): boolean {
    return macroExecutionLimiter.consume(`user:${userId}`).allowed;
}

/** Limita o log de negação por rate limit para não inundar o logger. */
export function shouldLogMacroExecutionRateLimited(userId: number): boolean {
    return macroExecutionRateLogLimiter.consume(`user:${userId}`).allowed;
}
