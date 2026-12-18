import { EventEmitter } from 'node:events';
import type { H3Event } from 'h3';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    ABUSE_GENERIC_LIMIT,
    ABUSE_NOT_FOUND_LIMIT,
    ABUSE_SCANNER_LIMIT,
    ABUSE_TEMP_BLOCK_MS
} from '../../server/utils/abuse-limits';
import { hashRateLimitKey } from '../../server/utils/rate-limit';

const serviceMocks = vi.hoisted(() => ({
    getPersistentBlockedUntil: vi.fn(),
    registerStrike: vi.fn()
}));

vi.mock('../../server/services/abuse-block.service', () => serviceMocks);

const logMocks = vi.hoisted(() => ({
    info: vi.fn(),
    warn: vi.fn()
}));

vi.mock('../../server/logs', () => ({ logger: logMocks }));

class FakeResponse extends EventEmitter {
    statusCode = 200;
    headers: Record<string, string> = {};

    setHeader(name: string, value: string): void {
        this.headers[name.toLowerCase()] = value;
    }

    getHeader(name: string): string | undefined {
        return this.headers[name.toLowerCase()];
    }
}

let handler: (event: H3Event) => Promise<string | undefined>;
let currentIp = '';

function createEvent(
    ip: string,
    path: string,
    options: { authenticated?: boolean } = {}
): { event: H3Event; res: FakeResponse } {
    currentIp = ip;
    const res = new FakeResponse();
    const event = {
        path,
        method: 'GET',
        node: { res },
        context: {}
    } as unknown as H3Event;

    if (options.authenticated) {
        event.context.auth = { user: { id: 1 } } as unknown as NonNullable<H3Event['context']['auth']>;
    }

    return { event, res };
}

beforeAll(async () => {
    vi.stubGlobal('defineEventHandler', (fn: unknown) => fn);
    vi.stubGlobal('getRequestHeader', (_event: unknown, name: string) =>
        name.toLowerCase() === 'cf-connecting-ip' ? currentIp : undefined
    );
    vi.stubGlobal('getRequestIP', () => undefined);

    const module = await import('../../server/middleware/threat-guard');

    handler = module.default as unknown as (event: H3Event) => Promise<string | undefined>;
});

afterAll(() => {
    vi.unstubAllGlobals();
});

beforeEach(() => {
    currentIp = '';
    serviceMocks.getPersistentBlockedUntil.mockReset();
    serviceMocks.getPersistentBlockedUntil.mockReturnValue(null);
    serviceMocks.registerStrike.mockReset();
    serviceMocks.registerStrike.mockResolvedValue({ blocked: false, level: 0, blockedUntil: null, counter: 1 });
    logMocks.info.mockReset();
    logMocks.warn.mockReset();
});

describe('middleware threat-guard', () => {
    it('responde 404 sem corpo ao scanner e 429 com retry-after ao esgotar o limite', async () => {
        const now = Date.parse('2026-12-18T12:00:00.000Z');
        const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(now);
        const ip = '203.0.113.70';
        const first = createEvent(ip, '/wp-login.php');

        expect(await handler(first.event)).toBe('');
        expect(first.res.statusCode).toBe(404);
        expect(first.res.headers['cache-control']).toBe('private, no-store');
        expect(first.res.headers['retry-after']).toBeUndefined();
        expect(first.event.context.abuse).toEqual({ suppressed: true, reason: 'scanner' });

        for (let index = 1; index < ABUSE_SCANNER_LIMIT; index += 1) {
            const request = createEvent(ip, '/wp-login.php');

            await handler(request.event);
        }

        const blocked = createEvent(ip, '/wp-login.php');

        expect(await handler(blocked.event)).toBe('');
        expect(blocked.res.statusCode).toBe(429);
        expect(blocked.res.headers['cache-control']).toBe('private, no-store');
        expect(blocked.res.headers['retry-after']).toBe(String(ABUSE_TEMP_BLOCK_MS / 1000));
        expect(blocked.event.context.abuse).toEqual({ suppressed: true, reason: 'temp_block' });
        expect(serviceMocks.registerStrike).toHaveBeenCalledTimes(1);
        expect(serviceMocks.registerStrike).toHaveBeenCalledWith(ip, { reason: 'scanner' });
        expect(logMocks.info).toHaveBeenCalledTimes(1);
        expect(logMocks.info).toHaveBeenCalledWith(
            'Bloqueio temporário de IP por abuso',
            expect.objectContaining({
                event: 'abuse.guard.blocked',
                reason: 'scanner',
                ip_hash: hashRateLimitKey(ip),
                blocked_until: new Date(now + ABUSE_TEMP_BLOCK_MS).toISOString()
            })
        );
        expect(JSON.stringify(logMocks.info.mock.calls)).not.toContain(ip);
        expect(JSON.stringify(logMocks.warn.mock.calls)).not.toContain(ip);

        nowSpy.mockReturnValue(now + ABUSE_TEMP_BLOCK_MS);

        const afterExpiry = createEvent(ip, '/wp-login.php');

        expect(await handler(afterExpiry.event)).toBe('');
        expect(afterExpiry.res.statusCode).toBe(404);
        expect(afterExpiry.event.context.abuse).toEqual({ suppressed: true, reason: 'scanner' });
        expect(serviceMocks.registerStrike).toHaveBeenCalledTimes(1);
    });

    it('responde 429 com retry-after ao IP com bloqueio persistente', async () => {
        const now = Date.parse('2026-12-18T12:00:00.000Z');
        vi.spyOn(Date, 'now').mockReturnValue(now);
        const ip = '203.0.113.71';

        serviceMocks.getPersistentBlockedUntil.mockReturnValue(now + 120_000);

        const { event, res } = createEvent(ip, '/fichas');
        const result = await handler(event);

        expect(result).toBe('');
        expect(res.statusCode).toBe(429);
        expect(res.headers['retry-after']).toBe('120');
        expect(res.headers['cache-control']).toBe('private, no-store');
        expect(event.context.abuse).toEqual({ suppressed: true, reason: 'persistent_block' });
        expect(serviceMocks.getPersistentBlockedUntil).toHaveBeenCalledWith(ip);
        expect(serviceMocks.registerStrike).not.toHaveBeenCalled();
    });

    it('conta apenas respostas 404 no evento finish e bloqueia ao atingir o limite', async () => {
        const now = Date.parse('2026-12-18T12:00:00.000Z');
        vi.spyOn(Date, 'now').mockReturnValue(now);
        const ip = '203.0.113.72';
        const ok = createEvent(ip, '/fichas/999');

        await handler(ok.event);
        ok.res.statusCode = 200;
        ok.res.emit('finish');
        expect(serviceMocks.registerStrike).not.toHaveBeenCalled();

        for (let index = 0; index < ABUSE_NOT_FOUND_LIMIT; index += 1) {
            const request = createEvent(ip, '/fichas/999');

            await handler(request.event);
            request.res.statusCode = 404;
            request.res.emit('finish');
        }

        expect(serviceMocks.registerStrike).not.toHaveBeenCalled();

        const blocking = createEvent(ip, '/fichas/999');

        await handler(blocking.event);
        blocking.res.statusCode = 404;
        blocking.res.emit('finish');

        expect(serviceMocks.registerStrike).toHaveBeenCalledTimes(1);
        expect(serviceMocks.registerStrike).toHaveBeenCalledWith(ip, { reason: 'not_found' });
        expect(logMocks.info).toHaveBeenCalledWith(
            'Bloqueio temporário de IP por abuso',
            expect.objectContaining({
                event: 'abuse.guard.blocked',
                reason: 'not_found',
                ip_hash: hashRateLimitKey(ip),
                blocked_until: new Date(now + ABUSE_TEMP_BLOCK_MS).toISOString()
            })
        );
        expect(JSON.stringify(logMocks.info.mock.calls)).not.toContain(ip);
    });

    it('não agenda contagem comum para 404 de scanner e bloqueia o caminho comum no 31º', async () => {
        const now = Date.parse('2026-12-18T12:00:00.000Z');
        vi.spyOn(Date, 'now').mockReturnValue(now);
        const ip = '203.0.113.73';

        for (let index = 0; index < ABUSE_SCANNER_LIMIT - 1; index += 1) {
            const request = createEvent(ip, '/wp-login.php');

            expect(await handler(request.event)).toBe('');
            expect(request.res.listenerCount('finish')).toBe(0);
            request.res.statusCode = 404;
            request.res.emit('finish');
            expect(request.event.context.abuse).toEqual({ suppressed: true, reason: 'scanner' });
        }

        expect(serviceMocks.registerStrike).not.toHaveBeenCalled();

        for (let index = 0; index < ABUSE_NOT_FOUND_LIMIT; index += 1) {
            const request = createEvent(ip, '/fichas/999');

            await handler(request.event);
            expect(request.res.listenerCount('finish')).toBe(1);
            request.res.statusCode = 404;
            request.res.emit('finish');
        }

        expect(serviceMocks.registerStrike).not.toHaveBeenCalled();

        const blocking = createEvent(ip, '/fichas/999');

        await handler(blocking.event);
        blocking.res.statusCode = 404;
        blocking.res.emit('finish');

        expect(serviceMocks.registerStrike).toHaveBeenCalledTimes(1);
        expect(serviceMocks.registerStrike).toHaveBeenCalledWith(ip, { reason: 'not_found' });

        const followUp = createEvent(ip, '/fichas/999');

        expect(await handler(followUp.event)).toBe('');
        expect(followUp.res.statusCode).toBe(429);
        expect(followUp.res.headers['retry-after']).toBe(String(ABUSE_TEMP_BLOCK_MS / 1000));
        expect(followUp.event.context.abuse).toEqual({ suppressed: true, reason: 'temp_block' });
    });

    it('não aplica bloqueio persistente nem scanner a usuário autenticado', async () => {
        const now = Date.parse('2026-12-18T12:00:00.000Z');
        vi.spyOn(Date, 'now').mockReturnValue(now);
        const ip = '203.0.113.80';

        serviceMocks.getPersistentBlockedUntil.mockReturnValue(now + 120_000);

        const normal = createEvent(ip, '/fichas', { authenticated: true });

        expect(await handler(normal.event)).toBeUndefined();
        expect(normal.res.statusCode).toBe(200);
        expect(normal.event.context.abuse).toBeUndefined();
        expect(serviceMocks.getPersistentBlockedUntil).not.toHaveBeenCalled();

        const scanner = createEvent(ip, '/wp-login.php', { authenticated: true });

        expect(await handler(scanner.event)).toBeUndefined();
        expect(scanner.res.statusCode).toBe(200);
        expect(scanner.res.headers['cache-control']).toBeUndefined();
        expect(scanner.event.context.abuse).toBeUndefined();
        expect(scanner.res.listenerCount('finish')).toBe(0);
        expect(serviceMocks.getPersistentBlockedUntil).not.toHaveBeenCalled();
        expect(serviceMocks.registerStrike).not.toHaveBeenCalled();
    });

    it('não dispara strike para 404 autenticado no finish repetido', async () => {
        const now = Date.parse('2026-12-18T12:00:00.000Z');
        vi.spyOn(Date, 'now').mockReturnValue(now);
        const ip = '203.0.113.81';

        for (let index = 0; index < 35; index += 1) {
            const request = createEvent(ip, '/fichas/999', { authenticated: true });

            expect(await handler(request.event)).toBeUndefined();
            expect(request.res.listenerCount('finish')).toBe(0);
            request.res.statusCode = 404;
            request.res.emit('finish');
        }

        expect(serviceMocks.registerStrike).not.toHaveBeenCalled();
        expect(serviceMocks.getPersistentBlockedUntil).not.toHaveBeenCalled();
    });

    it('limita usuário autenticado só pelo genérico 180/min sem strike e mantém path ignorado normal', async () => {
        const now = Date.parse('2026-12-18T12:00:00.000Z');
        vi.spyOn(Date, 'now').mockReturnValue(now);
        const ip = '203.0.113.82';

        for (let index = 0; index < ABUSE_GENERIC_LIMIT; index += 1) {
            const request = createEvent(ip, '/fichas', { authenticated: true });

            expect(await handler(request.event)).toBeUndefined();
            expect(request.res.statusCode).toBe(200);
        }

        const limited = createEvent(ip, '/fichas', { authenticated: true });

        expect(await handler(limited.event)).toBe('');
        expect(limited.res.statusCode).toBe(429);
        expect(limited.res.headers['retry-after']).toBe('60');
        expect(limited.res.headers['cache-control']).toBe('private, no-store');
        expect(limited.event.context.abuse).toEqual({ suppressed: true, reason: 'rate_limited' });
        expect(serviceMocks.registerStrike).not.toHaveBeenCalled();

        const ignored = createEvent(ip, '/api/health', { authenticated: true });

        expect(await handler(ignored.event)).toBeUndefined();
        expect(ignored.res.statusCode).toBe(200);
        expect(ignored.event.context.abuse).toBeUndefined();
    });
});
