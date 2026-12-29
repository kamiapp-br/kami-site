import { z } from 'zod';
import {
    MACRO_BUTTON_NAME_MAX_LENGTH,
    MACRO_EXECUTION_MAX_STEPS,
    MACRO_FORMULA_MAX_LENGTH,
    MACRO_NAME_MAX_LENGTH,
    MACRO_REALTIME_FINISHED_MAX_BYTES,
    MACRO_REALTIME_TRACE_CHUNK_MAX,
    MACRO_TEXT_MAX_LENGTH,
    MACRO_TRACE_MAX
} from '~~/shared/constants/macro';
import {
    MAX_DICE_FACES,
    MAX_DICE_QUANTITY,
    MAX_FORMULA_LENGTH,
    MAX_FORMULA_TERMS,
    MAX_PLAIN_NUMBER,
    MAX_ROLLS_IN_BREAKDOWN,
    MAX_THRESHOLD,
    MAX_TOTAL_DICE_PER_FORMULA
} from '~~/shared/macros/dice';
import {
    SHEET_ATTRIBUTE_NAME_MAX_LENGTH,
    SHEET_ATTRIBUTES_MAX,
    SHEET_DESCRIPTION_MAX_LENGTH,
    SHEET_LIST_ITEMS_MAX,
    SHEET_LIST_QUANTITY_MAX_LENGTH,
    SHEET_SECTIONS_MAX,
    SHEET_SECTION_NAME_MAX_LENGTH
} from './sheet';

const TRACE_TEXT_MAX = 300;
const TRACE_DETAIL_MAX = 500;
const TRACE_VALUE_MAX = 300;
const MAX_IDS_LENGTH = 64;
const MAX_BUTTON_ID_LENGTH = 64;
const MAX_ROLL_TERMS = MAX_FORMULA_TERMS;
const MAX_ROLL_DICE = MAX_DICE_QUANTITY;
const MAX_ROLL_DICE_FACES = Math.max(MAX_DICE_FACES, MAX_PLAIN_NUMBER);
const MAX_ROLL_THRESHOLD = MAX_THRESHOLD;
const MAX_ROLL_DISPLAY_DIGITS = String(MAX_PLAIN_NUMBER).length;
const MAX_ROLL_BREAKDOWN =
    MAX_FORMULA_TERMS * (32 + MAX_ROLLS_IN_BREAKDOWN * (MAX_ROLL_DISPLAY_DIGITS + 2)) + MAX_FORMULA_LENGTH;
const MAX_ROLL_SOURCE = 32;
const MAX_CHANGES = SHEET_SECTIONS_MAX * SHEET_ATTRIBUTES_MAX;
const MAX_CHANGE_FIELD = 1024;
// Maior texto formatado por `formatAttributeValue`: descrição (4096) ou lista
// completa (`nome ×quantidade`, separada por `, `, até 100 itens).
const MAX_CHANGE_TEXT = Math.max(
    SHEET_DESCRIPTION_MAX_LENGTH,
    SHEET_LIST_ITEMS_MAX * (SHEET_ATTRIBUTE_NAME_MAX_LENGTH + 2 + SHEET_LIST_QUANTITY_MAX_LENGTH) +
        (SHEET_LIST_ITEMS_MAX - 1) * 2
);
const MAX_ERROR_LENGTH = 500;

const finiteNumber = z.number().refine(value => Number.isFinite(value), 'Número inválido');

const macroScalarSchema = z.union([
    finiteNumber,
    z.string().max(MACRO_TEXT_MAX_LENGTH, 'Texto longo demais'),
    z.boolean()
]);

const traceEntrySchema = z.object({
    index: z.number().int().min(1).max(MACRO_EXECUTION_MAX_STEPS),
    kind: z.enum(['step', 'roll', 'branch', 'loop', 'say', 'result', 'change', 'error']),
    text: z.string().max(TRACE_TEXT_MAX, 'Texto do trace longo demais'),
    detail: z.string().max(TRACE_DETAIL_MAX, 'Detalhe do trace longo demais').optional(),
    value: z.string().max(TRACE_VALUE_MAX, 'Valor do trace longo demais').optional()
});

const diceTermSchema = z.object({
    source: z.string().max(MAX_ROLL_SOURCE, 'Origem do termo longa demais'),
    quantity: z.number().int().min(1).max(MAX_ROLL_DICE),
    faces: z.number().int().min(1).max(MAX_ROLL_DICE_FACES),
    rolls: z.array(finiteNumber).max(MAX_TOTAL_DICE_PER_FORMULA),
    kept: z.array(finiteNumber).max(MAX_TOTAL_DICE_PER_FORMULA),
    value: finiteNumber,
    mode: z.enum(['sum', 'highest', 'lowest', 'greater', 'less']),
    threshold: z.number().int().min(1).max(MAX_ROLL_THRESHOLD).optional()
});

const rollSchema = z
    .object({
        formula: z.string().max(MAX_FORMULA_LENGTH, 'Fórmula longa demais'),
        normalized: z.string().max(MACRO_FORMULA_MAX_LENGTH, 'Fórmula normalizada longa demais'),
        total: finiteNumber,
        terms: z.array(diceTermSchema).max(MAX_ROLL_TERMS),
        isDice: z.boolean(),
        breakdown: z.string().max(MAX_ROLL_BREAKDOWN, 'Detalhamento da rolagem longo demais')
    })
    .superRefine((roll, context) => {
        const totalQuantity = roll.terms.reduce((total, term) => total + term.quantity, 0);
        const totalRolls = roll.terms.reduce((total, term) => total + term.rolls.length, 0);
        const totalKept = roll.terms.reduce((total, term) => total + term.kept.length, 0);

        if (
            totalQuantity > MAX_TOTAL_DICE_PER_FORMULA ||
            totalRolls > MAX_TOTAL_DICE_PER_FORMULA ||
            totalKept > MAX_TOTAL_DICE_PER_FORMULA
        ) {
            context.addIssue({
                code: 'custom',
                message: `A rolagem passa do limite de ${MAX_TOTAL_DICE_PER_FORMULA} dados`
            });
        }
    });

const changeSchema = z.object({
    section: z.string().max(MAX_CHANGE_FIELD),
    attribute: z.string().max(MAX_CHANGE_FIELD),
    type: z.union([
        z.literal(0),
        z.literal(1),
        z.literal(2),
        z.literal(3),
        z.literal(4),
        z.literal(5),
        z.literal(6),
        z.literal(7)
    ]),
    before: z.string().max(MAX_CHANGE_TEXT),
    after: z.string().max(MAX_CHANGE_TEXT)
});

const executionBaseShape = {
    executionId: z.string().min(1).max(MAX_IDS_LENGTH),
    sheetId: z.number().int().positive(),
    sectionName: z.string().min(1).max(SHEET_SECTION_NAME_MAX_LENGTH),
    macroId: z.number().int().positive(),
    macroName: z.string().min(1).max(MACRO_NAME_MAX_LENGTH),
    buttonId: z.string().min(1).max(MAX_BUTTON_ID_LENGTH),
    buttonName: z.string().min(1).max(MACRO_BUTTON_NAME_MAX_LENGTH)
};

export const macroExecutionStartSchema = z.object({
    ...executionBaseShape,
    mode: z.enum(['formula', 'blocks'])
});

export const macroExecutionStepsSchema = z.object({
    ...executionBaseShape,
    steps: z.array(traceEntrySchema).max(MACRO_REALTIME_TRACE_CHUNK_MAX, 'Muitos passos no lote')
});

export function isMacroExecutionFinishTooLarge(payload: unknown): boolean {
    try {
        const serialized = JSON.stringify(payload);

        return (
            typeof serialized !== 'string' || Buffer.byteLength(serialized, 'utf8') > MACRO_REALTIME_FINISHED_MAX_BYTES
        );
    } catch {
        return true;
    }
}

export const macroExecutionFinishSchema = z
    .object({
        ...executionBaseShape,
        status: z.enum(['running', 'ok', 'error', 'cancelled', 'timeout']),
        steps: z.number().int().min(0).max(MACRO_EXECUTION_MAX_STEPS),
        resultText: z.string().max(MACRO_TEXT_MAX_LENGTH, 'Texto do resultado longo demais'),
        resultValue: macroScalarSchema.optional(),
        roll: rollSchema.optional(),
        changes: z.array(changeSchema).max(MAX_CHANGES),
        trace: z.array(traceEntrySchema).max(MACRO_TRACE_MAX),
        error: z.string().max(MAX_ERROR_LENGTH, 'Mensagem de erro longa demais').optional()
    })
    .superRefine((payload, context) => {
        if (isMacroExecutionFinishTooLarge(payload)) {
            context.addIssue({
                code: 'custom',
                message: 'Payload de término grande demais'
            });
        }
    });

export type MacroExecutionStartPayloadInput = z.infer<typeof macroExecutionStartSchema>;
export type MacroExecutionStepsPayloadInput = z.infer<typeof macroExecutionStepsSchema>;
export type MacroExecutionFinishPayloadInput = z.infer<typeof macroExecutionFinishSchema>;
