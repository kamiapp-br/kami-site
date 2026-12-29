import type { QueryResultRow } from 'pg';
import SQL from 'sql-template-strings';
import type { AbuseBlocklistChange } from '~~/shared/types/realtime';
import { logger } from '../logs';
import {
    ABUSE_CLEANUP_INACTIVE_DAYS,
    ABUSE_PERSISTENT_BLOCK_CACHE_MAX,
    ABUSE_PERSISTENT_BLOCK_DURATIONS_MS,
    ABUSE_PERSISTENT_BLOCK_REFRESH_MS,
    ABUSE_PERSISTENT_STRIKE_LIMIT,
    ABUSE_PERSISTENT_STRIKE_WINDOW_MS
} from '../utils/abuse-limits';
import { query, withTransaction, type Query } from '../utils/database';
import { hashRateLimitKey } from '../utils/rate-limit';
import { RATE_LIMIT_CLEANUP_BATCH_SIZE } from './rate-limit.service';
import { emitAbuseBlocklistChanged } from './realtime.service';

export const ABUSE_BLOCK_KEY_PREFIX = 'abuse:ip:';
const IP_HASH_PATTERN = /^[0-9a-f]{64}$/;
const CLEANUP_MAX_BATCHES = 100;
const GLOBAL_CACHE_KEY = '__kamiAbuseBlockCache';
const MAX_ABUSE_PERSISTENT_BLOCK_MS = Math.max(...ABUSE_PERSISTENT_BLOCK_DURATIONS_MS);

export interface AbuseBlockClient {
    query(text: string, values?: unknown[]): Promise<{ rows: QueryResultRow[] }>;
}

export type AbuseBlockTransaction = <T>(callback: (client: AbuseBlockClient) => Promise<T>) => Promise<T>;
export type AbuseBlockRunner = (statement: Query) => Promise<QueryResultRow[]>;

export interface AbuseStrikeMeta {
    reason?: 'scanner' | 'not_found';
}

export interface AbuseBlockStrikeResult {
    blocked: boolean;
    level: number;
    blockedUntil: string | null;
    counter: number;
}

export interface AbuseBlockServiceDependencies {
    now?: () => number;
    runTransaction?: AbuseBlockTransaction;
    query?: AbuseBlockRunner;
    cache?: Map<string, number>;
    maxCacheEntries?: number;
    emit?: (change: AbuseBlocklistChange) => boolean;
    info?: (message: string, context?: unknown) => void;
    warn?: (message: string, context?: unknown) => void;
}

export interface AbuseBlockService {
    getPersistentBlockedUntil(ip: string | null): number | null;
    registerStrike(ip: string, meta?: AbuseStrikeMeta): Promise<AbuseBlockStrikeResult>;
    applyPersistentBlockChange(payload: unknown): void;
    refreshPersistentBlocks(): Promise<void>;
    startPersistentBlockSync(): void;
    stopPersistentBlockSync(): void;
    cleanupInactiveBlocks(batchSize?: number): Promise<number>;
    clearPersistentBlockCache(): void;
}

type GlobalWithAbuseBlockCache = typeof globalThis & {
    [GLOBAL_CACHE_KEY]?: Map<string, number>;
};

function getGlobalCache(): Map<string, number> {
    const scope = globalThis as GlobalWithAbuseBlockCache;
    return (scope[GLOBAL_CACHE_KEY] ??= new Map());
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseMetadata(value: unknown): Record<string, unknown> {
    if (typeof value === 'string') {
        try {
            const parsed: unknown = JSON.parse(value);
            return isRecord(parsed) ? parsed : {};
        } catch {
            return {};
        }
    }

    return isRecord(value) ? value : {};
}

function parseLevel(metadata: Record<string, unknown>): number {
    const level = Number(metadata.level);
    return Number.isInteger(level) && level >= 0 ? level : 0;
}

function toMsOrNull(value: unknown): number | null {
    if (value === null || value === undefined) {
        return null;
    }

    const date = value instanceof Date ? value : new Date(String(value));
    const instant = date.getTime();
    return Number.isFinite(instant) ? instant : null;
}

function toIsoOrNull(value: unknown): string | null {
    const instant = toMsOrNull(value);
    return instant === null ? null : new Date(instant).toISOString();
}

function defaultRunTransaction(): AbuseBlockTransaction {
    return callback =>
        withTransaction(client =>
            callback({
                query: async (text, values) => {
                    const result = await client.query(text, values);
                    return { rows: result.rows as QueryResultRow[] };
                }
            })
        );
}

export function createAbuseBlockService(deps: AbuseBlockServiceDependencies = {}): AbuseBlockService {
    const cache = deps.cache ?? getGlobalCache();
    const maxCacheEntries = deps.maxCacheEntries ?? ABUSE_PERSISTENT_BLOCK_CACHE_MAX;
    const now = deps.now ?? (() => Date.now());
    const runTransaction = deps.runTransaction ?? defaultRunTransaction();
    const runner: AbuseBlockRunner = deps.query ?? (statement => query<QueryResultRow>(statement));
    const emit = deps.emit ?? emitAbuseBlocklistChanged;
    const info = deps.info ?? ((message: string, context?: unknown) => logger.info(message, context));
    const warn = deps.warn ?? ((message: string, context?: unknown) => logger.warn(message, context));
    const pendingChanges = new Map<string, number | null>();
    let syncTimer: ReturnType<typeof setInterval> | null = null;

    function pruneCache(instant: number): void {
        for (const [hash, until] of cache) {
            if (until <= instant) {
                cache.delete(hash);
            }
        }
    }

    function setCachedBlock(hash: string, until: number, instant: number): void {
        pruneCache(instant);

        if (!cache.has(hash)) {
            while (cache.size >= maxCacheEntries) {
                const oldest = cache.keys().next().value;

                if (oldest === undefined) {
                    break;
                }

                cache.delete(oldest);
            }
        }

        cache.delete(hash);
        cache.set(hash, until);
    }

    function getPersistentBlockedUntil(ip: string | null): number | null {
        if (!ip || ip === 'unknown') {
            return null;
        }

        const hash = hashRateLimitKey(ip);
        const until = cache.get(hash);

        if (until === undefined) {
            return null;
        }

        if (until <= now()) {
            cache.delete(hash);
            return null;
        }

        return until;
    }

    function applyPersistentBlockChange(payload: unknown): void {
        if (!isRecord(payload)) {
            warn('Evento inválido de blocklist de abuso', { event: 'abuse.blocklist.invalid_change' });
            return;
        }

        const rawHash = payload.ipHash;
        const blockedUntil = payload.blockedUntil;

        if (typeof rawHash !== 'string') {
            warn('Evento inválido de blocklist de abuso', { event: 'abuse.blocklist.invalid_change' });
            return;
        }

        const hash = rawHash.toLowerCase();

        if (!IP_HASH_PATTERN.test(hash)) {
            warn('Evento inválido de blocklist de abuso', { event: 'abuse.blocklist.invalid_change' });
            return;
        }

        const instant = now();

        if (blockedUntil === null) {
            cache.delete(hash);
            pendingChanges.set(hash, null);
            return;
        }

        if (typeof blockedUntil !== 'string') {
            warn('Evento inválido de blocklist de abuso', { event: 'abuse.blocklist.invalid_change' });
            return;
        }

        const until = Date.parse(blockedUntil);

        if (!Number.isFinite(until)) {
            warn('Evento inválido de blocklist de abuso', { event: 'abuse.blocklist.invalid_change' });
            return;
        }

        if (until > instant + MAX_ABUSE_PERSISTENT_BLOCK_MS) {
            warn('Evento inválido de blocklist de abuso', { event: 'abuse.blocklist.invalid_change' });
            return;
        }

        if (until <= instant) {
            cache.delete(hash);
            pendingChanges.set(hash, null);
            return;
        }

        setCachedBlock(hash, until, instant);
        pendingChanges.set(hash, until);
    }

    async function refreshPersistentBlocks(): Promise<void> {
        const instant = now();
        pruneCache(instant);

        try {
            const rows = await runner(SQL`
                SELECT id, blocked_until
                FROM rate_limits
                WHERE id LIKE 'abuse:ip:%'
                  AND blocked_until > NOW()
            `);
            const refreshedAt = now();
            const next = new Map<string, number>();

            for (const row of rows) {
                const id = typeof row.id === 'string' ? row.id : '';

                if (!id.startsWith(ABUSE_BLOCK_KEY_PREFIX)) {
                    continue;
                }

                const hash = id.slice(ABUSE_BLOCK_KEY_PREFIX.length).toLowerCase();

                if (!IP_HASH_PATTERN.test(hash)) {
                    continue;
                }

                const until = toMsOrNull(row.blocked_until);

                if (until === null || until <= refreshedAt) {
                    continue;
                }

                next.set(hash, until);
            }

            // Reconcilia com o snapshot do banco, reaplicando mudanças locais
            // recebidas durante a consulta antes de trocar o cache.
            for (const [hash, until] of pendingChanges) {
                if (until === null || until <= refreshedAt) {
                    next.delete(hash);
                } else {
                    next.set(hash, until);
                }
            }

            if (next.size > maxCacheEntries) {
                const limited = [...next.entries()].sort((a, b) => b[1] - a[1]).slice(0, maxCacheEntries);
                next.clear();

                for (const [hash, until] of limited) {
                    next.set(hash, until);
                }
            }

            cache.clear();

            for (const [hash, until] of next) {
                cache.set(hash, until);
            }

            pendingChanges.clear();
        } catch (error) {
            warn('Falha ao atualizar bloqueios persistentes de abuso', {
                event: 'abuse.blocklist.refresh_failed',
                error
            });
        }
    }

    async function registerStrike(ip: string, meta?: AbuseStrikeMeta): Promise<AbuseBlockStrikeResult> {
        const ipHash = hashRateLimitKey(ip);
        const id = `${ABUSE_BLOCK_KEY_PREFIX}${ipHash}`;
        const instant = now();
        const nowIso = new Date(instant).toISOString();
        const initialMetadataJson = JSON.stringify({ level: 0 });

        const result = await runTransaction(async client => {
            const insert = SQL`
                INSERT INTO rate_limits (id, counter, window_started_at, metadata, updated_at)
                VALUES (${id}, 0, ${nowIso}::timestamptz, ${initialMetadataJson}::jsonb, NOW())
                ON CONFLICT (id) DO NOTHING
            `;
            await client.query(insert.text, insert.values);

            const select = SQL`
                SELECT counter, window_started_at, metadata, blocked_until
                FROM rate_limits
                WHERE id = ${id}
                FOR UPDATE
            `;
            const selectResult = await client.query(select.text, select.values);
            const row = selectResult.rows[0];

            if (!row) {
                throw new Error('Linha de bloqueio persistente não encontrada');
            }

            const metadata = parseMetadata(row.metadata);
            const currentLevel = Math.min(parseLevel(metadata), ABUSE_PERSISTENT_BLOCK_DURATIONS_MS.length);
            const rawCounter = Number(row.counter);
            const currentCounter = Number.isFinite(rawCounter) && rawCounter > 0 ? Math.trunc(rawCounter) : 0;
            const windowStartedMs = toMsOrNull(row.window_started_at);
            const existingBlockedUntilMs = toMsOrNull(row.blocked_until);
            const existingBlockedUntil = toIsoOrNull(row.blocked_until);

            if (existingBlockedUntilMs !== null && existingBlockedUntilMs > instant) {
                return {
                    blocked: false,
                    level: currentLevel,
                    blockedUntil: existingBlockedUntil,
                    counter: currentCounter
                };
            }

            let nextCounter: number;
            let nextWindowStartedIso: string;

            if (windowStartedMs === null || windowStartedMs <= instant - ABUSE_PERSISTENT_STRIKE_WINDOW_MS) {
                nextCounter = 1;
                nextWindowStartedIso = nowIso;
            } else {
                nextCounter = currentCounter + 1;
                nextWindowStartedIso = new Date(windowStartedMs).toISOString();
            }

            let nextLevel = currentLevel;
            let newlyBlocked = false;
            let nextBlockedUntilIso: string | null = existingBlockedUntil;

            if (nextCounter >= ABUSE_PERSISTENT_STRIKE_LIMIT) {
                nextLevel = Math.min(currentLevel + 1, ABUSE_PERSISTENT_BLOCK_DURATIONS_MS.length);
                const duration =
                    ABUSE_PERSISTENT_BLOCK_DURATIONS_MS[nextLevel - 1] ??
                    ABUSE_PERSISTENT_BLOCK_DURATIONS_MS[ABUSE_PERSISTENT_BLOCK_DURATIONS_MS.length - 1];
                nextBlockedUntilIso = new Date(instant + (duration ?? 0)).toISOString();
                nextCounter = 0;
                nextWindowStartedIso = nowIso;
                newlyBlocked = true;
            }

            const nextMetadataJson = JSON.stringify({ ...metadata, level: nextLevel });

            if (newlyBlocked) {
                const updateBlocked = SQL`
                    UPDATE rate_limits
                    SET counter = ${nextCounter},
                        window_started_at = ${nextWindowStartedIso}::timestamptz,
                        metadata = ${nextMetadataJson}::jsonb,
                        blocked_until = ${nextBlockedUntilIso ?? nowIso}::timestamptz,
                        updated_at = NOW()
                    WHERE id = ${id}
                `;
                await client.query(updateBlocked.text, updateBlocked.values);
            } else {
                const update = SQL`
                    UPDATE rate_limits
                    SET counter = ${nextCounter},
                        window_started_at = ${nextWindowStartedIso}::timestamptz,
                        metadata = ${nextMetadataJson}::jsonb,
                        updated_at = NOW()
                    WHERE id = ${id}
                `;
                await client.query(update.text, update.values);
            }

            return {
                blocked: newlyBlocked,
                level: nextLevel,
                blockedUntil: newlyBlocked ? nextBlockedUntilIso : existingBlockedUntil,
                counter: nextCounter
            };
        });

        if (result.blocked && result.blockedUntil !== null) {
            const untilMs = toMsOrNull(result.blockedUntil);

            if (untilMs !== null) {
                setCachedBlock(ipHash, untilMs, instant);
                pendingChanges.set(ipHash, untilMs);
            }

            emit({ ipHash, blockedUntil: result.blockedUntil });
            info('Bloqueio persistente de IP registrado', {
                event: 'abuse.blocklist.persistent_blocked',
                ip,
                ip_hash: ipHash,
                level: result.level,
                blocked_until: result.blockedUntil,
                ...(meta?.reason ? { reason: meta.reason } : {})
            });
        }

        return result;
    }

    async function cleanupInactiveBlocks(batchSize: number = RATE_LIMIT_CLEANUP_BATCH_SIZE): Promise<number> {
        const normalizedBatch = Number.isFinite(batchSize) ? Math.trunc(batchSize) : RATE_LIMIT_CLEANUP_BATCH_SIZE;
        const safeBatchSize = Math.min(Math.max(normalizedBatch, 1), RATE_LIMIT_CLEANUP_BATCH_SIZE);
        const safeDays = Math.max(1, Math.trunc(ABUSE_CLEANUP_INACTIVE_DAYS));
        let deleted = 0;

        for (let batch = 0; batch < CLEANUP_MAX_BATCHES; batch += 1) {
            const rows = await runner(SQL`
                WITH doomed AS (
                    SELECT id
                    FROM rate_limits
                    WHERE id LIKE 'abuse:ip:%'
                      AND updated_at < NOW() - make_interval(days => ${safeDays}::int)
                      AND (blocked_until IS NULL OR blocked_until <= NOW())
                    ORDER BY updated_at
                    LIMIT ${safeBatchSize}
                    FOR UPDATE SKIP LOCKED
                )
                DELETE FROM rate_limits
                WHERE id IN (SELECT id FROM doomed)
                RETURNING id
            `);
            const removed = rows.length;
            deleted += removed;

            if (removed < safeBatchSize) {
                break;
            }
        }

        pruneCache(now());
        return deleted;
    }

    function startPersistentBlockSync(): void {
        void refreshPersistentBlocks().catch(error => {
            warn('Falha no carregamento inicial de bloqueios persistentes', {
                event: 'abuse.blocklist.refresh_failed',
                error
            });
        });

        if (syncTimer !== null) {
            return;
        }

        syncTimer = setInterval(() => {
            void refreshPersistentBlocks().catch(error => {
                warn('Falha ao atualizar bloqueios persistentes', {
                    event: 'abuse.blocklist.refresh_failed',
                    error
                });
            });
        }, ABUSE_PERSISTENT_BLOCK_REFRESH_MS);
        syncTimer.unref?.();
    }

    function stopPersistentBlockSync(): void {
        if (syncTimer === null) {
            return;
        }

        clearInterval(syncTimer);
        syncTimer = null;
    }

    function clearPersistentBlockCache(): void {
        cache.clear();
        pendingChanges.clear();
    }

    return {
        getPersistentBlockedUntil,
        registerStrike,
        applyPersistentBlockChange,
        refreshPersistentBlocks,
        startPersistentBlockSync,
        stopPersistentBlockSync,
        cleanupInactiveBlocks,
        clearPersistentBlockCache
    };
}

export const abuseBlockService = createAbuseBlockService();

export function getPersistentBlockedUntil(ip: string | null): number | null {
    return abuseBlockService.getPersistentBlockedUntil(ip);
}

export function registerStrike(ip: string, meta?: AbuseStrikeMeta): Promise<AbuseBlockStrikeResult> {
    return abuseBlockService.registerStrike(ip, meta);
}

export function applyPersistentBlockChange(payload: unknown): void {
    abuseBlockService.applyPersistentBlockChange(payload);
}

export function refreshPersistentBlocks(): Promise<void> {
    return abuseBlockService.refreshPersistentBlocks();
}

export function startPersistentBlockSync(): void {
    abuseBlockService.startPersistentBlockSync();
}

export function stopPersistentBlockSync(): void {
    abuseBlockService.stopPersistentBlockSync();
}

export function cleanupInactiveAbuseBlocks(batchSize?: number): Promise<number> {
    return abuseBlockService.cleanupInactiveBlocks(batchSize);
}

export function clearPersistentBlockCache(): void {
    abuseBlockService.clearPersistentBlockCache();
}
