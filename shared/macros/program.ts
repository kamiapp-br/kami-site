import { z } from 'zod';
import {
    MACRO_BLOCKS_MAX,
    MACRO_BUTTON_NAME_MAX_LENGTH,
    MACRO_BUTTONS_MAX,
    MACRO_FORMULA_MAX_LENGTH,
    MACRO_NESTING_MAX,
    MACRO_TEXT_MAX_LENGTH,
    MACRO_VARIABLE_NAME_MAX_LENGTH
} from '../constants/macro';
import type { MacroAttrRef, MacroBlock, MacroButton, MacroDocument, MacroValue } from '../types/macro';
import { validateDiceFormula } from './dice';

// A CSP estrita do site bloqueia o probe `new Function` do Zod (allowsEval); no cliente, desliga o JIT antes de criar schemas.
if (typeof window !== 'undefined') {
    z.config({ jitless: true });
}

const finiteNumber = z.number().refine(value => Number.isFinite(value), 'Número inválido');
const attrPropSchema = z.enum(['value', 'actual', 'min', 'max', 'count']).optional();

export const macroVariableNameSchema = z
    .string()
    .trim()
    .regex(
        new RegExp(`^[A-Za-z][A-Za-z0-9_]{0,${MACRO_VARIABLE_NAME_MAX_LENGTH - 1}}$`),
        'Use uma variável com letras, números e _ (começando por letra), até 32 caracteres'
    );

const attrRefSchema: z.ZodType<MacroAttrRef> = z.object({
    section: z.string().trim().min(1, 'Informe a seção').max(20),
    attribute: z.string().trim().min(1, 'Informe o atributo').max(32)
});

const formulaSchema = z
    .string()
    .trim()
    .min(1, 'Informe uma fórmula')
    .max(MACRO_FORMULA_MAX_LENGTH, 'Fórmula longa demais')
    .refine(validateDiceFormula, 'Fórmula de dados inválida');

const textValueSchema = z.string().max(MACRO_TEXT_MAX_LENGTH, 'Texto longo demais');

export const macroValueSchema: z.ZodType<MacroValue> = z.lazy(() =>
    z.discriminatedUnion('t', [
        z.object({ t: z.literal('num'), v: finiteNumber }),
        z.object({ t: z.literal('text'), v: textValueSchema }),
        z.object({ t: z.literal('bool'), v: z.boolean() }),
        z.object({ t: z.literal('var'), name: macroVariableNameSchema }),
        z.object({ t: z.literal('roll'), formula: formulaSchema }),
        z.object({
            t: z.literal('attr'),
            target: attrRefSchema,
            prop: attrPropSchema
        }),
        z.object({
            t: z.literal('math'),
            op: z.enum(['+', '-', '*', '/', '%']),
            l: macroValueSchema,
            r: macroValueSchema
        }),
        z.object({
            t: z.literal('compare'),
            op: z.enum(['==', '!=', '>', '>=', '<', '<=']),
            l: macroValueSchema,
            r: macroValueSchema
        }),
        z.object({
            t: z.literal('logic'),
            op: z.enum(['and', 'or']),
            l: macroValueSchema,
            r: macroValueSchema
        }),
        z.object({
            t: z.literal('unary'),
            op: z.enum(['not', 'neg', 'abs', 'round', 'floor', 'ceil']),
            v: macroValueSchema
        }),
        z.object({
            t: z.literal('minmax'),
            op: z.enum(['min', 'max']),
            l: macroValueSchema,
            r: macroValueSchema
        }),
        z.object({
            t: z.literal('concat'),
            sep: z.string().max(16),
            parts: z.array(macroValueSchema).min(1).max(32)
        }),
        z.object({
            t: z.literal('convert'),
            to: z.enum(['number', 'text', 'bool']),
            v: macroValueSchema
        })
    ])
);

function valueListSchema() {
    return z.array(macroValueSchema).min(1).max(32);
}

const MAX_SHAPE_DEPTH = 64;
const MAX_SHAPE_NODES = 50_000;

/**
 * Percorre o JSON cru de forma iterativa antes do Zod recursivo. Rejeita
 * aninhamento/volume capazes de estourar a pilha antes de qualquer validação.
 */
export function isMacroShapeSafe(value: unknown): { ok: true } | { ok: false; message: string } {
    const stack: Array<{ value: unknown; depth: number }> = [{ value, depth: 0 }];
    let nodes = 0;

    while (stack.length > 0) {
        const current = stack.pop();

        if (!current) {
            break;
        }

        nodes += 1;

        if (nodes > MAX_SHAPE_NODES) {
            return {
                ok: false,
                message: 'Documento Macro com estrutura grande demais.'
            };
        }

        if (current.depth > MAX_SHAPE_DEPTH) {
            return { ok: false, message: 'Documento Macro aninhado demais.' };
        }

        if (Array.isArray(current.value)) {
            for (const item of current.value) {
                stack.push({ value: item, depth: current.depth + 1 });
            }
        } else if (current.value && typeof current.value === 'object') {
            for (const item of Object.values(current.value as Record<string, unknown>)) {
                stack.push({ value: item, depth: current.depth + 1 });
            }
        }
    }

    return { ok: true };
}

const shapeGuardSchema = z.any().superRefine((value, context) => {
    const check = isMacroShapeSafe(value);

    if (!check.ok) {
        context.addIssue({ code: 'custom', message: check.message });
    }
});

export const macroBlockSchema: z.ZodType<MacroBlock> = shapeGuardSchema.pipe(
    z.lazy(() =>
        z.discriminatedUnion('t', [
            z.object({
                t: z.literal('set_var'),
                name: macroVariableNameSchema,
                value: macroValueSchema
            }),
            z.object({ t: z.literal('result'), value: macroValueSchema }),
            z.object({ t: z.literal('say'), value: macroValueSchema }),
            z.object({
                t: z.literal('set_text'),
                target: attrRefSchema,
                value: macroValueSchema
            }),
            z.object({
                t: z.literal('set_number'),
                target: attrRefSchema,
                value: macroValueSchema
            }),
            z.object({
                t: z.literal('add_number'),
                target: attrRefSchema,
                value: macroValueSchema
            }),
            z.object({
                t: z.literal('subtract_number'),
                target: attrRefSchema,
                value: macroValueSchema
            }),
            z.object({
                t: z.literal('set_image'),
                target: attrRefSchema,
                value: macroValueSchema
            }),
            z.object({
                t: z.literal('add_item'),
                target: attrRefSchema,
                name: macroValueSchema,
                quantity: macroValueSchema.optional()
            }),
            z.object({
                t: z.literal('remove_item'),
                target: attrRefSchema,
                name: macroValueSchema
            }),
            z.object({
                t: z.literal('set_item_quantity'),
                target: attrRefSchema,
                name: macroValueSchema,
                quantity: macroValueSchema
            }),
            z.object({
                t: z.literal('set_list'),
                target: attrRefSchema,
                items: valueListSchema()
            }),
            z.object({
                t: z.literal('set_bar'),
                target: attrRefSchema,
                value: macroValueSchema
            }),
            z.object({
                t: z.literal('add_bar'),
                target: attrRefSchema,
                value: macroValueSchema
            }),
            z.object({
                t: z.literal('subtract_bar'),
                target: attrRefSchema,
                value: macroValueSchema
            }),
            z.object({
                t: z.literal('toggle_status'),
                target: attrRefSchema,
                item: macroValueSchema
            }),
            z.object({
                t: z.literal('set_status'),
                target: attrRefSchema,
                item: macroValueSchema,
                active: macroValueSchema
            }),
            z.object({
                t: z.literal('set_table_cell'),
                target: attrRefSchema,
                row: macroValueSchema,
                column: macroValueSchema,
                value: macroValueSchema
            }),
            z.object({
                t: z.literal('set_table'),
                target: attrRefSchema,
                rows: z.array(z.array(macroValueSchema).max(8)).max(100)
            }),
            z.object({
                t: z.literal('if'),
                cond: macroValueSchema,
                then: z.array(macroBlockSchema).max(MACRO_BLOCKS_MAX),
                else: z.array(macroBlockSchema).max(MACRO_BLOCKS_MAX).optional()
            }),
            z.object({
                t: z.literal('repeat'),
                times: macroValueSchema,
                body: z.array(macroBlockSchema).max(MACRO_BLOCKS_MAX)
            }),
            z.object({
                t: z.literal('repeat_while'),
                cond: macroValueSchema,
                body: z.array(macroBlockSchema).max(MACRO_BLOCKS_MAX)
            })
        ])
    )
) as unknown as z.ZodType<MacroBlock>;

export const macroBlocksSchema = z.array(macroBlockSchema).max(MACRO_BLOCKS_MAX);

export function formulaBlocks(formula: string): MacroBlock[] {
    return [{ t: 'result', value: { t: 'roll', formula: formula.trim() } }];
}

export function deriveFormulaFromBlocks(blocks: MacroBlock[]): string | null {
    if (blocks.length !== 1) {
        return null;
    }

    const block = blocks[0];

    if (!block || block.t !== 'result' || block.value.t !== 'roll') {
        return null;
    }

    return block.value.formula;
}

export function countMacroBlocks(blocks: MacroBlock[]): number {
    let total = 0;

    for (const block of blocks) {
        total += 1;

        if (block.t === 'if') {
            total += countMacroBlocks(block.then);

            if (block.else) {
                total += countMacroBlocks(block.else);
            }
        } else if (block.t === 'repeat' || block.t === 'repeat_while') {
            total += countMacroBlocks(block.body);
        }
    }

    return total;
}

export function macroBlocksDepth(blocks: MacroBlock[], depth = 1): number {
    let max = depth;

    for (const block of blocks) {
        let nested: MacroBlock[] = [];

        if (block.t === 'if') {
            nested = [...block.then, ...(block.else ?? [])];
        } else if (block.t === 'repeat' || block.t === 'repeat_while') {
            nested = block.body;
        }

        if (nested.length > 0) {
            max = Math.max(max, macroBlocksDepth(nested, depth + 1));
        }
    }

    return max;
}

function buttonTreeIssues(blocks: MacroBlock[], context: z.RefinementCtx): void {
    const count = countMacroBlocks(blocks);

    if (count > MACRO_BLOCKS_MAX) {
        context.addIssue({
            code: 'custom',
            path: ['blocks'],
            message: `O botão pode ter no máximo ${MACRO_BLOCKS_MAX} blocos (incluindo os aninhados)`
        });
    }

    const depth = macroBlocksDepth(blocks);

    if (depth > MACRO_NESTING_MAX) {
        context.addIssue({
            code: 'custom',
            path: ['blocks'],
            message: `Os blocos podem ter no máximo ${MACRO_NESTING_MAX} níveis de aninhamento`
        });
    }
}

const buttonBaseSchema = z.object({
    id: z.string().trim().min(1).max(64),
    name: z
        .string()
        .trim()
        .min(1, 'Informe o nome do botão')
        .max(
            MACRO_BUTTON_NAME_MAX_LENGTH,
            `O nome do botão deve ter no máximo ${MACRO_BUTTON_NAME_MAX_LENGTH} caracteres`
        ),
    blocks: macroBlocksSchema,
    formula: formulaSchema.optional()
});

export const macroButtonSchema: z.ZodType<MacroButton> = shapeGuardSchema
    .pipe(
        z.lazy(() =>
            buttonBaseSchema.superRefine((button, context) => {
                buttonTreeIssues(button.blocks, context);

                if (button.formula !== undefined) {
                    const block = button.blocks[0];
                    const consistent =
                        button.blocks.length === 1 &&
                        block !== undefined &&
                        block.t === 'result' &&
                        block.value.t === 'roll' &&
                        block.value.formula === button.formula;

                    if (!consistent) {
                        context.addIssue({
                            code: 'custom',
                            path: ['formula'],
                            message: 'O botão em modo fórmula deve conter apenas o bloco Rolar com a mesma fórmula'
                        });
                    }
                }
            })
        )
    )
    .transform(button => ({
        id: button.id,
        name: button.name,
        blocks: button.blocks,
        ...(button.formula !== undefined ? { formula: button.formula } : {})
    })) as unknown as z.ZodType<MacroButton>;

export const macroDocumentSchema: z.ZodType<MacroDocument> = shapeGuardSchema.pipe(
    z
        .object({
            version: z.literal(1),
            buttons: z.array(macroButtonSchema).max(MACRO_BUTTONS_MAX)
        })
        .superRefine((document, context) => {
            const seen = new Set<string>();

            document.buttons.forEach((button, index) => {
                if (seen.has(button.id)) {
                    context.addIssue({
                        code: 'custom',
                        path: ['buttons', index, 'id'],
                        message: 'Cada botão precisa de um id único'
                    });
                }

                seen.add(button.id);
            });
        })
) as unknown as z.ZodType<MacroDocument>;

export function createEmptyMacroDocument(): MacroDocument {
    return { version: 1, buttons: [] };
}

export function generateMacroButtonId(): string {
    const cryptoApi = globalThis.crypto;

    if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
        return cryptoApi.randomUUID();
    }

    return `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createFormulaButton(name: string, formula = '1d20'): MacroButton {
    const trimmed = formula.trim() || '1d20';

    return {
        id: generateMacroButtonId(),
        name,
        blocks: formulaBlocks(trimmed),
        formula: trimmed
    };
}

export function createBlockButton(name: string): MacroButton {
    return {
        id: generateMacroButtonId(),
        name,
        blocks: [{ t: 'result', value: { t: 'num', v: 0 } }]
    };
}

export function macroButtonMode(button: Pick<MacroButton, 'formula'>): 'formula' | 'blocks' {
    return button.formula !== undefined ? 'formula' : 'blocks';
}

export function switchButtonToBlocks(button: MacroButton): MacroButton {
    return { id: button.id, name: button.name, blocks: button.blocks };
}

export function macroDocumentSizeBytes(document: MacroDocument): number {
    return new TextEncoder().encode(JSON.stringify(document)).length;
}

export function canonicalButtonJson(button: MacroButton): string {
    const ordered: Record<string, unknown> = {
        id: button.id,
        name: button.name,
        ...(button.formula !== undefined ? { formula: button.formula } : {}),
        blocks: button.blocks
    };

    return JSON.stringify(ordered, null, 2);
}

export function parseMacroButtonJson(text: string): { ok: true; button: MacroButton } | { ok: false; message: string } {
    let raw: unknown;

    try {
        raw = JSON.parse(text);
    } catch {
        return {
            ok: false,
            message: 'JSON inválido: confira vírgulas, aspas e chaves.'
        };
    }

    try {
        const parsed = macroButtonSchema.safeParse(raw);

        if (!parsed.success) {
            const issue = parsed.error.issues[0];

            return {
                ok: false,
                message:
                    issue && issue.message
                        ? `${issue.path.length ? issue.path.join('.') + ': ' : ''}${issue.message}`
                        : 'Código do botão inválido.'
            };
        }

        return { ok: true, button: parsed.data };
    } catch {
        return { ok: false, message: 'Código do botão inválido.' };
    }
}

export function cloneButtonWithNewId(button: MacroButton): MacroButton {
    return {
        ...JSON.parse(JSON.stringify(button)),
        id: generateMacroButtonId()
    } as MacroButton;
}

/** Lê um documento já armazenado; documento inválido vira documento vazio. */
export function coerceMacroDocument(value: unknown): MacroDocument {
    try {
        const parsed = macroDocumentSchema.safeParse(value);

        return parsed.success ? parsed.data : createEmptyMacroDocument();
    } catch {
        return createEmptyMacroDocument();
    }
}

export function macroButtonCount(document: MacroDocument): number {
    return document.buttons.length;
}

export function normalizeStoredDocument(value: unknown): MacroDocument {
    try {
        if (typeof value === 'string') {
            return coerceMacroDocument(JSON.parse(value));
        }

        return coerceMacroDocument(value);
    } catch {
        return createEmptyMacroDocument();
    }
}
