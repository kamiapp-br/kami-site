import { describe, expect, it, vi } from 'vitest';
import { createVerifiedCrawlerService } from '../../server/services/verified-crawler.service';
import { getUaClass } from '../../server/utils/request-metadata';

const GOOGLEBOT_UA = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const BINGBOT_UA = 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)';

function jsonResponse(body: unknown): Response {
    return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' }
    });
}

function createClock(start: number) {
    let instant = start;

    return {
        now: () => instant,
        advance: (milliseconds: number) => {
            instant += milliseconds;
        }
    };
}

describe('classificação de user-agent para telemetria', () => {
    it('distingue busca, IA, navegador, CLI e vazio sem expor o UA cru', () => {
        expect(getUaClass(null)).toBe('empty');
        expect(getUaClass('   ')).toBe('empty');
        expect(getUaClass(GOOGLEBOT_UA)).toBe('search');
        expect(getUaClass(BINGBOT_UA)).toBe('search');
        expect(getUaClass('Mozilla/5.0 Applebot/0.1')).toBe('search');
        expect(getUaClass('Mozilla/5.0 Applebot-Extended/0.1')).toBe('ai');
        expect(getUaClass('GPTBot/1.0')).toBe('ai');
        expect(getUaClass('Mozilla/5.0 (Windows NT 10.0) Chrome/130.0')).toBe('browser');
        expect(getUaClass('curl/8.7.1')).toBe('cli');
        expect(getUaClass('QualquerCoisa/1.0')).toBe('other');
    });
});

describe('verificação de crawler legítimo', () => {
    it('aceita só quando UA e CIDR oficial do dono batem', async () => {
        const fetchImpl = vi.fn(async (url: string) => {
            if (url.includes('google')) {
                return jsonResponse({ prefixes: [{ ipv4Prefix: '34.100.0.0/16' }] });
            }

            if (url.includes('apple')) {
                return jsonResponse({ prefixes: [{ ipv4Prefix: '17.166.20.0/24' }] });
            }

            return jsonResponse({ prefixes: [] });
        });
        const reverseDns = vi.fn(async () => []);
        const service = createVerifiedCrawlerService({ fetchImpl, reverseDns });

        expect(await service.isVerifiedCrawler('34.100.1.2', GOOGLEBOT_UA)).toBe(true);
        expect(await service.isVerifiedCrawler('17.166.20.5', GOOGLEBOT_UA)).toBe(false);
        expect(await service.isVerifiedCrawler('34.100.1.2', BINGBOT_UA)).toBe(false);
        expect(await service.isVerifiedCrawler('203.0.113.5', GOOGLEBOT_UA)).toBe(false);
        expect(fetchImpl).toHaveBeenCalled();
        expect(fetchImpl.mock.calls[0]?.[1]).toMatchObject({ redirect: 'error' });
    });

    it('verifica IPv6 pelo prefixo /64 do abuse guard', async () => {
        const fetchImpl = vi.fn(async () => jsonResponse({ prefixes: [{ ipv6Prefix: '2001:4860:4801:10::/64' }] }));
        const service = createVerifiedCrawlerService({ fetchImpl });

        expect(await service.isVerifiedCrawler('2001:4860:4801:10::/64', GOOGLEBOT_UA)).toBe(true);
        expect(await service.isVerifiedCrawler('2001:4860:4801:11::/64', GOOGLEBOT_UA)).toBe(false);
    });

    it('usa o IPv6 completo no FCrDNS e cacheia por IP completo, não pelo /64', async () => {
        const fetchImpl = vi.fn(async () => {
            throw new Error('offline');
        });
        const reverseDns = vi.fn(async (ip: string) => [`crawl-${ip}.googlebot.com`]);
        const forwardDns = vi.fn(async (hostname: string) => [
            hostname.replace(/^crawl-/, '').replace(/\.googlebot\.com$/, '')
        ]);
        const service = createVerifiedCrawlerService({ fetchImpl, reverseDns, forwardDns });

        expect(await service.isVerifiedCrawler('2001:4860:4801:10::/64', GOOGLEBOT_UA, '2001:4860:4801:10::1')).toBe(
            true
        );
        expect(reverseDns).toHaveBeenCalledWith('2001:4860:4801:10::1');

        expect(await service.isVerifiedCrawler('2001:4860:4801:10::/64', GOOGLEBOT_UA, '2001:4860:4801:10::2')).toBe(
            true
        );
        expect(reverseDns).toHaveBeenCalledWith('2001:4860:4801:10::2');
        expect(reverseDns).toHaveBeenCalledTimes(2);
    });

    it('rejeita prefixos absurdamente amplos no feed', async () => {
        const fetchImpl = vi.fn(async () =>
            jsonResponse({ prefixes: [{ ipv4Prefix: '0.0.0.0/0' }, { ipv6Prefix: '::/0' }] })
        );
        const reverseDns = vi.fn(async () => []);
        const service = createVerifiedCrawlerService({ fetchImpl, reverseDns });

        expect(await service.isVerifiedCrawler('34.100.1.2', GOOGLEBOT_UA)).toBe(false);
        expect(reverseDns).toHaveBeenCalledWith('34.100.1.2');
    });

    it('não isenta UA forjado quando o IP não está no feed oficial', async () => {
        const fetchImpl = vi.fn(async () => jsonResponse({ prefixes: [{ ipv4Prefix: '34.100.0.0/16' }] }));
        const reverseDns = vi.fn(async () => ['crawl.fake.example']);
        const service = createVerifiedCrawlerService({ fetchImpl, reverseDns });

        expect(await service.isVerifiedCrawler('203.0.113.6', GOOGLEBOT_UA)).toBe(false);
        expect(reverseDns).not.toHaveBeenCalled();
    });

    it('usa FCrDNS fail-closed quando o feed oficial está indisponível', async () => {
        const fetchImpl = vi.fn(async () => {
            throw new Error('offline');
        });
        const reverseDns = vi.fn(async () => ['crawl-1-2-3-4.googlebot.com']);
        const forwardDns = vi.fn(async () => ['34.100.1.2']);
        const service = createVerifiedCrawlerService({ fetchImpl, reverseDns, forwardDns });

        expect(await service.isVerifiedCrawler('34.100.1.2', GOOGLEBOT_UA)).toBe(true);
        expect(reverseDns).toHaveBeenCalledWith('34.100.1.2');
        expect(forwardDns).toHaveBeenCalledWith('crawl-1-2-3-4.googlebot.com');
    });

    it('não isenta quando feed falha e o FCrDNS não confirma ida e volta', async () => {
        const fetchImpl = vi.fn(async () => {
            throw new Error('offline');
        });
        const reverseDns = vi.fn(async () => ['crawl-1-2-3-4.googlebot.com']);
        const forwardDns = vi.fn(async () => ['203.0.113.99']);
        const service = createVerifiedCrawlerService({ fetchImpl, reverseDns, forwardDns });

        expect(await service.isVerifiedCrawler('34.100.1.2', GOOGLEBOT_UA)).toBe(false);
    });

    it('deduplica verificações concorrentes do mesmo IP', async () => {
        let release!: () => void;
        const gate = new Promise<void>(resolve => {
            release = resolve;
        });
        const fetchImpl = vi.fn(async () => {
            throw new Error('offline');
        });
        const reverseDns = vi.fn(async () => {
            await gate;
            return [];
        });
        const service = createVerifiedCrawlerService({ fetchImpl, reverseDns });

        const first = service.isVerifiedCrawler('34.100.1.2', GOOGLEBOT_UA);
        const second = service.isVerifiedCrawler('34.100.1.2', GOOGLEBOT_UA);

        release();

        expect(await Promise.all([first, second])).toEqual([false, false]);
        expect(reverseDns).toHaveBeenCalledTimes(1);
    });

    it('não chama DNS para UA que não é de crawler conhecido', async () => {
        const fetchImpl = vi.fn(async () => jsonResponse({ prefixes: [] }));
        const reverseDns = vi.fn(async () => ['x.googlebot.com']);
        const service = createVerifiedCrawlerService({ fetchImpl, reverseDns });

        expect(await service.isVerifiedCrawler('34.100.1.2', 'Mozilla/5.0 Chrome/130.0')).toBe(false);
        expect(fetchImpl).not.toHaveBeenCalled();
        expect(reverseDns).not.toHaveBeenCalled();
    });

    it('reutiliza o feed no TTL, mantém stale até 7 dias, respeita retry de 5min e cai para FCrDNS depois', async () => {
        const start = Date.parse('2026-12-18T12:00:00.000Z');
        const clock = createClock(start);
        let feedOffline = false;
        const fetchImpl = vi.fn(async (url: string) => {
            void url;

            if (feedOffline) {
                throw new Error('offline');
            }

            return jsonResponse({ prefixes: [{ ipv4Prefix: '34.100.0.0/16' }] });
        });
        const reverseDns = vi.fn(async () => ['crawl-1-2-3-4.googlebot.com']);
        const forwardDns = vi.fn(async () => ['34.100.1.2']);
        const service = createVerifiedCrawlerService({
            now: clock.now,
            fetchImpl,
            reverseDns,
            forwardDns
        });

        expect(await service.isVerifiedCrawler('34.100.1.2', GOOGLEBOT_UA)).toBe(true);
        expect(fetchImpl).toHaveBeenCalledTimes(2);

        expect(await service.isVerifiedCrawler('34.100.1.3', GOOGLEBOT_UA)).toBe(true);
        expect(fetchImpl).toHaveBeenCalledTimes(2);

        feedOffline = true;
        clock.advance(24 * 60 * 60_000 + 1);

        expect(await service.isVerifiedCrawler('34.100.1.4', GOOGLEBOT_UA)).toBe(true);
        expect(fetchImpl).toHaveBeenCalledTimes(4);
        expect(reverseDns).not.toHaveBeenCalled();

        clock.advance(5 * 60_000 - 1);

        expect(await service.isVerifiedCrawler('34.100.1.5', GOOGLEBOT_UA)).toBe(true);
        expect(fetchImpl).toHaveBeenCalledTimes(4);

        clock.advance(2);

        expect(await service.isVerifiedCrawler('34.100.1.6', GOOGLEBOT_UA)).toBe(true);
        expect(fetchImpl).toHaveBeenCalledTimes(6);
        expect(reverseDns).not.toHaveBeenCalled();

        clock.advance(7 * 24 * 60 * 60_000);

        expect(await service.isVerifiedCrawler('34.100.1.2', GOOGLEBOT_UA)).toBe(true);
        expect(fetchImpl).toHaveBeenCalledTimes(8);
        expect(reverseDns).toHaveBeenCalledWith('34.100.1.2');
        expect(forwardDns).toHaveBeenCalledWith('crawl-1-2-3-4.googlebot.com');
    });

    it('não isenta quando feed, DNS reverso e direto falham ou estouram o tempo', async () => {
        const fetchImpl = vi.fn(async () => {
            throw new Error('offline');
        });
        const timeoutService = createVerifiedCrawlerService({
            fetchImpl,
            reverseDns: vi.fn(() => new Promise<string[]>(() => undefined)),
            forwardDns: vi.fn(async () => []),
            dnsTimeoutMs: 5
        });

        expect(await timeoutService.isVerifiedCrawler('34.100.1.2', GOOGLEBOT_UA)).toBe(false);

        const forwardFailure = createVerifiedCrawlerService({
            fetchImpl,
            reverseDns: vi.fn(async () => ['crawl-1-2-3-4.googlebot.com']),
            forwardDns: vi.fn(async () => {
                throw new Error('dns fora');
            })
        });

        expect(await forwardFailure.isVerifiedCrawler('34.100.1.2', GOOGLEBOT_UA)).toBe(false);

        const noDnsService = createVerifiedCrawlerService({
            fetchImpl,
            reverseDns: vi.fn(async () => []),
            forwardDns: vi.fn(async () => [])
        });

        expect(await noDnsService.isVerifiedCrawler('34.100.1.2', GOOGLEBOT_UA)).toBe(false);
        expect(await noDnsService.isVerifiedCrawler(null, GOOGLEBOT_UA)).toBe(false);
        expect(await noDnsService.isVerifiedCrawler('', GOOGLEBOT_UA)).toBe(false);
    });

    it('mantém cache positivo por 24h e negativo por 10min sem repetir a consulta', async () => {
        const start = Date.parse('2026-12-18T12:00:00.000Z');
        const positiveClock = createClock(start);
        const offlineFetch = vi.fn(async () => {
            throw new Error('offline');
        });
        const positiveDns = vi.fn(async () => ['crawl-1-2-3-4.googlebot.com']);
        const positive = createVerifiedCrawlerService({
            now: positiveClock.now,
            fetchImpl: offlineFetch,
            reverseDns: positiveDns,
            forwardDns: vi.fn(async () => ['34.100.1.2'])
        });

        expect(await positive.isVerifiedCrawler('34.100.1.2', GOOGLEBOT_UA)).toBe(true);
        expect(positiveDns).toHaveBeenCalledTimes(1);

        positiveClock.advance(24 * 60 * 60_000 - 1);
        expect(await positive.isVerifiedCrawler('34.100.1.2', GOOGLEBOT_UA)).toBe(true);
        expect(positiveDns).toHaveBeenCalledTimes(1);

        positiveClock.advance(2);
        expect(await positive.isVerifiedCrawler('34.100.1.2', GOOGLEBOT_UA)).toBe(true);
        expect(positiveDns).toHaveBeenCalledTimes(2);

        const negativeClock = createClock(start);
        const negativeDns = vi.fn(async () => []);
        const negative = createVerifiedCrawlerService({
            now: negativeClock.now,
            fetchImpl: offlineFetch,
            reverseDns: negativeDns,
            forwardDns: vi.fn(async () => [])
        });

        expect(await negative.isVerifiedCrawler('34.100.1.9', GOOGLEBOT_UA)).toBe(false);
        expect(negativeDns).toHaveBeenCalledTimes(1);

        negativeClock.advance(10 * 60_000 - 1);
        expect(await negative.isVerifiedCrawler('34.100.1.9', GOOGLEBOT_UA)).toBe(false);
        expect(negativeDns).toHaveBeenCalledTimes(1);

        negativeClock.advance(2);
        expect(await negative.isVerifiedCrawler('34.100.1.9', GOOGLEBOT_UA)).toBe(false);
        expect(negativeDns).toHaveBeenCalledTimes(2);
    });
});
