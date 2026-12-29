import { isIP } from 'node:net';
import {
    ABUSE_GENERIC_LIMIT,
    ABUSE_GENERIC_WINDOW_MS,
    ABUSE_LIMITER_MAX_ENTRIES,
    ABUSE_NOT_FOUND_DISTINCT_LIMIT,
    ABUSE_NOT_FOUND_LIMIT,
    ABUSE_NOT_FOUND_WINDOW_MS,
    ABUSE_SCANNER_LIMIT,
    ABUSE_SCANNER_WINDOW_MS,
    ABUSE_TEMP_BLOCK_MS
} from './abuse-limits';
import { createRateLimiter, hashRateLimitKey, type RateLimiter } from './rate-limit';

export type AbuseBlockReason = 'scanner' | 'not_found';
export type AbuseDecisionAction = 'allow' | 'scanner' | 'blocked' | 'rate_limited';

export interface AbuseGuardLimits {
    genericLimit: number;
    genericWindowMs: number;
    scannerLimit: number;
    scannerWindowMs: number;
    notFoundLimit: number;
    notFoundWindowMs: number;
    notFoundDistinctLimit: number;
    tempBlockMs: number;
    maxEntries: number;
}

export interface AbuseDecision {
    action: AbuseDecisionAction;
    retryAfterSeconds?: number;
    suppressLog?: boolean;
    reason?: AbuseBlockReason | 'temp_block';
    blockedUntil?: number;
    newlyBlocked?: boolean;
}

export interface AbuseNotFoundResult {
    blocked: boolean;
    reason?: AbuseBlockReason;
    blockedUntil?: number;
}

export interface AbuseGuardOptions {
    now?: () => number;
    limits?: Partial<AbuseGuardLimits>;
}

export interface AbuseGuard {
    check(path: string | null, ipKey: string | null, method?: string | null): AbuseDecision;
    checkGenericOnly(ipKey: string | null, path: string | null): AbuseDecision;
    recordNotFound(ipKey: string | null, path: string): AbuseNotFoundResult;
    startBlock(ipKey: string, reason: AbuseBlockReason): boolean;
}

const defaultLimits: AbuseGuardLimits = {
    genericLimit: ABUSE_GENERIC_LIMIT,
    genericWindowMs: ABUSE_GENERIC_WINDOW_MS,
    scannerLimit: ABUSE_SCANNER_LIMIT,
    scannerWindowMs: ABUSE_SCANNER_WINDOW_MS,
    notFoundLimit: ABUSE_NOT_FOUND_LIMIT,
    notFoundWindowMs: ABUSE_NOT_FOUND_WINDOW_MS,
    notFoundDistinctLimit: ABUSE_NOT_FOUND_DISTINCT_LIMIT,
    tempBlockMs: ABUSE_TEMP_BLOCK_MS,
    maxEntries: ABUSE_LIMITER_MAX_ENTRIES
};

function parseIpv6(value: string): number[] | null {
    const halves = value.split('::');

    if (halves.length > 2) {
        return null;
    }

    const parseSide = (side: string): number[] | null => {
        if (side === '') {
            return [];
        }

        const parts = side.split(':');
        const groups: number[] = [];

        for (let index = 0; index < parts.length; index += 1) {
            const part = parts[index] ?? '';

            if (part.includes('.')) {
                if (index !== parts.length - 1 || isIP(part) !== 4) {
                    return null;
                }

                const octets = part.split('.').map(Number);
                groups.push(((octets[0] ?? 0) << 8) | (octets[1] ?? 0), ((octets[2] ?? 0) << 8) | (octets[3] ?? 0));
            } else {
                if (!/^[0-9a-f]{1,4}$/.test(part)) {
                    return null;
                }

                groups.push(Number.parseInt(part, 16));
            }
        }

        return groups;
    };

    if (halves.length === 1) {
        const groups = parseSide(halves[0] ?? '');
        return groups && groups.length === 8 ? groups : null;
    }

    const left = parseSide(halves[0] ?? '');
    const right = parseSide(halves[1] ?? '');

    if (!left || !right) {
        return null;
    }

    const missing = 8 - left.length - right.length;

    if (missing < 1) {
        return null;
    }

    return [...left, ...Array<number>(missing).fill(0), ...right];
}

function formatIpv6Prefix(groups: number[]): string {
    const all = [...groups.slice(0, 4), 0, 0, 0, 0];
    let bestStart = -1;
    let bestLength = 0;
    let currentStart = -1;
    let currentLength = 0;

    for (let index = 0; index < all.length; index += 1) {
        if (all[index] === 0) {
            if (currentStart === -1) {
                currentStart = index;
                currentLength = 1;
            } else {
                currentLength += 1;
            }

            if (currentLength > bestLength) {
                bestLength = currentLength;
                bestStart = currentStart;
            }
        } else {
            currentStart = -1;
            currentLength = 0;
        }
    }

    if (bestLength < 2) {
        return `${all.map(group => group.toString(16)).join(':')}/64`;
    }

    const left = all
        .slice(0, bestStart)
        .map(group => group.toString(16))
        .join(':');
    const right = all
        .slice(bestStart + bestLength)
        .map(group => group.toString(16))
        .join(':');

    return `${left}::${right}/64`;
}

/**
 * Converte o IP bruto em uma chave canônica de limite: IPv4 fica igual,
 * IPv4-mapped vira o IPv4 exato, unspecified vira null, loopback vira
 * 127.0.0.1 e demais IPv6 viram o prefixo /64 (sem porta nem zona). Entradas
 * vazias ou inválidas devolvem null e não entram em nenhum limitador.
 */
export function getAbuseIpKey(ip: string): string | null {
    let value = ip.trim().toLowerCase();

    if (!value || value === 'unknown') {
        return null;
    }

    if (value.startsWith('[')) {
        const end = value.indexOf(']');

        if (end === -1) {
            return null;
        }

        value = value.slice(1, end);
    } else if (value.split(':').length === 2 && /:\d+$/.test(value)) {
        value = value.slice(0, value.lastIndexOf(':'));
    }

    const zoneAt = value.indexOf('%');

    if (zoneAt !== -1) {
        value = value.slice(0, zoneAt);
    }

    const version = isIP(value);

    if (version === 4) {
        return value;
    }

    if (version !== 6) {
        return null;
    }

    const groups = parseIpv6(value);

    if (!groups) {
        return null;
    }

    const isMapped =
        groups[0] === 0 &&
        groups[1] === 0 &&
        groups[2] === 0 &&
        groups[3] === 0 &&
        groups[4] === 0 &&
        groups[5] === 0xffff;

    if (isMapped) {
        const high = groups[6] ?? 0;
        const low = groups[7] ?? 0;
        return `${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`;
    }

    if (groups.every(group => group === 0)) {
        return null;
    }

    if (groups.slice(0, 7).every(group => group === 0) && groups[7] === 1) {
        return '127.0.0.1';
    }

    return formatIpv6Prefix(groups);
}

/**
 * Remove query string, decodifica (até três vezes para pegar `%252e` e
 * `%25252e`), tira controles, unifica separadores, colapsa barras e
 * normaliza para minúsculas.
 */
export function normalizeAbusePath(rawPath: string): string {
    let value = (rawPath.split('?')[0] ?? '').split('#')[0] ?? '';

    for (let pass = 0; pass < 3; pass += 1) {
        if (!value.includes('%')) {
            break;
        }

        try {
            value = decodeURIComponent(value);
        } catch {
            break;
        }
    }

    value = value
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .replace(/\\/g, '/')
        .replace(/\/{2,}/g, '/')
        .toLowerCase();

    return value.length > 0 ? value : '/';
}

const excludedScannerPatterns = [
    /^\/\d+\/ficha\/[^/]+\/?$/,
    /^\/ficha\/\d+\/[^/]+\/?$/,
    /^\/fichas\/\d+\/?$/,
    /^\/tutoriais\/[^/]+\/?$/,
    /^\/api\/ficha\/\d+\/[^/]+(?:\/acesso)?\/?$/,
    /^\/api\/fichas\/por-nome\/[^/]+\/?$/,
    /^\/macro\/\d+\/[^/]+\/?$/,
    /^\/api\/macro\/\d+\/[^/]+(?:\/acesso)?\/?$/,
    /^\/\.well-known(?:\/|$)/,
    /^\/configuracoes(?:\/|$)/
];

const exactScannerPaths = new Set([
    '/api/env',
    '/api/config',
    '/api/settings',
    '/api/graphql',
    '/api/env.js',
    '/api/openapi.json',
    '/api/swagger.json',
    '/api/appsettings.json',
    '/api/auth/appsettings.json',
    '/api/auth/env.js',
    '/env.js',
    '/env.json',
    '/appsettings.json',
    '/openapi.json',
    '/swagger.json',
    '/settings.json',
    '/secrets.json',
    '/auth.json',
    '/config/secrets.yml',
    '/application.yml',
    '/application.properties',
    '/web.config',
    '/license.txt',
    '/docker-compose.yml',
    '/docker-compose.prod.yml',
    '/.vite/manifest.json',
    '/asset-manifest.json',
    '/mix-manifest.json',
    '/build-manifest.json',
    '/webpack-manifest.json',
    '/ngsw.json',
    '/sw.js',
    '/.netrc',
    '/.pypirc',
    '/.dev.vars',
    '/admin/controller/extension/extension',
    '/sites/default/files',
    '/files',
    '/images',
    '/uploads',
    '/media/system/js/core.js'
]);

// Endpoints reais que só existem como POST/DELETE. GET/HEAD neles é sondagem
// e segue para o 404 comum (não para a assinatura dura de scanner).
const methodProbePaths = new Set([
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
]);

function stripTrailingSlash(path: string): string {
    return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

function canonicalAbusePath(path: string): string {
    return stripTrailingSlash(normalizeAbusePath(path));
}

const traversalProbePattern = /(?:^|\/)\.\.(?:\/|$)/;

const scannerPatterns = [
    /\.(php\d?|phtml|phar|asp|aspx|jsp|jspx|cgi|sql|bak|old|swp|zip|rar|7z|tar|gz|tgz|ds_store)(?:$|[/.;])/,
    /(?:^|\/)\.(env|git|svn|hg|aws|ssh|docker|kube|vscode|ds_store)(?:$|[./])/,
    /(?:^|\/)wp-/,
    /wlwmanifest/,
    /xmlrpc/,
    /(?:^|\/)(phpinfo|phpmyadmin|pma|actuator|cgi-bin|server-status|owa|autodiscover|phpunit|eval-stdin)(?:$|[./-])/,
    /config\.(js|json|ya?ml|xml|ini|bak|old|txt)/,
    /(?:^|\/)backup(?:$|[./_-])/,
    /(?:^|\/)credentials(?:$|[./_-])/,
    /(?:^|\/)vendor\//
];

const rawEncodingProbePattern = /%2e|%252e|%2f|%00/i;
const ignoredAbuseDirectoryPrefixes = ['/_nuxt/', '/fonts/', '/marca/', '/socket.io/'];
const ignoredAbuseExactPaths = [
    '/favicon.ico',
    '/robots.txt',
    '/sitemap.xml',
    '/sitemaps.xml',
    '/sitemap_index.xml',
    '/.well-known/traffic-advice',
    '/socket.io',
    '/api/health',
    '/api/ready'
];
const crawlerMissingExactPaths = [
    '/llms.txt',
    '/ads.txt',
    '/ai.txt',
    '/manifest.json',
    '/site.webmanifest',
    '/manifest.webmanifest'
];
const staticAssetExtensionPattern = /\.(png|jpg|jpeg|webp|gif|svg|ico|css|js|woff|woff2|ttf)$/;

/**
 * Classifica assinaturas de scanner. Traversal é verificado antes das rotas
 * dinâmicas legítimas para que `..` não escape por uma exclusão. Rotas
 * dinâmicas (ficha, tutoriais, macros, `.well-known` e `/configuracoes`) são
 * excluídas para não confundir nomes com pontos. Recebe o caminho cru, sem
 * query string.
 */
export function isScannerPath(rawPath: string): boolean {
    const normalized = normalizeAbusePath(rawPath);

    if (traversalProbePattern.test(normalized)) {
        return true;
    }

    if (excludedScannerPatterns.some(pattern => pattern.test(normalized))) {
        return false;
    }

    if (exactScannerPaths.has(stripTrailingSlash(normalized))) {
        return true;
    }

    if (scannerPatterns.some(pattern => pattern.test(normalized))) {
        return true;
    }

    return rawEncodingProbePattern.test(rawPath.split('?')[0] ?? '');
}

/**
 * GET/HEAD em endpoints que só existem para mutação (POST/DELETE) é sondagem.
 * Nunca inclui rotas com GET legítimo como `/api/auth/session`, `/api/conta`
 * e `/api/conta/discord`.
 */
export function isScannerMethodProbe(method: string | null | undefined, rawPath: string): boolean {
    const normalizedMethod = (method ?? '').trim().toUpperCase();

    if (normalizedMethod !== 'GET' && normalizedMethod !== 'HEAD') {
        return false;
    }

    return methodProbePaths.has(canonicalAbusePath(rawPath));
}

/**
 * Caminhos estáticos, de infraestrutura e probes: não entram no limitador
 * genérico nem no contador de 404. Diretórios usam barra final; caminhos
 * exatos não aceitam sufixo (exceto `__nuxt`, que pode ter subrotas).
 */
export function isIgnoredAbusePath(path: string): boolean {
    const normalized = normalizeAbusePath(path);

    if (normalized === '/__nuxt' || normalized.startsWith('/__nuxt/')) {
        return true;
    }

    if (ignoredAbuseExactPaths.includes(normalized)) {
        return true;
    }

    return ignoredAbuseDirectoryPrefixes.some(prefix => normalized.startsWith(prefix));
}

/**
 * 404 conhecidos de crawler/browser (metadata e assets estáticos): continuam
 * sujeitos ao limitador genérico e ao scanner, mas não geram rajada de 404.
 */
function isCrawlerMissingPath(path: string): boolean {
    const normalized = normalizeAbusePath(path);

    if (normalized.startsWith('/.well-known/')) {
        return true;
    }

    if (crawlerMissingExactPaths.includes(normalized)) {
        return true;
    }

    if (normalized.startsWith('/apple-touch-icon') || normalized.startsWith('/favicon')) {
        return true;
    }

    return staticAssetExtensionPattern.test(normalized);
}

function validIpKey(ipKey: string | null): ipKey is string {
    return typeof ipKey === 'string' && ipKey.length > 0 && ipKey !== 'unknown';
}

/**
 * Estado em memória por processo: blocklists temporárias e limitadores de
 * scanner, 404 e requisições genéricas. A fábrica permite relógio e limites
 * falsos nos testes unitários.
 */
export function createAbuseGuard(options: AbuseGuardOptions = {}): AbuseGuard {
    const limits: AbuseGuardLimits = { ...defaultLimits, ...options.limits };
    const now = options.now ?? (() => Date.now());
    const tempBlocks = new Map<string, number>();
    const scannerLimiter: RateLimiter = createRateLimiter({
        limit: limits.scannerLimit,
        windowMs: limits.scannerWindowMs,
        maxEntries: limits.maxEntries,
        now
    });
    const genericLimiter: RateLimiter = createRateLimiter({
        limit: limits.genericLimit,
        windowMs: limits.genericWindowMs,
        maxEntries: limits.maxEntries,
        now
    });
    const notFoundLimiter: RateLimiter = createRateLimiter({
        limit: limits.notFoundLimit,
        windowMs: limits.notFoundWindowMs,
        maxEntries: limits.maxEntries,
        now
    });
    const notFoundPaths = new Map<string, Map<string, number>>();

    function trackNotFoundPath(ipKey: string, path: string, instant: number): number {
        const cutoff = instant - limits.notFoundWindowMs;
        let paths = notFoundPaths.get(ipKey);

        if (!paths) {
            if (notFoundPaths.size >= limits.maxEntries) {
                const oldest = notFoundPaths.keys().next().value;

                if (oldest !== undefined) {
                    notFoundPaths.delete(oldest);
                }
            }

            paths = new Map<string, number>();
            notFoundPaths.set(ipKey, paths);
        }

        for (const [key, seenAt] of paths) {
            if (seenAt <= cutoff) {
                paths.delete(key);
            }
        }

        const normalized = hashRateLimitKey(canonicalAbusePath(path));

        if (!paths.has(normalized) && paths.size >= limits.notFoundDistinctLimit) {
            let oldestKey: string | undefined;
            let oldestAt = Number.POSITIVE_INFINITY;

            for (const [key, seenAt] of paths) {
                if (seenAt < oldestAt) {
                    oldestAt = seenAt;
                    oldestKey = key;
                }
            }

            if (oldestKey !== undefined) {
                paths.delete(oldestKey);
            }
        }

        paths.set(normalized, instant);
        return paths.size;
    }

    let nextTempBlockCleanupAt = 0;

    function cleanupTempBlocks(instant: number): void {
        if (instant < nextTempBlockCleanupAt) {
            return;
        }

        nextTempBlockCleanupAt = instant + 1_000;

        for (const [ipKey, blockedUntil] of tempBlocks) {
            if (blockedUntil <= instant) {
                tempBlocks.delete(ipKey);
            }
        }
    }

    function startBlock(ipKey: string, _reason: AbuseBlockReason): boolean {
        const instant = now();
        cleanupTempBlocks(instant);

        const current = tempBlocks.get(ipKey);

        if (current !== undefined && current > instant) {
            return false;
        }

        while (tempBlocks.size >= limits.maxEntries) {
            const oldest = tempBlocks.keys().next().value;

            if (oldest === undefined) {
                break;
            }

            tempBlocks.delete(oldest);
        }

        tempBlocks.delete(ipKey);
        tempBlocks.set(ipKey, instant + limits.tempBlockMs);
        return true;
    }

    function check(path: string | null, ipKey: string | null, method?: string | null): AbuseDecision {
        if (!validIpKey(ipKey)) {
            return { action: 'allow', suppressLog: false };
        }

        const instant = now();
        cleanupTempBlocks(instant);

        const blockedUntil = tempBlocks.get(ipKey);

        if (blockedUntil !== undefined && blockedUntil > instant) {
            return {
                action: 'blocked',
                retryAfterSeconds: Math.max(1, Math.ceil((blockedUntil - instant) / 1000)),
                suppressLog: true,
                reason: 'temp_block',
                blockedUntil,
                newlyBlocked: false
            };
        }

        const candidatePath = path ?? '/';

        if (isIgnoredAbusePath(candidatePath)) {
            return { action: 'allow', suppressLog: false };
        }

        if (isScannerMethodProbe(method, candidatePath)) {
            return consumeGeneric(ipKey);
        }

        if (isScannerPath(candidatePath)) {
            const scannerResult = scannerLimiter.consume(`ip:${ipKey}`);

            if (!scannerResult.allowed) {
                const started = startBlock(ipKey, 'scanner');
                const activeUntil = tempBlocks.get(ipKey) ?? instant + limits.tempBlockMs;

                return {
                    action: 'blocked',
                    retryAfterSeconds: Math.max(1, Math.ceil((activeUntil - instant) / 1000)),
                    suppressLog: true,
                    reason: 'scanner',
                    blockedUntil: activeUntil,
                    newlyBlocked: started
                };
            }

            return { action: 'scanner', suppressLog: true };
        }

        return consumeGeneric(ipKey);
    }

    function consumeGeneric(ipKey: string): AbuseDecision {
        const genericResult = genericLimiter.consume(`ip:${ipKey}`);

        if (!genericResult.allowed) {
            return {
                action: 'rate_limited',
                retryAfterSeconds: genericResult.retryAfterSeconds,
                suppressLog: true
            };
        }

        return { action: 'allow', suppressLog: false };
    }

    function checkGenericOnly(ipKey: string | null, path: string | null): AbuseDecision {
        if (!validIpKey(ipKey) || isIgnoredAbusePath(path ?? '/')) {
            return { action: 'allow', suppressLog: false };
        }

        return consumeGeneric(ipKey);
    }

    function recordNotFound(ipKey: string | null, path: string): AbuseNotFoundResult {
        if (!validIpKey(ipKey) || isIgnoredAbusePath(path)) {
            return { blocked: false };
        }

        // Nível 1 (scanner) já é limitado em check() pelo scannerLimiter; aqui
        // só entram 404 fora da assinatura (nível 2, moderado).
        if (isScannerPath(path) || isCrawlerMissingPath(path)) {
            return { blocked: false };
        }

        const instant = now();
        const current = tempBlocks.get(ipKey);
        const alreadyBlocked = current !== undefined && current > instant;

        if (alreadyBlocked) {
            return { blocked: false };
        }

        const notFoundResult = notFoundLimiter.consume(`ip:${ipKey}`);
        const distinctPaths = trackNotFoundPath(ipKey, path, instant);

        if (notFoundResult.allowed) {
            return { blocked: false };
        }

        if (distinctPaths < limits.notFoundDistinctLimit) {
            return { blocked: false };
        }

        const reason: AbuseBlockReason = 'not_found';
        const started = startBlock(ipKey, reason);

        if (!started) {
            return { blocked: false };
        }

        notFoundPaths.delete(ipKey);
        const blockedUntil = tempBlocks.get(ipKey);

        if (blockedUntil === undefined) {
            return { blocked: false };
        }

        return { blocked: true, reason, blockedUntil };
    }

    return { check, checkGenericOnly, recordNotFound, startBlock };
}

/** Instância compartilhada pela aplicação (uma por processo). */
export const abuseGuard = createAbuseGuard();
