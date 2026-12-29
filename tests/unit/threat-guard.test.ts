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

const verifiedCrawlerMocks = vi.hoisted(() => ({
    isVerifiedCrawler: vi.fn()
}));

vi.mock('../../server/services/verified-crawler.service', () => verifiedCrawlerMocks);

const configMocks = vi.hoisted(() => ({
    getConfig: vi.fn()
}));

vi.mock('../../server/utils/config', () => configMocks);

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
let currentUserAgent: string | undefined;

function createEvent(
    ip: string,
    path: string,
    options: { authenticated?: boolean; method?: string } = {}
): { event: H3Event; res: FakeResponse } {
    currentIp = ip;
    const res = new FakeResponse();
    const event = {
        path,
        method: options.method ?? 'GET',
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
    vi.stubGlobal('getRequestHeader', (_event: unknown, name: string) => {
        if (name.toLowerCase() === 'cf-connecting-ip') {
            return currentIp;
        }

        if (name.toLowerCase() === 'user-agent') {
            return currentUserAgent;
        }

        return undefined;
    });
    vi.stubGlobal('getRequestIP', () => undefined);

    const module = await import('../../server/middleware/threat-guard');

    handler = module.default as unknown as (event: H3Event) => Promise<string | undefined>;
});

afterAll(() => {
    vi.unstubAllGlobals();
});

beforeEach(() => {
    currentIp = '';
    currentUserAgent = undefined;
    serviceMocks.getPersistentBlockedUntil.mockReset();
    serviceMocks.getPersistentBlockedUntil.mockReturnValue(null);
    serviceMocks.registerStrike.mockReset();
    serviceMocks.registerStrike.mockResolvedValue({ blocked: false, level: 0, blockedUntil: null, counter: 1 });
    verifiedCrawlerMocks.isVerifiedCrawler.mockReset();
    verifiedCrawlerMocks.isVerifiedCrawler.mockResolvedValue(false);
    configMocks.getConfig.mockReset();
    configMocks.getConfig.mockReturnValue({ abuseGuardEnabled: true });
    logMocks.info.mockReset();
    logMocks.warn.mockReset();
});

function blockEventCalls(): unknown[][] {
    return logMocks.info.mock.calls.filter(([, context]) => {
        return (context as { event?: string } | undefined)?.event === 'abuse.guard.blocked';
    });
}

function suppressedSampleCalls(): unknown[][] {
    return logMocks.info.mock.calls.filter(([, context]) => {
        return (context as { event?: string } | undefined)?.event === 'abuse.guard.suppressed_sample';
    });
}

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
        expect(blockEventCalls()).toHaveLength(1);
        expect(blockEventCalls()[0]?.[1]).toEqual(
            expect.objectContaining({
                event: 'abuse.guard.blocked',
                reason: 'scanner',
                ip,
                ip_hash: hashRateLimitKey(ip),
                blocked_until: new Date(now + ABUSE_TEMP_BLOCK_MS).toISOString()
            })
        );
        expect(suppressedSampleCalls().length).toBeGreaterThan(0);
        expect(suppressedSampleCalls()[0]?.[1]).toEqual(
            expect.objectContaining({
                event: 'abuse.guard.suppressed_sample',
                reason: 'scanner',
                ua_class: 'empty',
                method: 'GET',
                path: '/wp-login.php',
                window_ms: 60_000
            })
        );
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
            const request = createEvent(ip, `/fichas/${index}`);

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
        expect(blockEventCalls().at(-1)?.[1]).toEqual(
            expect.objectContaining({
                event: 'abuse.guard.blocked',
                reason: 'not_found',
                ip,
                ip_hash: hashRateLimitKey(ip),
                blocked_until: new Date(now + ABUSE_TEMP_BLOCK_MS).toISOString()
            })
        );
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
            const request = createEvent(ip, `/fichas/${index}`);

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

    it('não trata GET em endpoints POST-only como scanner e mantém POST legítimo liberado', async () => {
        const ip = '203.0.113.83';
        const getLogin = createEvent(ip, '/api/auth/login', { method: 'GET' });

        expect(await handler(getLogin.event)).toBeUndefined();
        expect(getLogin.res.statusCode).toBe(200);
        expect(getLogin.res.listenerCount('finish')).toBe(1);
        expect(getLogin.event.context.abuse).toBeUndefined();

        const postLogin = createEvent(ip, '/api/auth/login', { method: 'POST' });

        expect(await handler(postLogin.event)).toBeUndefined();
        expect(postLogin.res.statusCode).toBe(200);
        expect(postLogin.event.context.abuse).toBeUndefined();

        for (const path of ['/api/auth/session', '/api/conta', '/api/conta/discord']) {
            const request = createEvent(ip, path, { method: 'GET' });

            expect(await handler(request.event), path).toBeUndefined();
            expect(request.res.statusCode, path).toBe(200);
            expect(request.event.context.abuse, path).toBeUndefined();
        }
    });

    it('isenta crawler verificado de scanner, bloqueio persistente e contagem de 404, mantendo o genérico', async () => {
        const ip = '203.0.113.84';
        const userAgent = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
        currentUserAgent = userAgent;
        verifiedCrawlerMocks.isVerifiedCrawler.mockResolvedValue(true);
        serviceMocks.getPersistentBlockedUntil.mockReturnValue(Date.now() + 120_000);

        const scanner = createEvent(ip, '/wp-login.php');

        expect(await handler(scanner.event)).toBeUndefined();
        expect(scanner.res.statusCode).toBe(200);
        expect(scanner.res.listenerCount('finish')).toBe(0);
        expect(scanner.event.context.abuse).toBeUndefined();
        expect(serviceMocks.getPersistentBlockedUntil).not.toHaveBeenCalled();
        expect(verifiedCrawlerMocks.isVerifiedCrawler).toHaveBeenCalledWith(ip, userAgent, ip);

        const missing = createEvent(ip, '/fichas/inexistente');

        expect(await handler(missing.event)).toBeUndefined();
        expect(missing.res.listenerCount('finish')).toBe(0);
        missing.res.statusCode = 404;
        missing.res.emit('finish');
        expect(serviceMocks.registerStrike).not.toHaveBeenCalled();

        for (let index = 0; index < ABUSE_GENERIC_LIMIT - 2; index += 1) {
            const request = createEvent(ip, '/tutoriais');

            expect(await handler(request.event)).toBeUndefined();
        }

        const limited = createEvent(ip, '/tutoriais');

        expect(await handler(limited.event)).toBe('');
        expect(limited.res.statusCode).toBe(429);
        expect(limited.event.context.abuse).toEqual({ suppressed: true, reason: 'rate_limited' });
    });

    it('passa o User-Agent ao verificador e não isenta quando a verificação falha', async () => {
        const ip = '203.0.113.86';
        const userAgent = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
        currentUserAgent = userAgent;
        verifiedCrawlerMocks.isVerifiedCrawler.mockResolvedValue(false);

        const request = createEvent(ip, '/wp-login.php');

        expect(await handler(request.event)).toBe('');
        expect(request.res.statusCode).toBe(404);
        expect(request.event.context.abuse).toEqual({ suppressed: true, reason: 'scanner' });
        expect(verifiedCrawlerMocks.isVerifiedCrawler).toHaveBeenCalledWith(ip, userAgent, ip);
    });

    it('não consulta o verificador de crawler para User-Agent comum', async () => {
        currentUserAgent = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/130.0 Safari/537.36';
        const request = createEvent('203.0.113.85', '/tutoriais');

        expect(await handler(request.event)).toBeUndefined();
        expect(verifiedCrawlerMocks.isVerifiedCrawler).not.toHaveBeenCalled();
    });

    it('amostra no máximo 20 logs suprimidos por motivo e classe de UA e reinicia a cada minuto', async () => {
        let now = Date.parse('2026-12-18T13:00:00.000Z');

        vi.spyOn(Date, 'now').mockImplementation(() => now);
        serviceMocks.getPersistentBlockedUntil.mockImplementation(() => now + 10 * 60_000);
        currentUserAgent = 'curl/8.7.1';

        for (let index = 0; index < 25; index += 1) {
            const request = createEvent('203.0.113.87', `/fichas?token=segredo-${index}`);

            expect(await handler(request.event)).toBe('');
            expect(request.res.statusCode).toBe(429);
        }

        const cliSamples = suppressedSampleCalls().filter(([, context]) => {
            const entry = context as { reason?: string; ua_class?: string } | undefined;

            return entry?.reason === 'persistent_block' && entry?.ua_class === 'cli';
        });

        expect(cliSamples).toHaveLength(20);
        expect(cliSamples[0]?.[1]).toEqual(
            expect.objectContaining({
                event: 'abuse.guard.suppressed_sample',
                reason: 'persistent_block',
                ua_class: 'cli',
                method: 'GET',
                path: '/fichas',
                count: 1,
                window_ms: 60_000
            })
        );
        expect(cliSamples[19]?.[1]).toEqual(expect.objectContaining({ count: 20 }));
        expect(JSON.stringify(cliSamples)).not.toContain('segredo');

        currentUserAgent = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/130.0 Safari/537.36';
        const browser = createEvent('203.0.113.88', '/fichas');

        await handler(browser.event);

        const browserSamples = suppressedSampleCalls().filter(([, context]) => {
            const entry = context as { reason?: string; ua_class?: string } | undefined;

            return entry?.reason === 'persistent_block' && entry?.ua_class === 'browser';
        });

        expect(browserSamples).toHaveLength(1);
        expect(browserSamples[0]?.[1]).toEqual(expect.objectContaining({ count: 1, ua_class: 'browser' }));

        now += 60_000;
        currentUserAgent = 'curl/8.7.1';
        const nextWindow = createEvent('203.0.113.89', '/fichas');

        await handler(nextWindow.event);

        const cliAfterWindow = suppressedSampleCalls().filter(([, context]) => {
            const entry = context as { reason?: string; ua_class?: string } | undefined;

            return entry?.reason === 'persistent_block' && entry?.ua_class === 'cli';
        });

        expect(cliAfterWindow).toHaveLength(21);
        expect(cliAfterWindow[20]?.[1]).toEqual(expect.objectContaining({ count: 1 }));
    });

    it('não suprime nem bloqueia requisições quando o abuse guard está desligado no teste', async () => {
        const ip = '203.0.113.85';
        configMocks.getConfig.mockReturnValue({ abuseGuardEnabled: false });
        serviceMocks.getPersistentBlockedUntil.mockReturnValue(Date.now() + 120_000);

        const scanner = createEvent(ip, '/wp-login.php');

        expect(await handler(scanner.event)).toBeUndefined();
        expect(scanner.res.statusCode).toBe(200);
        expect(scanner.res.listenerCount('finish')).toBe(0);
        expect(scanner.event.context.abuse).toBeUndefined();
        expect(serviceMocks.getPersistentBlockedUntil).not.toHaveBeenCalled();
        expect(serviceMocks.registerStrike).not.toHaveBeenCalled();
        expect(verifiedCrawlerMocks.isVerifiedCrawler).not.toHaveBeenCalled();
        expect(logMocks.info).not.toHaveBeenCalled();
        expect(logMocks.warn).not.toHaveBeenCalled();
    });
});
