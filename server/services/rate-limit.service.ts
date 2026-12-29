import { createHash } from 'node:crypto';
import type { PoolClient, QueryResultRow } from 'pg';
import SQL from 'sql-template-strings';
import { query, type Query } from '../utils/database';

export const EMAIL_DAILY_BUCKET = 'emails:daily';
export const EMAIL_MONTHLY_BUCKET = 'emails:monthly';
export const PASSWORD_RESET_RECIPIENT_DAILY_LIMIT = 2;

export const RATE_LIMIT_CLEANUP_BATCH_SIZE = 500;
const MAX_CLEANUP_BATCHES = 100;

export type RateLimitRunner = (statement: Query) => Promise<QueryResultRow[]>;

export interface RateLimitBucketParams {
    id: string;
    limit: number;
    windowStart: Date;
}

export interface RateLimitConsumeResult {
    consumed: boolean;
    counter: number | null;
}

export interface RateLimitState {
    blocked: boolean;
    exhausted: boolean;
}

interface RateLimitCounterRow extends QueryResultRow {
    counter: number;
}

interface RateLimitStateRow extends QueryResultRow {
    is_blocked: boolean;
    is_exhausted: boolean;
}

interface RateLimitIdRow extends QueryResultRow {
    id: string;
}

export function startOfUtcDay(date: Date): Date {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function startOfUtcMonth(date: Date): Date {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

export function nextUtcDayStart(date: Date): Date {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1));
}

export function nextUtcMonthStart(date: Date): Date {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
}

export function normalizeEmailAddress(email: string): string {
    return email.trim().toLowerCase();
}

export function emailRecipientBucket(email: string): string {
    const hash = createHash('sha256').update(normalizeEmailAddress(email)).digest('hex');
    return `password_reset:email:${hash}`;
}

export function createRateLimitRunner(client: PoolClient): RateLimitRunner {
    return async statement => {
        const result = await client.query<QueryResultRow>(statement.text, statement.values);
        return result.rows;
    };
}

export const rateLimitRunner: RateLimitRunner = statement => query<QueryResultRow>(statement);

export async function consumeRateLimitBucket(
    runner: RateLimitRunner,
    params: RateLimitBucketParams
): Promise<RateLimitConsumeResult> {
    const windowStart = params.windowStart.toISOString();
    const rows = await runner(SQL`
        INSERT INTO rate_limits (id, counter, window_started_at, updated_at)
        VALUES (${params.id}, 1, ${windowStart}::timestamptz, NOW())
        ON CONFLICT (id) DO UPDATE SET
            counter = CASE
                WHEN rate_limits.window_started_at < ${windowStart}::timestamptz THEN 1
                ELSE rate_limits.counter + 1
            END,
            window_started_at = CASE
                WHEN rate_limits.window_started_at < ${windowStart}::timestamptz THEN ${windowStart}::timestamptz
                ELSE rate_limits.window_started_at
            END,
            updated_at = NOW()
        WHERE (rate_limits.blocked_until IS NULL OR rate_limits.blocked_until <= NOW())
          AND (rate_limits.window_started_at < ${windowStart}::timestamptz OR rate_limits.counter < ${params.limit})
        RETURNING counter
    `);
    const row = rows[0] as RateLimitCounterRow | undefined;

    if (!row) {
        return { consumed: false, counter: null };
    }

    return { consumed: true, counter: Number(row.counter) };
}

export async function checkRateLimitState(
    runner: RateLimitRunner,
    params: RateLimitBucketParams
): Promise<RateLimitState> {
    const windowStart = params.windowStart.toISOString();
    const rows = await runner(SQL`
        SELECT
            (blocked_until IS NOT NULL AND blocked_until > NOW()) AS is_blocked,
            (window_started_at >= ${windowStart}::timestamptz AND counter >= ${params.limit}) AS is_exhausted
        FROM rate_limits
        WHERE id = ${params.id}
        LIMIT 1
    `);
    const row = rows[0] as RateLimitStateRow | undefined;

    return {
        blocked: Boolean(row?.is_blocked),
        exhausted: Boolean(row?.is_exhausted)
    };
}

export async function blockRateLimitBuckets(runner: RateLimitRunner, ids: string[], blockedUntil: Date): Promise<void> {
    const blockedUntilIso = blockedUntil.toISOString();

    for (const id of ids) {
        await runner(SQL`
            INSERT INTO rate_limits (id, counter, window_started_at, blocked_until, updated_at)
            VALUES (${id}, 0, NOW(), ${blockedUntilIso}::timestamptz, NOW())
            ON CONFLICT (id) DO UPDATE SET
                blocked_until = GREATEST(
                    COALESCE(rate_limits.blocked_until, '-infinity'::timestamptz),
                    EXCLUDED.blocked_until
                ),
                updated_at = NOW()
        `);
    }
}

export async function updateRateLimitMetadata(
    runner: RateLimitRunner,
    id: string,
    metadata: Record<string, unknown>
): Promise<void> {
    const metadataJson = JSON.stringify(metadata);

    await runner(SQL`
        INSERT INTO rate_limits (id, counter, window_started_at, metadata, updated_at)
        VALUES (${id}, 0, NOW(), ${metadataJson}::jsonb, NOW())
        ON CONFLICT (id) DO UPDATE SET
            metadata = rate_limits.metadata || ${metadataJson}::jsonb,
            updated_at = NOW()
    `);
}

/** Teto global persistido por macro no acesso com senha (15 min, janela fixa). */
export const MACRO_ACCESS_GLOBAL_LIMIT = 100;
export const MACRO_ACCESS_GLOBAL_WINDOW_MS = 15 * 60 * 1000;

export function macroAccessGlobalWindowStart(now = Date.now()): Date {
    return new Date(Math.floor(now / MACRO_ACCESS_GLOBAL_WINDOW_MS) * MACRO_ACCESS_GLOBAL_WINDOW_MS);
}

export function macroAccessGlobalBucket(macroId: number): string {
    return `macro:access:global:${macroId}`;
}

export async function consumeMacroAccessGlobal(
    macroId: number,
    runner: RateLimitRunner = rateLimitRunner,
    now = Date.now()
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
    const windowStart = macroAccessGlobalWindowStart(now);
    const result = await consumeRateLimitBucket(runner, {
        id: macroAccessGlobalBucket(macroId),
        limit: MACRO_ACCESS_GLOBAL_LIMIT,
        windowStart
    });

    if (result.consumed) {
        return { allowed: true, retryAfterSeconds: 0 };
    }

    const resetAt = windowStart.getTime() + MACRO_ACCESS_GLOBAL_WINDOW_MS;

    return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000))
    };
}

export async function cleanupRateLimits(
    runner: RateLimitRunner,
    batchSize: number = RATE_LIMIT_CLEANUP_BATCH_SIZE
): Promise<number> {
    const safeBatchSize = Math.min(Math.max(Math.trunc(batchSize), 1), RATE_LIMIT_CLEANUP_BATCH_SIZE);
    let deleted = 0;

    for (let batch = 0; batch < MAX_CLEANUP_BATCHES; batch += 1) {
        const rows = await runner(SQL`
            WITH doomed AS (
                SELECT id
                FROM rate_limits
                WHERE (id LIKE 'password_reset:email:%' OR id LIKE 'macro:access:global:%')
                  AND updated_at < NOW() - INTERVAL '48 hours'
                  AND (blocked_until IS NULL OR blocked_until <= NOW())
                ORDER BY updated_at
                LIMIT ${safeBatchSize}
                FOR UPDATE SKIP LOCKED
            )
            DELETE FROM rate_limits
            WHERE id IN (SELECT id FROM doomed)
            RETURNING id
        `);
        const removed = (rows as RateLimitIdRow[]).length;
        deleted += removed;

        if (removed < safeBatchSize) {
            break;
        }
    }

    return deleted;
}
