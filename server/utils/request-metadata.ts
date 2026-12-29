import { isIP } from 'node:net';
import type { H3Event } from 'h3';

/**
 * A aplicação roda atrás do Nginx e da Cloudflare. O Nginx deve sobrescrever
 * os cabeçalhos de IP; sem isso, um cliente poderia forjar o valor.
 */
export function getClientIp(event: H3Event): string {
    const candidates = [
        getRequestHeader(event, 'cf-connecting-ip'),
        getRequestHeader(event, 'x-real-ip'),
        getRequestIP(event, { xForwardedFor: true })
    ];

    for (const candidate of candidates) {
        const value = candidate?.split(',')[0]?.trim();

        if (value && isIP(value) !== 0) {
            return value;
        }
    }

    return 'unknown';
}

export function getUserAgent(event: H3Event): string | null {
    const value = getRequestHeader(event, 'user-agent');

    if (!value) {
        return null;
    }

    const normalized = value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 512);
    return normalized.length > 0 ? normalized : null;
}

export type UserAgentClass = 'search' | 'ai' | 'browser' | 'cli' | 'empty' | 'other';

const aiUserAgentTokens = [
    'gptbot',
    'oai-searchbot',
    'chatgpt-user',
    'claudebot',
    'claude-searchbot',
    'claude-user',
    'perplexitybot',
    'google-extended',
    'applebot-extended',
    'ccbot',
    'bytespider'
];

const searchUserAgentTokens = [
    'googlebot',
    'googleother',
    'google-inspectiontool',
    'storebot-google',
    'bingbot',
    'adidxbot',
    'applebot',
    'duckduckbot',
    'baiduspider',
    'yandexbot',
    'slurp'
];

const cliUserAgentTokens = [
    'curl/',
    'wget/',
    'httpie/',
    'python-requests',
    'python-httpx',
    'aiohttp',
    'node-fetch',
    'undici',
    'axios/',
    'go-http-client',
    'powershell',
    'postmanruntime',
    'insomnia'
];

/**
 * Classificação limitada de User-Agent para telemetria. Nunca é usada como
 * isenção nem como prova de identidade de bot: User-Agent é forjável.
 */
export function getUaClass(userAgent: string | null | undefined): UserAgentClass {
    const value = (userAgent ?? '').trim().toLowerCase();

    if (value.length === 0) {
        return 'empty';
    }

    if (aiUserAgentTokens.some(token => value.includes(token))) {
        return 'ai';
    }

    if (searchUserAgentTokens.some(token => value.includes(token))) {
        return 'search';
    }

    if (cliUserAgentTokens.some(token => value.includes(token))) {
        return 'cli';
    }

    if (
        value.includes('mozilla/') ||
        value.includes('chrome/') ||
        value.includes('safari/') ||
        value.includes('firefox/') ||
        value.includes('edg/')
    ) {
        return 'browser';
    }

    return 'other';
}
