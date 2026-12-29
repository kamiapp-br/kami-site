import type { H3Event } from 'h3';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { enforceMacroWriteLimit } from '../../server/utils/macro-write-limit';
import { consumeMacroWrite, MACRO_WRITE_LIMIT, macroWriteLimiter } from '../../server/utils/rate-limit';

afterEach(() => {
    vi.unstubAllGlobals();
    macroWriteLimiter.reset('macro:user:990100');
    macroWriteLimiter.reset('macro:user:990101');
});

describe('limite de escrita de macros', () => {
    it('deixa passar enquanto está dentro do limite', () => {
        const userId = 990100;
        const event = {} as H3Event;

        macroWriteLimiter.reset(`macro:user:${userId}`);

        for (let index = 0; index < MACRO_WRITE_LIMIT; index += 1) {
            expect(enforceMacroWriteLimit(event, userId)).toBeNull();
        }
    });

    it('rejeita com 429 e retry-after ao exceder o limite', () => {
        const userId = 990101;
        const event = {} as H3Event;
        const setHeader = vi.fn();
        const setResponseStatus = vi.fn();

        macroWriteLimiter.reset(`macro:user:${userId}`);

        for (let index = 0; index < MACRO_WRITE_LIMIT; index += 1) {
            consumeMacroWrite(userId);
        }

        vi.stubGlobal('setHeader', setHeader);
        vi.stubGlobal('setResponseStatus', setResponseStatus);

        const response = enforceMacroWriteLimit(event, userId);

        expect(response).toEqual({
            message: 'Muitas alterações em pouco tempo. Aguarde alguns segundos e tente novamente.',
            code: 'rate_limited'
        });
        expect(setHeader).toHaveBeenCalledTimes(1);
        const [calledEvent, header, retryAfter] = setHeader.mock.calls[0] ?? [];

        expect(calledEvent).toBe(event);
        expect(header).toBe('retry-after');
        expect(typeof retryAfter).toBe('number');
        expect(retryAfter as number).toBeGreaterThan(0);
        expect(retryAfter as number).toBeLessThanOrEqual(60);
        expect(setResponseStatus).toHaveBeenCalledWith(event, 429);
    });
});
