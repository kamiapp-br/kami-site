import type { H3Event } from 'h3';
import { consumeMacroWrite } from './rate-limit';

/** Limite por usuário para mutações de documento Macro (300/min, como fichas). */
export function enforceMacroWriteLimit(
    event: H3Event,
    userId: number
): { message: string; code: 'rate_limited' } | null {
    const rate = consumeMacroWrite(userId);

    if (rate.allowed) {
        return null;
    }

    setHeader(event, 'retry-after', rate.retryAfterSeconds);
    setResponseStatus(event, 429);

    return {
        message: 'Muitas alterações em pouco tempo. Aguarde alguns segundos e tente novamente.',
        code: 'rate_limited'
    };
}
