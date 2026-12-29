import { describe, expect, it } from 'vitest';
import type { Query } from '../../server/utils/database';
import { clonePublicSheetSchema } from '../../server/schemas/macro';
import { SheetLimitError, SheetNameTakenError } from '../../server/services/sheet-errors';
import { MacroCloneConfirmationError, MacroLimitError, resolveMacroError } from '../../server/services/macro-errors';
import {
    clonePublicSheet,
    type CloneTransactionClient,
    type CloneTransactionRunner
} from '../../server/services/sheet-clone.service';
import type { SheetRow } from '../../server/services/sheet.service';

const createdAt = new Date('2026-05-01T10:00:00Z');
const lastUse = new Date('2026-10-31T15:30:00Z');

const macroAttributes = {
    sections: [
        {
            name: 'Ataques',
            type: 6,
            position: 0,
            attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId: 10 } }]
        }
    ]
};

function createSourceRow(overrides: Partial<SheetRow> = {}): SheetRow {
    return {
        id: 200,
        user_id: 42,
        sheet_name: 'Pública',
        sheet_password: null,
        is_public: true,
        legacy: false,
        attributes: macroAttributes,
        sheet_layout: null,
        last_use: lastUse,
        created_at: createdAt,
        is_live: false,
        ...overrides
    };
}

function normalizeSql(statement: Query): string {
    return statement.text.replace(/\s+/g, ' ').trim();
}

interface SourceMacroRecord {
    id: number;
    user_id: number;
    macro_name: string;
    document: unknown;
    is_public?: boolean;
    password_hash?: string | null;
}

function createCloneHarness(
    options: {
        sheetCount?: number;
        macroCount?: number;
        takenMacroNames?: string[];
        sheetTaken?: boolean;
        sourceMacros?: SourceMacroRecord[];
        uniqueFailNames?: string[];
        failOnMacroInsertName?: string;
    } = {}
) {
    const calls: Query[] = [];
    let committed = false;
    let rolledBack = false;
    let nextMacroId = 77;
    const insertedMacroNames = new Set(options.takenMacroNames ?? []);
    const uniqueFailNames = new Set(options.uniqueFailNames ?? []);
    const sourceMacros = options.sourceMacros ?? [
        {
            id: 10,
            user_id: 42,
            macro_name: 'Origem',
            document: { version: 1, buttons: [] },
            is_public: true,
            password_hash: null
        }
    ];

    const client: CloneTransactionClient = {
        async query(text: string, values: unknown[] = []) {
            const sql = text.replace(/\s+/g, ' ').trim();
            calls.push({ text, values });

            if (sql.startsWith('SELECT id FROM users')) {
                return { rows: [{ id: values[0] }] };
            }

            if (sql.startsWith('SELECT id FROM sheets')) {
                return { rows: options.sheetTaken ? [{ id: 9 }] : [] };
            }

            if (sql.startsWith('SELECT COUNT(*) AS total FROM sheets')) {
                return { rows: [{ total: String(options.sheetCount ?? 0) }] };
            }

            if (sql.startsWith('SELECT COUNT(*) AS total FROM site_macros')) {
                return { rows: [{ total: String(options.macroCount ?? 0) }] };
            }

            if (sql.startsWith('SELECT id, macro_name, document, is_public, password_hash FROM site_macros')) {
                const macroId = Number(values[0]);
                const ownerId = Number(values[1]);
                const found = sourceMacros.find(macro => macro.id === macroId && macro.user_id === ownerId);

                return {
                    rows: found
                        ? [
                              {
                                  id: found.id,
                                  macro_name: found.macro_name,
                                  document: found.document,
                                  is_public: found.is_public ?? true,
                                  password_hash: found.password_hash ?? null
                              }
                          ]
                        : []
                };
            }

            if (sql.startsWith('SELECT id FROM site_macros')) {
                const candidate = String(values[1]);

                return { rows: insertedMacroNames.has(candidate) ? [{ id: 1 }] : [] };
            }

            if (sql.startsWith('INSERT INTO site_macros')) {
                const name = String(values[1]);

                if (options.failOnMacroInsertName === name) {
                    throw new Error('falha simulada no insert da macro');
                }

                if (uniqueFailNames.has(name)) {
                    uniqueFailNames.delete(name);
                    throw Object.assign(new Error('colisão única simulada'), { code: '23505' });
                }

                const id = nextMacroId;
                nextMacroId += 1;
                insertedMacroNames.add(name);

                return {
                    rows: [
                        {
                            id,
                            user_id: values[0],
                            macro_name: name,
                            document: JSON.parse(String(values[2])),
                            is_public: false,
                            password_hash: null,
                            last_use: lastUse,
                            created_at: createdAt
                        }
                    ]
                };
            }

            if (sql.startsWith('INSERT INTO sheets')) {
                return {
                    rows: [
                        {
                            id: 301,
                            user_id: values[0],
                            sheet_name: values[1],
                            sheet_password: null,
                            is_public: false,
                            legacy: false,
                            attributes: JSON.parse(String(values[2])),
                            sheet_layout: values[3] === null ? null : JSON.parse(String(values[3])),
                            last_use: lastUse,
                            created_at: createdAt,
                            is_live: false
                        }
                    ]
                };
            }

            return { rows: [] };
        }
    };

    const withTransaction: CloneTransactionRunner = async callback => {
        try {
            const result = await callback(client);
            committed = true;
            return result;
        } catch (error) {
            rolledBack = true;
            throw error;
        }
    };

    return {
        withTransaction,
        calls,
        isCommitted: () => committed,
        isRolledBack: () => rolledBack
    };
}

describe('clonagem de ficha pública com macros', () => {
    it('exige confirmação quando a ficha usa documentos Macro', async () => {
        const harness = createCloneHarness();

        await expect(
            clonePublicSheet(
                {
                    requesterId: 5,
                    isPremium: false,
                    source: createSourceRow(),
                    name: 'Cópia'
                },
                { withTransaction: harness.withTransaction }
            )
        ).rejects.toBeInstanceOf(MacroCloneConfirmationError);
        expect(harness.calls).toHaveLength(0);
    });

    it('clona a macro pública sem senha, atualiza a referência e salva a ficha nova', async () => {
        const harness = createCloneHarness({
            takenMacroNames: ['Cópia - Ataques', 'Cópia - Ataques (cópia)']
        });
        const result = await clonePublicSheet(
            {
                requesterId: 5,
                isPremium: false,
                source: createSourceRow(),
                name: 'Cópia',
                confirmMacroClones: true
            },
            { withTransaction: harness.withTransaction }
        );

        expect(result.sheet).toMatchObject({
            id: 301,
            userId: 5,
            name: 'Cópia',
            isPublic: false,
            hasPassword: false,
            isLegacy: false
        });
        expect(result.sheet.attributes.sections[0]?.attributes[0]?.value).toEqual({
            macroId: 77
        });
        expect(result.clonedMacros).toEqual([
            expect.objectContaining({
                id: 77,
                name: 'Cópia - Ataques (cópia 2)',
                isPublic: false,
                hasPassword: false
            })
        ]);
        expect(result.omittedMacros).toBe(0);
        expect(harness.isCommitted()).toBe(true);

        const lock = harness.calls.find(call => normalizeSql(call).startsWith('SELECT id FROM users'));
        expect(lock?.text).toContain('FOR UPDATE');
        const macroInsert = harness.calls.find(call => normalizeSql(call).startsWith('INSERT INTO site_macros'));
        expect(macroInsert?.values).toEqual([
            5,
            'Cópia - Ataques (cópia 2)',
            JSON.stringify({ version: 1, buttons: [] })
        ]);
        const sheetInsert = harness.calls.find(call => normalizeSql(call).startsWith('INSERT INTO sheets'));
        expect(sheetInsert?.values[0]).toBe(5);
        expect(sheetInsert?.values[1]).toBe('Cópia');
    });

    it('recusa por cota de macros antes de criar qualquer registro', async () => {
        const harness = createCloneHarness({ macroCount: 100 });

        await expect(
            clonePublicSheet(
                {
                    requesterId: 5,
                    isPremium: false,
                    source: createSourceRow(),
                    name: 'Cópia',
                    confirmMacroClones: true
                },
                { withTransaction: harness.withTransaction }
            )
        ).rejects.toBeInstanceOf(MacroLimitError);
        expect(harness.isRolledBack()).toBe(true);
        expect(harness.calls.some(call => normalizeSql(call).startsWith('INSERT '))).toBe(false);
    });

    it('exige confirmação informando a quantidade de seções Macro (1 e 2)', async () => {
        const single = createCloneHarness();

        const singular = await clonePublicSheet(
            {
                requesterId: 5,
                isPremium: false,
                source: createSourceRow(),
                name: 'Cópia'
            },
            { withTransaction: single.withTransaction }
        ).catch(raised => raised);

        expect(singular).toBeInstanceOf(MacroCloneConfirmationError);
        expect(singular.message).toBe('Esta ficha usa 1 documento Macro. Confirme a clonagem para continuar.');
        expect(resolveMacroError(singular)?.response.code).toBe('macro_clone_confirmation_required');
        expect(single.calls).toHaveLength(0);

        const double = createCloneHarness();

        const plural = await clonePublicSheet(
            {
                requesterId: 5,
                isPremium: false,
                source: createSourceRow({
                    attributes: {
                        sections: [
                            {
                                name: 'Ataques',
                                type: 6,
                                position: 0,
                                attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId: 10 } }]
                            },
                            {
                                name: 'Magias',
                                type: 6,
                                position: 1,
                                attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId: 20 } }]
                            }
                        ]
                    }
                }),
                name: 'Cópia'
            },
            { withTransaction: double.withTransaction }
        ).catch(raised => raised);

        expect(plural).toBeInstanceOf(MacroCloneConfirmationError);
        expect(plural.message).toBe('Esta ficha usa 2 documentos Macro. Confirme a clonagem para continuar.');
        expect(resolveMacroError(plural)?.response.code).toBe('macro_clone_confirmation_required');
        expect(double.calls).toHaveLength(0);
    });

    it('clona duas seções Macro com referências novas e documentos privados sem senha', async () => {
        const harness = createCloneHarness({
            sourceMacros: [
                {
                    id: 10,
                    user_id: 42,
                    macro_name: 'Origem',
                    document: { version: 1, buttons: [] },
                    is_public: true,
                    password_hash: null
                },
                {
                    id: 20,
                    user_id: 42,
                    macro_name: 'Outra',
                    document: { version: 1, buttons: [] },
                    is_public: true,
                    password_hash: null
                }
            ]
        });
        const result = await clonePublicSheet(
            {
                requesterId: 5,
                isPremium: false,
                source: createSourceRow({
                    attributes: {
                        sections: [
                            {
                                name: 'Ataques',
                                type: 6,
                                position: 0,
                                attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId: 10 } }]
                            },
                            {
                                name: 'Magias',
                                type: 6,
                                position: 1,
                                attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId: 20 } }]
                            }
                        ]
                    }
                }),
                name: 'Cópia',
                confirmMacroClones: true
            },
            { withTransaction: harness.withTransaction }
        );

        expect(result.clonedMacros.map(macro => macro.name)).toEqual(['Cópia - Ataques', 'Cópia - Magias']);
        expect(result.clonedMacros.map(macro => macro.id)).toEqual([77, 78]);
        expect(result.clonedMacros.every(macro => !macro.isPublic && !macro.hasPassword)).toBe(true);
        expect(result.sheet.attributes.sections[0]?.attributes[0]?.value).toEqual({ macroId: 77 });
        expect(result.sheet.attributes.sections[1]?.attributes[0]?.value).toEqual({ macroId: 78 });
        expect(result.sheet.isPublic).toBe(false);
        expect(result.sheet.hasPassword).toBe(false);

        const macroInserts = harness.calls.filter(call => normalizeSql(call).startsWith('INSERT INTO site_macros'));

        expect(macroInserts).toHaveLength(2);
        for (const insert of macroInserts) {
            expect(insert.values).toHaveLength(3);
            expect(normalizeSql(insert)).toContain('FALSE, NULL');
        }
        expect(harness.isCommitted()).toBe(true);
    });

    it('faz rollback quando falta cota de fichas e não consulta cota de macros', async () => {
        const harness = createCloneHarness({ sheetCount: 30 });

        await expect(
            clonePublicSheet(
                {
                    requesterId: 5,
                    isPremium: false,
                    source: createSourceRow(),
                    name: 'Cópia',
                    confirmMacroClones: true
                },
                { withTransaction: harness.withTransaction }
            )
        ).rejects.toBeInstanceOf(SheetLimitError);
        expect(harness.isRolledBack()).toBe(true);
        expect(harness.isCommitted()).toBe(false);
        expect(harness.calls.some(call => normalizeSql(call).startsWith('INSERT '))).toBe(false);
        expect(
            harness.calls.some(call => normalizeSql(call).startsWith('SELECT COUNT(*) AS total FROM site_macros'))
        ).toBe(false);
    });

    it('checa cota de macros somando todas as seções clonadas e libera premium', async () => {
        const twoSections = {
            sections: [
                {
                    name: 'Ataques',
                    type: 6,
                    position: 0,
                    attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId: 10 } }]
                },
                {
                    name: 'Magias',
                    type: 6,
                    position: 1,
                    attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId: 20 } }]
                }
            ]
        };
        const sourceMacros = [
            {
                id: 10,
                user_id: 42,
                macro_name: 'Origem',
                document: { version: 1, buttons: [] },
                is_public: true,
                password_hash: null
            },
            {
                id: 20,
                user_id: 42,
                macro_name: 'Outra',
                document: { version: 1, buttons: [] },
                is_public: true,
                password_hash: null
            }
        ];
        const over = createCloneHarness({ macroCount: 99, sourceMacros });

        await expect(
            clonePublicSheet(
                {
                    requesterId: 5,
                    isPremium: false,
                    source: createSourceRow({ attributes: twoSections }),
                    name: 'Cópia',
                    confirmMacroClones: true
                },
                { withTransaction: over.withTransaction }
            )
        ).rejects.toBeInstanceOf(MacroLimitError);
        expect(over.isRolledBack()).toBe(true);
        expect(over.calls.some(call => normalizeSql(call).startsWith('INSERT '))).toBe(false);

        const exact = createCloneHarness({ macroCount: 98, sourceMacros });
        const exactResult = await clonePublicSheet(
            {
                requesterId: 5,
                isPremium: false,
                source: createSourceRow({ attributes: twoSections }),
                name: 'Cópia',
                confirmMacroClones: true
            },
            { withTransaction: exact.withTransaction }
        );

        expect(exactResult.clonedMacros).toHaveLength(2);
        expect(exact.isCommitted()).toBe(true);

        const premium = createCloneHarness({ macroCount: 100, sourceMacros });
        const premiumResult = await clonePublicSheet(
            {
                requesterId: 5,
                isPremium: true,
                source: createSourceRow({ attributes: twoSections }),
                name: 'Cópia',
                confirmMacroClones: true
            },
            { withTransaction: premium.withTransaction }
        );

        expect(premiumResult.clonedMacros).toHaveLength(2);
        expect(premium.isCommitted()).toBe(true);
    });

    it('faz rollback quando o insert de uma macro falha no meio', async () => {
        const harness = createCloneHarness({
            sourceMacros: [
                {
                    id: 10,
                    user_id: 42,
                    macro_name: 'Origem',
                    document: { version: 1, buttons: [] },
                    is_public: true,
                    password_hash: null
                },
                {
                    id: 20,
                    user_id: 42,
                    macro_name: 'Outra',
                    document: { version: 1, buttons: [] },
                    is_public: true,
                    password_hash: null
                }
            ],
            failOnMacroInsertName: 'Cópia - Magias'
        });

        await expect(
            clonePublicSheet(
                {
                    requesterId: 5,
                    isPremium: false,
                    source: createSourceRow({
                        attributes: {
                            sections: [
                                {
                                    name: 'Ataques',
                                    type: 6,
                                    position: 0,
                                    attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId: 10 } }]
                                },
                                {
                                    name: 'Magias',
                                    type: 6,
                                    position: 1,
                                    attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId: 20 } }]
                                }
                            ]
                        }
                    }),
                    name: 'Cópia',
                    confirmMacroClones: true
                },
                { withTransaction: harness.withTransaction }
            )
        ).rejects.toThrow('falha simulada no insert da macro');
        expect(harness.isRolledBack()).toBe(true);
        expect(harness.isCommitted()).toBe(false);
        expect(
            harness.calls
                .filter(call => normalizeSql(call).startsWith('INSERT INTO site_macros'))
                .map(call => call.values[1])
        ).toEqual(['Cópia - Ataques', 'Cópia - Magias']);
        expect(harness.calls.some(call => normalizeSql(call).startsWith('INSERT INTO sheets'))).toBe(false);
    });

    it('mantém o macroId original quando o documento de origem não existe mais', async () => {
        const harness = createCloneHarness({ sourceMacros: [] });
        const result = await clonePublicSheet(
            {
                requesterId: 5,
                isPremium: false,
                source: createSourceRow({
                    attributes: {
                        sections: [
                            {
                                name: 'Ataques',
                                type: 6,
                                position: 0,
                                attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId: 10 } }]
                            }
                        ]
                    }
                }),
                name: 'Cópia',
                confirmMacroClones: true
            },
            { withTransaction: harness.withTransaction }
        );

        expect(result.clonedMacros).toEqual([]);
        expect(result.omittedMacros).toBe(1);
        expect(result.sheet.attributes.sections[0]?.attributes[0]?.value).toEqual({ macroId: 10 });
        expect(harness.calls.some(call => normalizeSql(call).startsWith('INSERT INTO site_macros'))).toBe(false);
        expect(harness.isCommitted()).toBe(true);
    });

    it('omite macros privadas e com senha sem cookie válido sem consumir cota', async () => {
        const harness = createCloneHarness({
            macroCount: 100,
            sourceMacros: [
                {
                    id: 10,
                    user_id: 42,
                    macro_name: 'Privada',
                    document: { version: 1, buttons: [] },
                    is_public: false,
                    password_hash: null
                },
                {
                    id: 20,
                    user_id: 42,
                    macro_name: 'ComSenha',
                    document: { version: 1, buttons: [] },
                    is_public: true,
                    password_hash: '$2b$12$hash-origem'
                }
            ]
        });
        const result = await clonePublicSheet(
            {
                requesterId: 5,
                isPremium: false,
                source: createSourceRow({
                    attributes: {
                        sections: [
                            {
                                name: 'Ataques',
                                type: 6,
                                position: 0,
                                attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId: 10 } }]
                            },
                            {
                                name: 'Magias',
                                type: 6,
                                position: 1,
                                attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId: 20 } }]
                            }
                        ]
                    }
                }),
                name: 'Cópia',
                confirmMacroClones: true,
                canAccessProtected: () => false
            },
            { withTransaction: harness.withTransaction }
        );

        expect(result.clonedMacros).toEqual([]);
        expect(result.omittedMacros).toBe(2);
        expect(result.sheet.attributes.sections.map(section => section.attributes[0]?.value)).toEqual([
            { macroId: 10 },
            { macroId: 20 }
        ]);
        expect(harness.calls.some(call => normalizeSql(call).startsWith('INSERT INTO site_macros'))).toBe(false);
        expect(
            harness.calls.some(call => normalizeSql(call).startsWith('SELECT COUNT(*) AS total FROM site_macros'))
        ).toBe(false);
        expect(harness.isCommitted()).toBe(true);
    });

    it('clona macro pública com senha somente quando o cookie do macro é validado', async () => {
        const sourceMacros = [
            {
                id: 10,
                user_id: 42,
                macro_name: 'ComSenha',
                document: { version: 1, buttons: [] },
                is_public: true,
                password_hash: '$2b$12$hash-origem'
            }
        ];
        const allowed = createCloneHarness({ sourceMacros });
        const checked: Array<[number, string | null]> = [];
        const result = await clonePublicSheet(
            {
                requesterId: 5,
                isPremium: false,
                source: createSourceRow(),
                name: 'Cópia',
                confirmMacroClones: true,
                canAccessProtected: (macroId, passwordHash) => {
                    checked.push([macroId, passwordHash]);
                    return true;
                }
            },
            { withTransaction: allowed.withTransaction }
        );

        expect(checked).toEqual([[10, '$2b$12$hash-origem']]);
        expect(result.clonedMacros).toHaveLength(1);
        expect(result.omittedMacros).toBe(0);
        expect(JSON.stringify(result)).not.toContain('hash-origem');
        expect(allowed.isCommitted()).toBe(true);

        const denied = createCloneHarness({ sourceMacros });
        const deniedResult = await clonePublicSheet(
            {
                requesterId: 5,
                isPremium: false,
                source: createSourceRow(),
                name: 'Cópia',
                confirmMacroClones: true,
                canAccessProtected: () => false
            },
            { withTransaction: denied.withTransaction }
        );

        expect(deniedResult.clonedMacros).toEqual([]);
        expect(deniedResult.omittedMacros).toBe(1);
        expect(denied.calls.some(call => normalizeSql(call).startsWith('INSERT INTO site_macros'))).toBe(false);
    });

    it('conta na cota apenas os clones efetivos quando parte dos macros é omitida', async () => {
        const harness = createCloneHarness({
            macroCount: 99,
            sourceMacros: [
                {
                    id: 10,
                    user_id: 42,
                    macro_name: 'Privada',
                    document: { version: 1, buttons: [] },
                    is_public: false,
                    password_hash: null
                },
                {
                    id: 20,
                    user_id: 42,
                    macro_name: 'Pública',
                    document: { version: 1, buttons: [] },
                    is_public: true,
                    password_hash: null
                }
            ]
        });
        const result = await clonePublicSheet(
            {
                requesterId: 5,
                isPremium: false,
                source: createSourceRow({
                    attributes: {
                        sections: [
                            {
                                name: 'Ataques',
                                type: 6,
                                position: 0,
                                attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId: 10 } }]
                            },
                            {
                                name: 'Magias',
                                type: 6,
                                position: 1,
                                attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId: 20 } }]
                            }
                        ]
                    }
                }),
                name: 'Cópia',
                confirmMacroClones: true
            },
            { withTransaction: harness.withTransaction }
        );

        expect(result.clonedMacros).toHaveLength(1);
        expect(result.omittedMacros).toBe(1);
        expect(harness.isCommitted()).toBe(true);
    });

    it('trunca o nome padrão Ficha - Seção no limite de 64 caracteres', async () => {
        const longSectionName = `Seção ${'X'.repeat(60)}`;
        const harness = createCloneHarness();
        const result = await clonePublicSheet(
            {
                requesterId: 5,
                isPremium: false,
                source: createSourceRow({
                    attributes: {
                        sections: [
                            {
                                name: longSectionName,
                                type: 6,
                                position: 0,
                                attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId: 10 } }]
                            }
                        ]
                    }
                }),
                name: 'Cópia',
                confirmMacroClones: true
            },
            { withTransaction: harness.withTransaction }
        );
        const base = `Cópia - ${longSectionName}`;

        expect(base.length).toBeGreaterThan(64);
        expect(result.clonedMacros[0]?.name).toHaveLength(64);
        expect(result.clonedMacros[0]?.name).toBe(base.slice(0, 64));
        expect(result.clonedMacros[0]?.name.endsWith('(cópia)')).toBe(false);
    });

    it('sanitiza nome de macro clonado de ficha pública', async () => {
        const harness = createCloneHarness();
        const result = await clonePublicSheet(
            {
                requesterId: 5,
                isPremium: false,
                source: createSourceRow({
                    attributes: {
                        sections: [
                            {
                                name: 'Seção\u0007',
                                type: 6,
                                position: 0,
                                attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId: 10 } }]
                            }
                        ]
                    }
                }),
                name: 'A/B? C#D',
                confirmMacroClones: true
            },
            { withTransaction: harness.withTransaction }
        );

        expect(result.clonedMacros[0]?.name).toBe('A B C D - Seção');
        expect(result.clonedMacros[0]?.name).not.toMatch(/[/\\?#\u0000-\u001F]/);
    });

    it('normaliza layout da seção Macro e ficha legada', async () => {
        const withLayout = createCloneHarness();
        const layoutResult = await clonePublicSheet(
            {
                requesterId: 5,
                isPremium: false,
                source: createSourceRow({
                    sheet_layout: {
                        sections: {
                            Ataques: {
                                columns: 5,
                                rows: 3,
                                dense: true,
                                attributes: { Documento: { span: 2, rows: 2 } },
                                span: 7
                            }
                        }
                    }
                }),
                name: 'Cópia',
                confirmMacroClones: true
            },
            { withTransaction: withLayout.withTransaction }
        );
        const sheetInsert = withLayout.calls.find(call => normalizeSql(call).startsWith('INSERT INTO sheets'));

        expect(layoutResult.sheet.layout).toEqual({
            sections: { Ataques: { columns: 1, attributes: {}, span: 7 } }
        });
        expect(JSON.parse(String(sheetInsert?.values[3]))).toEqual(layoutResult.sheet.layout);

        const legacy = createCloneHarness();
        const legacyResult = await clonePublicSheet(
            {
                requesterId: 5,
                isPremium: false,
                source: createSourceRow({
                    legacy: true,
                    attributes: { Força: 12, Nota: 'ok' },
                    sheet_layout: null
                }),
                name: 'Legado'
            },
            { withTransaction: legacy.withTransaction }
        );
        const legacyInsert = legacy.calls.find(call => normalizeSql(call).startsWith('INSERT INTO sheets'));

        expect(legacyResult.sheet.isLegacy).toBe(false);
        expect(legacyResult.sheet.attributes).toEqual({
            sections: [
                {
                    name: 'Info',
                    type: 0,
                    position: 0,
                    attributes: [
                        { name: 'Força', type: 0, position: 0, value: '12' },
                        { name: 'Nota', type: 0, position: 1, value: 'ok' }
                    ]
                }
            ]
        });
        expect(JSON.parse(String(legacyInsert?.values[2]))).toEqual(legacyResult.sheet.attributes);
        expect(legacy.calls.some(call => normalizeSql(call).startsWith('INSERT INTO site_macros'))).toBe(false);
        expect(legacy.calls.some(call => normalizeSql(call).startsWith('SELECT id, macro_name, document'))).toBe(false);
    });

    it('clona ficha sem seção Macro sem tocar em documentos Macro', async () => {
        const harness = createCloneHarness();
        const result = await clonePublicSheet(
            {
                requesterId: 5,
                isPremium: false,
                source: createSourceRow({
                    attributes: {
                        sections: [
                            {
                                name: 'Info',
                                type: 0,
                                position: 0,
                                attributes: [{ name: 'Força', type: 0, position: 0, value: '12' }]
                            }
                        ]
                    }
                }),
                name: 'Sem Macro'
            },
            { withTransaction: harness.withTransaction }
        );

        expect(result.clonedMacros).toEqual([]);
        expect(result.sheet.attributes).toEqual({
            sections: [
                {
                    name: 'Info',
                    type: 0,
                    position: 0,
                    attributes: [{ name: 'Força', type: 0, position: 0, value: '12' }]
                }
            ]
        });
        expect(result.sheet.isPublic).toBe(false);
        expect(result.sheet.hasPassword).toBe(false);
        expect(harness.calls.some(call => normalizeSql(call).startsWith('INSERT INTO site_macros'))).toBe(false);
        expect(harness.calls.some(call => normalizeSql(call).startsWith('SELECT id, macro_name, document'))).toBe(
            false
        );
        expect(harness.isCommitted()).toBe(true);
    });

    it('retenta o nome da macro quando o insert colide com 23505', async () => {
        const harness = createCloneHarness({
            uniqueFailNames: ['Cópia - Ataques']
        });
        const result = await clonePublicSheet(
            {
                requesterId: 5,
                isPremium: false,
                source: createSourceRow(),
                name: 'Cópia',
                confirmMacroClones: true
            },
            { withTransaction: harness.withTransaction }
        );
        const attempts = harness.calls
            .filter(call => normalizeSql(call).startsWith('INSERT INTO site_macros'))
            .map(call => call.values[1]);

        expect(attempts).toEqual(['Cópia - Ataques', 'Cópia - Ataques (cópia)']);
        expect(result.clonedMacros[0]?.name).toBe('Cópia - Ataques (cópia)');
        expect(result.clonedMacros[0]?.id).toBe(77);
        expect(harness.isCommitted()).toBe(true);
    });

    it('rejeita nome de ficha já usado e faz rollback sem criar nada', async () => {
        const harness = createCloneHarness({ sheetTaken: true });

        await expect(
            clonePublicSheet(
                {
                    requesterId: 5,
                    isPremium: false,
                    source: createSourceRow({
                        attributes: {
                            sections: [
                                {
                                    name: 'Info',
                                    type: 0,
                                    position: 0,
                                    attributes: [{ name: 'Força', type: 0, position: 0, value: '12' }]
                                }
                            ]
                        }
                    }),
                    name: 'Cópia'
                },
                { withTransaction: harness.withTransaction }
            )
        ).rejects.toBeInstanceOf(SheetNameTakenError);
        expect(harness.isRolledBack()).toBe(true);
        expect(harness.calls.some(call => normalizeSql(call).startsWith('INSERT '))).toBe(false);
    });
});

describe('schema do body de clonagem de ficha pública', () => {
    it('aceita nome válido com confirmação opcional e recusa nome inválido', () => {
        expect(clonePublicSheetSchema.safeParse({ name: 'Cópia' }).success).toBe(true);
        expect(clonePublicSheetSchema.safeParse({ name: '  Cópia  ', confirmMacroClones: true }).success).toBe(true);
        expect(clonePublicSheetSchema.safeParse({ name: 'ficha de $uilson' }).success).toBe(false);
        expect(clonePublicSheetSchema.safeParse({ name: '50% de desconto' }).success).toBe(false);
        expect(clonePublicSheetSchema.safeParse({ name: "apóstrofo '" }).success).toBe(false);
        expect(clonePublicSheetSchema.safeParse({ name: 'x'.repeat(33) }).success).toBe(false);
        expect(clonePublicSheetSchema.safeParse({ name: '   ' }).success).toBe(false);
        expect(clonePublicSheetSchema.safeParse({}).success).toBe(false);
        expect(clonePublicSheetSchema.safeParse({ name: 'Cópia', confirmMacroClones: 'sim' }).success).toBe(false);
    });
});
