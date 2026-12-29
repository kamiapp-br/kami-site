import { describe, expect, it, vi } from 'vitest';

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

import { createMacroService } from '../../server/services/macro.service';
import { MacroInUseError } from '../../server/services/macro-errors';

describe('lock de usuário em macro.service', () => {
    it('executa nome, cota e insert no mesmo client da transação sem usar o pool', async () => {
        const lastUse = new Date('2026-05-01T10:00:00Z');
        const createdAt = new Date('2026-04-01T10:00:00Z');
        const clientCalls: Array<{ text: string; values: unknown[] }> = [];
        const fakeClient = {
            query: vi.fn(async (text: string, values: unknown[] = []) => {
                const sql = text.replace(/\s+/g, ' ').trim();
                clientCalls.push({ text: sql, values });

                if (sql.startsWith('SELECT id FROM users')) {
                    return { rows: [{ id: 42 }] };
                }

                if (sql.startsWith('SELECT id FROM site_macros')) {
                    return { rows: [] };
                }

                if (sql.startsWith('SELECT COUNT(*) AS total FROM site_macros')) {
                    return { rows: [{ total: '0' }] };
                }

                if (sql.startsWith('INSERT INTO site_macros')) {
                    return {
                        rows: [
                            {
                                id: 11,
                                user_id: 42,
                                macro_name: 'Nova',
                                document: { version: 1, buttons: [] },
                                is_public: false,
                                password_hash: null,
                                button_count: 0,
                                last_use: lastUse,
                                created_at: createdAt
                            }
                        ]
                    };
                }

                return { rows: [] };
            })
        };

        mocks.query.mockReset();
        mocks.queryOne.mockReset();
        mocks.withTransaction.mockReset();
        mocks.withTransaction.mockImplementation(async (callback: (client: unknown) => Promise<unknown>) =>
            callback(fakeClient)
        );

        const service = createMacroService();
        const detail = await service.createMacro(42, 'Nova');

        expect(detail).toMatchObject({ id: 11, name: 'Nova', userId: 42 });
        expect(mocks.query).not.toHaveBeenCalled();
        expect(mocks.queryOne).not.toHaveBeenCalled();
        expect(mocks.withTransaction).toHaveBeenCalledTimes(1);
        expect(clientCalls.map(call => call.text.split(' ').slice(0, 3).join(' '))).toEqual([
            'SELECT id FROM',
            'SELECT id FROM',
            'SELECT COUNT(*) AS',
            'INSERT INTO site_macros'
        ]);
        expect(clientCalls[0]?.text).toContain('SELECT id FROM users WHERE id = $1 FOR UPDATE');
        expect(clientCalls[0]?.values).toEqual([42]);
    });

    it('revalida referências dentro da transação de exclusão após o lock da linha', async () => {
        const lastUse = new Date('2026-05-01T10:00:00Z');
        const createdAt = new Date('2026-04-01T10:00:00Z');
        const references = [{ sheet_id: 7, sheet_name: 'Ficha', section_name: 'Ataques' }];

        function setup(referenceRows: unknown[]) {
            const clientCalls: Array<{ text: string; values: unknown[] }> = [];
            const fakeClient = {
                query: vi.fn(async (text: string, values: unknown[] = []) => {
                    const sql = text.replace(/\s+/g, ' ').trim();

                    clientCalls.push({ text: sql, values });

                    if (sql.startsWith('SELECT id FROM site_macros')) {
                        return { rows: [{ id: 10 }] };
                    }

                    if (sql.startsWith('SELECT s.id AS sheet_id')) {
                        return { rows: referenceRows };
                    }

                    return { rows: [] };
                })
            };

            mocks.query.mockReset();
            mocks.queryOne.mockReset();
            mocks.withTransaction.mockReset();
            mocks.query.mockResolvedValue([]);
            mocks.queryOne.mockResolvedValue({
                id: 10,
                user_id: 42,
                macro_name: 'Golpe',
                document: { version: 1, buttons: [] },
                is_public: false,
                password_hash: null,
                button_count: 0,
                last_use: lastUse,
                created_at: createdAt
            });
            mocks.withTransaction.mockImplementation(async (callback: (client: unknown) => Promise<unknown>) =>
                callback(fakeClient)
            );

            return { service: createMacroService(), clientCalls };
        }

        const raced = setup(references);
        const error = await raced.service
            .deleteMacro(42, 10, { version: lastUse.toISOString() })
            .catch(raised => raised);

        expect(error).toBeInstanceOf(MacroInUseError);
        expect(error.references).toEqual([{ sheetId: 7, sheetName: 'Ficha', sectionName: 'Ataques' }]);
        expect(raced.clientCalls.some(call => call.text.startsWith('DELETE FROM site_macros'))).toBe(false);

        const confirmed = setup(references);
        await expect(
            confirmed.service.deleteMacro(42, 10, {
                version: lastUse.toISOString(),
                confirmReferences: true
            })
        ).resolves.toBeUndefined();
        expect(confirmed.clientCalls.some(call => call.text.startsWith('DELETE FROM site_macros'))).toBe(true);
        expect(
            confirmed.clientCalls.findIndex(call => call.text.startsWith('SELECT id FROM site_macros'))
        ).toBeLessThan(confirmed.clientCalls.findIndex(call => call.text.startsWith('SELECT s.id AS sheet_id')));
    });
});
