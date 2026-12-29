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

describe('listagem de macros sem documento', () => {
    it('seleciona button_count no SQL em vez da coluna document', async () => {
        mocks.query.mockResolvedValue([
            {
                id: 10,
                user_id: 42,
                macro_name: 'Golpe',
                is_public: true,
                password_hash: 'hash',
                button_count: '3',
                last_use: new Date('2026-05-01T10:00:00Z'),
                created_at: new Date('2026-04-01T10:00:00Z')
            }
        ]);

        const service = createMacroService();
        const items = await service.list(42);

        expect(items).toEqual([
            {
                id: 10,
                userId: 42,
                name: 'Golpe',
                isPublic: true,
                hasPassword: true,
                buttonCount: 3,
                updatedAt: '2026-05-01T10:00:00.000Z',
                createdAt: '2026-04-01T10:00:00.000Z'
            }
        ]);

        const statement = mocks.query.mock.calls[0]?.[0];
        expect(statement.text).toContain('AS button_count');
        expect(statement.text).toContain("document->'buttons'");
        expect(statement.text).not.toMatch(/,\s*document\s*,/);
        expect(statement.text).not.toMatch(/SELECT\s+document\b/i);
    });
});
