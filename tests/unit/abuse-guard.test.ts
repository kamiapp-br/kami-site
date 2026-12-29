import { describe, expect, it } from 'vitest';
import {
    ABUSE_GENERIC_LIMIT,
    ABUSE_GENERIC_WINDOW_MS,
    ABUSE_NOT_FOUND_DISTINCT_LIMIT,
    ABUSE_NOT_FOUND_LIMIT,
    ABUSE_NOT_FOUND_WINDOW_MS,
    ABUSE_SCANNER_LIMIT,
    ABUSE_SCANNER_WINDOW_MS,
    ABUSE_TEMP_BLOCK_MS
} from '../../server/utils/abuse-limits';
import {
    createAbuseGuard,
    getAbuseIpKey,
    isIgnoredAbusePath,
    isScannerMethodProbe,
    isScannerPath,
    normalizeAbusePath
} from '../../server/utils/abuse-guard';

function distinctNotFoundPaths(count: number, prefix = '/nao-existe'): string[] {
    return Array.from({ length: count }, (_, index) => `${prefix}/${index}`);
}

function createClock(initial = 1_000_000) {
    let instant = initial;

    return {
        now: () => instant,
        advance: (milliseconds: number) => {
            instant += milliseconds;
        }
    };
}

describe('chave canônica de IP do abuse guard', () => {
    it('normaliza IPv4, IPv6 em /64 e rejeita entradas inválidas', () => {
        expect(getAbuseIpKey('')).toBeNull();
        expect(getAbuseIpKey('   ')).toBeNull();
        expect(getAbuseIpKey('unknown')).toBeNull();
        expect(getAbuseIpKey('UNKNOWN')).toBeNull();
        expect(getAbuseIpKey('999.1.1.1')).toBeNull();
        expect(getAbuseIpKey('203.0.113.7:nao-porta')).toBeNull();
        expect(getAbuseIpKey('[2001:db8::1')).toBeNull();
        expect(getAbuseIpKey('203.0.113.7')).toBe('203.0.113.7');
        expect(getAbuseIpKey(' 203.0.113.7 ')).toBe('203.0.113.7');
        expect(getAbuseIpKey('203.0.113.7:8080')).toBe('203.0.113.7');
        expect(getAbuseIpKey('2A06:98C0:3600:0:0:0:0:103')).toBe('2a06:98c0:3600::/64');
        expect(getAbuseIpKey('2001:0DB8:0001:0002:0000:0000:0000:0003')).toBe('2001:db8:1:2::/64');
        expect(getAbuseIpKey('2a06:98c0:3600::103')).toBe('2a06:98c0:3600::/64');
        expect(getAbuseIpKey('[2001:db8:1:2::3]:443')).toBe('2001:db8:1:2::/64');
        expect(getAbuseIpKey('[2001:db8:1:2::3]')).toBe('2001:db8:1:2::/64');
        expect(getAbuseIpKey('fe80::1%eth0')).toBe('fe80::/64');
        expect(getAbuseIpKey('::ffff:203.0.113.7')).toBe('203.0.113.7');
        expect(getAbuseIpKey('::ffff:cb00:7107')).toBe('203.0.113.7');
        expect(getAbuseIpKey('::ffff:203.0.113.7')).toBe(getAbuseIpKey('203.0.113.7'));
        expect(getAbuseIpKey('::')).toBeNull();
        expect(getAbuseIpKey('::1')).toBe('127.0.0.1');
        expect(getAbuseIpKey('2001:db8:1:2::1')).toBe(getAbuseIpKey('2001:db8:1:2:ffff::99'));
    });
});

describe('normalização e classificação de caminhos do abuse guard', () => {
    it('normaliza query, codificação dupla, barras, controles e maiúsculas', () => {
        expect(normalizeAbusePath('/FOO//BAR.PHP?x=1')).toBe('/foo/bar.php');
        expect(normalizeAbusePath('/%252e%252e/etc/passwd')).toBe('/../etc/passwd');
        expect(normalizeAbusePath('/%25252e%25252e/.env')).toBe('/../.env');
        expect(normalizeAbusePath('/a\\b//c')).toBe('/a/b/c');
        expect(normalizeAbusePath('/a%00b')).toBe('/ab');
        expect(normalizeAbusePath('/a?x=.php')).toBe('/a');
        expect(normalizeAbusePath('')).toBe('/');
        expect(() => normalizeAbusePath('/%')).not.toThrow();
        expect(normalizeAbusePath('/%')).toBe('/%');
        expect(() => normalizeAbusePath('/%E0%A4%A')).not.toThrow();
        expect(normalizeAbusePath('/%zz')).toBe('/%zz');
    });

    it('classifica assinaturas de scanner sem confundir rotas legítimas', () => {
        for (const path of [
            '/wp-login.php',
            '/index.php',
            '/.env',
            '/.git/HEAD',
            '/.DS_Store',
            '/assets/.DS_Store',
            '/actuator/env',
            '/owa/',
            '/credentials.json',
            '/backup.tar.gz',
            '/config.json',
            '/backup.zip',
            '/vendor/autoload.php',
            '/api/.env',
            '/api/wp-login.php',
            '/.well-known/../.env',
            '/configuracoes/../.env',
            '/%25252e%25252e/.env',
            '/index.php.',
            '/index.php;',
            '/%252e%252e/etc/passwd',
            '/a/%2e%2e/b',
            '/%2fetc/passwd',
            '/foo%00bar',
            '//WP-ADMIN//SETUP.PHP',
            '/wp-admin/setup.php',
            '/\\wp-admin\\setup.php',
            '/xmlrpc.php',
            '/phpinfo',
            '/api/env',
            '/api/config',
            '/env.js',
            '/appsettings.json',
            '/openapi.json',
            '/swagger.json',
            '/docker-compose.yml',
            '/.vite/manifest.json',
            '/asset-manifest.json',
            '/env.json',
            '/settings.json',
            '/.netrc',
            '/.pypirc',
            '/.dev.vars'
        ]) {
            expect(isScannerPath(path), path).toBe(true);
        }

        for (const path of [
            '/configuracoes',
            '/configuracoes/senha',
            '/.well-known/security.txt',
            '/.well-known/openid-configuration',
            '/.well-known/acme-challenge/abc',
            '/_payload.json',
            '/tutoriais/nao-existe',
            '/api/auth/login',
            '/api/auth/session',
            '/api/conta',
            '/api/conta/discord',
            '/123/ficha/backup.php',
            '/ficha/45/meu.backup',
            '/tutoriais/foo.php',
            '/fichas/10',
            '/api/ficha/10/backup',
            '/api/ficha/10/backup/acesso',
            '/api/ficha/10/meu.php',
            '/api/fichas/por-nome/backup',
            '/macro/10/backup',
            '/macro/10/foo.php',
            '/fichas?x=.php',
            '/?x=.php',
            '/robots.txt',
            '/sitemap.xml',
            '/llms.txt',
            '/ads.txt',
            '/manifest.json',
            '/favicon.ico',
            '/favicon-32x32.png',
            '/apple-touch-icon-120x120.png',
            '/fonts/inter.woff2',
            '/_nuxt/app.js',
            '/marca/favicon.png',
            '//marca/favicon.png',
            '/images/banner.png',
            '/ficha/45/nome.php?x=1'
        ]) {
            expect(isScannerPath(path), path).toBe(false);
        }
    });

    it('ignora estáticos, infraestrutura e probes', () => {
        for (const path of [
            '/_nuxt/entry.js',
            '/_nuxt/x.js',
            '/__nuxt',
            '/__nuxt/foo',
            '/fonts/x.woff2',
            '/marca/logo.png',
            '/marca/x.png',
            '//marca/favicon.png',
            '/favicon.ico',
            '/robots.txt',
            '/sitemap.xml',
            '/sitemaps.xml',
            '/sitemap_index.xml',
            '/.well-known/traffic-advice',
            '/socket.io',
            '/socket.io/?EIO=4',
            '/api/health',
            '/api/ready'
        ]) {
            expect(isIgnoredAbusePath(path), path).toBe(true);
        }

        for (const path of [
            '/configuracoes',
            '/api/healthxyz',
            '/api/health/qualquer',
            '/socket.io-xyz',
            '/robots.txt-extra'
        ]) {
            expect(isIgnoredAbusePath(path), path).toBe(false);
        }
    });
});

describe('limiares dos três níveis do abuse guard', () => {
    it('mantém scanner 10/10min, 404 comum 30/5min com 20 caminhos distintos e genérico 180/min', () => {
        expect(ABUSE_SCANNER_LIMIT).toBe(10);
        expect(ABUSE_SCANNER_WINDOW_MS).toBe(10 * 60_000);
        expect(ABUSE_NOT_FOUND_LIMIT).toBe(30);
        expect(ABUSE_NOT_FOUND_WINDOW_MS).toBe(5 * 60_000);
        expect(ABUSE_NOT_FOUND_DISTINCT_LIMIT).toBe(20);
        expect(ABUSE_GENERIC_LIMIT).toBe(180);
        expect(ABUSE_GENERIC_WINDOW_MS).toBe(60_000);
    });

    it('classifica GET/HEAD em endpoints POST-only como sondagem, sem pegar rotas GET legítimas', () => {
        for (const path of [
            '/api/auth/login',
            '/api/auth/logout',
            '/api/auth/register',
            '/api/auth/forgot-password',
            '/api/auth/reset-password',
            '/api/auth/reset-password/validate',
            '/api/suporte/reportar',
            '/api/conta/senha',
            '/api/conta/excluir',
            '/api/conta/dados',
            '/api/conta/discord/codigo',
            '/api/conta/discord/confirmar'
        ]) {
            expect(isScannerMethodProbe('GET', path), path).toBe(true);
            expect(isScannerMethodProbe('HEAD', path), path).toBe(true);
            expect(isScannerMethodProbe('POST', path), path).toBe(false);
        }

        for (const path of ['/api/auth/session', '/api/conta', '/api/conta/discord']) {
            expect(isScannerMethodProbe('GET', path), path).toBe(false);
            expect(isScannerMethodProbe('HEAD', path), path).toBe(false);
        }

        expect(isScannerMethodProbe('GET', '/fichas')).toBe(false);
        expect(isScannerMethodProbe(null, '/api/auth/login')).toBe(false);
    });
});

describe('decisões do abuse guard em memória', () => {
    it('responde scanner, bloqueia após o limite e mantém um único novo bloqueio', () => {
        const clock = createClock();
        const guard = createAbuseGuard({ now: clock.now });
        const ip = '203.0.113.10';

        for (let index = 0; index < ABUSE_SCANNER_LIMIT; index += 1) {
            const decision = guard.check('/wp-login.php', ip);

            expect(decision.action).toBe('scanner');
            expect(decision.suppressLog).toBe(true);
        }

        const blocked = guard.check('/wp-login.php', ip);

        expect(blocked.action).toBe('blocked');
        expect(blocked.newlyBlocked).toBe(true);
        expect(blocked.reason).toBe('scanner');
        expect(blocked.retryAfterSeconds).toBe(ABUSE_TEMP_BLOCK_MS / 1000);
        expect(blocked.blockedUntil).toBe(clock.now() + ABUSE_TEMP_BLOCK_MS);

        const repeated = guard.check('/wp-login.php', ip);

        expect(repeated.action).toBe('blocked');
        expect(repeated.newlyBlocked).toBe(false);
        expect(repeated.reason).toBe('temp_block');

        clock.advance(ABUSE_TEMP_BLOCK_MS - 1);

        expect(guard.check('/wp-login.php', ip)).toMatchObject({
            action: 'blocked',
            newlyBlocked: false,
            reason: 'temp_block',
            retryAfterSeconds: 1
        });

        clock.advance(1);

        expect(guard.check('/wp-login.php', ip).action).toBe('scanner');
    });

    it('bloqueia rajada de 404 com caminhos distintos e não conta IP desconhecido, caminho ignorado nem outro IP', () => {
        const clock = createClock();
        const guard = createAbuseGuard({ now: clock.now });
        const ip = '203.0.113.11';
        const otherIp = '203.0.113.19';

        for (const path of distinctNotFoundPaths(ABUSE_NOT_FOUND_LIMIT)) {
            expect(guard.recordNotFound(ip, path).blocked, path).toBe(false);
        }

        const blocked = guard.recordNotFound(ip, '/nao-existe/extra');

        expect(blocked.blocked).toBe(true);
        expect(blocked.reason).toBe('not_found');
        expect(blocked.blockedUntil).toBe(clock.now() + ABUSE_TEMP_BLOCK_MS);
        expect(guard.check('/fichas', ip).action).toBe('blocked');
        expect(guard.check('/fichas', otherIp).action).toBe('allow');
        expect(guard.recordNotFound(otherIp, '/nao-existe')).toEqual({ blocked: false });

        const otherGuard = createAbuseGuard({ now: clock.now });

        for (let index = 0; index < ABUSE_NOT_FOUND_LIMIT + 5; index += 1) {
            expect(otherGuard.recordNotFound('unknown', '/x').blocked).toBe(false);
            expect(otherGuard.recordNotFound(null, '/x').blocked).toBe(false);
            expect(otherGuard.recordNotFound('203.0.113.12', '/robots.txt').blocked).toBe(false);
        }

        expect(otherGuard.check('/fichas', '203.0.113.12').action).toBe('allow');

        for (let index = 0; index < ABUSE_NOT_FOUND_LIMIT + 5; index += 1) {
            expect(otherGuard.check('/wp-login.php', null).action).toBe('allow');
        }
    });

    it('não cria novo bloqueio durante bloqueio ativo e aceita caminho nulo ou vazio', () => {
        const clock = createClock();
        const guard = createAbuseGuard({ now: clock.now });
        const ip = '203.0.113.20';

        expect(guard.check(null, ip)).toEqual({ action: 'allow', suppressLog: false });
        expect(guard.check('', ip)).toEqual({ action: 'allow', suppressLog: false });

        for (const path of distinctNotFoundPaths(ABUSE_NOT_FOUND_LIMIT)) {
            expect(guard.recordNotFound(ip, path).blocked, path).toBe(false);
        }

        const blocked = guard.recordNotFound(ip, '/nao-existe/extra');
        const blockedUntil = blocked.blockedUntil;

        expect(blocked.blocked).toBe(true);
        expect(blockedUntil).toBe(clock.now() + ABUSE_TEMP_BLOCK_MS);
        expect(guard.recordNotFound(ip, '/outro')).toEqual({ blocked: false });
        expect(guard.check('/fichas', ip)).toMatchObject({
            action: 'blocked',
            reason: 'temp_block',
            blockedUntil
        });
    });

    it('não conta 404 de crawler ou estático na rajada comum, mas mantém o genérico e o bloqueio comum', () => {
        const clock = createClock();
        const guard = createAbuseGuard({ now: clock.now });
        const crawlerIp = '203.0.113.40';

        for (const path of [
            '/.well-known/security.txt',
            '/llms.txt',
            '/ads.txt',
            '/manifest.json',
            '/apple-touch-icon.png',
            '/favicon-32x32.png',
            '/images/x.png'
        ]) {
            for (let index = 0; index < 40; index += 1) {
                expect(guard.recordNotFound(crawlerIp, path).blocked, path).toBe(false);
            }
        }

        expect(guard.check('/fichas', crawlerIp).action).toBe('allow');

        const genericIp = '203.0.113.41';

        for (let index = 0; index < ABUSE_GENERIC_LIMIT; index += 1) {
            expect(guard.check('/llms.txt', genericIp).action).toBe('allow');
        }

        expect(guard.check('/llms.txt', genericIp).action).toBe('rate_limited');

        const commonIp = '203.0.113.42';
        const commonPaths = distinctNotFoundPaths(ABUSE_NOT_FOUND_DISTINCT_LIMIT);

        for (let index = 0; index < ABUSE_NOT_FOUND_LIMIT; index += 1) {
            const path = commonPaths[index % commonPaths.length] ?? '/nao-existe';
            expect(guard.recordNotFound(commonIp, path).blocked).toBe(false);
        }

        expect(guard.recordNotFound(commonIp, '/nao-existe/distinto')).toMatchObject({
            blocked: true,
            reason: 'not_found',
            blockedUntil: clock.now() + ABUSE_TEMP_BLOCK_MS
        });
    });

    it('exige total 30 e 20 caminhos distintos, separando scanner, 404 comum e genérico', () => {
        const clock = createClock();
        const guard = createAbuseGuard({ now: clock.now });
        const ip = '203.0.113.43';
        const repeatedIp = '203.0.113.44';

        for (let index = 0; index < ABUSE_NOT_FOUND_LIMIT + 5; index += 1) {
            expect(guard.recordNotFound(repeatedIp, '/nao-existe').blocked).toBe(false);
        }

        for (const path of distinctNotFoundPaths(ABUSE_NOT_FOUND_DISTINCT_LIMIT)) {
            expect(guard.recordNotFound(ip, path).blocked, path).toBe(false);
        }

        for (let index = 0; index < 50; index += 1) {
            expect(guard.recordNotFound(ip, '/wp-login.php')).toEqual({ blocked: false });
        }

        for (let index = ABUSE_NOT_FOUND_DISTINCT_LIMIT; index < ABUSE_NOT_FOUND_LIMIT; index += 1) {
            expect(guard.recordNotFound(ip, `/nao-existe/${index}`).blocked).toBe(false);
        }

        expect(guard.check('/wp-login.php', ip).action).toBe('scanner');
        expect(guard.recordNotFound(ip, '/nao-existe/31')).toMatchObject({
            blocked: true,
            reason: 'not_found'
        });
    });

    it('não bloqueia 30+ 404 com só 19 caminhos distintos e bloqueia ao somar o 20º distinto', () => {
        const clock = createClock();
        const guard = createAbuseGuard({ now: clock.now });
        const ip = '203.0.113.45';
        const paths = distinctNotFoundPaths(ABUSE_NOT_FOUND_DISTINCT_LIMIT - 1);

        for (let index = 0; index < ABUSE_NOT_FOUND_LIMIT; index += 1) {
            const path = paths[index % paths.length] ?? '/nao-existe';

            expect(guard.recordNotFound(ip, path).blocked, path).toBe(false);
        }

        expect(guard.recordNotFound(ip, '/nao-existe/0')).toEqual({ blocked: false });
        expect(guard.recordNotFound(ip, '/nao-existe/0')).toEqual({ blocked: false });

        const blocked = guard.recordNotFound(ip, '/nao-existe/distinto');

        expect(blocked).toMatchObject({
            blocked: true,
            reason: 'not_found',
            blockedUntil: clock.now() + ABUSE_TEMP_BLOCK_MS
        });
    });

    it('não trata .well-known/openid-configuration como scanner nem conta rajada de 404', () => {
        const clock = createClock();
        const guard = createAbuseGuard({ now: clock.now });
        const ip = '203.0.113.46';
        const path = '/.well-known/openid-configuration';

        expect(isScannerPath(path)).toBe(false);

        for (let index = 0; index < ABUSE_NOT_FOUND_LIMIT + 10; index += 1) {
            expect(guard.recordNotFound(ip, path).blocked, path).toBe(false);
        }

        for (let index = 0; index < 50; index += 1) {
            expect(guard.check(path, ip).action).toBe('allow');
        }
    });

    it('não trata _payload.json como scanner duro nem consome o limitador de scanner', () => {
        const clock = createClock();
        const guard = createAbuseGuard({ now: clock.now });
        const ip = '203.0.113.47';
        const path = '/_payload.json';

        expect(isScannerPath(path)).toBe(false);

        for (let index = 0; index < ABUSE_NOT_FOUND_LIMIT + 5; index += 1) {
            expect(guard.check(path, ip)).toEqual({ action: 'allow', suppressLog: false });
        }

        for (let index = 0; index < ABUSE_SCANNER_LIMIT; index += 1) {
            expect(guard.check('/wp-login.php', ip).action, `scanner ${index}`).toBe('scanner');
        }

        expect(guard.check('/wp-login.php', ip)).toMatchObject({
            action: 'blocked',
            newlyBlocked: true,
            reason: 'scanner'
        });
    });

    it('trata GET/HEAD em endpoint POST-only como genérico sem consumir o scanner nem bloquear', () => {
        const clock = createClock();
        const guard = createAbuseGuard({ now: clock.now });
        const ip = '203.0.113.48';

        for (let index = 0; index < 40; index += 1) {
            expect(guard.check('/api/auth/login', ip, 'GET')).toEqual({ action: 'allow', suppressLog: false });
            expect(guard.check('/api/conta/senha/?x=1', ip, 'HEAD')).toEqual({
                action: 'allow',
                suppressLog: false
            });
        }

        expect(guard.check('/api/auth/session', ip, 'GET')).toEqual({ action: 'allow', suppressLog: false });
        expect(guard.check('/api/conta', ip, 'GET')).toEqual({ action: 'allow', suppressLog: false });
        expect(guard.check('/api/auth/login', ip, 'POST')).toEqual({ action: 'allow', suppressLog: false });

        for (let index = 0; index < ABUSE_SCANNER_LIMIT; index += 1) {
            expect(guard.check('/wp-login.php', ip).action, `scanner ${index}`).toBe('scanner');
        }

        expect(guard.check('/wp-login.php', ip)).toMatchObject({
            action: 'blocked',
            newlyBlocked: true,
            reason: 'scanner'
        });
    });

    it('reseta o limite de scanner na janela e respeita o teto de entradas temporárias', () => {
        const clock = createClock();
        const guard = createAbuseGuard({
            now: clock.now,
            limits: { scannerLimit: 2, scannerWindowMs: 1_000, maxEntries: 2 }
        });
        const ip = '203.0.113.21';

        expect(guard.check('/wp-login.php', ip).action).toBe('scanner');
        expect(guard.check('/wp-login.php', ip).action).toBe('scanner');

        clock.advance(1_000);

        expect(guard.check('/wp-login.php', ip).action).toBe('scanner');
        expect(guard.check('/wp-login.php', ip).action).toBe('scanner');

        const blocked = guard.check('/wp-login.php', ip);

        expect(blocked).toMatchObject({ action: 'blocked', newlyBlocked: true, reason: 'scanner' });

        const evicting = createAbuseGuard({ now: clock.now, limits: { maxEntries: 2 } });

        expect(evicting.startBlock('203.0.113.30', 'scanner')).toBe(true);
        expect(evicting.startBlock('203.0.113.31', 'scanner')).toBe(true);
        expect(evicting.startBlock('203.0.113.32', 'scanner')).toBe(true);
        expect(evicting.startBlock('203.0.113.32', 'scanner')).toBe(false);
        expect(evicting.check('/fichas', '203.0.113.30').action).toBe('allow');
        expect(evicting.check('/fichas', '203.0.113.31').action).toBe('blocked');
        expect(evicting.check('/fichas', '203.0.113.32').action).toBe('blocked');
    });

    it('compartilha o limitador entre IPs diferentes do mesmo /64 IPv6', () => {
        const clock = createClock();
        const guard = createAbuseGuard({ now: clock.now });
        const firstKey = getAbuseIpKey('2001:db8:1:2::1');
        const secondKey = getAbuseIpKey('2001:db8:1:2:abcd::99');

        expect(firstKey).toBe('2001:db8:1:2::/64');
        expect(secondKey).toBe(firstKey);

        for (let index = 0; index < ABUSE_SCANNER_LIMIT; index += 1) {
            expect(guard.check('/wp-login.php', firstKey).action).toBe('scanner');
        }

        expect(guard.check('/wp-login.php', secondKey)).toMatchObject({
            action: 'blocked',
            newlyBlocked: true,
            reason: 'scanner'
        });
        expect(guard.check('/fichas', firstKey).action).toBe('blocked');
    });

    it('limita requisições genéricas sem iniciar bloqueio temporário', () => {
        const clock = createClock();
        const guard = createAbuseGuard({ now: clock.now });
        const ip = '203.0.113.13';

        for (let index = 0; index < ABUSE_GENERIC_LIMIT; index += 1) {
            expect(guard.check('/fichas', ip).action).toBe('allow');
        }

        const limited = guard.check('/fichas', ip);

        expect(limited.action).toBe('rate_limited');
        expect(limited.suppressLog).toBe(true);
        expect(limited.retryAfterSeconds).toBeGreaterThan(0);
        expect(limited.newlyBlocked).toBeUndefined();
        expect(guard.check('/wp-login.php', ip).action).toBe('scanner');
    });
});

describe('checkGenericOnly do abuse guard', () => {
    it('consome só o genérico, com 180 permitidos e 181º rate_limited', () => {
        const clock = createClock();
        const guard = createAbuseGuard({ now: clock.now });
        const ip = '203.0.113.90';

        for (let index = 0; index < ABUSE_GENERIC_LIMIT; index += 1) {
            expect(guard.checkGenericOnly(ip, '/fichas')).toEqual({ action: 'allow', suppressLog: false });
        }

        const limited = guard.checkGenericOnly(ip, '/fichas');

        expect(limited.action).toBe('rate_limited');
        expect(limited.suppressLog).toBe(true);
        expect(limited.retryAfterSeconds).toBe(60);
        expect(limited.newlyBlocked).toBeUndefined();

        clock.advance(ABUSE_GENERIC_WINDOW_MS);

        expect(guard.checkGenericOnly(ip, '/fichas')).toEqual({ action: 'allow', suppressLog: false });
    });

    it('não consome o genérico em paths ignorados', () => {
        const clock = createClock();
        const guard = createAbuseGuard({ now: clock.now });

        for (const [index, path] of ['/api/health', '/marca/x.png'].entries()) {
            const ip = `203.0.113.${91 + index}`;

            for (let call = 0; call < ABUSE_GENERIC_LIMIT + 20; call += 1) {
                expect(guard.checkGenericOnly(ip, path).action, path).toBe('allow');
            }

            expect(guard.checkGenericOnly(ip, '/fichas').action).toBe('allow');
        }
    });

    it('não consome os limitadores de scanner nem de 404 e aceita IP inválido', () => {
        const clock = createClock();
        const guard = createAbuseGuard({ now: clock.now });
        const ip = '203.0.113.93';

        for (let index = 0; index < 50; index += 1) {
            expect(guard.checkGenericOnly(ip, '/wp-login.php').action).toBe('allow');
        }

        expect(guard.check('/wp-login.php', ip).action).toBe('scanner');

        for (let index = 0; index < 50; index += 1) {
            expect(guard.checkGenericOnly(ip, '/nao-existe').action).toBe('allow');
        }

        for (const path of distinctNotFoundPaths(ABUSE_NOT_FOUND_LIMIT)) {
            expect(guard.recordNotFound(ip, path).blocked, path).toBe(false);
        }

        expect(guard.recordNotFound(ip, '/nao-existe/extra')).toMatchObject({
            blocked: true,
            reason: 'not_found'
        });
        expect(guard.checkGenericOnly(null, '/fichas')).toEqual({ action: 'allow', suppressLog: false });
        expect(guard.checkGenericOnly('', '/fichas')).toEqual({ action: 'allow', suppressLog: false });
        expect(guard.checkGenericOnly('unknown', '/wp-login.php')).toEqual({ action: 'allow', suppressLog: false });
    });

    it('compartilha o mesmo bucket genérico com check', () => {
        const clock = createClock();
        const guard = createAbuseGuard({ now: clock.now });
        const ip = '203.0.113.94';

        for (let index = 0; index < 100; index += 1) {
            expect(guard.check('/fichas', ip).action).toBe('allow');
        }

        for (let index = 0; index < 80; index += 1) {
            expect(guard.checkGenericOnly(ip, '/fichas').action).toBe('allow');
        }

        expect(guard.checkGenericOnly(ip, '/fichas')).toMatchObject({
            action: 'rate_limited',
            suppressLog: true
        });
    });
});
