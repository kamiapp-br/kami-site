import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SheetAttributes } from '../../shared/types/sheet';

const mocks = vi.hoisted(() => ({
    query: vi.fn(),
    withTransaction: vi.fn()
}));

vi.mock('../../server/utils/database', () => ({
    query: mocks.query,
    queryOne: vi.fn(),
    withTransaction: mocks.withTransaction
}));

import {
    attachSheetMacros,
    createSheetService,
    resolveSheetMacros,
    validateSheetMacroExecution,
    type SheetRow
} from '../../server/services/sheet.service';

function macroAttributes(...macroIds: number[]): SheetAttributes {
    return {
        sections: macroIds.map((macroId, index) => ({
            name: `Macro ${index + 1}`,
            type: 6,
            position: index,
            attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId } }]
        }))
    };
}

describe('resolução de macros na ficha', () => {
    beforeEach(() => {
        mocks.query.mockReset();
    });

    it('resolve documentos do dono, deduplica ids e marca os ausentes', async () => {
        mocks.query.mockResolvedValue([
            {
                id: 10,
                macro_name: 'Golpe',
                document: { version: 1, buttons: [] },
                is_public: true,
                last_use: new Date('2026-05-01T10:00:00Z')
            }
        ]);

        const bindings = await resolveSheetMacros(42, macroAttributes(10, 20, 10));

        expect(bindings).toEqual([
            {
                macroId: 10,
                missing: false,
                macro: {
                    id: 10,
                    name: 'Golpe',
                    isPublic: true,
                    hasPassword: false,
                    document: { version: 1, buttons: [] },
                    updatedAt: '2026-05-01T10:00:00.000Z'
                }
            },
            { macroId: 20, missing: true }
        ]);

        const statement = mocks.query.mock.calls[0]?.[0];
        expect(statement.text).toContain('FROM site_macros');
        expect(statement.text).toContain('WHERE user_id = $1');
        expect(statement.text).toContain('id = ANY($2::int[])');
        expect(statement.values).toEqual([42, [10, 20]]);
    });

    it('anexa macros apenas quando a ficha tem seção Macro', async () => {
        mocks.query.mockResolvedValue([]);

        const withoutMacro = await attachSheetMacros({
            id: 7,
            userId: 42,
            name: 'Ficha',
            isPublic: false,
            hasPassword: false,
            isLegacy: false,
            isLive: false,
            version: '2026-05-01T10:00:00.000Z',
            createdAt: '2026-05-01T10:00:00.000Z',
            updatedAt: '2026-05-01T10:00:00.000Z',
            attributes: { sections: [{ name: 'Info', type: 0, position: 0, attributes: [] }] },
            layout: null
        });

        expect('macros' in withoutMacro).toBe(false);
        expect(mocks.query).not.toHaveBeenCalled();

        const withMacro = await attachSheetMacros({ ...withoutMacro, attributes: macroAttributes(10) });

        expect(withMacro.macros).toEqual([{ macroId: 10, missing: true }]);
    });

    it('resolve vários ids na ordem das seções, misturando presentes e ausentes', async () => {
        mocks.query.mockResolvedValue([
            {
                id: 30,
                macro_name: 'Magia',
                document: { inválido: true },
                is_public: false,
                last_use: new Date('2026-06-02T10:00:00Z')
            },
            {
                id: 10,
                macro_name: 'Golpe',
                document: { version: 1, buttons: [] },
                is_public: false,
                last_use: new Date('2026-06-01T10:00:00Z')
            }
        ]);

        const bindings = await resolveSheetMacros(42, macroAttributes(10, 20, 30));

        expect(bindings).toEqual([
            {
                macroId: 10,
                missing: false,
                macro: {
                    id: 10,
                    name: 'Golpe',
                    isPublic: false,
                    hasPassword: false,
                    document: { version: 1, buttons: [] },
                    updatedAt: '2026-06-01T10:00:00.000Z'
                }
            },
            { macroId: 20, missing: true },
            {
                macroId: 30,
                missing: false,
                macro: {
                    id: 30,
                    name: 'Magia',
                    isPublic: false,
                    hasPassword: false,
                    document: { version: 1, buttons: [] },
                    updatedAt: '2026-06-02T10:00:00.000Z'
                }
            }
        ]);
        expect(mocks.query.mock.calls[0]?.[0].values).toEqual([42, [10, 20, 30]]);
    });

    it('isola os documentos pelo dono da ficha', async () => {
        mocks.query.mockResolvedValue([]);

        const bindings = await resolveSheetMacros(43, macroAttributes(10));

        expect(bindings).toEqual([{ macroId: 10, missing: true }]);
        expect(mocks.query.mock.calls[0]?.[0].values).toEqual([43, [10]]);
        expect(mocks.query.mock.calls[0]?.[0].text).toContain('WHERE user_id = $1');
    });

    it('ignora seções comuns, macros sem referência e ids inválidos', async () => {
        const attributes: SheetAttributes = {
            sections: [
                {
                    name: 'Comum',
                    type: 0,
                    position: 0,
                    attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId: 10 } }]
                },
                {
                    name: 'SemRef',
                    type: 6,
                    position: 1,
                    attributes: []
                },
                {
                    name: 'Zero',
                    type: 6,
                    position: 2,
                    attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId: 0 } }]
                }
            ]
        };

        const resolved = await resolveSheetMacros(42, attributes);

        expect(resolved).toEqual([{ macroId: 0, missing: true }]);
        expect(mocks.query).not.toHaveBeenCalled();

        const attached = await attachSheetMacros({
            id: 7,
            userId: 42,
            name: 'Ficha',
            isPublic: false,
            hasPassword: false,
            isLegacy: false,
            isLive: false,
            version: '2026-05-01T10:00:00.000Z',
            createdAt: '2026-05-01T10:00:00.000Z',
            updatedAt: '2026-05-01T10:00:00.000Z',
            attributes: { sections: [{ name: 'SemRef', type: 6, position: 0, attributes: [] }] },
            layout: null
        });

        expect(attached.macros).toEqual([]);
        expect(mocks.query).not.toHaveBeenCalled();
    });
    it('protege macro privado ou com senha na projeção pública e só libera com cookie válido', async () => {
        const lastUse = new Date('2026-06-01T10:00:00Z');
        const passwordHash = '$2b$12$hash-secreto-do-macro';

        mocks.query.mockResolvedValue([
            {
                id: 10,
                macro_name: 'Público',
                document: { version: 1, buttons: [] },
                is_public: true,
                password_hash: null,
                last_use: lastUse
            },
            {
                id: 20,
                macro_name: 'Privado',
                document: { version: 1, buttons: [{ id: 'b1', name: 'Segredo', blocks: [] }] },
                is_public: false,
                password_hash: null,
                last_use: lastUse
            },
            {
                id: 30,
                macro_name: 'ComSenha',
                document: { version: 1, buttons: [] },
                is_public: true,
                password_hash: passwordHash,
                last_use: lastUse
            }
        ]);

        const withoutCookie = await resolveSheetMacros(42, macroAttributes(10, 20, 30), {
            publicView: true,
            canAccessProtected: () => false
        });

        expect(withoutCookie).toEqual([
            {
                macroId: 10,
                missing: false,
                macro: {
                    id: 10,
                    name: 'Público',
                    isPublic: true,
                    hasPassword: false,
                    document: { version: 1, buttons: [] },
                    updatedAt: lastUse.toISOString()
                }
            },
            { macroId: 20, missing: false, protected: true },
            { macroId: 30, missing: false, protected: true }
        ]);
        expect(JSON.stringify(withoutCookie)).not.toContain('Segredo');
        expect(JSON.stringify(withoutCookie)).not.toContain(passwordHash);
        expect(mocks.query.mock.calls[0]?.[0].text).toContain('password_hash');

        const checked: Array<[number, string | null]> = [];
        const withCookie = await resolveSheetMacros(42, macroAttributes(30), {
            publicView: true,
            canAccessProtected: (macroId, hash) => {
                checked.push([macroId, hash]);
                return true;
            }
        });

        expect(checked).toEqual([[30, passwordHash]]);
        expect(withCookie).toEqual([
            {
                macroId: 30,
                missing: false,
                macro: {
                    id: 30,
                    name: 'ComSenha',
                    isPublic: true,
                    hasPassword: true,
                    document: { version: 1, buttons: [] },
                    updatedAt: lastUse.toISOString()
                }
            }
        ]);
        expect(JSON.stringify(withCookie)).not.toContain(passwordHash);

        const privatePublic = await resolveSheetMacros(42, macroAttributes(20), {
            publicView: true,
            canAccessProtected: () => true
        });

        expect(privatePublic).toEqual([{ macroId: 20, missing: false, protected: true }]);
    });

    it('trava macros referenciados com FOR KEY SHARE antes do UPDATE no PATCH da ficha', async () => {
        const lastUse = new Date('2026-06-01T10:00:00Z');
        const calls: Array<{ text: string; values: unknown[] }> = [];
        const row: SheetRow = {
            id: 7,
            user_id: 42,
            sheet_name: 'Ficha',
            sheet_password: null,
            is_public: false,
            legacy: false,
            attributes: macroAttributes(10),
            sheet_layout: null,
            last_use: lastUse,
            created_at: lastUse,
            is_live: false
        };
        const fakeClient = {
            query: vi.fn(async (text: string, values: unknown[] = []) => {
                const sql = text.replace(/\s+/g, ' ').trim();

                calls.push({ text: sql, values });

                if (sql.startsWith('SELECT id FROM site_macros')) {
                    return { rows: [{ id: 10 }] };
                }

                if (sql.startsWith('UPDATE sheets')) {
                    return { rows: [row] };
                }

                return { rows: [] };
            })
        };

        mocks.withTransaction.mockImplementation(async (callback: (client: unknown) => Promise<unknown>) =>
            callback(fakeClient)
        );

        const service = createSheetService({
            findSheet: vi.fn().mockResolvedValue(row),
            findSheetName: vi.fn().mockResolvedValue(null)
        });
        const detail = await service.updateSheet(42, 7, {
            name: 'Ficha',
            attributes: macroAttributes(10),
            layout: null,
            version: lastUse.toISOString()
        });

        expect(detail.id).toBe(7);
        expect(calls.map(call => call.text.split(' ').slice(0, 3).join(' '))).toEqual([
            'SELECT id FROM',
            'UPDATE sheets s'
        ]);
        expect(calls[0]?.text).toContain('FOR KEY SHARE');
        expect(calls[0]?.values).toEqual([42, [10]]);
    });
});

describe('validação da execução de macro na ficha', () => {
    const input = {
        sheetId: 7,
        sectionName: 'Ataques',
        macroId: 10,
        macroName: 'Golpe',
        buttonId: 'b1'
    };

    it('valida posse, seção, macro e botão em uma única consulta parametrizada', async () => {
        const findRow = vi.fn().mockResolvedValue({ id: 7, is_public: true, macro_public: true, matched: true });

        const target = await validateSheetMacroExecution(42, input, findRow);

        expect(target).toEqual({ id: 7, isPublic: true, matched: true });
        expect(findRow).toHaveBeenCalledTimes(1);

        const statement = findRow.mock.calls[0]?.[0];
        expect(statement.text).toContain('FROM sheets s');
        expect(statement.text).toContain('WHERE s.id = $10');
        expect(statement.text).toContain('AND s.user_id = $11');
        expect(statement.text).toContain('FROM site_macros m');
        expect(statement.text).toContain('m.is_public');
        expect(statement.text).toContain('jsonb_array_elements');
        expect(statement.text).toContain("sec->>'type' = '6'");
        expect(statement.text).toContain("att->>'type' = '7'");
        expect(statement.text).toContain("btn->>'id' =");
        expect(statement.text).not.toContain('Ataques');
        expect(statement.text).not.toContain('Golpe');
        expect(statement.values).toEqual([10, 42, 'Golpe', 'Ataques', '10', 10, 42, 'Golpe', 'b1', 7, 42]);
    });

    it('não marca como pública a execução de macro privado ou com senha mesmo em ficha pública', async () => {
        const findRow = vi.fn().mockResolvedValue({ id: 7, is_public: true, macro_public: false, matched: true });

        await expect(validateSheetMacroExecution(42, input, findRow)).resolves.toEqual({
            id: 7,
            isPublic: false,
            matched: true
        });
    });

    it('devolve null quando a ficha não existe e matched=false quando os metadados divergem', async () => {
        const missing = vi.fn().mockResolvedValue(null);
        const invalid = vi.fn().mockResolvedValue({ id: 7, is_public: false, macro_public: false, matched: false });

        await expect(validateSheetMacroExecution(42, input, missing)).resolves.toBeNull();
        await expect(validateSheetMacroExecution(42, input, invalid)).resolves.toEqual({
            id: 7,
            isPublic: false,
            matched: false
        });
    });
});
