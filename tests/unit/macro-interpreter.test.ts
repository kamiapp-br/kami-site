import { describe, expect, it } from 'vitest';
import {
    executeMacro,
    formatScalar,
    formatAttributeValue,
    isMacroImageUrl,
    isTruthy,
    scalarToText,
    type MacroExecutionOptions
} from '../../shared/macros/interpreter';
import { sheetAttributesSchema } from '../../server/schemas/sheet';
import type { MacroBlock, MacroButton, MacroExecutionResult, MacroValue } from '../../shared/types/macro';
import type { SheetAttributes } from '../../shared/types/sheet';

function button(blocks: MacroBlock[]): MacroButton {
    return { id: 'b1', name: 'Teste', blocks };
}

function execute(blocks: MacroBlock[], options: Partial<MacroExecutionOptions> = {}): MacroExecutionResult {
    return executeMacro({ button: button(blocks), ...options });
}

function sequence(values: number[]): () => number {
    let index = 0;

    return () => values[index++] ?? 0;
}

const num = (value: number): MacroValue => ({ t: 'num', v: value });
const text = (value: string): MacroValue => ({ t: 'text', v: value });
const bool = (value: boolean): MacroValue => ({ t: 'bool', v: value });

function createValidSheet(): SheetAttributes {
    return {
        sections: [
            {
                name: 'Atributos',
                type: 0,
                position: 0,
                attributes: [
                    { name: 'Texto', type: 0, position: 0, value: 'Olá' },
                    { name: 'Número', type: 1, position: 1, value: '12' },
                    { name: 'Imagem', type: 2, position: 2, value: 'https://exemplo.com/a.png' },
                    {
                        name: 'Lista',
                        type: 3,
                        position: 3,
                        value: {
                            items: [
                                { name: 'Poção', quantity: '2' },
                                { name: 'Corda', quantity: '1' }
                            ]
                        }
                    },
                    {
                        name: 'Barra',
                        type: 4,
                        position: 4,
                        value: { actual: 5, max: 10, min: 0, step: 1 }
                    }
                ]
            },
            {
                name: 'Descrição',
                type: 1,
                position: 1,
                attributes: [{ name: 'Texto', type: 0, position: 0, value: 'História inicial' }]
            },
            {
                name: 'Cabeçalho',
                type: 2,
                position: 2,
                attributes: [
                    { name: 'Título', type: 0, position: 0, value: 'Lyra' },
                    { name: 'Subtítulo', type: 0, position: 1, value: 'Cartógrafa' },
                    { name: 'Imagem', type: 2, position: 2, value: '' }
                ]
            },
            {
                name: 'Condição',
                type: 3,
                position: 3,
                attributes: [
                    {
                        name: 'Status',
                        type: 5,
                        position: 0,
                        value: {
                            items: [
                                { id: 's1', name: 'Bênção', color: '#0082ff', blink: false, active: false },
                                { id: 's2', name: 'Medo', color: '#ff2b1d', blink: true, active: true }
                            ]
                        }
                    }
                ]
            },
            {
                name: 'Aparência',
                type: 4,
                position: 4,
                attributes: [{ name: 'Rosto', type: 2, position: 0, value: 'https://exemplo.com/rosto.png' }]
            },
            {
                name: 'Tabela',
                type: 5,
                position: 5,
                attributes: [
                    {
                        name: 'Mapa',
                        type: 6,
                        position: 0,
                        value: {
                            columns: ['Nome', 'Nota'],
                            rows: [
                                ['Sala 1', 'vazia'],
                                ['Sala 2', 'armadilha']
                            ]
                        }
                    }
                ]
            },
            {
                name: 'Macros',
                type: 6,
                position: 6,
                attributes: [{ name: 'Documento', type: 7, position: 0, value: { macroId: 5 } }]
            }
        ]
    };
}

function findAttribute(sheet: SheetAttributes, sectionName: string, attributeName: string) {
    const section = sheet.sections.find(item => item.name === sectionName);
    const attribute = section?.attributes.find(item => item.name === attributeName);

    if (!section || !attribute) {
        throw new Error(`Atributo ausente na fixture: ${sectionName} › ${attributeName}`);
    }

    return { section, attribute };
}

function patchValue(
    sheet: SheetAttributes,
    sectionName: string,
    attributeName: string,
    value: unknown
): SheetAttributes {
    const { attribute } = findAttribute(sheet, sectionName, attributeName);
    (attribute as { value: unknown }).value = value;
    return sheet;
}

function valueOf(result: MacroExecutionResult, sectionName: string, attributeName: string): unknown {
    if (!result.attributes) {
        throw new Error('Resultado sem ficha');
    }

    return findAttribute(result.attributes, sectionName, attributeName).attribute.value;
}

describe('interpretador: rolagem, saída e documento avulso', () => {
    it('usa result, say e rolagem como fallback de saída', () => {
        const empty = execute([{ t: 'set_var', name: 'x', value: num(5) }]);
        const said = execute([
            { t: 'say', value: text('olá') },
            { t: 'set_var', name: 'x', value: num(5) }
        ]);
        const rolled = execute([{ t: 'result', value: { t: 'roll', formula: '1d20' } }], { rng: () => 0.5 });
        const rollThenResult = execute(
            [
                { t: 'result', value: { t: 'roll', formula: '1d20' } },
                { t: 'set_var', name: 'x', value: num(1) },
                { t: 'result', value: text('fim') }
            ],
            { rng: () => 0.5 }
        );
        const rollFallback = execute([{ t: 'say', value: { t: 'roll', formula: '2d6' } }], { rng: () => 0 });

        expect(empty.status).toBe('ok');
        expect(empty.resultText).toBe('Concluído');
        expect(empty.resultValue).toBeUndefined();
        expect(said.resultText).toBe('olá');
        expect(rolled.resultText).toBe('11');
        expect(rolled.resultValue).toBe(11);
        expect(rolled.roll?.total).toBe(11);
        expect(rollThenResult.resultText).toBe('fim');
        expect(rollThenResult.roll?.total).toBe(11);
        expect(rollFallback.resultText).toBe('2');
    });

    it('registra a rolagem no trace com detalhamento truncado', () => {
        const result = execute([{ t: 'result', value: { t: 'roll', formula: '100d6' } }], { rng: () => 0 });
        const rollEntry = result.trace.find(entry => entry.kind === 'roll');

        expect(result.status).toBe('ok');
        expect(result.resultText).toBe('100');
        expect(result.steps).toBeGreaterThanOrEqual(102);
        expect(rollEntry?.text).toBe('Rolar 100d6');
        expect(rollEntry?.detail).toContain('… (+76)');
        expect(rollEntry?.detail?.length ?? 0).toBeLessThanOrEqual(500);
    });

    it('bloqueia blocos de ficha em documento avulso e permite só lógica e dados', () => {
        const read = execute([
            {
                t: 'result',
                value: { t: 'attr', target: { section: 'Atributos', attribute: 'Número' } }
            }
        ]);
        const write = execute([
            { t: 'set_text', target: { section: 'Atributos', attribute: 'Texto' }, value: text('x') }
        ]);
        const writeBar = execute([
            { t: 'add_bar', target: { section: 'Atributos', attribute: 'Barra' }, value: num(1) }
        ]);
        const standalone = execute(
            [
                { t: 'set_var', name: 'golpe', value: { t: 'roll', formula: '1d20' } },
                {
                    t: 'if',
                    cond: { t: 'compare', op: '>=', l: { t: 'var', name: 'golpe' }, r: num(10) },
                    then: [{ t: 'result', value: text('acertou') }],
                    else: [{ t: 'result', value: text('errou') }]
                }
            ],
            { rng: () => 0.5 }
        );

        expect(read.status).toBe('error');
        expect(read.error).toContain('exige uma ficha');
        expect(write.status).toBe('error');
        expect(write.error).toContain('exige uma ficha');
        expect(writeBar.status).toBe('error');
        expect(writeBar.error).toContain('exige uma ficha');
        expect(standalone.status).toBe('ok');
        expect(standalone.resultText).toBe('acertou');
    });
});

describe('interpretador: texto, número, imagem e lista', () => {
    it('respeita os limites de 1024 e 4096, vazio e cabeçalho', () => {
        const standardMax = execute(
            [{ t: 'set_text', target: { section: 'Atributos', attribute: 'Texto' }, value: text('a'.repeat(1024)) }],
            { sheet: createValidSheet() }
        );
        const standardLong = execute(
            [{ t: 'set_text', target: { section: 'Atributos', attribute: 'Texto' }, value: text('a'.repeat(1025)) }],
            { sheet: createValidSheet() }
        );
        const descriptionMax = execute(
            [{ t: 'set_text', target: { section: 'Descrição', attribute: 'Texto' }, value: text('d'.repeat(4096)) }],
            { sheet: createValidSheet() }
        );
        const descriptionLong = execute(
            [{ t: 'set_text', target: { section: 'Descrição', attribute: 'Texto' }, value: text('d'.repeat(4097)) }],
            { sheet: createValidSheet() }
        );
        const emptyOutside = execute(
            [{ t: 'set_text', target: { section: 'Atributos', attribute: 'Texto' }, value: text('') }],
            { sheet: createValidSheet() }
        );
        const emptyHeader = execute(
            [{ t: 'set_text', target: { section: 'Cabeçalho', attribute: 'Título' }, value: text('') }],
            { sheet: createValidSheet() }
        );
        const emptyDescription = execute(
            [{ t: 'set_text', target: { section: 'Descrição', attribute: 'Texto' }, value: text('') }],
            { sheet: createValidSheet() }
        );

        expect(standardMax.status).toBe('ok');
        expect(valueOf(standardMax, 'Atributos', 'Texto')).toHaveLength(1024);
        expect(standardLong.status).toBe('error');
        expect(standardLong.error).toContain('passa de 1024 caracteres');
        expect(descriptionMax.status).toBe('ok');
        expect(valueOf(descriptionMax, 'Descrição', 'Texto')).toHaveLength(4096);
        expect(descriptionLong.status).toBe('error');
        expect(descriptionLong.error).toContain('limite de 4096 caracteres');
        expect(emptyOutside.status).toBe('error');
        expect(emptyOutside.error).toContain('não pode ficar vazio');
        expect(emptyHeader.status).toBe('ok');
        expect(valueOf(emptyHeader, 'Cabeçalho', 'Título')).toBe('');
        expect(emptyDescription.status).toBe('ok');
        expect(valueOf(emptyDescription, 'Descrição', 'Texto')).toBe('');
    });

    it('soma, subtrai e define números inteiros com negativos e limites seguros', () => {
        const result = execute(
            [
                { t: 'set_number', target: { section: 'Atributos', attribute: 'Número' }, value: num(-5) },
                { t: 'subtract_number', target: { section: 'Atributos', attribute: 'Número' }, value: num(20) },
                { t: 'add_number', target: { section: 'Atributos', attribute: 'Número' }, value: num(-3) }
            ],
            { sheet: createValidSheet() }
        );
        const maxSafe = execute(
            [
                {
                    t: 'set_number',
                    target: { section: 'Atributos', attribute: 'Número' },
                    value: num(Number.MAX_SAFE_INTEGER)
                },
                { t: 'add_number', target: { section: 'Atributos', attribute: 'Número' }, value: num(1) }
            ],
            { sheet: createValidSheet() }
        );
        const fractional = execute(
            [
                {
                    t: 'set_number',
                    target: { section: 'Atributos', attribute: 'Número' },
                    value: { t: 'math', op: '/', l: num(1), r: num(2) }
                }
            ],
            { sheet: createValidSheet() }
        );

        expect(result.status).toBe('ok');
        expect(valueOf(result, 'Atributos', 'Número')).toBe('-28');
        expect(maxSafe.status).toBe('error');
        expect(maxSafe.error).toContain('limite seguro');
        expect(fractional.status).toBe('error');
        expect(fractional.error).toContain('inteiro');
    });

    it('valida URL de imagem http(s) com extensão, sem query/hash, e rejeita esquemas perigosos', () => {
        const valid = execute(
            [
                {
                    t: 'set_image',
                    target: { section: 'Atributos', attribute: 'Imagem' },
                    value: text('  https://exemplo.com/nova.WEBP  ')
                }
            ],
            { sheet: createValidSheet() }
        );
        const badUrls = [
            'javascript:alert(1)',
            'data:image/png;base64,abc',
            'ftp://exemplo.com/a.png',
            'https://exemplo.com/imagem',
            'https://exemplo.com/imagem.txt',
            'https://exemplo.com/a.png?v=1',
            'https://exemplo.com/a.png#fragmento',
            `https://exemplo.com/${'a'.repeat(2040)}.png`
        ];

        expect(valid.status).toBe('ok');
        expect(valueOf(valid, 'Atributos', 'Imagem')).toBe('https://exemplo.com/nova.WEBP');

        for (const url of badUrls) {
            const result = execute(
                [{ t: 'set_image', target: { section: 'Atributos', attribute: 'Imagem' }, value: text(url) }],
                { sheet: createValidSheet() }
            );

            expect(result.status).toBe('error');
            expect(result.error).toContain('Imagem inválida');
        }

        expect(isMacroImageUrl('https://exemplo.com/a.jpg')).toBe(true);
        expect(isMacroImageUrl('http://exemplo.com/a.gif')).toBe(true);
        expect(isMacroImageUrl('https://exemplo.com/a.svg')).toBe(true);
        expect(isMacroImageUrl('https://exemplo.com/a.jpeg')).toBe(true);
        expect(isMacroImageUrl('https://exemplo.com/a.png')).toBe(true);
        expect(isMacroImageUrl('https://exemplo.com/a.png?token=1')).toBe(false);
        expect(isMacroImageUrl('https://exemplo.com/a.png#topo')).toBe(false);
        expect(isMacroImageUrl('data:image/png;base64,abc')).toBe(false);
        expect(isMacroImageUrl('javascript:alert(1)')).toBe(false);
        expect(isMacroImageUrl('não é url')).toBe(false);
    });

    it('rejeita set_image cuja expressão depende de atributo da ficha', () => {
        const nested = execute(
            [
                {
                    t: 'set_image',
                    target: { section: 'Atributos', attribute: 'Imagem' },
                    value: {
                        t: 'concat',
                        sep: '',
                        parts: [{ t: 'attr', target: { section: 'Atributos', attribute: 'Imagem' } }]
                    }
                }
            ],
            { sheet: createValidSheet() }
        );
        const direct = execute(
            [
                {
                    t: 'set_image',
                    target: { section: 'Atributos', attribute: 'Imagem' },
                    value: { t: 'attr', target: { section: 'Atributos', attribute: 'Imagem' } }
                }
            ],
            { sheet: createValidSheet() }
        );

        for (const result of [nested, direct]) {
            expect(result.status).toBe('error');
            expect(result.error).toContain('valores da ficha');
            expect('attributes' in result).toBe(false);
        }
    });

    it('adiciona, soma, remove, ajusta quantidade e define a lista inteira', () => {
        const result = execute(
            [
                {
                    t: 'add_item',
                    target: { section: 'Atributos', attribute: 'Lista' },
                    name: text('Poção'),
                    quantity: num(3)
                },
                { t: 'add_item', target: { section: 'Atributos', attribute: 'Lista' }, name: text('  Nova  ') },
                { t: 'remove_item', target: { section: 'Atributos', attribute: 'Lista' }, name: text('Corda') },
                {
                    t: 'set_item_quantity',
                    target: { section: 'Atributos', attribute: 'Lista' },
                    name: text('Poção'),
                    quantity: num(7)
                }
            ],
            { sheet: createValidSheet() }
        );
        const replaced = execute(
            [
                {
                    t: 'set_list',
                    target: { section: 'Atributos', attribute: 'Lista' },
                    items: [text('Corda'), text('Tocha')]
                }
            ],
            { sheet: createValidSheet() }
        );

        expect(result.status).toBe('ok');
        expect(valueOf(result, 'Atributos', 'Lista')).toEqual({
            items: [
                { name: 'Poção', quantity: '7' },
                { name: 'Nova', quantity: '1' }
            ]
        });
        expect(replaced.status).toBe('ok');
        expect(valueOf(replaced, 'Atributos', 'Lista')).toEqual({
            items: [
                { name: 'Corda', quantity: '1' },
                { name: 'Tocha', quantity: '1' }
            ]
        });
    });

    it('valida limites, quantidades e itens malformados da lista', () => {
        const fullSheet = createValidSheet();

        patchValue(fullSheet, 'Atributos', 'Lista', {
            items: Array.from({ length: 100 }, (_, index) => ({ name: `Item ${index}`, quantity: '1' }))
        });

        const existingWhenFull = execute(
            [
                {
                    t: 'add_item',
                    target: { section: 'Atributos', attribute: 'Lista' },
                    name: text('Item 0'),
                    quantity: num(1)
                }
            ],
            { sheet: fullSheet }
        );
        const newWhenFull = execute(
            [{ t: 'add_item', target: { section: 'Atributos', attribute: 'Lista' }, name: text('Novo') }],
            { sheet: fullSheet }
        );
        const badQuantityZero = execute(
            [
                {
                    t: 'add_item',
                    target: { section: 'Atributos', attribute: 'Lista' },
                    name: text('Poção'),
                    quantity: num(0)
                }
            ],
            { sheet: createValidSheet() }
        );
        const badQuantityFraction = execute(
            [
                {
                    t: 'add_item',
                    target: { section: 'Atributos', attribute: 'Lista' },
                    name: text('Poção'),
                    quantity: num(1.5)
                }
            ],
            { sheet: createValidSheet() }
        );
        const badSetQuantity = execute(
            [
                {
                    t: 'set_item_quantity',
                    target: { section: 'Atributos', attribute: 'Lista' },
                    name: text('Poção'),
                    quantity: num(0)
                }
            ],
            { sheet: createValidSheet() }
        );
        const missingItem = execute(
            [{ t: 'remove_item', target: { section: 'Atributos', attribute: 'Lista' }, name: text('Nada') }],
            { sheet: createValidSheet() }
        );
        const badName = execute(
            [{ t: 'add_item', target: { section: 'Atributos', attribute: 'Lista' }, name: text('x'.repeat(33)) }],
            { sheet: createValidSheet() }
        );
        const emptyName = execute(
            [{ t: 'add_item', target: { section: 'Atributos', attribute: 'Lista' }, name: text('   ') }],
            { sheet: createValidSheet() }
        );
        const duplicateList = execute(
            [
                {
                    t: 'set_list',
                    target: { section: 'Atributos', attribute: 'Lista' },
                    items: [text('A'), text('A')]
                }
            ],
            { sheet: createValidSheet() }
        );
        const tooManyList = execute(
            [
                {
                    t: 'set_list',
                    target: { section: 'Atributos', attribute: 'Lista' },
                    items: Array.from({ length: 101 }, (_, index) => text(`I${index}`))
                }
            ],
            { sheet: createValidSheet() }
        );
        const malformedList = execute(
            [{ t: 'add_item', target: { section: 'Atributos', attribute: 'Lista' }, name: text('Poção') }],
            { sheet: patchValue(createValidSheet(), 'Atributos', 'Lista', { items: 'quebrada' }) }
        );
        const brokenQuantitySheet = createValidSheet();

        patchValue(brokenQuantitySheet, 'Atributos', 'Lista', {
            items: [{ name: 'Poção', quantity: 'abc' }]
        });

        const brokenQuantity = execute(
            [{ t: 'add_item', target: { section: 'Atributos', attribute: 'Lista' }, name: text('Poção') }],
            { sheet: brokenQuantitySheet }
        );

        expect(existingWhenFull.status).toBe('ok');
        const fullList = valueOf(existingWhenFull, 'Atributos', 'Lista') as {
            items: Array<{ name: string; quantity: string }>;
        };
        expect(fullList.items).toHaveLength(100);
        expect(fullList.items[0]).toEqual({ name: 'Item 0', quantity: '2' });
        expect(fullList.items[1]).toEqual({ name: 'Item 1', quantity: '1' });
        expect(newWhenFull.status).toBe('error');
        expect(newWhenFull.error).toContain('já tem 100 itens');
        expect(badQuantityZero.status).toBe('error');
        expect(badQuantityZero.error).toContain('maior que zero');
        expect(badQuantityFraction.status).toBe('error');
        expect(badQuantityFraction.error).toContain('inteiro');
        expect(badSetQuantity.status).toBe('error');
        expect(badSetQuantity.error).toContain('inteiro maior que zero');
        expect(missingItem.status).toBe('error');
        expect(missingItem.error).toContain('Item não encontrado');
        expect(badName.status).toBe('error');
        expect(badName.error).toContain('1 a 32 caracteres');
        expect(emptyName.status).toBe('error');
        expect(emptyName.error).toContain('1 a 32 caracteres');
        expect(duplicateList.status).toBe('error');
        expect(duplicateList.error).toContain('Item repetido na lista: "A"');
        expect(tooManyList.status).toBe('error');
        expect(tooManyList.error).toContain('no máximo 100 itens');
        expect(malformedList.status).toBe('error');
        expect(malformedList.error).toBe('Lista inválida na ficha.');
        expect(brokenQuantity.status).toBe('error');
        expect(brokenQuantity.error).toContain('quantidade inválida na lista');
    });

    it('recusa quantidade que passa de 32 dígitos ao somar em item existente', () => {
        const sheet = patchValue(createValidSheet(), 'Atributos', 'Lista', {
            items: [{ name: 'Poção', quantity: '9'.repeat(32) }]
        });
        const result = execute(
            [
                {
                    t: 'add_item',
                    target: { section: 'Atributos', attribute: 'Lista' },
                    name: text('Poção'),
                    quantity: num(1)
                }
            ],
            { sheet }
        );

        expect(result.status).toBe('error');
        expect(result.error).toContain('passa de 32 dígitos');
    });
});

describe('interpretador: barra, status e tabela', () => {
    it('limita a barra ao min/max e preserva propriedades extras', () => {
        const sheet = patchValue(createValidSheet(), 'Atributos', 'Barra', {
            actual: 5,
            max: 10,
            min: 0,
            step: 1,
            color: '#22c55e',
            background: '#1a0b0b',
            pattern: 'segmented',
            flashBelow: 25,
            blink: false
        });
        const result = execute(
            [
                { t: 'set_bar', target: { section: 'Atributos', attribute: 'Barra' }, value: num(50) },
                { t: 'set_bar', target: { section: 'Atributos', attribute: 'Barra' }, value: num(-5) },
                { t: 'add_bar', target: { section: 'Atributos', attribute: 'Barra' }, value: num(3) },
                { t: 'add_bar', target: { section: 'Atributos', attribute: 'Barra' }, value: num(100) },
                { t: 'subtract_bar', target: { section: 'Atributos', attribute: 'Barra' }, value: num(4) }
            ],
            { sheet }
        );
        const nonInteger = execute(
            [
                {
                    t: 'set_bar',
                    target: { section: 'Atributos', attribute: 'Barra' },
                    value: { t: 'math', op: '/', l: num(10), r: num(3) }
                }
            ],
            { sheet: createValidSheet() }
        );
        const malformed = execute(
            [{ t: 'set_bar', target: { section: 'Atributos', attribute: 'Barra' }, value: num(5) }],
            {
                sheet: patchValue(createValidSheet(), 'Atributos', 'Barra', { actual: 5, max: 10, min: 11, step: 1 })
            }
        );

        expect(result.status).toBe('ok');
        expect(valueOf(result, 'Atributos', 'Barra')).toMatchObject({
            actual: 6,
            color: '#22c55e',
            pattern: 'segmented'
        });
        expect(nonInteger.status).toBe('error');
        expect(nonInteger.error).toContain('inteiro');
        expect(malformed.status).toBe('error');
        expect(malformed.error).toBe('Barra inválida na ficha.');
    });

    it('alterna e define status por id e por nome, recusando item desconhecido', () => {
        const byId = execute(
            [{ t: 'toggle_status', target: { section: 'Condição', attribute: 'Status' }, item: text('s1') }],
            { sheet: createValidSheet() }
        );
        const byName = execute(
            [{ t: 'toggle_status', target: { section: 'Condição', attribute: 'Status' }, item: text('Medo') }],
            { sheet: createValidSheet() }
        );
        const setFalse = execute(
            [
                {
                    t: 'set_status',
                    target: { section: 'Condição', attribute: 'Status' },
                    item: text('s1'),
                    active: bool(false)
                }
            ],
            { sheet: createValidSheet() }
        );
        const setTruthy = execute(
            [
                {
                    t: 'set_status',
                    target: { section: 'Condição', attribute: 'Status' },
                    item: text('Medo'),
                    active: text('sim')
                }
            ],
            { sheet: createValidSheet() }
        );
        const unknown = execute(
            [{ t: 'toggle_status', target: { section: 'Condição', attribute: 'Status' }, item: text('Nada') }],
            { sheet: createValidSheet() }
        );
        const malformed = execute(
            [{ t: 'toggle_status', target: { section: 'Condição', attribute: 'Status' }, item: text('s1') }],
            { sheet: patchValue(createValidSheet(), 'Condição', 'Status', { items: 'quebrado' }) }
        );

        expect(byId.status).toBe('ok');
        expect(valueOf(byId, 'Condição', 'Status')).toMatchObject({
            items: [
                { id: 's1', active: true },
                { id: 's2', active: true }
            ]
        });
        expect(byName.status).toBe('ok');
        expect(valueOf(byName, 'Condição', 'Status')).toMatchObject({
            items: [
                { id: 's1', active: false },
                { id: 's2', active: false }
            ]
        });
        expect(setFalse.status).toBe('ok');
        expect(valueOf(setFalse, 'Condição', 'Status')).toMatchObject({
            items: [
                { id: 's1', active: false },
                { id: 's2', active: true }
            ]
        });
        expect(setTruthy.status).toBe('ok');
        expect(valueOf(setTruthy, 'Condição', 'Status')).toMatchObject({
            items: [
                { id: 's1', active: false },
                { id: 's2', active: true }
            ]
        });
        expect(unknown.status).toBe('error');
        expect(unknown.error).toContain('Status não encontrado');
        expect(malformed.status).toBe('error');
        expect(malformed.error).toBe('Status inválido na ficha.');
    });

    it('edita células por linha 1-based, coluna por nome e índice numérico', () => {
        const result = execute(
            [
                {
                    t: 'set_table_cell',
                    target: { section: 'Tabela', attribute: 'Mapa' },
                    row: num(2),
                    column: text('Nota'),
                    value: text('limpa')
                },
                {
                    t: 'set_table_cell',
                    target: { section: 'Tabela', attribute: 'Mapa' },
                    row: num(1),
                    column: num(1),
                    value: text('Entrada')
                },
                {
                    t: 'set_table_cell',
                    target: { section: 'Tabela', attribute: 'Mapa' },
                    row: num(2),
                    column: num(2),
                    value: text('aberta')
                }
            ],
            { sheet: createValidSheet() }
        );
        const rowError = execute(
            [
                {
                    t: 'set_table_cell',
                    target: { section: 'Tabela', attribute: 'Mapa' },
                    row: num(0),
                    column: text('Nota'),
                    value: text('x')
                }
            ],
            { sheet: createValidSheet() }
        );
        const columnError = execute(
            [
                {
                    t: 'set_table_cell',
                    target: { section: 'Tabela', attribute: 'Mapa' },
                    row: num(1),
                    column: text('Nada'),
                    value: text('x')
                }
            ],
            { sheet: createValidSheet() }
        );
        const numericColumnError = execute(
            [
                {
                    t: 'set_table_cell',
                    target: { section: 'Tabela', attribute: 'Mapa' },
                    row: num(1),
                    column: num(3),
                    value: text('x')
                }
            ],
            { sheet: createValidSheet() }
        );
        const longCell = execute(
            [
                {
                    t: 'set_table_cell',
                    target: { section: 'Tabela', attribute: 'Mapa' },
                    row: num(1),
                    column: text('Nota'),
                    value: text('x'.repeat(129))
                }
            ],
            { sheet: createValidSheet() }
        );
        const emptyTable = execute(
            [
                {
                    t: 'set_table_cell',
                    target: { section: 'Tabela', attribute: 'Mapa' },
                    row: num(1),
                    column: text('Nome'),
                    value: text('x')
                }
            ],
            {
                sheet: patchValue(createValidSheet(), 'Tabela', 'Mapa', { columns: ['Nome', 'Nota'], rows: [] })
            }
        );
        const malformed = execute(
            [
                {
                    t: 'set_table_cell',
                    target: { section: 'Tabela', attribute: 'Mapa' },
                    row: num(1),
                    column: text('Nome'),
                    value: text('x')
                }
            ],
            {
                sheet: patchValue(createValidSheet(), 'Tabela', 'Mapa', { columns: ['Nome', 'Nota'], rows: 'x' })
            }
        );

        expect(result.status).toBe('ok');
        expect(valueOf(result, 'Tabela', 'Mapa')).toEqual({
            columns: ['Nome', 'Nota'],
            rows: [
                ['Entrada', 'vazia'],
                ['Sala 2', 'aberta']
            ]
        });
        expect(rowError.status).toBe('error');
        expect(rowError.error).toContain('Linha 0 não existe');
        expect(columnError.status).toBe('error');
        expect(columnError.error).toContain('Coluna não encontrada');
        expect(numericColumnError.status).toBe('error');
        expect(numericColumnError.error).toContain('Coluna não encontrada');
        expect(longCell.status).toBe('error');
        expect(longCell.error).toContain('128 caracteres');
        expect(emptyTable.status).toBe('error');
        expect(emptyTable.error).toContain('não tem linhas');
        expect(malformed.status).toBe('error');
        expect(malformed.error).toBe('Tabela inválida na ficha.');
    });

    it('define a tabela inteira validando largura das linhas e limites', () => {
        const result = execute(
            [
                {
                    t: 'set_table',
                    target: { section: 'Tabela', attribute: 'Mapa' },
                    rows: [
                        [text('A'), text('1')],
                        [text('B'), text('2')]
                    ]
                }
            ],
            { sheet: createValidSheet() }
        );
        const wrongWidth = execute(
            [
                {
                    t: 'set_table',
                    target: { section: 'Tabela', attribute: 'Mapa' },
                    rows: [[text('A')]]
                }
            ],
            { sheet: createValidSheet() }
        );
        const tooManyRows = execute(
            [
                {
                    t: 'set_table',
                    target: { section: 'Tabela', attribute: 'Mapa' },
                    rows: Array.from({ length: 101 }, () => [text('A'), text('B')])
                }
            ],
            { sheet: createValidSheet() }
        );
        const longCell = execute(
            [
                {
                    t: 'set_table',
                    target: { section: 'Tabela', attribute: 'Mapa' },
                    rows: [[text('x'.repeat(129)), text('B')]]
                }
            ],
            { sheet: createValidSheet() }
        );

        expect(result.status).toBe('ok');
        expect(valueOf(result, 'Tabela', 'Mapa')).toEqual({
            columns: ['Nome', 'Nota'],
            rows: [
                ['A', '1'],
                ['B', '2']
            ]
        });
        expect(wrongWidth.status).toBe('error');
        expect(wrongWidth.error).toContain('cada linha precisa ter esse tamanho');
        expect(tooManyRows.status).toBe('error');
        expect(tooManyRows.error).toContain('no máximo 100 linhas');
        expect(longCell.status).toBe('error');
        expect(longCell.error).toContain('128 caracteres');
    });
});

describe('interpretador: leitura de atributos', () => {
    function read(
        sectionName: string,
        attributeName: string,
        prop?: 'value' | 'actual' | 'min' | 'max' | 'count'
    ): MacroExecutionResult {
        return execute(
            [
                {
                    t: 'result',
                    value: {
                        t: 'attr',
                        target: { section: sectionName, attribute: attributeName },
                        ...(prop ? { prop } : {})
                    }
                }
            ],
            { sheet: createValidSheet() }
        );
    }

    it('lê value/count/actual/min/max de todos os tipos', () => {
        const cases: Array<{
            section: string;
            attribute: string;
            prop?: 'value' | 'actual' | 'min' | 'max' | 'count';
            expected: string | number;
        }> = [
            { section: 'Atributos', attribute: 'Texto', prop: 'value', expected: 'Olá' },
            { section: 'Descrição', attribute: 'Texto', expected: 'História inicial' },
            { section: 'Cabeçalho', attribute: 'Título', expected: 'Lyra' },
            { section: 'Atributos', attribute: 'Número', expected: 12 },
            { section: 'Atributos', attribute: 'Imagem', expected: 'https://exemplo.com/a.png' },
            { section: 'Atributos', attribute: 'Lista', prop: 'value', expected: 2 },
            { section: 'Atributos', attribute: 'Lista', prop: 'count', expected: 2 },
            { section: 'Atributos', attribute: 'Barra', prop: 'value', expected: 5 },
            { section: 'Atributos', attribute: 'Barra', prop: 'actual', expected: 5 },
            { section: 'Atributos', attribute: 'Barra', prop: 'min', expected: 0 },
            { section: 'Atributos', attribute: 'Barra', prop: 'max', expected: 10 },
            { section: 'Condição', attribute: 'Status', prop: 'value', expected: 1 },
            { section: 'Condição', attribute: 'Status', prop: 'count', expected: 1 },
            { section: 'Tabela', attribute: 'Mapa', prop: 'value', expected: 2 },
            { section: 'Tabela', attribute: 'Mapa', prop: 'count', expected: 2 }
        ];

        for (const entry of cases) {
            const result = read(entry.section, entry.attribute, entry.prop);

            expect(result.status).toBe('ok');
            expect(result.resultValue).toBe(entry.expected);
        }
    });

    it('rejeita propriedades não suportadas por tipo', () => {
        const cases: Array<{
            section: string;
            attribute: string;
            prop: 'actual' | 'min' | 'max' | 'count';
            message: string;
        }> = [
            {
                section: 'Atributos',
                attribute: 'Texto',
                prop: 'count',
                message: 'é texto/imagem; use a propriedade value.'
            },
            {
                section: 'Atributos',
                attribute: 'Número',
                prop: 'count',
                message: 'é número; use a propriedade value.'
            },
            {
                section: 'Atributos',
                attribute: 'Imagem',
                prop: 'actual',
                message: 'é texto/imagem; use a propriedade value.'
            },
            {
                section: 'Atributos',
                attribute: 'Lista',
                prop: 'actual',
                message: 'aceita só value ou count.'
            },
            {
                section: 'Atributos',
                attribute: 'Barra',
                prop: 'count',
                message: 'aceita value, actual, min ou max.'
            },
            {
                section: 'Condição',
                attribute: 'Status',
                prop: 'actual',
                message: 'aceita só value ou count.'
            },
            {
                section: 'Tabela',
                attribute: 'Mapa',
                prop: 'actual',
                message: 'aceita só value ou count.'
            }
        ];

        for (const entry of cases) {
            const result = read(entry.section, entry.attribute, entry.prop);

            expect(result.status).toBe('error');
            expect(result.error).toContain(entry.message);
        }
    });

    it('rejeita seção/atributo inexistente e referência Macro', () => {
        const missingSection = read('Nada', 'Texto');
        const missingAttribute = read('Atributos', 'Nada');
        const macroRef = read('Macros', 'Documento');

        expect(missingSection.status).toBe('error');
        expect(missingSection.error).toBe('Seção não encontrada: "Nada".');
        expect(missingAttribute.status).toBe('error');
        expect(missingAttribute.error).toBe('Atributo não encontrado: "Atributos › Nada".');
        expect(macroRef.status).toBe('error');
        expect(macroRef.error).toBe('O atributo "Macros › Documento" não pode ser lido por macros.');
    });

    it('lê barra e lista malformadas como erro amigável', () => {
        const malformedBar = execute(
            [
                {
                    t: 'result',
                    value: { t: 'attr', target: { section: 'Atributos', attribute: 'Barra' } }
                }
            ],
            {
                sheet: patchValue(createValidSheet(), 'Atributos', 'Barra', {
                    actual: 5,
                    max: 10,
                    min: 11,
                    step: 1
                })
            }
        );
        const malformedList = execute(
            [
                {
                    t: 'result',
                    value: { t: 'attr', target: { section: 'Atributos', attribute: 'Lista' } }
                }
            ],
            { sheet: patchValue(createValidSheet(), 'Atributos', 'Lista', null) }
        );

        expect(malformedBar.status).toBe('error');
        expect(malformedBar.error).toBe('Barra inválida na ficha.');
        expect(malformedList.status).toBe('error');
        expect(malformedList.error).toBe('Lista inválida na ficha.');
    });
});

describe('interpretador: matemática, comparações, lógica e conversões', () => {
    function evaluate(value: MacroValue, sheet: SheetAttributes | null = null): MacroExecutionResult {
        return execute([{ t: 'result', value }], sheet ? { sheet } : {});
    }

    it('calcula + - * / % e rejeita divisão/resto por zero', () => {
        expect(evaluate({ t: 'math', op: '+', l: num(7), r: num(3) }).resultValue).toBe(10);
        expect(evaluate({ t: 'math', op: '-', l: num(7), r: num(3) }).resultValue).toBe(4);
        expect(evaluate({ t: 'math', op: '*', l: num(7), r: num(3) }).resultValue).toBe(21);
        const divided = evaluate({ t: 'math', op: '/', l: num(7), r: num(2) });

        expect(divided.resultValue).toBe(3.5);
        expect(divided.resultText).toBe('3.5');
        expect(evaluate({ t: 'math', op: '%', l: num(7), r: num(3) }).resultValue).toBe(1);

        const divZero = evaluate({ t: 'math', op: '/', l: num(1), r: num(0) });
        const modZero = evaluate({ t: 'math', op: '%', l: num(1), r: num(0) });
        const nonNumber = evaluate({ t: 'math', op: '+', l: text('a'), r: num(1) });

        expect(divZero.status).toBe('error');
        expect(divZero.error).toBe('Divisão por zero.');
        expect(modZero.status).toBe('error');
        expect(modZero.error).toBe('Resto da divisão por zero.');
        expect(nonNumber.status).toBe('error');
        expect(nonNumber.error).toContain('esperado um número');
    });

    it('compara números, strings e booleanos, rejeitando tipos mistos na ordem', () => {
        const cases: Array<{
            op: '==' | '!=' | '>' | '>=' | '<' | '<=';
            l: MacroValue;
            r: MacroValue;
            expected: boolean;
        }> = [
            { op: '==', l: num(3), r: num(3), expected: true },
            { op: '!=', l: num(3), r: num(4), expected: true },
            { op: '>', l: num(4), r: num(3), expected: true },
            { op: '>=', l: num(3), r: num(3), expected: true },
            { op: '<', l: num(2), r: num(3), expected: true },
            { op: '<=', l: num(3), r: num(3), expected: true },
            { op: '==', l: text('a'), r: text('a'), expected: true },
            { op: '!=', l: text('a'), r: text('b'), expected: true },
            { op: '<', l: text('a'), r: text('b'), expected: true },
            { op: '>=', l: text('b'), r: text('b'), expected: true },
            { op: '==', l: bool(true), r: bool(true), expected: true },
            { op: '!=', l: bool(true), r: bool(false), expected: true },
            { op: '==', l: num(1), r: text('1'), expected: false },
            { op: '!=', l: num(1), r: text('1'), expected: true }
        ];

        for (const entry of cases) {
            const result = evaluate({ t: 'compare', op: entry.op, l: entry.l, r: entry.r });

            expect(result.status).toBe('ok');
            expect(result.resultValue).toBe(entry.expected);
        }

        const mixedOrder = evaluate({ t: 'compare', op: '>', l: num(1), r: text('1') });
        const boolOrder = evaluate({ t: 'compare', op: '>', l: bool(true), r: bool(false) });

        expect(mixedOrder.status).toBe('error');
        expect(mixedOrder.error).toContain('mesmo tipo');
        expect(boolOrder.status).toBe('error');
        expect(boolOrder.error).toContain('Booleanos aceitam apenas == ou !=');
    });

    it('faz curto-circuito em and/or', () => {
        const divZero = { t: 'math' as const, op: '/' as const, l: num(1), r: num(0) };
        const andFalse = evaluate({
            t: 'logic',
            op: 'and',
            l: bool(false),
            r: divZero
        });
        const orTrue = evaluate({ t: 'logic', op: 'or', l: bool(true), r: divZero });
        const andTrue = evaluate({ t: 'logic', op: 'and', l: bool(true), r: divZero });
        const orFalseMissingVar = evaluate({
            t: 'logic',
            op: 'or',
            l: bool(false),
            r: { t: 'var', name: 'indefinida' }
        });

        expect(andFalse.status).toBe('ok');
        expect(andFalse.resultValue).toBe(false);
        expect(orTrue.status).toBe('ok');
        expect(orTrue.resultValue).toBe(true);
        expect(andTrue.status).toBe('error');
        expect(andTrue.error).toBe('Divisão por zero.');
        expect(orFalseMissingVar.status).toBe('error');
        expect(orFalseMissingVar.error).toBe('Variável não definida: "indefinida".');
    });

    it('avalia operações unárias, min/max e concatenação', () => {
        expect(evaluate({ t: 'unary', op: 'not', v: bool(false) }).resultValue).toBe(true);
        expect(evaluate({ t: 'unary', op: 'not', v: num(0) }).resultValue).toBe(true);
        expect(evaluate({ t: 'unary', op: 'not', v: text('false') }).resultValue).toBe(true);
        expect(evaluate({ t: 'unary', op: 'neg', v: num(5) }).resultValue).toBe(-5);
        expect(evaluate({ t: 'unary', op: 'abs', v: num(-3.7) }).resultValue).toBe(3.7);
        expect(evaluate({ t: 'unary', op: 'round', v: num(2.5) }).resultValue).toBe(3);
        expect(evaluate({ t: 'unary', op: 'floor', v: num(-1.2) }).resultValue).toBe(-2);
        expect(evaluate({ t: 'unary', op: 'ceil', v: num(1.2) }).resultValue).toBe(2);
        expect(evaluate({ t: 'minmax', op: 'min', l: num(4), r: num(2) }).resultValue).toBe(2);
        expect(evaluate({ t: 'minmax', op: 'max', l: num(4), r: num(2) }).resultValue).toBe(4);

        const concat = evaluate({
            t: 'concat',
            sep: ' | ',
            parts: [text('A'), num(2), bool(true)]
        });
        const negText = evaluate({ t: 'unary', op: 'neg', v: text('x') });
        const minText = evaluate({ t: 'minmax', op: 'min', l: text('a'), r: num(1) });

        expect(concat.resultValue).toBe('A | 2 | true');
        expect(negText.status).toBe('error');
        expect(negText.error).toContain('esperado um número');
        expect(minText.status).toBe('error');
        expect(minText.error).toContain('esperado um número');
    });

    it('converte entre number, text e bool e falha em texto não numérico', () => {
        expect(evaluate({ t: 'convert', to: 'number', v: text('42') }).resultValue).toBe(42);
        expect(evaluate({ t: 'convert', to: 'number', v: text(' -3.5 ') }).resultValue).toBe(-3.5);
        expect(evaluate({ t: 'convert', to: 'number', v: bool(true) }).resultValue).toBe(1);
        expect(evaluate({ t: 'convert', to: 'number', v: bool(false) }).resultValue).toBe(0);
        expect(evaluate({ t: 'convert', to: 'number', v: num(7) }).resultValue).toBe(7);
        expect(evaluate({ t: 'convert', to: 'text', v: num(3.14159) }).resultValue).toBe('3.14');
        expect(evaluate({ t: 'convert', to: 'text', v: bool(true) }).resultValue).toBe('true');
        expect(evaluate({ t: 'convert', to: 'bool', v: text('0') }).resultValue).toBe(false);
        expect(evaluate({ t: 'convert', to: 'bool', v: text('sim') }).resultValue).toBe(true);
        expect(evaluate({ t: 'convert', to: 'bool', v: num(0) }).resultValue).toBe(false);
        expect(evaluate({ t: 'convert', to: 'bool', v: num(2) }).resultValue).toBe(true);

        const badText = evaluate({ t: 'convert', to: 'number', v: text('abc') });
        const longText = evaluate({ t: 'convert', to: 'number', v: text('1'.repeat(65)) });
        const badFormat = evaluate({ t: 'convert', to: 'number', v: text('1.2.3') });

        expect(badText.status).toBe('error');
        expect(badText.error).toBe('Não foi possível converter o texto em número.');
        expect(longText.status).toBe('error');
        expect(longText.error).toBe('Não foi possível converter o texto em número.');
        expect(badFormat.status).toBe('error');
        expect(badFormat.error).toBe('Não foi possível converter o texto em número.');
    });
});

describe('interpretador: controle de fluxo, limites e atomicidade', () => {
    it('executa if/else e registra o ramo no trace', () => {
        const truthy = execute([
            {
                t: 'if',
                cond: bool(true),
                then: [{ t: 'say', value: text('sim') }],
                else: [{ t: 'say', value: text('não') }]
            }
        ]);
        const falsy = execute([
            {
                t: 'if',
                cond: bool(false),
                then: [{ t: 'say', value: text('sim') }],
                else: [{ t: 'say', value: text('não') }]
            }
        ]);
        const noElse = execute([{ t: 'if', cond: bool(false), then: [{ t: 'say', value: text('sim') }] }]);

        expect(truthy.resultText).toBe('sim');
        expect(truthy.trace.find(entry => entry.kind === 'branch')?.value).toBe('verdadeiro');
        expect(falsy.resultText).toBe('não');
        expect(falsy.trace.find(entry => entry.kind === 'branch')?.value).toBe('falso');
        expect(noElse.status).toBe('ok');
        expect(noElse.resultText).toBe('Concluído');
    });

    it('executa o condicional padrão resultado >= 0 sem exigir definição prévia', () => {
        const defaultIf: MacroBlock = {
            t: 'if',
            cond: { t: 'compare', op: '>=', l: { t: 'var', name: 'resultado' }, r: num(0) },
            then: [{ t: 'say', value: text('não negativo') }],
            else: [{ t: 'say', value: text('negativo') }]
        };
        const implicit = execute([defaultIf]);
        const negative = execute([{ t: 'set_var', name: 'resultado', value: num(-1) }, defaultIf]);

        expect(implicit.status).toBe('ok');
        expect(implicit.resultText).toBe('não negativo');
        expect(negative.status).toBe('ok');
        expect(negative.resultText).toBe('negativo');
    });

    it('repete N vezes e repete enquanto a condição valer', () => {
        const repeated = execute(
            [
                {
                    t: 'repeat',
                    times: num(3),
                    body: [{ t: 'add_number', target: { section: 'Atributos', attribute: 'Número' }, value: num(2) }]
                }
            ],
            { sheet: createValidSheet() }
        );
        const whileResult = execute([
            { t: 'set_var', name: 'n', value: num(0) },
            {
                t: 'repeat_while',
                cond: { t: 'compare', op: '<', l: { t: 'var', name: 'n' }, r: num(3) },
                body: [
                    {
                        t: 'set_var',
                        name: 'n',
                        value: { t: 'math', op: '+', l: { t: 'var', name: 'n' }, r: num(1) }
                    }
                ]
            },
            { t: 'result', value: { t: 'var', name: 'n' } }
        ]);
        const whileSkipped = execute([
            { t: 'set_var', name: 'n', value: num(5) },
            {
                t: 'repeat_while',
                cond: { t: 'compare', op: '<', l: { t: 'var', name: 'n' }, r: num(3) },
                body: [{ t: 'say', value: text('nunca') }]
            },
            { t: 'result', value: { t: 'var', name: 'n' } }
        ]);

        expect(repeated.status).toBe('ok');
        expect(valueOf(repeated, 'Atributos', 'Número')).toBe('18');
        expect(repeated.trace.find(entry => entry.kind === 'loop')?.text).toBe('Repetir 3 vezes');
        expect(whileResult.status).toBe('ok');
        expect(whileResult.resultValue).toBe(3);
        expect(whileSkipped.resultValue).toBe(5);
        expect(whileSkipped.trace.find(entry => entry.kind === 'loop')?.value).toBe('0');
    });

    it('rejeita repetição negativa, fracionária ou acima do limite de iterações', () => {
        const negative = execute([{ t: 'repeat', times: num(-1), body: [] }]);
        const fractional = execute([{ t: 'repeat', times: { t: 'math', op: '/', l: num(1), r: num(2) }, body: [] }]);
        const overLimit = execute([{ t: 'repeat', times: num(2), body: [] }], { maxLoopIterations: 1 });
        const whileOverLimit = execute([{ t: 'repeat_while', cond: bool(true), body: [] }], { maxLoopIterations: 2 });

        expect(negative.status).toBe('error');
        expect(negative.error).toBe('Repetir: a quantidade não pode ser negativa.');
        expect(fractional.status).toBe('error');
        expect(fractional.error).toContain('inteiro');
        expect(overLimit.status).toBe('error');
        expect(overLimit.error).toBe('Limite de 1 repetições por bloco excedido.');
        expect(whileOverLimit.status).toBe('error');
        expect(whileOverLimit.error).toBe('Limite de 2 repetições por bloco excedido.');
    });

    it('limita a 64 variáveis locais sem contar sobrescritas', () => {
        const names = Array.from({ length: 64 }, (_, index) => `v${index}`);
        const blocks: MacroBlock[] = names.map((name, index) => ({
            t: 'set_var',
            name,
            value: num(index)
        }));
        const atLimit = execute(blocks);
        const overwrite = execute([...blocks, { t: 'set_var', name: 'v0', value: num(999) }]);
        const overLimit = execute([...blocks, { t: 'set_var', name: 'v64', value: num(0) }]);

        expect(atLimit.status).toBe('ok');
        expect(overwrite.status).toBe('ok');
        expect(overLimit.status).toBe('error');
        expect(overLimit.error).toBe('Limite de 64 variáveis por execução excedido.');
    });

    it('respeita o limite de passos configurável', () => {
        const oneSay: MacroBlock[] = [{ t: 'say', value: text('x') }];
        const ok = execute(oneSay, { maxSteps: 2 });
        const blocked = execute(oneSay, { maxSteps: 1 });

        expect(ok.status).toBe('ok');
        expect(ok.steps).toBe(2);
        expect(blocked.status).toBe('error');
        expect(blocked.error).toBe('Limite de 1 passos por execução excedido.');
    });

    it('interrompe por timeout usando um relógio falso determinístico e descarta escritas pendentes', () => {
        function clockRuns(): { now: () => number } {
            let current = 0;

            return {
                now: () => {
                    current += 100;
                    return current;
                }
            };
        }

        const sheet = createValidSheet();
        const twoBlocks: MacroBlock[] = [
            { t: 'set_number', target: { section: 'Atributos', attribute: 'Número' }, value: num(99) },
            { t: 'add_bar', target: { section: 'Atributos', attribute: 'Barra' }, value: num(2) }
        ];
        const threeBlocks: MacroBlock[] = [...twoBlocks, { t: 'say', value: text('c') }];
        const ok = execute(twoBlocks, { sheet, now: clockRuns().now, timeoutMs: 500 });
        const timedOut = execute(threeBlocks, { sheet, now: clockRuns().now, timeoutMs: 500 });

        expect(ok.status).toBe('ok');
        expect(valueOf(ok, 'Atributos', 'Número')).toBe('99');
        expect(valueOf(ok, 'Atributos', 'Barra')).toMatchObject({ actual: 7 });
        expect(ok.changes).toHaveLength(2);
        expect(timedOut.status).toBe('error');
        expect(timedOut.error).toBe('Tempo limite de execução excedido.');
        expect(timedOut.changes).toEqual([]);
        expect(timedOut.attributes).toBeUndefined();
        expect(findAttribute(sheet, 'Atributos', 'Número').attribute.value).toBe('12');
        expect(findAttribute(sheet, 'Atributos', 'Barra').attribute.value).toMatchObject({ actual: 5 });
    });

    it('limita a quantidade de entradas no trace com traceMax', () => {
        const result = execute(
            ['a', 'b', 'c', 'd'].map(value => ({ t: 'say' as const, value: text(value) })),
            { traceMax: 2 }
        );

        expect(result.status).toBe('ok');
        expect(result.resultText).toBe('d');
        expect(result.trace.map(entry => entry.text)).toEqual(['a', 'b']);
        expect(result.trace.map(entry => entry.index)).toEqual([1, 2]);
    });

    it('é atômico: erro no meio descarta alterações e não muta a ficha original', () => {
        const sheet = createValidSheet();
        const success = execute(
            [
                { t: 'set_number', target: { section: 'Atributos', attribute: 'Número' }, value: num(99) },
                { t: 'add_bar', target: { section: 'Atributos', attribute: 'Barra' }, value: num(2) }
            ],
            { sheet }
        );

        expect(success.status).toBe('ok');
        expect(valueOf(success, 'Atributos', 'Número')).toBe('99');
        expect(findAttribute(sheet, 'Atributos', 'Número').attribute.value).toBe('12');
        expect(findAttribute(sheet, 'Atributos', 'Barra').attribute.value).toMatchObject({ actual: 5 });

        if (success.attributes) {
            patchValue(success.attributes, 'Atributos', 'Número', '777');
        }

        expect(findAttribute(sheet, 'Atributos', 'Número').attribute.value).toBe('12');

        const failed = execute(
            [
                { t: 'set_number', target: { section: 'Atributos', attribute: 'Número' }, value: num(99) },
                { t: 'set_bar', target: { section: 'Atributos', attribute: 'Barra' }, value: num(1) },
                { t: 'set_text', target: { section: 'Atributos', attribute: 'NãoExiste' }, value: text('x') }
            ],
            { sheet }
        );

        expect(failed.status).toBe('error');
        expect(failed.changes).toEqual([]);
        expect(failed.attributes).toBeUndefined();
        expect(failed.error).toBe('Atributo não encontrado: "Atributos › NãoExiste".');
        expect(failed.trace.at(-1)?.kind).toBe('error');
        expect(findAttribute(sheet, 'Atributos', 'Número').attribute.value).toBe('12');
    });

    it('produz uma ficha válida pelo schema após execução feliz com todos os tipos', () => {
        const sheet = createValidSheet();

        expect(sheetAttributesSchema.safeParse(sheet).success).toBe(true);

        const result = execute(
            [
                { t: 'set_text', target: { section: 'Atributos', attribute: 'Texto' }, value: text('Novo texto') },
                { t: 'set_number', target: { section: 'Atributos', attribute: 'Número' }, value: num(20) },
                {
                    t: 'set_image',
                    target: { section: 'Atributos', attribute: 'Imagem' },
                    value: text('https://exemplo.com/novo.webp')
                },
                {
                    t: 'add_item',
                    target: { section: 'Atributos', attribute: 'Lista' },
                    name: text('Tocha'),
                    quantity: num(2)
                },
                { t: 'add_bar', target: { section: 'Atributos', attribute: 'Barra' }, value: num(3) },
                { t: 'toggle_status', target: { section: 'Condição', attribute: 'Status' }, item: text('s1') },
                {
                    t: 'set_table_cell',
                    target: { section: 'Tabela', attribute: 'Mapa' },
                    row: num(2),
                    column: text('Nota'),
                    value: text('limpa')
                },
                { t: 'set_text', target: { section: 'Descrição', attribute: 'Texto' }, value: text('Nova história') },
                { t: 'set_text', target: { section: 'Cabeçalho', attribute: 'Título' }, value: text('') },
                {
                    t: 'set_image',
                    target: { section: 'Aparência', attribute: 'Rosto' },
                    value: text('https://exemplo.com/novo.png')
                }
            ],
            { sheet }
        );

        expect(result.status).toBe('ok');
        expect(result.attributes).toBeDefined();
        expect(sheetAttributesSchema.safeParse(result.attributes).success).toBe(true);

        const changes = result.changes;
        const change = (section: string, attribute: string) =>
            changes.find(entry => entry.section === section && entry.attribute === attribute);

        expect(changes).toHaveLength(10);
        expect(change('Atributos', 'Texto')).toMatchObject({
            type: 0,
            before: 'Olá',
            after: 'Novo texto'
        });
        expect(change('Atributos', 'Número')).toMatchObject({
            type: 1,
            before: '12',
            after: '20'
        });
        expect(change('Atributos', 'Imagem')).toMatchObject({
            type: 2,
            before: 'https://exemplo.com/a.png',
            after: 'https://exemplo.com/novo.webp'
        });
        expect(change('Atributos', 'Lista')).toMatchObject({
            type: 3,
            before: 'Poção ×2, Corda ×1',
            after: 'Poção ×2, Corda ×1, Tocha ×2'
        });
        expect(change('Atributos', 'Barra')).toMatchObject({
            type: 4,
            before: '5/10',
            after: '8/10'
        });
        expect(change('Condição', 'Status')).toMatchObject({
            type: 5,
            before: 'Medo',
            after: 'Bênção, Medo'
        });
        expect(change('Tabela', 'Mapa')).toMatchObject({
            type: 6,
            before: '2 colunas × 2 linhas',
            after: '2 colunas × 2 linhas'
        });
        expect(change('Descrição', 'Texto')).toMatchObject({
            before: 'História inicial',
            after: 'Nova história'
        });
        expect(change('Cabeçalho', 'Título')).toMatchObject({
            before: 'Lyra',
            after: ''
        });
        expect(change('Aparência', 'Rosto')).toMatchObject({
            before: 'https://exemplo.com/rosto.png',
            after: 'https://exemplo.com/novo.png'
        });
    });
});

describe('interpretador: helpers exportados', () => {
    it('converte escalares e avalia veracidade', () => {
        expect(scalarToText(3.14159)).toBe('3.14');
        expect(scalarToText(7)).toBe('7');
        expect(scalarToText(true)).toBe('true');
        expect(() => scalarToText(Number.NaN)).toThrow('Valor numérico inválido.');
        expect(formatScalar(true)).toBe('verdadeiro');
        expect(formatScalar(false)).toBe('falso');
        expect(formatScalar(3.5)).toBe('3.5');

        expect(isTruthy(true)).toBe(true);
        expect(isTruthy(false)).toBe(false);
        expect(isTruthy(0)).toBe(false);
        expect(isTruthy(2)).toBe(true);
        expect(isTruthy('')).toBe(false);
        expect(isTruthy('   ')).toBe(false);
        expect(isTruthy('false')).toBe(false);
        expect(isTruthy('0')).toBe(false);
        expect(isTruthy('não')).toBe(false);
        expect(isTruthy('nao')).toBe(false);
        expect(isTruthy('sim')).toBe(true);
    });

    it('formata valores de atributo para exibição', () => {
        expect(formatAttributeValue({ type: 0, value: 'Texto' })).toBe('Texto');
        expect(formatAttributeValue({ type: 3, value: { items: [{ name: 'Poção', quantity: '2' }] } })).toBe(
            'Poção ×2'
        );
        expect(formatAttributeValue({ type: 4, value: { actual: 5, max: 10, min: 0, step: 1 } })).toBe('5/10');
        expect(
            formatAttributeValue({
                type: 5,
                value: {
                    items: [
                        { id: '1', name: 'A', color: '#000000', blink: false, active: true },
                        { id: '2', name: 'B', color: '#000000', blink: false, active: false }
                    ]
                }
            })
        ).toBe('A');
        expect(
            formatAttributeValue({
                type: 6,
                value: {
                    columns: ['A', 'B'],
                    rows: [['1', '2']]
                }
            })
        ).toBe('2 colunas × 1 linhas');
        expect(formatAttributeValue({ type: 3, value: null as never })).toBe('');
    });
});
