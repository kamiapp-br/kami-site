import { hash } from 'bcryptjs';
import { describe, expect, it } from 'vitest';
import { macroSharingSchema } from '../../server/schemas/macro';
import { verifyMacroPassword } from '../../server/services/public-macro.service';
import {
    coerceMacroDocument,
    macroButtonSchema,
    macroDocumentSchema,
    normalizeStoredDocument,
    parseMacroButtonJson
} from '../../shared/macros/program';
import { executeMacro } from '../../shared/macros/interpreter';
import type { MacroButton } from '../../shared/types/macro';
import type { SheetAttributes } from '../../shared/types/sheet';

function button(blocks: MacroButton['blocks']): MacroButton {
    return { id: 'b1', name: 'Teste', blocks };
}

function createSheet(overrides: Partial<SheetAttributes> = {}): SheetAttributes {
    return {
        sections: [
            {
                name: 'Atributos',
                type: 0,
                position: 0,
                attributes: [
                    { name: 'Força', type: 1, value: '12', position: 0 },
                    { name: 'Notas', type: 0, value: 'Antes', position: 1 },
                    {
                        name: 'Itens',
                        type: 3,
                        value: { items: [{ name: 'Poção', quantity: '2' }] },
                        position: 2
                    },
                    {
                        name: 'Mapa',
                        type: 6,
                        value: {
                            columns: ['Nome', 'Nota'],
                            rows: [
                                ['Sala 1', 'vazia'],
                                ['Sala 2', 'armadilha']
                            ]
                        },
                        position: 3
                    }
                ]
            }
        ],
        ...overrides
    };
}

describe('segurança do schema de macros', () => {
    it('rejeita aninhamento profundo sem lançar RangeError', () => {
        let deepIf: unknown = { t: 'say', value: { t: 'text', v: 'fim' } };

        for (let level = 0; level < 2000; level += 1) {
            deepIf = { t: 'if', cond: { t: 'bool', v: true }, then: [deepIf] };
        }

        const document = {
            version: 1,
            buttons: [{ id: 'b1', name: 'Deep', blocks: [deepIf] }]
        };

        expect(() => macroDocumentSchema.safeParse(document)).not.toThrow();
        expect(macroDocumentSchema.safeParse(document).success).toBe(false);

        let deepUnary: unknown = { t: 'num', v: 1 };

        for (let level = 0; level < 2000; level += 1) {
            deepUnary = { t: 'unary', op: 'neg', v: deepUnary };
        }

        const deepButton = {
            id: 'b1',
            name: 'Deep',
            blocks: [{ t: 'result', value: deepUnary }]
        };

        expect(() => macroButtonSchema.safeParse(deepButton)).not.toThrow();
        expect(macroButtonSchema.safeParse(deepButton).success).toBe(false);

        let unaryJson = '{"t":"num","v":1}';

        for (let level = 0; level < 2000; level += 1) {
            unaryJson = `{"t":"unary","op":"neg","v":${unaryJson}}`;
        }

        const parsed = parseMacroButtonJson(`{"id":"b1","name":"Deep","blocks":[{"t":"result","value":${unaryJson}}]}`);

        expect(parsed.ok).toBe(false);
        expect(() => coerceMacroDocument(document)).not.toThrow();
        expect(coerceMacroDocument(document)).toEqual({ version: 1, buttons: [] });
        expect(() => normalizeStoredDocument(document)).not.toThrow();
        expect(normalizeStoredDocument(document)).toEqual({
            version: 1,
            buttons: []
        });
    });
});

describe('senha de macro', () => {
    it('exige mínimo de 8 na criação/alteração e mantém senha legada curta verificável no acesso', async () => {
        const version = '2026-11-01T10:00:00.000Z';

        expect(macroSharingSchema.safeParse({ version, isPublic: true, password: '1234567' }).success).toBe(false);
        expect(macroSharingSchema.safeParse({ version, isPublic: true, password: '12345678' }).success).toBe(true);

        const legacyHash = await hash('abcd', 4);

        await expect(verifyMacroPassword(legacyHash, 'abcd')).resolves.toBe(true);
        await expect(verifyMacroPassword(legacyHash, 'errada')).resolves.toBe(false);
    });
});

describe('segurança do interpretador de macros', () => {
    it('limita o crescimento de concatenações em 4096 caracteres', () => {
        const tooLong = executeMacro({
            button: button([
                {
                    t: 'result',
                    value: {
                        t: 'concat',
                        sep: '',
                        parts: [
                            { t: 'text', v: 'x'.repeat(4096) },
                            { t: 'text', v: 'y' }
                        ]
                    }
                }
            ])
        });
        const exact = executeMacro({
            button: button([
                {
                    t: 'result',
                    value: {
                        t: 'concat',
                        sep: '',
                        parts: [
                            { t: 'text', v: 'x'.repeat(4095) },
                            { t: 'text', v: 'y' }
                        ]
                    }
                }
            ])
        });

        expect(tooLong.status).toBe('error');
        expect(tooLong.error).toContain('limite de 4096');
        expect(exact.status).toBe('ok');
        expect(exact.resultText).toHaveLength(4096);
    });

    it('rejeita números inseguros em set_number e quantidade de lista', () => {
        for (const unsafe of [1e21, Number('9007199254740993')]) {
            const setNumber = executeMacro({
                button: button([
                    {
                        t: 'set_number',
                        target: { section: 'Atributos', attribute: 'Força' },
                        value: { t: 'num', v: unsafe }
                    }
                ]),
                sheet: createSheet()
            });
            const addItem = executeMacro({
                button: button([
                    {
                        t: 'add_item',
                        target: { section: 'Atributos', attribute: 'Itens' },
                        name: { t: 'text', v: 'Poção' },
                        quantity: { t: 'num', v: unsafe }
                    }
                ]),
                sheet: createSheet()
            });

            expect(setNumber.status).toBe('error');
            expect(setNumber.error).toContain('limite seguro');
            expect(addItem.status).toBe('error');
            expect(addItem.error).toContain('limite seguro');
        }
    });

    it('rejeita célula de tabela com linha ou coluna não inteira', () => {
        const fractionalRow = executeMacro({
            button: button([
                {
                    t: 'set_table_cell',
                    target: { section: 'Atributos', attribute: 'Mapa' },
                    row: { t: 'num', v: 1.5 },
                    column: { t: 'text', v: 'Nota' },
                    value: { t: 'text', v: 'x' }
                }
            ]),
            sheet: createSheet()
        });
        const fractionalColumn = executeMacro({
            button: button([
                {
                    t: 'set_table_cell',
                    target: { section: 'Atributos', attribute: 'Mapa' },
                    row: { t: 'num', v: 1 },
                    column: { t: 'num', v: 1.5 },
                    value: { t: 'text', v: 'x' }
                }
            ]),
            sheet: createSheet()
        });
        const nanRow = executeMacro({
            button: button([
                {
                    t: 'set_table_cell',
                    target: { section: 'Atributos', attribute: 'Mapa' },
                    row: { t: 'num', v: Number.NaN },
                    column: { t: 'text', v: 'Nota' },
                    value: { t: 'text', v: 'x' }
                }
            ]),
            sheet: createSheet()
        });
        const longColumn = executeMacro({
            button: button([
                {
                    t: 'set_table_cell',
                    target: { section: 'Atributos', attribute: 'Mapa' },
                    row: { t: 'num', v: 1 },
                    column: { t: 'text', v: 'z'.repeat(4000) },
                    value: { t: 'text', v: 'x' }
                }
            ]),
            sheet: createSheet()
        });

        for (const result of [fractionalRow, fractionalColumn, nanRow]) {
            expect(result.status).toBe('error');
        }

        expect(fractionalRow.error).toContain('inteiro');
        expect(fractionalColumn.error).toContain('inteiro');
        expect(longColumn.status).toBe('error');
        expect(longColumn.error?.length ?? 0).toBeLessThanOrEqual(500);
    });

    it('rejeita set_text vazio fora do cabeçalho e aceita no cabeçalho', () => {
        const outside = executeMacro({
            button: button([
                {
                    t: 'set_text',
                    target: { section: 'Atributos', attribute: 'Notas' },
                    value: { t: 'text', v: '' }
                }
            ]),
            sheet: createSheet()
        });
        const sheetWithHeader: SheetAttributes = {
            sections: [
                {
                    name: 'Cabeçalho',
                    type: 2,
                    position: 0,
                    attributes: [{ name: 'Título', type: 0, value: 'Nome', position: 0 }]
                }
            ]
        };
        const inside = executeMacro({
            button: button([
                {
                    t: 'set_text',
                    target: { section: 'Cabeçalho', attribute: 'Título' },
                    value: { t: 'text', v: '' }
                }
            ]),
            sheet: sheetWithHeader
        });

        expect(outside.status).toBe('error');
        expect(outside.error).toContain('não pode ficar vazio');
        expect(inside.status).toBe('ok');
        expect(inside.attributes?.sections[0]?.attributes[0]?.value).toBe('');
    });

    it('mantém trace e resultado dentro dos limites de tamanho e orçamento', () => {
        const longText = 'x'.repeat(4096);
        const result = executeMacro({
            button: button([
                { t: 'say', value: { t: 'text', v: longText } },
                { t: 'result', value: { t: 'text', v: longText } }
            ])
        });

        expect(result.status).toBe('ok');
        expect(result.resultText).toHaveLength(4096);

        for (const entry of result.trace) {
            expect(entry.text.length).toBeLessThanOrEqual(300);
            expect(entry.detail?.length ?? 0).toBeLessThanOrEqual(500);
            expect(entry.value?.length ?? 0).toBeLessThanOrEqual(300);
        }

        const sayEntry = result.trace.find(entry => entry.kind === 'say');
        const resultEntry = result.trace.find(entry => entry.kind === 'result');

        expect(sayEntry?.text).toHaveLength(300);
        expect(resultEntry?.value).toHaveLength(300);

        const budgeted = executeMacro({
            button: button([
                {
                    t: 'repeat',
                    times: { t: 'num', v: 400 },
                    body: [{ t: 'say', value: { t: 'text', v: 'y'.repeat(300) } }]
                }
            ])
        });
        const traceChars = budgeted.trace.reduce(
            (total, entry) => total + entry.text.length + (entry.detail?.length ?? 0) + (entry.value?.length ?? 0),
            0
        );

        expect(budgeted.status).toBe('ok');
        expect(budgeted.trace.length).toBeLessThan(400);
        expect(traceChars).toBeLessThanOrEqual(80_000);
    });
});
