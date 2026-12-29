import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { QueryResultRow } from 'pg';
import type { Query } from '../../server/utils/database';
import {
    MACRO_ACCESS_GLOBAL_LIMIT,
    RATE_LIMIT_CLEANUP_BATCH_SIZE,
    blockRateLimitBuckets,
    checkRateLimitState,
    cleanupRateLimits,
    consumeMacroAccessGlobal,
    consumeRateLimitBucket,
    emailRecipientBucket,
    nextUtcDayStart,
    nextUtcMonthStart,
    startOfUtcDay,
    startOfUtcMonth,
    updateRateLimitMetadata
} from '../../server/services/rate-limit.service';

describe('janelas UTC e buckets de e-mail', () => {
    it('calcula início e próximo início de dia e mês em UTC', () => {
        const instant = new Date('2026-12-31T23:30:00.000Z');

        expect(startOfUtcDay(instant).toISOString()).toBe('2026-12-31T00:00:00.000Z');
        expect(startOfUtcMonth(instant).toISOString()).toBe('2026-12-01T00:00:00.000Z');
        expect(nextUtcDayStart(instant).toISOString()).toBe('2027-01-01T00:00:00.000Z');
        expect(nextUtcMonthStart(instant).toISOString()).toBe('2027-01-01T00:00:00.000Z');
    });

    it('usa hash SHA-256 do e-mail normalizado no bucket do destinatário', () => {
        const normalized = 'lyra@example.com';
        const expected = createHash('sha256').update(normalized).digest('hex');

        expect(emailRecipientBucket('  Lyra@Example.COM ')).toBe(`password_reset:email:${expected}`);
    });
});

describe('operações da tabela rate_limits', () => {
    it('consome o bucket com UPSERT condicional e devolve o contador', async () => {
        const runner = vi.fn().mockResolvedValue([{ counter: 1 }]);
        const windowStart = new Date('2026-12-15T00:00:00.000Z');

        const result = await consumeRateLimitBucket(runner, {
            id: 'emails:daily',
            limit: 100,
            windowStart
        });

        expect(result).toEqual({ consumed: true, counter: 1 });

        const statement = runner.mock.calls[0]?.[0] as Query;

        expect(statement.text).toContain('INSERT INTO rate_limits');
        expect(statement.text).toContain('ON CONFLICT (id) DO UPDATE');
        expect(statement.text).toContain('blocked_until');
        expect(statement.values).toContain('emails:daily');
        expect(statement.values).toContain(windowStart.toISOString());
        expect(statement.values).toContain(100);
    });

    it('informa quando o UPSERT não retorna linha (bloqueado ou esgotado)', async () => {
        const runner = vi.fn().mockResolvedValue([]);

        const result = await consumeRateLimitBucket(runner, {
            id: 'emails:daily',
            limit: 100,
            windowStart: new Date('2026-12-15T00:00:00.000Z')
        });

        expect(result).toEqual({ consumed: false, counter: null });
    });

    it('aplica teto global persistido por macro em janela fixa de 15 minutos', async () => {
        const now = Date.parse('2026-12-15T12:07:30.000Z');
        const runner = vi.fn().mockResolvedValue([{ counter: 1 }]);
        const allowed = await consumeMacroAccessGlobal(7, runner, now);

        expect(allowed).toEqual({ allowed: true, retryAfterSeconds: 0 });

        const statement = runner.mock.calls[0]?.[0] as Query;

        expect(statement.text).toContain('INSERT INTO rate_limits');
        expect(statement.values).toContain('macro:access:global:7');
        expect(statement.values).toContain('2026-12-15T12:00:00.000Z');
        expect(statement.values).toContain(MACRO_ACCESS_GLOBAL_LIMIT);

        runner.mockResolvedValueOnce([]);
        const denied = await consumeMacroAccessGlobal(7, runner, now);

        expect(denied).toEqual({ allowed: false, retryAfterSeconds: 450 });
    });

    it('pré-checa bloqueio e esgotamento sem incrementar', async () => {
        const runner = vi.fn().mockResolvedValue([{ is_blocked: true, is_exhausted: false }]);
        const state = await checkRateLimitState(runner, {
            id: 'emails:monthly',
            limit: 3000,
            windowStart: new Date('2026-12-01T00:00:00.000Z')
        });

        expect(state).toEqual({ blocked: true, exhausted: false });

        const statement = runner.mock.calls[0]?.[0] as Query;

        expect(statement.text).toContain('SELECT');
        expect(statement.text).not.toContain('INSERT');
    });

    it('aplica blocked_until nos dois buckets usando GREATEST', async () => {
        const runner = vi.fn().mockResolvedValue([] as QueryResultRow[]);
        const blockedUntil = new Date('2026-12-16T00:00:00.000Z');

        await blockRateLimitBuckets(runner, ['emails:daily', 'emails:monthly'], blockedUntil);

        expect(runner).toHaveBeenCalledTimes(2);

        const statement = runner.mock.calls[1]?.[0] as Query;

        expect(statement.text).toContain('GREATEST');
        expect(statement.text).toContain('EXCLUDED.blocked_until');
        expect(statement.values).toContain('emails:monthly');
        expect(statement.values).toContain(blockedUntil.toISOString());
    });

    it('mescla o snapshot de quota no metadata do bucket com UPSERT', async () => {
        const runner = vi.fn().mockResolvedValue([] as QueryResultRow[]);

        await updateRateLimitMetadata(runner, 'emails:daily', {
            quota: { dailyUsed: 1, dailyLimit: 100 }
        });

        const statement = runner.mock.calls[0]?.[0] as Query;

        expect(statement.text).toContain('INSERT INTO rate_limits');
        expect(statement.text).toContain('ON CONFLICT (id) DO UPDATE');
        expect(statement.text).toContain('rate_limits.metadata ||');
        expect(statement.values).toContain('emails:daily');
        expect(
            statement.values.some(
                value =>
                    typeof value === 'string' &&
                    value.includes('"quota"') &&
                    value.includes('"dailyUsed":1') &&
                    value.includes('"dailyLimit":100')
            )
        ).toBe(true);
    });

    it('limpa somente buckets de destinatário com mais de 48h em lotes com SKIP LOCKED', async () => {
        const runner = vi.fn().mockResolvedValue([{ id: 'password_reset:email:abc' }]);

        const deleted = await cleanupRateLimits(runner);

        expect(deleted).toBe(1);

        const statement = runner.mock.calls[0]?.[0] as Query;

        expect(statement.text).toContain('password_reset:email:%');
        expect(statement.text).toContain('macro:access:global:%');
        expect(statement.text).toContain("INTERVAL '48 hours'");
        expect(statement.text).toContain('FOR UPDATE SKIP LOCKED');
        expect(statement.text).toContain('DELETE FROM rate_limits');
        expect(statement.text).not.toContain('emails:daily');
        expect(statement.text).not.toContain('emails:monthly');
        expect(statement.values).toContain(RATE_LIMIT_CLEANUP_BATCH_SIZE);
    });
});
