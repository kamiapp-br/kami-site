import { describe, expect, it } from 'vitest';
import { MACRO_REALTIME_FINISHED_MAX_BYTES } from '../../shared/constants/macro';
import { executeMacro } from '../../shared/macros/interpreter';
import type { SheetAttributes } from '../../shared/types/sheet';
import {
    isMacroExecutionFinishTooLarge,
    macroExecutionFinishSchema,
    macroExecutionStartSchema,
    macroExecutionStepsSchema
} from '../../server/schemas/macro-execution';

const base = {
    executionId: 'exec-1',
    sheetId: 7,
    sectionName: 'Ataques',
    macroId: 10,
    macroName: 'Golpe',
    buttonId: 'b1',
    buttonName: 'Rolar'
};

const traceEntry = {
    index: 1,
    kind: 'step' as const,
    text: 'Definir variável x',
    detail: 'detalhe',
    value: 'valor'
};

const roll = {
    formula: '1d20',
    normalized: '1d20',
    total: 15,
    isDice: true,
    breakdown: '1d20 [15] = 15',
    terms: [
        {
            source: '1d20',
            quantity: 1,
            faces: 20,
            rolls: [15],
            kept: [15],
            value: 15,
            mode: 'sum' as const
        }
    ]
};

describe('schema de execução de macro em tempo real', () => {
    it('aceita payloads válidos de início, passos (com metadados) e término', () => {
        expect(macroExecutionStartSchema.safeParse({ ...base, mode: 'blocks' }).success).toBe(true);
        expect(
            macroExecutionStepsSchema.safeParse({
                ...base,
                steps: [traceEntry]
            }).success
        ).toBe(true);
        expect(
            macroExecutionFinishSchema.safeParse({
                ...base,
                status: 'ok',
                steps: 3,
                resultText: '15',
                resultValue: 15,
                roll,
                changes: [
                    {
                        section: 'Atributos',
                        attribute: 'Força',
                        type: 1,
                        before: '12',
                        after: '15'
                    }
                ],
                trace: [traceEntry]
            }).success
        ).toBe(true);
    });

    it('exige os metadados da seção, macro e botão no payload de passos', () => {
        expect(
            macroExecutionStepsSchema.safeParse({
                executionId: 'exec-1',
                sheetId: 7,
                steps: [traceEntry]
            }).success
        ).toBe(false);
        expect(
            macroExecutionStepsSchema.safeParse({
                executionId: 'exec-1',
                sheetId: 7,
                sectionName: 'Ataques',
                macroId: 10,
                macroName: 'Golpe',
                buttonId: 'b1',
                buttonName: 'Rolar',
                steps: [traceEntry]
            }).success
        ).toBe(true);
    });

    it('rejeita trace com texto acima de 300 e lote acima do limite', () => {
        expect(
            macroExecutionStepsSchema.safeParse({
                ...base,
                steps: [{ ...traceEntry, text: 'x'.repeat(301) }]
            }).success
        ).toBe(false);
        expect(
            macroExecutionStepsSchema.safeParse({
                ...base,
                steps: Array.from({ length: 61 }, (_, index) => ({
                    ...traceEntry,
                    index: index + 1
                }))
            }).success
        ).toBe(false);
    });

    it('rejeita rolagem gigante e campos de término fora dos limites', () => {
        const giantRoll = {
            ...roll,
            terms: [
                {
                    ...roll.terms[0],
                    rolls: Array.from({ length: 2001 }, () => 1)
                }
            ]
        };
        const tooManyDice = {
            ...roll,
            terms: [
                { ...roll.terms[0], quantity: 1000, rolls: [1], kept: [1] },
                { ...roll.terms[0], quantity: 1000, rolls: [1], kept: [1] },
                { ...roll.terms[0], quantity: 1000, rolls: [1], kept: [1] }
            ]
        };

        expect(
            macroExecutionFinishSchema.safeParse({
                ...base,
                status: 'ok',
                steps: 3,
                resultText: '15',
                roll: giantRoll,
                changes: [],
                trace: []
            }).success
        ).toBe(false);
        expect(
            macroExecutionFinishSchema.safeParse({
                ...base,
                status: 'ok',
                steps: 3,
                resultText: '15',
                roll: tooManyDice,
                changes: [],
                trace: []
            }).success
        ).toBe(false);
        expect(
            macroExecutionFinishSchema.safeParse({
                ...base,
                status: 'error',
                steps: 3,
                resultText: 'x'.repeat(4097),
                changes: [],
                trace: [],
                error: 'e'.repeat(501)
            }).success
        ).toBe(false);
        expect(
            macroExecutionFinishSchema.safeParse({
                ...base,
                status: 'ok',
                steps: 10_001,
                resultText: '15',
                changes: [],
                trace: []
            }).success
        ).toBe(false);
    });

    it('aceita changes de 4096 caracteres gerados por uma execução real do interpretador', () => {
        const sheet: SheetAttributes = {
            sections: [
                {
                    name: 'Descrição',
                    type: 1,
                    position: 0,
                    attributes: [{ name: 'Texto', type: 0, position: 0, value: 'a'.repeat(4096) }]
                }
            ]
        };
        const result = executeMacro({
            button: {
                id: 'b1',
                name: 'Alterar',
                blocks: [
                    {
                        t: 'set_text',
                        target: { section: 'Descrição', attribute: 'Texto' },
                        value: { t: 'text', v: 'b'.repeat(4096) }
                    }
                ]
            },
            sheet
        });

        expect(result.status).toBe('ok');
        expect(result.changes[0]?.before).toHaveLength(4096);
        expect(result.changes[0]?.after).toHaveLength(4096);
        expect(
            macroExecutionFinishSchema.safeParse({
                ...base,
                status: result.status,
                steps: result.steps,
                resultText: result.resultText,
                ...(result.resultValue !== undefined ? { resultValue: result.resultValue } : {}),
                ...(result.roll ? { roll: result.roll } : {}),
                changes: result.changes,
                trace: result.trace,
                ...(result.error !== undefined ? { error: result.error } : {})
            }).success
        ).toBe(true);
    });

    it('aceita número puro 2000, 50 termos, 201 mudanças e mudança de lista longa do interpretador', () => {
        const finishPayload = (result: ReturnType<typeof executeMacro>) => ({
            ...base,
            status: result.status,
            steps: result.steps,
            resultText: result.resultText,
            ...(result.resultValue !== undefined ? { resultValue: result.resultValue } : {}),
            ...(result.roll ? { roll: result.roll } : {}),
            changes: result.changes,
            trace: result.trace,
            ...(result.error !== undefined ? { error: result.error } : {})
        });

        const pureNumber = executeMacro({
            button: {
                id: 'b1',
                name: 'Numero',
                blocks: [{ t: 'result', value: { t: 'roll', formula: '2000' } }]
            }
        });
        const manyTermsFormula = Array.from({ length: 50 }, () => '1d4').join('+');
        const manyTerms = executeMacro({
            button: {
                id: 'b1',
                name: 'Termos',
                blocks: [{ t: 'result', value: { t: 'roll', formula: manyTermsFormula } }]
            }
        });
        const changeSheet: SheetAttributes = {
            sections: [
                {
                    name: 'Dados',
                    type: 0,
                    position: 0,
                    attributes: Array.from({ length: 201 }, (_, index) => ({
                        name: `Campo ${index}`,
                        type: 0 as const,
                        position: index,
                        value: 'a'
                    }))
                }
            ]
        };
        const manyChanges = executeMacro({
            button: {
                id: 'b1',
                name: 'Mudancas',
                blocks: Array.from({ length: 201 }, (_, index) => ({
                    t: 'set_text' as const,
                    target: { section: 'Dados', attribute: `Campo ${index}` },
                    value: { t: 'text' as const, v: 'b' }
                }))
            },
            sheet: changeSheet
        });
        const longItemName = `Item 00 ${'x'.repeat(24)}`;
        const listSheet: SheetAttributes = {
            sections: [
                {
                    name: 'Itens',
                    type: 0,
                    position: 0,
                    attributes: [
                        {
                            name: 'Mochila',
                            type: 3,
                            position: 0,
                            value: {
                                items: Array.from({ length: 100 }, (_, index) => ({
                                    name:
                                        index === 0
                                            ? longItemName
                                            : `Item ${String(index).padStart(2, '0')} ${'x'.repeat(24)}`,
                                    quantity: '9'.repeat(32)
                                }))
                            }
                        }
                    ]
                }
            ]
        };
        const longList = executeMacro({
            button: {
                id: 'b1',
                name: 'Lista',
                blocks: [
                    {
                        t: 'set_item_quantity',
                        target: { section: 'Itens', attribute: 'Mochila' },
                        name: { t: 'text', v: longItemName },
                        quantity: { t: 'num', v: 1 }
                    }
                ]
            },
            sheet: listSheet
        });

        expect(pureNumber.status).toBe('ok');
        expect(pureNumber.roll?.terms[0]?.faces).toBe(2000);
        expect(macroExecutionFinishSchema.safeParse(finishPayload(pureNumber)).success).toBe(true);

        expect(manyTerms.status).toBe('ok');
        expect(manyTerms.roll?.terms).toHaveLength(50);
        expect(macroExecutionFinishSchema.safeParse(finishPayload(manyTerms)).success).toBe(true);

        expect(manyChanges.status).toBe('ok');
        expect(manyChanges.changes).toHaveLength(201);
        expect(macroExecutionFinishSchema.safeParse(finishPayload(manyChanges)).success).toBe(true);

        expect(longList.status).toBe('ok');
        expect(longList.changes[0]?.before.length).toBeGreaterThan(4096);
        expect(macroExecutionFinishSchema.safeParse(finishPayload(longList)).success).toBe(true);
    });

    it('rejeita payload de término acima do teto de bytes serializado', () => {
        const huge = {
            ...base,
            status: 'ok',
            steps: 1,
            resultText: 'ok',
            changes: Array.from({ length: 200 }, () => ({
                section: 'S',
                attribute: 'A',
                type: 0,
                before: 'x'.repeat(4096),
                after: 'y'.repeat(4096)
            })),
            trace: []
        };

        expect(JSON.stringify(huge).length).toBeGreaterThan(MACRO_REALTIME_FINISHED_MAX_BYTES);
        expect(macroExecutionFinishSchema.safeParse(huge).success).toBe(false);
    });

    it('aceita término mínimo e rejeita trace/changes/resultValue fora dos limites', () => {
        expect(
            macroExecutionFinishSchema.safeParse({
                ...base,
                status: 'error',
                steps: 0,
                resultText: '',
                changes: [],
                trace: [],
                error: 'falhou'
            }).success
        ).toBe(true);

        const tooManyTrace = Array.from({ length: 501 }, (_, index) => ({
            index: index + 1,
            kind: 'step' as const,
            text: 'passo'
        }));
        const tooManyChanges = Array.from({ length: 10_001 }, () => ({
            section: 'S',
            attribute: 'A',
            type: 0,
            before: 'a',
            after: 'b'
        }));

        expect(
            macroExecutionFinishSchema.safeParse({
                ...base,
                status: 'ok',
                steps: 1,
                resultText: 'ok',
                changes: [],
                trace: tooManyTrace
            }).success
        ).toBe(false);
        expect(
            macroExecutionFinishSchema.safeParse({
                ...base,
                status: 'ok',
                steps: 1,
                resultText: 'ok',
                changes: tooManyChanges,
                trace: []
            }).success
        ).toBe(false);
        expect(
            macroExecutionFinishSchema.safeParse({
                ...base,
                status: 'ok',
                steps: 1,
                resultText: 'ok',
                resultValue: 'x'.repeat(4097),
                changes: [],
                trace: []
            }).success
        ).toBe(false);
        expect(
            macroExecutionFinishSchema.safeParse({
                ...base,
                status: 'ok',
                steps: 1,
                resultText: 'ok',
                resultValue: Number.NaN,
                changes: [],
                trace: []
            }).success
        ).toBe(false);
        expect(
            macroExecutionFinishSchema.safeParse({
                ...base,
                status: 'ok',
                steps: 1,
                resultText: 'ok',
                changes: [],
                trace: [{ index: 0, kind: 'step', text: 'x' }]
            }).success
        ).toBe(false);
        expect(
            macroExecutionFinishSchema.safeParse({
                ...base,
                status: 'ok',
                steps: 1,
                resultText: 'ok',
                changes: [],
                trace: [{ index: 1, kind: 'step', text: 'x', detail: 'd'.repeat(501) }]
            }).success
        ).toBe(false);
        expect(
            macroExecutionFinishSchema.safeParse({
                ...base,
                status: 'ok',
                steps: 1,
                resultText: 'ok',
                changes: [],
                trace: [{ index: 1, kind: 'step', text: 'x', value: 'v'.repeat(301) }]
            }).success
        ).toBe(false);
        expect(
            macroExecutionFinishSchema.safeParse({
                ...base,
                macroName: 'm'.repeat(65),
                status: 'ok',
                steps: 1,
                resultText: 'ok',
                changes: [],
                trace: []
            }).success
        ).toBe(false);
        expect(macroExecutionStartSchema.safeParse({ ...base, mode: 'outro' }).success).toBe(false);
        expect(
            macroExecutionStartSchema.safeParse({
                ...base,
                sheetId: 0,
                macroId: 10,
                mode: 'blocks'
            }).success
        ).toBe(false);
    });

    it('mede o teto do término em bytes UTF-8, não em code units', () => {
        const multibyte = {
            ...base,
            status: 'ok',
            steps: 1,
            resultText: 'ok',
            changes: Array.from({ length: 80 }, () => ({
                section: 'S',
                attribute: 'A',
                type: 0,
                before: 'é'.repeat(4096),
                after: 'é'.repeat(4096)
            })),
            trace: []
        };
        const serialized = JSON.stringify(multibyte);

        expect(serialized.length).toBeLessThanOrEqual(MACRO_REALTIME_FINISHED_MAX_BYTES);
        expect(new TextEncoder().encode(serialized).length).toBeGreaterThan(MACRO_REALTIME_FINISHED_MAX_BYTES);
        expect(isMacroExecutionFinishTooLarge(multibyte)).toBe(true);
        expect(macroExecutionFinishSchema.safeParse(multibyte).success).toBe(false);
    });
});
