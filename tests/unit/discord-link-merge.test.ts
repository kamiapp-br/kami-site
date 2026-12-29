import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    query: vi.fn(),
    queryOne: vi.fn(),
    withTransaction: vi.fn()
}));

vi.mock('../../server/utils/database', () => ({
    query: mocks.query,
    queryOne: mocks.queryOne,
    withTransaction: mocks.withTransaction
}));

import { createDiscordLinkService } from '../../server/services/discord-link.service';

const createdAt = new Date('2025-01-02T03:04:05Z');
const lastUse = new Date('2026-05-01T10:00:00Z');
const expiresAt = new Date('2026-12-22T20:00:00Z');

const siteRow = {
    id: 42,
    username: 'Lyra',
    email: 'lyra@example.com',
    password: null,
    discord_id: null,
    avatar: null,
    is_premium: false,
    is_beta: false,
    last_use: lastUse,
    created_at: createdAt
};

const botRow = {
    id: 41,
    username: 'LyraBot',
    email: null,
    password: null,
    discord_id: '9001',
    avatar: 'https://exemplo.com/bot.png',
    is_premium: false,
    is_beta: true,
    last_use: lastUse,
    created_at: createdAt
};

const codeRow = {
    id: 1,
    user_id: 42,
    status: 'claimed',
    claimed_discord_id: '9001',
    claimed_discord_username: 'lyra_discord',
    claimed_at: lastUse,
    confirmed_at: null,
    expires_at: expiresAt,
    created_at: createdAt
};

interface StoredQuery {
    text: string;
    values: unknown[];
}

function normalizeSql(text: string): string {
    return text.replace(/\s+/g, ' ').trim();
}

function createClientQuery(calls: StoredQuery[], macroNamesByUser: Record<number, string[]> = {}) {
    return async (text: string, values: unknown[] = []) => {
        calls.push({ text, values });
        const sql = normalizeSql(text);

        if (sql.includes('FROM site_sync_codes') && sql.includes("status = 'claimed'")) {
            return { rows: [codeRow] };
        }

        if (sql.startsWith('SELECT') && sql.includes('FROM users') && sql.includes('WHERE id = $1')) {
            return { rows: [siteRow] };
        }

        if (sql.includes('FROM users WHERE discord_id = $1')) {
            return { rows: [botRow] };
        }

        if (sql.startsWith('SELECT sheet_name FROM sheets WHERE user_id = $1')) {
            return { rows: Number(values[0]) === 42 ? [] : [{ sheet_name: 'FichaBot' }] };
        }

        if (sql.startsWith('SELECT macro_name AS sheet_name FROM site_macros WHERE user_id = $1')) {
            const names = macroNamesByUser[Number(values[0])] ?? [];

            return { rows: names.map(sheet_name => ({ sheet_name })) };
        }

        if (sql.includes('COUNT(DISTINCT sheet_id) AS total FROM irt_sheets')) {
            return { rows: [{ total: '1' }] };
        }

        if (sql.includes('COUNT(*) AS total FROM site_macros')) {
            return { rows: [{ total: '2' }] };
        }

        if (sql.startsWith('SELECT id FROM users_config')) {
            return { rows: [] };
        }

        return { rows: [] };
    };
}

beforeEach(() => {
    mocks.query.mockReset();
    mocks.queryOne.mockReset();
    mocks.withTransaction.mockReset();
    mocks.query.mockResolvedValue([]);
});

describe('merge de conta Discord e site_macros', () => {
    it('move site_macros preservando ids e registra a contagem no snapshot', async () => {
        const calls: StoredQuery[] = [];

        mocks.withTransaction.mockImplementation(
            async (callback: (client: { query: ReturnType<typeof createClientQuery> }) => Promise<unknown>) =>
                callback({ query: createClientQuery(calls) })
        );
        mocks.queryOne.mockImplementation(async (statement: { text: string }) => {
            const sql = normalizeSql(statement.text);

            if (sql.includes('FROM users') && sql.includes('WHERE id = $1')) {
                return { ...siteRow, discord_id: '9001' };
            }

            if (sql.includes('FROM site_sync_codes') && sql.includes("status = 'confirmed'")) {
                return { ...codeRow, status: 'confirmed', confirmed_at: lastUse };
            }

            return null;
        });

        const service = createDiscordLinkService();
        const state = await service.confirm(42);

        expect(state).toEqual({
            status: 'linked',
            discordId: '9001',
            discordUsername: 'lyra_discord',
            expiresAt: null,
            preview: null
        });

        const updateSheets = calls.find(call =>
            normalizeSql(call.text).startsWith('UPDATE sheets SET user_id = $1 WHERE user_id = $2')
        );
        const updateMacros = calls.find(call =>
            normalizeSql(call.text).startsWith('UPDATE site_macros SET user_id = $1 WHERE user_id = $2')
        );
        const deleteBot = calls.find(call => normalizeSql(call.text).startsWith('DELETE FROM users WHERE id = $1'));
        const snapshotInsert = calls.find(call =>
            normalizeSql(call.text).startsWith('INSERT INTO site_account_merges')
        );

        expect(updateSheets?.values).toEqual([42, 41]);
        expect(updateMacros?.values).toEqual([42, 41]);
        expect(deleteBot?.values).toEqual([41]);
        expect(calls.indexOf(updateMacros!)).toBeLessThan(calls.indexOf(deleteBot!));

        const snapshot = JSON.parse(String(snapshotInsert?.values[3]));
        expect(snapshotInsert?.values.slice(0, 3)).toEqual([41, 42, '9001']);
        expect(snapshot.counts).toEqual({ sheets: 1, macros: 2, liveSheets: 1 });
        expect(snapshot.fromUser).toMatchObject({
            id: 41,
            username: 'LyraBot',
            discord_id: '9001',
            avatar: 'https://exemplo.com/bot.png',
            is_beta: true,
            is_premium: false
        });
        expect(typeof snapshot.mergedAt).toBe('string');
        expect(Number.isNaN(Date.parse(snapshot.mergedAt))).toBe(false);
    });

    it('bloqueia o merge quando bot e site têm macros com o mesmo nome', async () => {
        const calls: StoredQuery[] = [];

        mocks.withTransaction.mockImplementation(
            async (callback: (client: { query: ReturnType<typeof createClientQuery> }) => Promise<unknown>) =>
                callback({ query: createClientQuery(calls, { 42: ['Golpe'], 41: ['Golpe'] }) })
        );
        mocks.queryOne.mockImplementation(async (statement: { text: string }) => {
            const sql = normalizeSql(statement.text);

            if (sql.includes('FROM users') && sql.includes('WHERE id = $1')) {
                return { ...siteRow, discord_id: '9001' };
            }

            if (sql.includes('FROM site_sync_codes') && sql.includes("status = 'confirmed'")) {
                return { ...codeRow, status: 'confirmed', confirmed_at: lastUse };
            }

            return null;
        });

        const service = createDiscordLinkService();
        const error = await service.confirm(42).catch((caught: unknown) => caught);

        expect(error).toMatchObject({
            code: 'discord_duplicate_macro_names',
            statusCode: 409,
            duplicateMacroNames: ['Golpe']
        });
        expect(calls.some(call => normalizeSql(call.text).startsWith('UPDATE site_macros SET user_id'))).toBe(false);
    });

    it.each([
        ['site_macros_user_id_macro_name_key', 'discord_duplicate_macro_names', 409],
        ['users_discord_id_key', 'discord_already_linked', 409],
        ['outra_restricao_desconhecida', 'discord_link_unavailable', 503]
    ])('mapeia a violação 23505 de %s para %s', async (constraint, code, statusCode) => {
        const calls: StoredQuery[] = [];

        mocks.withTransaction.mockImplementation(
            async (callback: (client: { query: ReturnType<typeof createClientQuery> }) => Promise<unknown>) => {
                await callback({ query: createClientQuery(calls) });
                throw Object.assign(new Error('violação de unicidade'), { code: '23505', constraint });
            }
        );

        const service = createDiscordLinkService();
        const error = await service.confirm(42).catch((caught: unknown) => caught);

        expect(error).toMatchObject({ code, statusCode });
    });
});
