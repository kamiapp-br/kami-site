import { resolve4, resolve6, reverse } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

export type CrawlerFamily = 'google' | 'bing' | 'apple';

interface CrawlerFamilyConfig {
    name: CrawlerFamily;
    uaTokens: string[];
    feedUrls: string[];
    ptrSuffixes: string[];
}

const CRAWLER_FAMILIES: CrawlerFamilyConfig[] = [
    {
        name: 'google',
        uaTokens: ['googlebot', 'googleother', 'google-inspectiontool', 'storebot-google', 'google-extended'],
        feedUrls: [
            'https://developers.google.com/static/crawling/ipranges/common-crawlers.json',
            'https://developers.google.com/static/crawling/ipranges/special-crawlers.json'
        ],
        ptrSuffixes: ['googlebot.com', 'google.com']
    },
    {
        name: 'bing',
        uaTokens: ['bingbot', 'adidxbot'],
        feedUrls: ['https://www.bing.com/toolbox/bingbot.json'],
        ptrSuffixes: ['search.msn.com']
    },
    {
        name: 'apple',
        uaTokens: ['applebot'],
        feedUrls: ['https://search.developer.apple.com/applebot.json'],
        ptrSuffixes: ['applebot.apple.com']
    }
];

const DEFAULT_FEED_TTL_MS = 24 * 60 * 60_000;
const DEFAULT_FEED_STALE_MS = 7 * 24 * 60 * 60_000;
const DEFAULT_FEED_RETRY_MS = 5 * 60_000;
const DEFAULT_POSITIVE_CACHE_MS = 24 * 60 * 60_000;
const DEFAULT_NEGATIVE_CACHE_MS = 10 * 60_000;
const DEFAULT_DNS_TIMEOUT_MS = 300;
const DEFAULT_FETCH_TIMEOUT_MS = 3_000;
const DEFAULT_MAX_CACHE_ENTRIES = 10_000;

export interface VerifiedCrawlerDependencies {
    now?: () => number;
    fetchImpl?: (url: string, init?: RequestInit) => Promise<Response>;
    reverseDns?: (ip: string) => Promise<string[]>;
    forwardDns?: (hostname: string) => Promise<string[]>;
    feedTtlMs?: number;
    feedStaleMs?: number;
    feedRetryMs?: number;
    positiveCacheMs?: number;
    negativeCacheMs?: number;
    dnsTimeoutMs?: number;
    fetchTimeoutMs?: number;
    maxCacheEntries?: number;
}

export interface VerifiedCrawlerService {
    isVerifiedCrawler(
        ipKey: string | null,
        userAgent: string | null | undefined,
        rawIp?: string | null
    ): Promise<boolean>;
}

interface FeedState {
    blockList: BlockList;
    fetchedAt: number;
}

interface CachedVerification {
    verified: boolean;
    expiresAt: number;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
        timer.unref?.();

        promise.then(
            value => {
                clearTimeout(timer);
                resolve(value);
            },
            error => {
                clearTimeout(timer);
                reject(error);
            }
        );
    });
}

function parseFeedPrefixes(payload: unknown): string[] {
    if (!payload || typeof payload !== 'object') {
        return [];
    }

    const prefixes = (payload as { prefixes?: unknown }).prefixes;

    if (!Array.isArray(prefixes)) {
        return [];
    }

    const result: string[] = [];

    for (const entry of prefixes) {
        if (!entry || typeof entry !== 'object') {
            continue;
        }

        const record = entry as Record<string, unknown>;

        for (const key of ['ipv4Prefix', 'ipv6Prefix']) {
            const value = record[key];

            if (typeof value === 'string' && value.trim().length > 0) {
                result.push(value.trim());
            }
        }
    }

    return result;
}

function addCidr(blockList: BlockList, cidr: string): boolean {
    const [address, prefixText] = cidr.split('/');

    if (!address || prefixText === undefined) {
        return false;
    }

    const prefix = Number(prefixText);
    const version = isIP(address);

    if (version === 4 && Number.isInteger(prefix) && prefix >= 8 && prefix <= 32) {
        blockList.addSubnet(address, prefix, 'ipv4');
        return true;
    }

    if (version === 6 && Number.isInteger(prefix) && prefix >= 16 && prefix <= 128) {
        blockList.addSubnet(address, prefix, 'ipv6');
        return true;
    }

    return false;
}

function feedContains(blockList: BlockList, ipKey: string, rawIp?: string | null): boolean {
    if (rawIp && isIP(rawIp) === 6) {
        return blockList.check(rawIp, 'ipv6');
    }

    if (ipKey.includes(':')) {
        const address = ipKey.endsWith('/64') ? ipKey.slice(0, -3) : ipKey;

        if (isIP(address) !== 6) {
            return false;
        }

        return blockList.check(address, 'ipv6');
    }

    if (isIP(ipKey) !== 4) {
        return false;
    }

    return blockList.check(ipKey, 'ipv4');
}

function familyForUserAgent(userAgent: string | null | undefined): CrawlerFamilyConfig | null {
    const value = (userAgent ?? '').toLowerCase();

    if (value.length === 0) {
        return null;
    }

    return CRAWLER_FAMILIES.find(family => family.uaTokens.some(token => value.includes(token))) ?? null;
}

export function createVerifiedCrawlerService(deps: VerifiedCrawlerDependencies = {}): VerifiedCrawlerService {
    const now = deps.now ?? (() => Date.now());
    const fetchImpl = deps.fetchImpl ?? ((url: string, init?: RequestInit) => fetch(url, init));
    const reverseDns = deps.reverseDns ?? ((ip: string) => reverse(ip));
    const forwardDns =
        deps.forwardDns ??
        (async (hostname: string): Promise<string[]> => {
            const results = await Promise.allSettled([resolve4(hostname), resolve6(hostname)]);
            const addresses: string[] = [];

            for (const result of results) {
                if (result.status === 'fulfilled') {
                    addresses.push(...result.value);
                }
            }

            return addresses;
        });
    const feedTtlMs = deps.feedTtlMs ?? DEFAULT_FEED_TTL_MS;
    const feedStaleMs = deps.feedStaleMs ?? DEFAULT_FEED_STALE_MS;
    const feedRetryMs = deps.feedRetryMs ?? DEFAULT_FEED_RETRY_MS;
    const positiveCacheMs = deps.positiveCacheMs ?? DEFAULT_POSITIVE_CACHE_MS;
    const negativeCacheMs = deps.negativeCacheMs ?? DEFAULT_NEGATIVE_CACHE_MS;
    const dnsTimeoutMs = deps.dnsTimeoutMs ?? DEFAULT_DNS_TIMEOUT_MS;
    const fetchTimeoutMs = deps.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
    const maxCacheEntries = deps.maxCacheEntries ?? DEFAULT_MAX_CACHE_ENTRIES;

    const feedStates = new Map<CrawlerFamily, FeedState>();
    const feedInFlight = new Map<CrawlerFamily, Promise<FeedState | null>>();
    const feedLastAttemptAt = new Map<CrawlerFamily, number>();
    const verificationCache = new Map<string, CachedVerification>();
    const verificationInFlight = new Map<string, Promise<boolean>>();

    function pruneCache(instant: number): void {
        for (const [key, entry] of verificationCache) {
            if (entry.expiresAt <= instant) {
                verificationCache.delete(key);
            }
        }
    }

    function readCache(key: string, instant: number): boolean | null {
        const entry = verificationCache.get(key);

        if (!entry) {
            return null;
        }

        if (entry.expiresAt <= instant) {
            verificationCache.delete(key);
            return null;
        }

        return entry.verified;
    }

    function writeCache(key: string, verified: boolean, instant: number): void {
        pruneCache(instant);

        if (!verificationCache.has(key)) {
            while (verificationCache.size >= maxCacheEntries) {
                const oldest = verificationCache.keys().next().value;

                if (oldest === undefined) {
                    break;
                }

                verificationCache.delete(oldest);
            }
        }

        verificationCache.delete(key);
        verificationCache.set(key, {
            verified,
            expiresAt: instant + (verified ? positiveCacheMs : negativeCacheMs)
        });
    }

    async function fetchFamilyFeed(family: CrawlerFamilyConfig): Promise<FeedState | null> {
        const blockList = new BlockList();
        let prefixCount = 0;

        for (const url of family.feedUrls) {
            try {
                const response = await fetchImpl(url, {
                    headers: { accept: 'application/json' },
                    redirect: 'error',
                    signal: AbortSignal.timeout(fetchTimeoutMs)
                });

                if (!response.ok) {
                    continue;
                }

                const text = await response.text();

                if (text.length > 2_000_000) {
                    continue;
                }

                const payload: unknown = JSON.parse(text);

                for (const cidr of parseFeedPrefixes(payload)) {
                    if (prefixCount >= 10_000) {
                        break;
                    }

                    if (addCidr(blockList, cidr)) {
                        prefixCount += 1;
                    }
                }
            } catch {
                // Feed indisponível: segue para o próximo ou para o stale/FCrDNS.
            }
        }

        if (prefixCount === 0) {
            return null;
        }

        return { blockList, fetchedAt: now() };
    }

    async function getFeedState(family: CrawlerFamilyConfig): Promise<FeedState | null> {
        const instant = now();
        const current = feedStates.get(family.name);

        if (current && instant - current.fetchedAt < feedTtlMs) {
            return current;
        }

        let pending = feedInFlight.get(family.name);

        if (!pending) {
            const lastAttempt = feedLastAttemptAt.get(family.name);

            if (lastAttempt !== undefined && instant - lastAttempt < feedRetryMs) {
                return current && instant - current.fetchedAt <= feedStaleMs ? current : null;
            }

            feedLastAttemptAt.set(family.name, instant);
            pending = fetchFamilyFeed(family).then(state => {
                if (state) {
                    feedStates.set(family.name, state);
                }

                return state;
            });
            feedInFlight.set(family.name, pending);
        }

        let fresh: FeedState | null = null;

        try {
            fresh = await pending;
        } catch {
            fresh = null;
        } finally {
            feedInFlight.delete(family.name);
        }

        if (fresh) {
            return fresh;
        }

        if (current && now() - current.fetchedAt <= feedStaleMs) {
            return current;
        }

        return null;
    }

    function forwardMatchesIp(address: string, targetIp: string): boolean {
        const version = isIP(address);
        const targetVersion = isIP(targetIp);

        if (version === 0 || version !== targetVersion) {
            return false;
        }

        if (address.toLowerCase() === targetIp.toLowerCase()) {
            return true;
        }

        const blockList = new BlockList();

        if (version === 4) {
            blockList.addAddress(targetIp, 'ipv4');
            return blockList.check(address, 'ipv4');
        }

        blockList.addAddress(targetIp, 'ipv6');
        return blockList.check(address, 'ipv6');
    }

    async function verifyByReverseDns(
        family: CrawlerFamilyConfig,
        ipKey: string,
        rawIp?: string | null
    ): Promise<boolean> {
        const lookupIp = rawIp && isIP(rawIp) !== 0 ? rawIp : ipKey.endsWith('/64') ? ipKey.slice(0, -3) : ipKey;

        if (isIP(lookupIp) === 0) {
            return false;
        }

        let names: string[];

        try {
            names = await withTimeout(reverseDns(lookupIp), dnsTimeoutMs);
        } catch {
            return false;
        }

        for (const rawName of names) {
            const hostname = rawName.trim().toLowerCase().replace(/\.$/, '');

            if (!family.ptrSuffixes.some(suffix => hostname === suffix || hostname.endsWith(`.${suffix}`))) {
                continue;
            }

            try {
                const addresses = await withTimeout(forwardDns(hostname), dnsTimeoutMs);

                for (const address of addresses) {
                    if (forwardMatchesIp(address, lookupIp)) {
                        return true;
                    }
                }
            } catch {
                // Timeout ou falha de DNS: não verifica.
            }
        }

        return false;
    }

    async function isVerifiedCrawler(
        ipKey: string | null,
        userAgent: string | null | undefined,
        rawIp?: string | null
    ): Promise<boolean> {
        if (!ipKey || ipKey === 'unknown') {
            return false;
        }

        const family = familyForUserAgent(userAgent);

        if (!family) {
            return false;
        }

        const normalizedRawIp = rawIp && isIP(rawIp) !== 0 ? rawIp : null;
        const instant = now();
        const cacheKey = `${family.name}:${normalizedRawIp ?? ipKey}`;
        const cached = readCache(cacheKey, instant);

        if (cached !== null) {
            return cached;
        }

        const pendingVerification = verificationInFlight.get(cacheKey);

        if (pendingVerification) {
            return pendingVerification;
        }

        const verification = (async () => {
            const feed = await getFeedState(family);
            let verified: boolean;

            if (feed) {
                verified = feedContains(feed.blockList, ipKey, normalizedRawIp);
            } else {
                verified = await verifyByReverseDns(family, ipKey, normalizedRawIp);
            }

            writeCache(cacheKey, verified, now());
            return verified;
        })().finally(() => {
            verificationInFlight.delete(cacheKey);
        });

        verificationInFlight.set(cacheKey, verification);
        return verification;
    }

    return { isVerifiedCrawler };
}

export const verifiedCrawlerService = createVerifiedCrawlerService();

export function isVerifiedCrawler(
    ipKey: string | null,
    userAgent: string | null | undefined,
    rawIp?: string | null
): Promise<boolean> {
    return verifiedCrawlerService.isVerifiedCrawler(ipKey, userAgent, rawIp);
}
