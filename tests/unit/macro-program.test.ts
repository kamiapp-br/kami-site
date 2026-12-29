import { describe, expect, it } from 'vitest';
import {
    canonicalButtonJson,
    cloneButtonWithNewId,
    createEmptyMacroDocument,
    createFormulaButton,
    deriveFormulaFromBlocks,
    formulaBlocks,
    isMacroShapeSafe,
    macroButtonMode,
    macroButtonSchema,
    macroDocumentSchema,
    macroDocumentSizeBytes,
    macroVariableNameSchema,
    parseMacroButtonJson,
    switchButtonToBlocks
} from '../../shared/macros/program';
import { MACRO_BODY_MAX_BYTES } from '../../shared/constants/macro';
import { macroDocumentInputSchema } from '../../server/schemas/macro';
import { executeMacro } from '../../shared/macros/interpreter';
import type { MacroButton } from '../../shared/types/macro';
import type { SheetAttributes } from '../../shared/types/sheet';

function sequence(values: number[]): () => number {
    let index = 0;

    return () => values[index++] ?? 0;
}

function createSheet(): SheetAttributes {
    return {
        sections: [
            {
                name: 'Atributos',
                type: 0,
                position: 0,
                attributes: [
                    { name: 'Força', type: 1, value: '12', position: 0 },
                    { name: 'Notas', type: 0, value: 'Golpe antigo', position: 1 },
                    { name: 'Fúria', type: 4, value: { actual: 3, max: 10, min: 0, step: 1 }, position: 2 },
                    {
                        name: 'Itens',
                        type: 3,
                        value: { items: [{ name: 'Poção', quantity: '2' }] },
                        position: 3
                    },
                    {
                        name: 'Avatar',
                        type: 2,
                        value: 'https://exemplo.com/avatar.png',
                        position: 4
                    },
                    {
                        name: 'Efeitos',
                        type: 5,
                        value: {
                            items: [
                                { id: 's1', name: 'Bênção', color: '#0082ff', blink: false, active: false },
                                { id: 's2', name: 'Medo', color: '#ff2b1d', blink: true, active: false }
                            ]
                        },
                        position: 5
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
                        position: 6
                    }
                ]
            }
        ]
    };
}

function button(blocks: MacroButton['blocks'], formula?: string): MacroButton {
    return {
        id: 'b1',
        name: 'Teste',
        blocks,
        ...(formula !== undefined ? { formula } : {})
    };
}

describe('programa canônico de macros', () => {
    it('valida documento com botão de fórmula e botão de blocos', () => {
        const formulaButton = createFormulaButton('Golpe', '2d6+4');
        const blockButton: MacroButton = {
            id: 'b2',
            name: 'Escudo',
            blocks: [
                { t: 'add_bar', target: { section: 'Atributos', attribute: 'Fúria' }, value: { t: 'num', v: 2 } },
                {
                    t: 'if',
                    cond: { t: 'compare', op: '>=', l: { t: 'var', name: 'golpe' }, r: { t: 'num', v: 10 } },
                    then: [{ t: 'say', value: { t: 'text', v: 'forte' } }]
                }
            ]
        };
        const parsed = macroDocumentSchema.safeParse({
            version: 1,
            buttons: [formulaButton, blockButton]
        });

        expect(parsed.success).toBe(true);
        expect(macroButtonMode(formulaButton)).toBe('formula');
        expect(macroButtonMode(blockButton)).toBe('blocks');
        expect(deriveFormulaFromBlocks(formulaButton.blocks)).toBe('2d6+4');
        expect(deriveFormulaFromBlocks(blockButton.blocks)).toBeNull();
    });

    it('converte fórmula em bloco Rolar e mantém round-trip', () => {
        const blocks = formulaBlocks('4d6d1');

        expect(deriveFormulaFromBlocks(blocks)).toBe('4d6d1');
        expect(macroButtonSchema.safeParse(button(blocks, '4d6d1')).success).toBe(true);
        expect(switchButtonToBlocks({ id: 'b', name: 'x', blocks, formula: '4d6d1' }).formula).toBeUndefined();
    });

    it('rejeita fórmula divergente, fórmula inválida e documento sem id único', () => {
        expect(macroButtonSchema.safeParse(button(formulaBlocks('1d20'), '1d6')).success).toBe(false);
        expect(macroButtonSchema.safeParse(button(formulaBlocks('1d20'), '1d')).success).toBe(false);

        const document = createEmptyMacroDocument();
        const duplicate = [
            { id: 'same', name: 'A', blocks: [{ t: 'result' as const, value: { t: 'num' as const, v: 1 } }] },
            { id: 'same', name: 'B', blocks: [{ t: 'result' as const, value: { t: 'num' as const, v: 2 } }] }
        ];

        expect(macroDocumentSchema.safeParse({ ...document, buttons: duplicate }).success).toBe(false);
    });

    it('limita quantidade e aninhamento de blocos', () => {
        let deep: MacroButton['blocks'] = [{ t: 'say', value: { t: 'text', v: 'fim' } }];

        for (let level = 0; level < 18; level += 1) {
            deep = [{ t: 'if', cond: { t: 'bool', v: true }, then: deep }];
        }

        expect(macroButtonSchema.safeParse(button(deep)).success).toBe(false);

        const many = Array.from({ length: 401 }, () => ({ t: 'say' as const, value: { t: 'text' as const, v: 'x' } }));

        expect(macroButtonSchema.safeParse(button(many)).success).toBe(false);
    });

    it('edita e copia o código JSON do botão individualmente', () => {
        const original: MacroButton = {
            id: 'b1',
            name: 'Golpe',
            blocks: [{ t: 'result', value: { t: 'roll', formula: '1d20' } }],
            formula: '1d20'
        };
        const json = canonicalButtonJson(original);
        const parsed = parseMacroButtonJson(json);

        expect(parsed.ok).toBe(true);
        expect(parsed.ok && parsed.button).toEqual(original);
        expect(parseMacroButtonJson('{ inválido').ok).toBe(false);
        expect(parseMacroButtonJson(JSON.stringify({ id: 'b1', name: '', blocks: [] })).ok).toBe(false);
    });

    it('reporta mensagens específicas para JSON inválido e botão fora do schema', () => {
        expect(parseMacroButtonJson('{ inválido')).toEqual({
            ok: false,
            message: 'JSON inválido: confira vírgulas, aspas e chaves.'
        });
        expect(parseMacroButtonJson(JSON.stringify({ id: 'b1', name: '', blocks: [] }))).toEqual({
            ok: false,
            message: 'name: Informe o nome do botão'
        });
        expect(parseMacroButtonJson(JSON.stringify({ id: 'b1', name: 'X', blocks: [], formula: '1d' }))).toEqual({
            ok: false,
            message: 'formula: Fórmula de dados inválida'
        });
    });

    it('cria botão de fórmula com texto limpo e padrão 1d20', () => {
        const trimmed = createFormulaButton('Golpe', '  4d6d1  ');
        const fallback = createFormulaButton('Padrão', '   ');

        expect(trimmed.formula).toBe('4d6d1');
        expect(deriveFormulaFromBlocks(trimmed.blocks)).toBe('4d6d1');
        expect(trimmed.blocks).toEqual(formulaBlocks('4d6d1'));
        expect(fallback.formula).toBe('1d20');
        expect(macroButtonSchema.safeParse(trimmed).success).toBe(true);
        expect(macroButtonSchema.safeParse(fallback).success).toBe(true);
        expect(trimmed.id).not.toBe(fallback.id);
    });

    it('clona botão com id novo sem compartilhar referências internas', () => {
        const original: MacroButton = {
            id: 'b1',
            name: 'Golpe',
            blocks: [{ t: 'say', value: { t: 'text', v: 'oi' } }]
        };
        const copy = cloneButtonWithNewId(original);

        expect(copy.id).not.toBe(original.id);
        expect(copy.name).toBe(original.name);
        expect(copy.blocks).toEqual(original.blocks);
        expect(copy.blocks).not.toBe(original.blocks);

        const say = copy.blocks[0];
        if (say?.t === 'say' && say.value.t === 'text') {
            say.value = { t: 'text', v: 'alterado' };
        }

        expect(original.blocks[0]).toEqual({ t: 'say', value: { t: 'text', v: 'oi' } });
        expect(copy.blocks[0]).toEqual({ t: 'say', value: { t: 'text', v: 'alterado' } });
    });

    it('aceita documento no limite exato de 512 KB e recusa qualquer byte acima', () => {
        const buildAtSize = (targetBytes: number) => {
            const blocks: MacroButton['blocks'] = [];
            const sizeOf = (list: MacroButton['blocks']) =>
                macroDocumentSizeBytes({ version: 1, buttons: [{ id: 'b1', name: 'Limite', blocks: list }] });

            while (blocks.length < 400) {
                const emptySize = sizeOf([...blocks, { t: 'say', value: { t: 'text', v: '' } }]);

                if (emptySize > targetBytes) {
                    throw new Error('Fixture não cabe no alvo');
                }

                const available = targetBytes - emptySize;

                if (available > 4096) {
                    blocks.push({ t: 'say', value: { t: 'text', v: 'x'.repeat(4096) } });
                    continue;
                }

                blocks.push({ t: 'say', value: { t: 'text', v: 'x'.repeat(available) } });
                break;
            }

            const built = { version: 1 as const, buttons: [{ id: 'b1', name: 'Limite', blocks }] };

            if (macroDocumentSizeBytes(built) !== targetBytes) {
                throw new Error('Fixture não atingiu o alvo exato');
            }

            return built;
        };

        const atLimit = buildAtSize(MACRO_BODY_MAX_BYTES);
        const overLimit = JSON.parse(JSON.stringify(atLimit)) as typeof atLimit;

        overLimit.buttons[0]?.blocks.push({ t: 'say', value: { t: 'text', v: 'x' } });

        expect(atLimit.buttons[0]?.blocks.length).toBeLessThan(400);
        expect(macroDocumentSizeBytes(atLimit)).toBe(MACRO_BODY_MAX_BYTES);
        expect(macroDocumentInputSchema.safeParse(atLimit).success).toBe(true);
        expect(macroDocumentSizeBytes(overLimit)).toBeGreaterThan(MACRO_BODY_MAX_BYTES);

        const rejected = macroDocumentInputSchema.safeParse(overLimit);

        expect(rejected.success).toBe(false);
        if (!rejected.success) {
            expect(rejected.error.issues.some(issue => issue.message.includes('512 KB'))).toBe(true);
        }
    });

    it('limita a quantidade de botões a 50, nome 1..48, id até 64 e fórmula até 200', () => {
        const fifty = Array.from({ length: 50 }, (_, index) => ({
            id: `b${index + 1}`,
            name: `Botão ${index + 1}`,
            blocks: [{ t: 'result' as const, value: { t: 'num' as const, v: index } }]
        }));
        const fiftyOne = [
            ...fifty,
            { id: 'extra', name: 'Extra', blocks: [{ t: 'result' as const, value: { t: 'num' as const, v: 0 } }] }
        ];
        const baseButton = (overrides: Record<string, unknown>) => ({
            id: 'b1',
            name: 'Golpe',
            blocks: [{ t: 'result' as const, value: { t: 'num' as const, v: 0 } }],
            ...overrides
        });

        expect(macroDocumentSchema.safeParse({ version: 1, buttons: fifty }).success).toBe(true);
        expect(macroDocumentSchema.safeParse({ version: 1, buttons: fiftyOne }).success).toBe(false);
        expect(macroButtonSchema.safeParse(baseButton({ name: 'x'.repeat(48) })).success).toBe(true);
        expect(macroButtonSchema.safeParse(baseButton({ name: 'x'.repeat(49) })).success).toBe(false);
        expect(macroButtonSchema.safeParse(baseButton({ name: '   ' })).success).toBe(false);
        expect(macroButtonSchema.safeParse(baseButton({ name: '  Golpe  ' })).data?.name).toBe('Golpe');
        expect(macroButtonSchema.safeParse(baseButton({ id: 'i'.repeat(64) })).success).toBe(true);
        expect(macroButtonSchema.safeParse(baseButton({ id: 'i'.repeat(65) })).success).toBe(false);
        expect(macroButtonSchema.safeParse(baseButton({ id: '   ' })).success).toBe(false);

        const longValid = '10' + '+1'.repeat(99);
        const validFormulaButton = {
            id: 'b1',
            name: 'Longa',
            blocks: [{ t: 'result' as const, value: { t: 'roll' as const, formula: longValid } }],
            formula: longValid
        };

        expect(longValid).toHaveLength(200);
        expect(macroButtonSchema.safeParse(validFormulaButton).success).toBe(true);
        expect(
            macroButtonSchema.safeParse(baseButton({ blocks: formulaBlocks('1d20'), formula: '1'.repeat(201) })).success
        ).toBe(false);
    });

    it('aceita 400 blocos e até 16 níveis, recusando 401 e 17 níveis', () => {
        const fourHundred = Array.from({ length: 400 }, () => ({
            t: 'say' as const,
            value: { t: 'text' as const, v: 'x' }
        }));
        const wrap = (levels: number): MacroButton['blocks'] => {
            let blocks: MacroButton['blocks'] = [{ t: 'say', value: { t: 'text', v: 'fim' } }];

            for (let level = 0; level < levels; level += 1) {
                blocks = [{ t: 'if', cond: { t: 'bool', v: true }, then: blocks }];
            }

            return blocks;
        };

        expect(macroButtonSchema.safeParse(button(fourHundred)).success).toBe(true);
        expect(
            macroButtonSchema.safeParse(button([...fourHundred, { t: 'say', value: { t: 'text', v: 'y' } }])).success
        ).toBe(false);
        // 15 `if`s + o bloco final = profundidade 16 (permitida); 16 `if`s = profundidade 17 (recusada).
        expect(macroButtonSchema.safeParse(button(wrap(15))).success).toBe(true);
        expect(macroButtonSchema.safeParse(button(wrap(16))).success).toBe(false);
    });

    it('valida nomes de variáveis locais', () => {
        expect(macroVariableNameSchema.safeParse('a_1').success).toBe(true);
        expect(macroVariableNameSchema.safeParse('A'.repeat(32)).success).toBe(true);
        expect(macroVariableNameSchema.safeParse('A'.repeat(33)).success).toBe(false);
        expect(macroVariableNameSchema.safeParse('1abc').success).toBe(false);
        expect(macroVariableNameSchema.safeParse('abc-def').success).toBe(false);
        expect(macroVariableNameSchema.safeParse('  golpe  ').data).toBe('golpe');
    });

    it('protege contra aninhamento e volume antes do Zod (shapeGuard)', () => {
        let deep: unknown = 1;

        for (let level = 0; level < 64; level += 1) {
            deep = { next: deep };
        }

        expect(isMacroShapeSafe(deep)).toEqual({ ok: true });
        expect(isMacroShapeSafe({ next: deep })).toEqual({
            ok: false,
            message: 'Documento Macro aninhado demais.'
        });
        expect(isMacroShapeSafe(Array.from({ length: 49_999 }, () => 0))).toEqual({ ok: true });
        expect(isMacroShapeSafe(Array.from({ length: 50_000 }, () => 0))).toEqual({
            ok: false,
            message: 'Documento Macro com estrutura grande demais.'
        });
        expect(isMacroShapeSafe({ version: 1, buttons: [] })).toEqual({ ok: true });
    });
});

describe('interpretador de macros', () => {
    it('rola dados e aplica condicional, barra, texto e variável', () => {
        const blocks: MacroButton['blocks'] = [
            { t: 'set_var', name: 'golpe', value: { t: 'roll', formula: '2d6+4' } },
            {
                t: 'if',
                cond: { t: 'compare', op: '>=', l: { t: 'var', name: 'golpe' }, r: { t: 'num', v: 10 } },
                then: [
                    { t: 'add_bar', target: { section: 'Atributos', attribute: 'Fúria' }, value: { t: 'num', v: 2 } },
                    {
                        t: 'set_text',
                        target: { section: 'Atributos', attribute: 'Notas' },
                        value: {
                            t: 'concat',
                            sep: ': ',
                            parts: [
                                { t: 'text', v: 'CRÍTICO' },
                                { t: 'var', name: 'golpe' }
                            ]
                        }
                    }
                ],
                else: [
                    { t: 'add_bar', target: { section: 'Atributos', attribute: 'Fúria' }, value: { t: 'num', v: 1 } },
                    { t: 'say', value: { t: 'text', v: 'Golpe normal' } }
                ]
            },
            { t: 'result', value: { t: 'var', name: 'golpe' } }
        ];
        const result = executeMacro({ button: button(blocks), sheet: createSheet(), rng: sequence([0.75, 0.9]) });

        expect(result.status).toBe('ok');
        expect(result.resultText).toBe('15');
        expect(result.changes).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ section: 'Atributos', attribute: 'Fúria', before: '3/10', after: '5/10' }),
                expect.objectContaining({ section: 'Atributos', attribute: 'Notas', after: 'CRÍTICO: 15' })
            ])
        );
        expect(result.attributes?.sections[0]?.attributes[0]?.value).toBe('12');
    });

    it('escreve e lê todos os tipos de atributo', () => {
        const blocks: MacroButton['blocks'] = [
            { t: 'set_number', target: { section: 'Atributos', attribute: 'Força' }, value: { t: 'num', v: 18 } },
            {
                t: 'add_number',
                target: { section: 'Atributos', attribute: 'Força' },
                value: { t: 'attr', target: { section: 'Atributos', attribute: 'Força' } }
            },
            {
                t: 'set_image',
                target: { section: 'Atributos', attribute: 'Avatar' },
                value: { t: 'text', v: 'https://exemplo.com/novo.webp' }
            },
            {
                t: 'add_item',
                target: { section: 'Atributos', attribute: 'Itens' },
                name: { t: 'text', v: 'Poção' },
                quantity: { t: 'num', v: 3 }
            },
            {
                t: 'set_item_quantity',
                target: { section: 'Atributos', attribute: 'Itens' },
                name: { t: 'text', v: 'Poção' },
                quantity: { t: 'num', v: 7 }
            },
            { t: 'remove_item', target: { section: 'Atributos', attribute: 'Itens' }, name: { t: 'text', v: 'Poção' } },
            { t: 'set_bar', target: { section: 'Atributos', attribute: 'Fúria' }, value: { t: 'num', v: 50 } },
            {
                t: 'toggle_status',
                target: { section: 'Atributos', attribute: 'Efeitos' },
                item: { t: 'text', v: 's1' }
            },
            {
                t: 'set_table_cell',
                target: { section: 'Atributos', attribute: 'Mapa' },
                row: { t: 'num', v: 2 },
                column: { t: 'text', v: 'Nota' },
                value: { t: 'text', v: 'limpa' }
            },
            {
                t: 'set_list',
                target: { section: 'Atributos', attribute: 'Itens' },
                items: [
                    { t: 'text', v: 'Corda' },
                    { t: 'text', v: 'Tocha' }
                ]
            }
        ];
        const result = executeMacro({ button: button(blocks), sheet: createSheet() });

        expect(result.status).toBe('ok');
        const attributes = result.attributes?.sections[0]?.attributes ?? [];
        const byName = Object.fromEntries(attributes.map(attribute => [attribute.name, attribute.value]));

        expect(byName['Força']).toBe('36');
        expect(byName['Avatar']).toBe('https://exemplo.com/novo.webp');
        expect(byName['Fúria']).toMatchObject({ actual: 10 });
        expect(byName['Itens']).toEqual({
            items: [
                { name: 'Corda', quantity: '1' },
                { name: 'Tocha', quantity: '1' }
            ]
        });
        expect(byName['Efeitos']).toMatchObject({
            items: [
                { id: 's1', active: true },
                { id: 's2', active: false }
            ]
        });
        expect(byName['Mapa']).toMatchObject({
            rows: [
                ['Sala 1', 'vazia'],
                ['Sala 2', 'limpa']
            ]
        });
    });

    it('é atômico: erro no meio descarta todas as alterações', () => {
        const blocks: MacroButton['blocks'] = [
            { t: 'set_number', target: { section: 'Atributos', attribute: 'Força' }, value: { t: 'num', v: 99 } },
            { t: 'set_text', target: { section: 'Atributos', attribute: 'NãoExiste' }, value: { t: 'text', v: 'x' } }
        ];
        const result = executeMacro({ button: button(blocks), sheet: createSheet() });

        expect(result.status).toBe('error');
        expect(result.changes).toEqual([]);
        expect(result.attributes).toBeUndefined();
        expect(result.error).toContain('Atributo não encontrado');
        expect(result.trace.at(-1)?.kind).toBe('error');
    });

    it('rejeita escrita em tipo errado e valor inválido', () => {
        const wrongType = executeMacro({
            button: button([
                { t: 'set_number', target: { section: 'Atributos', attribute: 'Notas' }, value: { t: 'num', v: 1 } }
            ]),
            sheet: createSheet()
        });
        const badImage = executeMacro({
            button: button([
                {
                    t: 'set_image',
                    target: { section: 'Atributos', attribute: 'Avatar' },
                    value: { t: 'text', v: 'javascript:alert(1)' }
                }
            ]),
            sheet: createSheet()
        });

        expect(wrongType.status).toBe('error');
        expect(wrongType.error).toContain('espera NÚMERO');
        expect(badImage.status).toBe('error');
    });

    it('bloqueia blocos de ficha em documento avulso', () => {
        const read = executeMacro({
            button: button([
                { t: 'result', value: { t: 'attr', target: { section: 'Atributos', attribute: 'Força' } } }
            ])
        });
        const write = executeMacro({
            button: button([
                { t: 'set_bar', target: { section: 'Atributos', attribute: 'Fúria' }, value: { t: 'num', v: 1 } }
            ])
        });
        const roll = executeMacro({
            button: button([{ t: 'result', value: { t: 'roll', formula: '1d20' } }]),
            rng: () => 0.5
        });

        expect(read.status).toBe('error');
        expect(read.error).toContain('exige uma ficha');
        expect(write.status).toBe('error');
        expect(write.error).toContain('exige uma ficha');
        expect(roll.status).toBe('ok');
        expect(roll.resultText).toBe('11');
    });

    it('respeita limite de passos, repetições e variáveis', () => {
        const steps = executeMacro({
            button: button([
                { t: 'repeat', times: { t: 'num', v: 5 }, body: [{ t: 'say', value: { t: 'text', v: 'x' } }] }
            ]),
            maxSteps: 4
        });
        const loop = executeMacro({
            button: button([{ t: 'repeat_while', cond: { t: 'bool', v: true }, body: [] }]),
            maxLoopIterations: 3
        });
        const loopTimes = executeMacro({
            button: button([{ t: 'repeat', times: { t: 'num', v: 1001 }, body: [] }])
        });
        const converted = executeMacro({
            button: button([
                {
                    t: 'result',
                    value: {
                        t: 'convert',
                        to: 'number',
                        v: {
                            t: 'concat',
                            sep: '',
                            parts: [
                                { t: 'text', v: '4' },
                                { t: 'text', v: '2' }
                            ]
                        }
                    }
                }
            ])
        });

        expect(steps.status).toBe('error');
        expect(steps.error).toContain('passos');
        expect(loop.status).toBe('error');
        expect(loop.error).toContain('repetições');
        expect(loopTimes.status).toBe('error');
        expect(converted.resultText).toBe('42');
    });
});
