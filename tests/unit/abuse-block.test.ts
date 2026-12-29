import { describe, expect, it, vi } from 'vitest';
import type { QueryResultRow } from 'pg';
import {
    createAbuseBlockService,
    type AbuseBlockClient,
    type AbuseBlockTransaction
} from '../../server/services/abuse-block.service';
import {
    ABUSE_CLEANUP_INACTIVE_DAYS,
    ABUSE_PERSISTENT_BLOCK_DURATIONS_MS,
    ABUSE_PERSISTENT_STRIKE_WINDOW_MS
} from '../../server/utils/abuse-limits';
import type { Query } from '../../server/utils/database';
import { hashRateLimitKey } from '../../server/utils/rate-limit';
import { RATE_LIMIT_CLEANUP_BATCH_SIZE } from '../../server/services/rate-limit.service';

interface FakeRowState {
    counter: number;
    window_started_at: string;
    metadata: string;
    blocked_until: string | null;
}

interface FakeStore {
    rows: Map<string, FakeRowState>;
    statements: Query[];
    transactionCalls: number;
    runTransaction: AbuseBlockTransaction;
}

function createFakeStore(): FakeStore {
    const rows = new Map<string, FakeRowState>();
    const statements: Query[] = [];
    const client: AbuseBlockClient = {
        async query(text, values = []) {
            statements.push({ text, values });

            if (text.includes('INSERT INTO rate_limits')) {
                const id = String(values[0]);

                if (!rows.has(id)) {
                    rows.set(id, {
                        counter: 0,
                        window_started_at: String(values[1]),
                        metadata: String(values[2]),
                        blocked_until: null
                    });
                }

                return { rows: [] };
            }

            if (text.includes('SELECT counter') && text.includes('FOR UPDATE')) {
                const id = String(values[0]);
                const row = rows.get(id);
                return { rows: row ? [{ ...row }] : [] };
            }

            if (text.includes('UPDATE rate_limits')) {
                const id = String(values[values.length - 1]);
                const row = rows.get(id);

                if (!row) {
                    throw new Error('linha ausente no estado falso');
                }

                row.counter = Number(values[0]);
                row.window_started_at = String(values[1]);
                row.metadata = String(values[2]);

                if (text.includes('blocked_until =')) {
                    row.blocked_until = String(values[3]);
                }

                return { rows: [] };
            }

            throw new Error(`SQL inesperado no teste: ${text}`);
        }
    };
    const store: FakeStore = {
        rows,
        statements,
        transactionCalls: 0,
        runTransaction: async callback => {
            store.transactionCalls += 1;
            return callback(client);
        }
    };

    return store;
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

describe('escalonamento de strikes persistentes de abuso', () => {
    it('não incrementa durante bloqueio ativo, escala 24h/7d/30d, preserva nível na janela expirada e tem teto', async () => {
        const start = Date.parse('2026-12-18T12:00:00.000Z');
        const clock = createClock(start);
        const store = createFakeStore();
        const cache = new Map<string, number>();
        const emit = vi.fn().mockReturnValue(true);
        const info = vi.fn();
        const warn = vi.fn();
        const service = createAbuseBlockService({
            now: clock.now,
            runTransaction: store.runTransaction,
            cache,
            emit,
            info,
            warn
        });
        const ip = '203.0.113.30';
        const ipHash = hashRateLimitKey(ip);
        const durations = ABUSE_PERSISTENT_BLOCK_DURATIONS_MS;
        const hour = 60 * 60_000;

        const first = await service.registerStrike(ip);

        expect(first).toEqual({ blocked: false, level: 0, blockedUntil: null, counter: 1 });
        expect(store.transactionCalls).toBe(1);
        expect(store.statements[0]?.text).toContain('INSERT INTO rate_limits');
        const selectStatement = store.statements.find(statement => statement.text.includes('SELECT counter'));

        expect(selectStatement?.text).toContain('FOR UPDATE');
        expect(selectStatement?.values).toEqual([`abuse:ip:${ipHash}`]);
        expect(emit).not.toHaveBeenCalled();
        expect((await service.registerStrike(ip)).counter).toBe(2);
        expect(emit).not.toHaveBeenCalled();

        const firstBlock = await service.registerStrike(ip, { reason: 'scanner' });
        const firstUntil = new Date(start + durations[0]).toISOString();

        expect(firstBlock).toEqual({ blocked: true, level: 1, blockedUntil: firstUntil, counter: 0 });
        expect(store.transactionCalls).toBe(3);
        expect(cache.get(ipHash)).toBe(start + durations[0]);
        expect(service.getPersistentBlockedUntil(ip)).toBe(start + durations[0]);
        expect(emit).toHaveBeenCalledTimes(1);
        expect(emit).toHaveBeenCalledWith({ ipHash, blockedUntil: firstUntil });
        expect(info).toHaveBeenCalledTimes(1);
        expect(info).toHaveBeenCalledWith(
            'Bloqueio persistente de IP registrado',
            expect.objectContaining({
                event: 'abuse.blocklist.persistent_blocked',
                ip,
                ip_hash: ipHash,
                level: 1,
                blocked_until: firstUntil,
                reason: 'scanner'
            })
        );
        expect(JSON.stringify(info.mock.calls)).toContain(ip);
        expect(JSON.stringify(warn.mock.calls)).not.toContain(ip);

        clock.advance(hour);

        const activeRetry = await service.registerStrike(ip);

        expect(activeRetry).toEqual({ blocked: false, level: 1, blockedUntil: firstUntil, counter: 0 });
        expect(store.rows.get(`abuse:ip:${ipHash}`)).toMatchObject({
            counter: 0,
            metadata: JSON.stringify({ level: 1 })
        });
        expect(emit).toHaveBeenCalledTimes(1);
        expect(info).toHaveBeenCalledTimes(1);
        expect(service.getPersistentBlockedUntil(ip)).toBe(start + durations[0]);

        clock.advance(durations[0]);

        const firstOfSecondWindow = await service.registerStrike(ip);

        expect(firstOfSecondWindow).toMatchObject({ blocked: false, level: 1, counter: 1 });
        expect((await service.registerStrike(ip)).counter).toBe(2);
        expect(emit).toHaveBeenCalledTimes(1);

        const secondAt = clock.now();
        const secondBlock = await service.registerStrike(ip);

        expect(secondBlock).toEqual({
            blocked: true,
            level: 2,
            blockedUntil: new Date(secondAt + durations[1]).toISOString(),
            counter: 0
        });
        expect(emit).toHaveBeenCalledTimes(2);

        clock.advance(durations[1] + 1);

        const expiredWindow = await service.registerStrike(ip);

        expect(expiredWindow).toMatchObject({ blocked: false, level: 2, counter: 1 });
        expect((await service.registerStrike(ip)).counter).toBe(2);
        expect(emit).toHaveBeenCalledTimes(2);

        const thirdAt = clock.now();
        const thirdBlock = await service.registerStrike(ip);

        expect(thirdBlock).toEqual({
            blocked: true,
            level: 3,
            blockedUntil: new Date(thirdAt + durations[2]).toISOString(),
            counter: 0
        });
        expect(emit).toHaveBeenCalledTimes(3);

        clock.advance(durations[2] + 1);

        const firstOfCapWindow = await service.registerStrike(ip);

        expect(firstOfCapWindow).toMatchObject({ blocked: false, level: 3, counter: 1 });
        expect((await service.registerStrike(ip)).counter).toBe(2);
        expect(emit).toHaveBeenCalledTimes(3);

        const capAt = clock.now();
        const cappedBlock = await service.registerStrike(ip);

        expect(cappedBlock).toEqual({
            blocked: true,
            level: 3,
            blockedUntil: new Date(capAt + durations[2]).toISOString(),
            counter: 0
        });
        expect(emit).toHaveBeenCalledTimes(4);
        expect(info).toHaveBeenCalledTimes(4);
    });

    it('expira a janela na borda exata de 7 dias e reinicia o contador preservando o nível', async () => {
        const start = Date.parse('2026-12-18T12:00:00.000Z');
        const clock = createClock(start);
        const store = createFakeStore();
        const service = createAbuseBlockService({
            now: clock.now,
            runTransaction: store.runTransaction,
            cache: new Map(),
            emit: vi.fn().mockReturnValue(true),
            info: vi.fn(),
            warn: vi.fn()
        });
        const ip = '203.0.113.33';

        expect((await service.registerStrike(ip)).counter).toBe(1);
        expect((await service.registerStrike(ip)).counter).toBe(2);

        clock.advance(ABUSE_PERSISTENT_STRIKE_WINDOW_MS);

        const resetAtEdge = await service.registerStrike(ip);

        expect(resetAtEdge).toEqual({ blocked: false, level: 0, blockedUntil: null, counter: 1 });

        const secondOfWindow = await service.registerStrike(ip);

        expect(secondOfWindow).toMatchObject({ blocked: false, level: 0, counter: 2 });

        const blockAt = clock.now();
        const edgeBlock = await service.registerStrike(ip);

        expect(edgeBlock).toEqual({
            blocked: true,
            level: 1,
            blockedUntil: new Date(blockAt + ABUSE_PERSISTENT_BLOCK_DURATIONS_MS[0]).toISOString(),
            counter: 0
        });

        clock.advance(ABUSE_PERSISTENT_STRIKE_WINDOW_MS + 1);
        const expired = await service.registerStrike(ip);

        expect(expired).toMatchObject({ blocked: false, level: 1, counter: 1 });
    });

    it('rejeita strike quando a linha não aparece após o upsert sem emitir bloqueio', async () => {
        const emit = vi.fn();
        const runTransaction: AbuseBlockTransaction = async callback => callback({ query: async () => ({ rows: [] }) });
        const service = createAbuseBlockService({
            runTransaction,
            cache: new Map(),
            emit,
            info: vi.fn(),
            warn: vi.fn()
        });

        await expect(service.registerStrike('203.0.113.34')).rejects.toThrow(
            'Linha de bloqueio persistente não encontrada'
        );
        expect(emit).not.toHaveBeenCalled();
    });
});

describe('cache persistente de bloqueios de abuso', () => {
    it('aplica mudanças recebidas por push, remove expirados e ignora payload inválido', () => {
        const start = Date.parse('2026-12-18T12:00:00.000Z');
        const clock = createClock(start);
        const cache = new Map<string, number>();
        const warn = vi.fn();
        const service = createAbuseBlockService({ now: clock.now, cache, warn });
        const ip = '203.0.113.31';
        const hash = hashRateLimitKey(ip);

        expect(service.getPersistentBlockedUntil(null)).toBeNull();
        expect(service.getPersistentBlockedUntil('unknown')).toBeNull();

        service.applyPersistentBlockChange({
            ipHash: hash,
            blockedUntil: new Date(start + 60_000).toISOString()
        });
        expect(service.getPersistentBlockedUntil(ip)).toBe(start + 60_000);

        clock.advance(59_999);
        expect(service.getPersistentBlockedUntil(ip)).toBe(start + 60_000);
        clock.advance(1);
        expect(service.getPersistentBlockedUntil(ip)).toBeNull();

        const otherIp = '203.0.113.32';
        const otherHash = hashRateLimitKey(otherIp);
        const otherUntilIso = new Date(clock.now() + 10_000).toISOString();

        service.applyPersistentBlockChange({ ipHash: otherHash.toUpperCase(), blockedUntil: otherUntilIso });
        expect(service.getPersistentBlockedUntil(otherIp)).toBe(clock.now() + 10_000);
        service.applyPersistentBlockChange({
            ipHash: otherHash,
            blockedUntil: new Date(clock.now() - 1).toISOString()
        });
        expect(service.getPersistentBlockedUntil(otherIp)).toBeNull();

        service.applyPersistentBlockChange({ ipHash: otherHash, blockedUntil: otherUntilIso });
        const activeUntil = service.getPersistentBlockedUntil(otherIp);
        const maxDuration = ABUSE_PERSISTENT_BLOCK_DURATIONS_MS[ABUSE_PERSISTENT_BLOCK_DURATIONS_MS.length - 1];

        expect(activeUntil).toBe(clock.now() + 10_000);
        service.applyPersistentBlockChange({
            ipHash: otherHash,
            blockedUntil: new Date(clock.now() + maxDuration + 1).toISOString()
        });
        expect(service.getPersistentBlockedUntil(otherIp)).toBe(activeUntil);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith(
            'Evento inválido de blocklist de abuso',
            expect.objectContaining({ event: 'abuse.blocklist.invalid_change' })
        );
        expect(() => service.applyPersistentBlockChange(null)).not.toThrow();
        expect(() => service.applyPersistentBlockChange({ ipHash: 'abc', blockedUntil: otherUntilIso })).not.toThrow();
        expect(() =>
            service.applyPersistentBlockChange({ ipHash: otherHash, blockedUntil: 'nao-e-data' })
        ).not.toThrow();
        expect(() => service.applyPersistentBlockChange({ ipHash: otherHash, blockedUntil: 123 })).not.toThrow();
        expect(service.getPersistentBlockedUntil(otherIp)).toBe(activeUntil);
        expect(warn).toHaveBeenCalled();
        service.applyPersistentBlockChange({ ipHash: otherHash, blockedUntil: null });
        expect(service.getPersistentBlockedUntil(otherIp)).toBeNull();

        service.applyPersistentBlockChange({
            ipHash: otherHash,
            blockedUntil: new Date(clock.now() + maxDuration).toISOString()
        });
        expect(service.getPersistentBlockedUntil(otherIp)).toBe(clock.now() + maxDuration);
    });

    it('recarrega o cache pela consulta falsa e mantém o cache atual se o banco falhar', async () => {
        const start = Date.parse('2026-12-18T12:00:00.000Z');
        const clock = createClock(start);
        const cache = new Map<string, number>();
        const warn = vi.fn();
        const query = vi.fn();
        const service = createAbuseBlockService({ now: clock.now, cache, warn, query });
        const ip = '203.0.113.40';
        const hash = hashRateLimitKey(ip);
        const expiredHash = hashRateLimitKey('203.0.113.41');
        const activeUntil = start + 120_000;
        const rows: QueryResultRow[] = [
            { id: `abuse:ip:${hash}`, blocked_until: new Date(activeUntil) },
            { id: `abuse:ip:${expiredHash}`, blocked_until: new Date(start - 1) },
            { id: 'outro:id', blocked_until: new Date(activeUntil) }
        ];

        query.mockResolvedValueOnce(rows);
        await service.refreshPersistentBlocks();

        const statement = query.mock.calls[0]?.[0] as Query;

        expect(statement.text).toContain("id LIKE 'abuse:ip:%'");
        expect(statement.text).toContain('blocked_until > NOW()');
        expect(cache.get(hash)).toBe(activeUntil);
        expect(cache.has(expiredHash)).toBe(false);
        expect(cache.size).toBe(1);
        expect(service.getPersistentBlockedUntil(ip)).toBe(activeUntil);

        const error = new Error('db fora');
        query.mockRejectedValueOnce(error);
        await service.refreshPersistentBlocks();

        expect(service.getPersistentBlockedUntil(ip)).toBe(activeUntil);
        expect(warn).toHaveBeenCalledWith(
            'Falha ao atualizar bloqueios persistentes de abuso',
            expect.objectContaining({ event: 'abuse.blocklist.refresh_failed', error })
        );
    });

    it('poda expirados, atualiza bloqueio mais curto e respeita o teto mantendo os mais longos', async () => {
        const start = Date.parse('2026-12-18T12:00:00.000Z');
        const clock = createClock(start);
        const expiredHash = hashRateLimitKey('203.0.113.44');
        const shorterHash = hashRateLimitKey('203.0.113.45');
        const middleHash = hashRateLimitKey('203.0.113.46');
        const shortestHash = hashRateLimitKey('203.0.113.47');
        const cache = new Map<string, number>([
            [expiredHash, start],
            [shorterHash, start + 5_000]
        ]);
        const warn = vi.fn();
        const rows: QueryResultRow[] = [
            { id: `abuse:ip:${shorterHash}`, blocked_until: new Date(start + 30_000) },
            { id: `abuse:ip:${middleHash}`, blocked_until: new Date(start + 20_000) },
            { id: `abuse:ip:${shortestHash}`, blocked_until: new Date(start + 10_000) }
        ];
        const query = vi.fn().mockResolvedValueOnce(rows);
        const service = createAbuseBlockService({
            now: clock.now,
            cache,
            warn,
            query,
            maxCacheEntries: 2
        });

        await service.refreshPersistentBlocks();

        expect(cache.has(expiredHash)).toBe(false);
        expect(cache.size).toBe(2);
        expect(cache.get(shorterHash)).toBe(start + 30_000);
        expect(cache.get(middleHash)).toBe(start + 20_000);
        expect(cache.has(shortestHash)).toBe(false);
        expect(warn).not.toHaveBeenCalled();
    });

    it('mantém no cache pushes recebidos durante o refresh', async () => {
        const start = Date.parse('2026-12-18T12:00:00.000Z');
        const clock = createClock(start);
        const cache = new Map<string, number>();
        const warn = vi.fn();
        let resolveQuery: (rows: QueryResultRow[]) => void = () => undefined;
        const query = vi.fn(
            () =>
                new Promise<QueryResultRow[]>(resolve => {
                    resolveQuery = resolve;
                })
        );
        const service = createAbuseBlockService({ now: clock.now, cache, warn, query });
        const ip = '203.0.113.42';
        const hash = hashRateLimitKey(ip);
        const pushedIp = '203.0.113.43';
        const pushedHash = hashRateLimitKey(pushedIp);
        const queryUntil = start + 100_000;
        const pushedUntil = start + 300_000;

        const refresh = service.refreshPersistentBlocks();
        service.applyPersistentBlockChange({ ipHash: hash, blockedUntil: new Date(pushedUntil).toISOString() });
        service.applyPersistentBlockChange({ ipHash: pushedHash, blockedUntil: new Date(pushedUntil).toISOString() });
        resolveQuery([{ id: `abuse:ip:${hash}`, blocked_until: new Date(queryUntil) }]);
        await refresh;

        expect(cache.get(hash)).toBe(pushedUntil);
        expect(cache.get(pushedHash)).toBe(pushedUntil);
        expect(service.getPersistentBlockedUntil(ip)).toBe(pushedUntil);
        expect(service.getPersistentBlockedUntil(pushedIp)).toBe(pushedUntil);
    });

    it('reconcilia o cache com o snapshot do banco removendo bloqueio ausente', async () => {
        const start = Date.parse('2026-12-18T12:00:00.000Z');
        const clock = createClock(start);
        const removedIp = '203.0.113.48';
        const removedHash = hashRateLimitKey(removedIp);
        const keptIp = '203.0.113.49';
        const keptHash = hashRateLimitKey(keptIp);
        const keptUntil = start + 120_000;
        const cache = new Map<string, number>([
            [removedHash, start + 60_000],
            [keptHash, keptUntil]
        ]);
        const warn = vi.fn();
        const query = vi
            .fn()
            .mockResolvedValueOnce([{ id: `abuse:ip:${keptHash}`, blocked_until: new Date(keptUntil) }]);
        const service = createAbuseBlockService({ now: clock.now, cache, warn, query });

        await service.refreshPersistentBlocks();

        expect(cache.has(removedHash)).toBe(false);
        expect(service.getPersistentBlockedUntil(removedIp)).toBeNull();
        expect(cache.get(keptHash)).toBe(keptUntil);
        expect(warn).not.toHaveBeenCalled();
    });
});

describe('limpeza de bloqueios persistentes inativos', () => {
    it('remove apenas abuse:ip:% inativos em lotes, com parámetros parametrizados e SKIP LOCKED', async () => {
        const start = Date.parse('2026-12-18T12:00:00.000Z');
        const clock = createClock(start);
        const activeHash = hashRateLimitKey('203.0.113.50');
        const expiredHash = hashRateLimitKey('203.0.113.51');
        const cache = new Map<string, number>([
            [expiredHash, start - 1],
            [activeHash, start + 60_000]
        ]);
        const query = vi.fn();
        query.mockResolvedValueOnce([{ id: 'abuse:ip:1' }, { id: 'abuse:ip:2' }, { id: 'abuse:ip:3' }]);
        query.mockResolvedValueOnce([{ id: 'abuse:ip:4' }]);
        const service = createAbuseBlockService({ now: clock.now, cache, query });

        const deleted = await service.cleanupInactiveBlocks(3);

        expect(deleted).toBe(4);
        expect(query).toHaveBeenCalledTimes(2);
        const first = query.mock.calls[0]?.[0] as Query;

        expect(first.text).toContain("id LIKE 'abuse:ip:%'");
        expect(first.text).toContain('updated_at < NOW() - make_interval(days => $1::int)');
        expect(first.text).toContain('blocked_until IS NULL OR blocked_until <= NOW()');
        expect(first.text).toContain('FOR UPDATE SKIP LOCKED');
        expect(first.text).toContain('DELETE FROM rate_limits');
        expect(first.values).toEqual([ABUSE_CLEANUP_INACTIVE_DAYS, 3]);
        const second = query.mock.calls[1]?.[0] as Query;

        expect(second.values).toEqual([ABUSE_CLEANUP_INACTIVE_DAYS, 3]);
        expect(cache.has(expiredHash)).toBe(false);
        expect(cache.get(activeHash)).toBe(start + 60_000);
    });

    it('normaliza lote inválido, aplica o teto e poda o cache ao final', async () => {
        const start = Date.parse('2026-12-18T12:00:00.000Z');
        const clock = createClock(start);
        const expiredHash = hashRateLimitKey('203.0.113.52');
        const cache = new Map<string, number>([[expiredHash, start]]);
        const query = vi.fn().mockResolvedValue([]);
        const service = createAbuseBlockService({ now: clock.now, cache, query });

        expect(await service.cleanupInactiveBlocks(0)).toBe(0);
        expect(await service.cleanupInactiveBlocks(Number.POSITIVE_INFINITY)).toBe(0);
        expect(await service.cleanupInactiveBlocks(10_000)).toBe(0);

        expect(query).toHaveBeenCalledTimes(3);
        expect((query.mock.calls[0]?.[0] as Query).values).toEqual([ABUSE_CLEANUP_INACTIVE_DAYS, 1]);
        expect((query.mock.calls[1]?.[0] as Query).values).toEqual([
            ABUSE_CLEANUP_INACTIVE_DAYS,
            RATE_LIMIT_CLEANUP_BATCH_SIZE
        ]);
        expect((query.mock.calls[2]?.[0] as Query).values).toEqual([
            ABUSE_CLEANUP_INACTIVE_DAYS,
            RATE_LIMIT_CLEANUP_BATCH_SIZE
        ]);
        expect(cache.size).toBe(0);
    });
});
