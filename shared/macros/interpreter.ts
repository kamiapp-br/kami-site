import {
    MACRO_EXECUTION_MAX_STEPS,
    MACRO_EXECUTION_TIMEOUT_MS,
    MACRO_LOOP_MAX_ITERATIONS,
    MACRO_TEXT_MAX_LENGTH,
    MACRO_TRACE_MAX,
    MACRO_VARIABLES_MAX
} from '../constants/macro';
import {
    SHEET_BAR_VALUE_MAX_DIGITS,
    SHEET_DESCRIPTION_MAX_LENGTH,
    SHEET_IMAGE_MAX_LENGTH,
    SHEET_LIST_ITEMS_MAX,
    SHEET_TABLE_CELL_MAX_LENGTH,
    SHEET_TABLE_COLUMNS_MAX,
    SHEET_TABLE_ROWS_MAX,
    SHEET_TEXT_MAX_LENGTH
} from '../constants/sheet';
import type {
    MacroAttrRef,
    MacroBlock,
    MacroButton,
    MacroChange,
    MacroExecutionResult,
    MacroScalar,
    MacroTraceEntry,
    MacroTraceKind,
    MacroValue
} from '../types/macro';
import type {
    SheetAttribute,
    SheetAttributes,
    SheetAttributeType,
    SheetBarValue,
    SheetListValue,
    SheetSection,
    SheetStatusValue,
    SheetTableValue
} from '../types/sheet';
import { createDefaultDiceRng, rollFormula, type DiceRollResult, type DiceRng } from './dice';

export interface MacroExecutionOptions {
    button: Pick<MacroButton, 'id' | 'name' | 'blocks' | 'formula'>;
    /** Ficha alvo; ausente ou `null` executa como documento avulso (blocos de ficha falham). */
    sheet?: SheetAttributes | null;
    rng?: DiceRng;
    now?: () => number;
    maxSteps?: number;
    maxLoopIterations?: number;
    traceMax?: number;
    timeoutMs?: number;
}

export class MacroRuntimeError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'MacroRuntimeError';
    }
}

const ATTRIBUTE_TYPE_LABELS: Record<SheetAttributeType, string> = {
    0: 'TEXTO',
    1: 'NÚMERO',
    2: 'IMAGEM',
    3: 'LISTA',
    4: 'BARRA',
    5: 'STATUS',
    6: 'TABELA',
    7: 'MACRO'
};

const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp'];

function isRecord(value: unknown): value is Record<string, unknown> {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function deepClone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

export function isMacroImageUrl(value: string): boolean {
    try {
        const url = new URL(value);

        if (url.protocol !== 'http:' && url.protocol !== 'https:') {
            return false;
        }

        if (url.search !== '' || url.hash !== '' || value.includes('?') || value.includes('#')) {
            return false;
        }

        const pathname = url.pathname.toLowerCase();

        return IMAGE_EXTENSIONS.some(extension => pathname.endsWith(extension));
    } catch {
        return false;
    }
}

export function scalarToText(value: MacroScalar): string {
    if (typeof value === 'boolean') {
        return value ? 'true' : 'false';
    }

    if (typeof value === 'number') {
        if (!Number.isFinite(value)) {
            throw new MacroRuntimeError('Valor numérico inválido.');
        }

        return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
    }

    return value;
}

/** Todo escalar produzido pelo interpretador passa por aqui (teto de texto e finitude). */
function assertScalar(value: MacroScalar): MacroScalar {
    if (typeof value === 'number' && !Number.isFinite(value)) {
        throw new MacroRuntimeError('Valor numérico inválido.');
    }

    if (typeof value === 'string' && value.length > MACRO_TEXT_MAX_LENGTH) {
        throw new MacroRuntimeError(`Texto passa do limite de ${MACRO_TEXT_MAX_LENGTH} caracteres.`);
    }

    return value;
}

export function formatScalar(value: MacroScalar): string {
    if (typeof value === 'boolean') {
        return value ? 'verdadeiro' : 'falso';
    }

    return scalarToText(value);
}

export function isTruthy(value: MacroScalar): boolean {
    if (typeof value === 'boolean') {
        return value;
    }

    if (typeof value === 'number') {
        return Number.isFinite(value) && value !== 0;
    }

    const normalized = value.trim().toLowerCase();

    return (
        normalized !== '' &&
        normalized !== 'false' &&
        normalized !== '0' &&
        normalized !== 'não' &&
        normalized !== 'nao'
    );
}

export function formatAttributeValue(attribute: Pick<SheetAttribute, 'type' | 'value'>): string {
    try {
        switch (attribute.type) {
            case 0:
            case 1:
            case 2:
                return String(attribute.value ?? '');
            case 3: {
                const list = attribute.value as SheetListValue;

                return Array.isArray(list.items)
                    ? list.items
                          .filter(item => isRecord(item))
                          .map(item => `${String(item.name ?? '')} ×${String(item.quantity ?? '')}`)
                          .join(', ')
                    : '';
            }
            case 4: {
                const bar = attribute.value as SheetBarValue;

                return isRecord(bar) ? `${String(bar.actual)}/${String(bar.max)}` : '';
            }
            case 5: {
                const status = attribute.value as SheetStatusValue;

                return Array.isArray(status.items)
                    ? status.items
                          .filter(item => isRecord(item) && item.active === true)
                          .map(item => String(item.name ?? ''))
                          .join(', ')
                    : '';
            }
            case 6: {
                const table = attribute.value as SheetTableValue;

                return Array.isArray(table.columns) && Array.isArray(table.rows)
                    ? `${table.columns.length} colunas × ${table.rows.length} linhas`
                    : '';
            }
            default:
                return '';
        }
    } catch {
        return '';
    }
}

function asBarValue(value: unknown): SheetBarValue {
    if (
        !isRecord(value) ||
        typeof value.actual !== 'number' ||
        typeof value.max !== 'number' ||
        typeof value.min !== 'number' ||
        !Number.isFinite(value.actual) ||
        !Number.isFinite(value.max) ||
        !Number.isFinite(value.min) ||
        value.min > value.max
    ) {
        throw new MacroRuntimeError('Barra inválida na ficha.');
    }

    return value as unknown as SheetBarValue;
}

function asListValue(value: unknown): SheetListValue {
    if (!isRecord(value) || !Array.isArray(value.items)) {
        throw new MacroRuntimeError('Lista inválida na ficha.');
    }

    return value as unknown as SheetListValue;
}

function asStatusValue(value: unknown): SheetStatusValue {
    if (!isRecord(value) || !Array.isArray(value.items)) {
        throw new MacroRuntimeError('Status inválido na ficha.');
    }

    return value as unknown as SheetStatusValue;
}

function asTableValue(value: unknown): SheetTableValue {
    if (
        !isRecord(value) ||
        !Array.isArray(value.columns) ||
        !Array.isArray(value.rows) ||
        !value.columns.every(column => typeof column === 'string') ||
        !value.rows.every(row => Array.isArray(row))
    ) {
        throw new MacroRuntimeError('Tabela inválida na ficha.');
    }

    return value as unknown as SheetTableValue;
}

interface ExecutionState {
    sheet: SheetAttributes | null;
    original: SheetAttributes | null;
    variables: Map<string, MacroScalar>;
    trace: MacroTraceEntry[];
    traceMax: number;
    steps: number;
    maxSteps: number;
    maxLoopIterations: number;
    rng: DiceRng;
    now: () => number;
    startedAt: number;
    timeoutMs: number;
    traceChars: number;
    traceBudget: number;
    lastRoll: DiceRollResult | null;
    lastSay: MacroScalar | null;
    finalResult: MacroScalar | undefined;
    hasFinalResult: boolean;
}

const MAX_TRACE_TEXT = 300;
const MAX_TRACE_DETAIL = 500;
const MAX_TRACE_VALUE = 300;
const MAX_TRACE_TOTAL_CHARS = 80_000;
const MAX_ERROR_MESSAGE = 500;

function truncateTraceField(value: string | undefined, limit: number): string | undefined {
    if (value === undefined) {
        return undefined;
    }

    return value.length > limit ? `${value.slice(0, limit - 1)}…` : value;
}

function addTrace(state: ExecutionState, kind: MacroTraceKind, text: string, detail?: string, value?: string): void {
    if (state.trace.length >= state.traceMax) {
        return;
    }

    const safeText = truncateTraceField(text, MAX_TRACE_TEXT) ?? '';
    const safeDetail = truncateTraceField(detail, MAX_TRACE_DETAIL);
    const safeValue = truncateTraceField(value, MAX_TRACE_VALUE);
    const size = safeText.length + (safeDetail?.length ?? 0) + (safeValue?.length ?? 0);

    if (state.traceChars + size > state.traceBudget) {
        return;
    }

    state.traceChars += size;
    state.trace.push({
        index: state.trace.length + 1,
        kind,
        text: safeText,
        ...(safeDetail !== undefined ? { detail: safeDetail } : {}),
        ...(safeValue !== undefined ? { value: safeValue } : {})
    });
}

function chargeWork(state: ExecutionState, units: number): void {
    state.steps += units;

    if (state.steps > state.maxSteps) {
        throw new MacroRuntimeError(`Limite de ${state.maxSteps} passos por execução excedido.`);
    }
}

function checkTimeout(state: ExecutionState): void {
    if (state.now() - state.startedAt > state.timeoutMs) {
        throw new MacroRuntimeError('Tempo limite de execução excedido.');
    }
}

function requireNumber(value: MacroScalar, context: string): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new MacroRuntimeError(`${context}: esperado um número.`);
    }

    return value;
}

function requireInteger(value: MacroScalar, context: string): number {
    const number = requireNumber(value, context);

    if (!Number.isInteger(number)) {
        throw new MacroRuntimeError(`${context}: esperado um número inteiro.`);
    }

    return number;
}

function requireTextValue(value: MacroScalar): string {
    return scalarToText(value).trim();
}

function findTarget(
    state: ExecutionState,
    target: MacroAttrRef,
    requiredType: SheetAttributeType,
    action: string
): { section: SheetSection; attribute: SheetAttribute } {
    if (!state.sheet) {
        throw new MacroRuntimeError(`"${action}" exige uma ficha; disponível apenas em seções Macro dentro de fichas.`);
    }

    const section = state.sheet.sections.find(item => item.name === target.section);

    if (!section) {
        throw new MacroRuntimeError(`Seção não encontrada: "${target.section}".`);
    }

    const attribute = section.attributes.find(item => item.name === target.attribute);

    if (!attribute) {
        throw new MacroRuntimeError(`Atributo não encontrado: "${target.section} › ${target.attribute}".`);
    }

    if (attribute.type !== requiredType) {
        throw new MacroRuntimeError(
            `"${target.section} › ${target.attribute}" é do tipo ${ATTRIBUTE_TYPE_LABELS[attribute.type]}; ` +
                `este bloco espera ${ATTRIBUTE_TYPE_LABELS[requiredType]}.`
        );
    }

    return { section, attribute };
}

/** Valores numéricos gravados na ficha respeitam `^-?\d{1,32}$` e o inteiro seguro. */
function checkAbsoluteNumber(value: number, context: string): number {
    if (!Number.isFinite(value) || !Number.isSafeInteger(value)) {
        throw new MacroRuntimeError(`${context}: esperado um número inteiro dentro do limite seguro.`);
    }

    if (String(value).length > SHEET_BAR_VALUE_MAX_DIGITS) {
        throw new MacroRuntimeError(
            `${context}: o número passa do limite de ${SHEET_BAR_VALUE_MAX_DIGITS} caracteres.`
        );
    }

    return value;
}

function parseStoredInteger(value: unknown, context: string): number {
    const parsed = Number(value);

    if (!Number.isFinite(parsed)) {
        throw new MacroRuntimeError(`${context}: valor numérico inválido na ficha.`);
    }

    return Math.trunc(parsed);
}

function readAttribute(state: ExecutionState, value: Extract<MacroValue, { t: 'attr' }>): MacroScalar {
    if (!state.sheet) {
        throw new MacroRuntimeError(
            'Ler atributo exige uma ficha; disponível apenas em seções Macro dentro de fichas.'
        );
    }

    const section = state.sheet.sections.find(item => item.name === value.target.section);

    if (!section) {
        throw new MacroRuntimeError(`Seção não encontrada: "${value.target.section}".`);
    }

    const attribute = section.attributes.find(item => item.name === value.target.attribute);

    if (!attribute) {
        throw new MacroRuntimeError(`Atributo não encontrado: "${value.target.section} › ${value.target.attribute}".`);
    }

    const prop = value.prop ?? 'value';

    switch (attribute.type) {
        case 0:
        case 2:
            if (prop !== 'value') {
                throw new MacroRuntimeError(
                    `"${section.name} › ${attribute.name}" é texto/imagem; use a propriedade value.`
                );
            }

            return String(attribute.value ?? '');
        case 1:
            if (prop !== 'value') {
                throw new MacroRuntimeError(`"${section.name} › ${attribute.name}" é número; use a propriedade value.`);
            }

            return parseStoredInteger(attribute.value, `Número › ${attribute.name}`);
        case 3: {
            const list = asListValue(attribute.value);

            if (prop === 'count') {
                return list.items.length;
            }

            if (prop === 'actual' || prop === 'min' || prop === 'max') {
                throw new MacroRuntimeError(`Lista "${section.name} › ${attribute.name}" aceita só value ou count.`);
            }

            return list.items.length;
        }
        case 4: {
            const bar = asBarValue(attribute.value);

            if (prop === 'min') {
                return bar.min;
            }

            if (prop === 'max') {
                return bar.max;
            }

            if (prop === 'count') {
                throw new MacroRuntimeError(
                    `Barra "${section.name} › ${attribute.name}" aceita value, actual, min ou max.`
                );
            }

            return bar.actual;
        }
        case 5: {
            const status = asStatusValue(attribute.value);

            if (prop === 'count' || prop === 'value') {
                return status.items.filter(item => isRecord(item) && item.active === true).length;
            }

            throw new MacroRuntimeError(`Status "${section.name} › ${attribute.name}" aceita só value ou count.`);
        }
        case 6: {
            const table = asTableValue(attribute.value);

            if (prop === 'count' || prop === 'value') {
                return table.rows.length;
            }

            throw new MacroRuntimeError(`Tabela "${section.name} › ${attribute.name}" aceita só value ou count.`);
        }
        default:
            throw new MacroRuntimeError(
                `O atributo "${section.name} › ${attribute.name}" não pode ser lido por macros.`
            );
    }
}

function evaluateValue(state: ExecutionState, value: MacroValue): MacroScalar {
    checkTimeout(state);
    chargeWork(state, 1);
    return assertScalar(evaluateValueNode(state, value));
}

function evaluateValueNode(state: ExecutionState, value: MacroValue): MacroScalar {
    switch (value.t) {
        case 'num':
            return value.v;
        case 'text':
            return value.v;
        case 'bool':
            return value.v;
        case 'var': {
            if (!state.variables.has(value.name)) {
                // O condicional padrão do editor compara `resultado >= 0`; sem
                // uma definição explícita, a variável convencional começa em 0.
                if (value.name === 'resultado') {
                    return 0;
                }

                throw new MacroRuntimeError(`Variável não definida: "${value.name}".`);
            }

            return state.variables.get(value.name) as MacroScalar;
        }
        case 'roll': {
            const roll = rollFormula(value.formula, state.rng);
            const diceCount = roll.terms.reduce((total, term) => total + term.quantity, 0);
            chargeWork(state, diceCount);
            state.lastRoll = roll;
            addTrace(state, 'roll', `Rolar ${roll.formula}`, roll.breakdown, scalarToText(roll.total));
            return roll.total;
        }
        case 'attr':
            return readAttribute(state, value);
        case 'math': {
            const left = requireNumber(evaluateValue(state, value.l), 'Conta');
            const right = requireNumber(evaluateValue(state, value.r), 'Conta');

            switch (value.op) {
                case '+':
                    return left + right;
                case '-':
                    return left - right;
                case '*':
                    return left * right;
                case '/':
                    if (right === 0) {
                        throw new MacroRuntimeError('Divisão por zero.');
                    }

                    return left / right;
                case '%':
                    if (right === 0) {
                        throw new MacroRuntimeError('Resto da divisão por zero.');
                    }

                    return left % right;
                default:
                    throw new MacroRuntimeError('Operador matemático inválido.');
            }
        }
        case 'compare': {
            const left = evaluateValue(state, value.l);
            const right = evaluateValue(state, value.r);

            if (typeof left !== typeof right) {
                if (value.op === '==') {
                    return false;
                }

                if (value.op === '!=') {
                    return true;
                }

                throw new MacroRuntimeError('Comparação exige valores do mesmo tipo (use Converter).');
            }

            if (typeof left === 'number' && typeof right === 'number') {
                switch (value.op) {
                    case '==':
                        return left === right;
                    case '!=':
                        return left !== right;
                    case '>':
                        return left > right;
                    case '>=':
                        return left >= right;
                    case '<':
                        return left < right;
                    case '<=':
                        return left <= right;
                }
            }

            if (typeof left === 'string' && typeof right === 'string') {
                switch (value.op) {
                    case '==':
                        return left === right;
                    case '!=':
                        return left !== right;
                    case '>':
                        return left > right;
                    case '>=':
                        return left >= right;
                    case '<':
                        return left < right;
                    case '<=':
                        return left <= right;
                }
            }

            if (typeof left === 'boolean' && typeof right === 'boolean') {
                if (value.op === '==') {
                    return left === right;
                }

                if (value.op === '!=') {
                    return left !== right;
                }

                throw new MacroRuntimeError('Booleanos aceitam apenas == ou !=.');
            }

            return false;
        }
        case 'logic': {
            const left = isTruthy(evaluateValue(state, value.l));

            if (value.op === 'and') {
                return left ? isTruthy(evaluateValue(state, value.r)) : false;
            }

            return left ? true : isTruthy(evaluateValue(state, value.r));
        }
        case 'unary': {
            if (value.op === 'not') {
                return !isTruthy(evaluateValue(state, value.v));
            }

            const operand = requireNumber(evaluateValue(state, value.v), 'Operação unária');

            switch (value.op) {
                case 'neg':
                    return -operand;
                case 'abs':
                    return Math.abs(operand);
                case 'round':
                    return Math.round(operand);
                case 'floor':
                    return Math.floor(operand);
                case 'ceil':
                    return Math.ceil(operand);
                default:
                    throw new MacroRuntimeError('Operação unária inválida.');
            }
        }
        case 'minmax': {
            const left = requireNumber(evaluateValue(state, value.l), 'min/max');
            const right = requireNumber(evaluateValue(state, value.r), 'min/max');

            return value.op === 'min' ? Math.min(left, right) : Math.max(left, right);
        }
        case 'concat': {
            const parts = value.parts.map(part => scalarToText(evaluateValue(state, part)));

            return parts.join(value.sep);
        }
        case 'convert': {
            const source = evaluateValue(state, value.v);

            if (value.to === 'text') {
                return scalarToText(source);
            }

            if (value.to === 'bool') {
                return isTruthy(source);
            }

            if (typeof source === 'number') {
                return source;
            }

            if (typeof source === 'boolean') {
                return source ? 1 : 0;
            }

            const trimmed = source.trim();

            if (trimmed.length > 64 || !/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
                throw new MacroRuntimeError('Não foi possível converter o texto em número.');
            }

            const parsed = Number(trimmed);

            if (!Number.isFinite(parsed)) {
                throw new MacroRuntimeError('Número grande demais após a conversão.');
            }

            return parsed;
        }
        default:
            throw new MacroRuntimeError('Valor inválido no bloco.');
    }
}

function clampBar(bar: SheetBarValue, candidate: number): number {
    return Math.min(bar.max, Math.max(bar.min, candidate));
}

function writeNumberNumber(
    state: ExecutionState,
    block: Extract<MacroBlock, { t: 'set_number' | 'add_number' | 'subtract_number' }>
): void {
    const { attribute } = findTarget(
        state,
        block.target,
        1,
        block.t === 'set_number' ? 'Definir número' : 'Somar número'
    );
    let before = parseStoredInteger(attribute.value, attribute.name);
    let next: number;

    if (block.t === 'set_number') {
        next = checkAbsoluteNumber(
            requireInteger(evaluateValue(state, block.value), 'Definir número'),
            'Definir número'
        );
    } else {
        const delta = checkAbsoluteNumber(
            requireInteger(evaluateValue(state, block.value), 'Alterar número'),
            'Alterar número'
        );
        next = checkAbsoluteNumber(
            block.t === 'add_number' ? before + delta : before - delta,
            block.t === 'add_number' ? 'Somar número' : 'Subtrair número'
        );
    }

    attribute.value = String(next);
    addTrace(
        state,
        'step',
        block.t === 'set_number'
            ? `Definir ${block.target.section} › ${block.target.attribute}`
            : block.t === 'add_number'
              ? `Somar em ${block.target.section} › ${block.target.attribute}`
              : `Subtrair de ${block.target.section} › ${block.target.attribute}`,
        undefined,
        block.t === 'set_number' ? String(next) : `${before} → ${next}`
    );
}

function writeText(state: ExecutionState, block: Extract<MacroBlock, { t: 'set_text' }>): void {
    const { section, attribute } = findTarget(state, block.target, 0, 'Definir texto');
    const text = scalarToText(evaluateValue(state, block.value));
    const maxLength = section.type === 1 ? SHEET_DESCRIPTION_MAX_LENGTH : SHEET_TEXT_MAX_LENGTH;

    if (text.length > maxLength) {
        throw new MacroRuntimeError(`${section.name} › ${attribute.name}: o texto passa de ${maxLength} caracteres.`);
    }

    if (text.length === 0 && section.type !== 1 && section.type !== 2) {
        throw new MacroRuntimeError(`${section.name} › ${attribute.name}: o texto não pode ficar vazio nesta seção.`);
    }

    const before = String(attribute.value ?? '');
    attribute.value = text;
    addTrace(
        state,
        'step',
        `Escrever em ${block.target.section} › ${block.target.attribute}`,
        before === text ? undefined : `"${before}" → "${text}"`.slice(0, 300),
        undefined
    );
}

function valueDependsOnAttr(value: MacroValue): boolean {
    switch (value.t) {
        case 'attr':
            return true;
        case 'num':
        case 'text':
        case 'bool':
        case 'var':
        case 'roll':
            return false;
        case 'math':
        case 'compare':
        case 'logic':
        case 'minmax':
            return valueDependsOnAttr(value.l) || valueDependsOnAttr(value.r);
        case 'unary':
        case 'convert':
            return valueDependsOnAttr(value.v);
        case 'concat':
            return value.parts.some(part => valueDependsOnAttr(part));
        default:
            return false;
    }
}

function writeImage(state: ExecutionState, block: Extract<MacroBlock, { t: 'set_image' }>): void {
    const { attribute } = findTarget(state, block.target, 2, 'Definir imagem');

    // Resíduo conhecido: um valor lido de `attr`, guardado em variável local
    // (`set_var`) e usado aqui via `var`, não aparece na AST deste valor; a
    // checagem é estática e não rastreia proveniência em tempo de execução.
    if (valueDependsOnAttr(block.value)) {
        throw new MacroRuntimeError('Imagem inválida: a URL não pode ser montada com valores da ficha (atributos).');
    }

    const url = requireTextValue(evaluateValue(state, block.value));

    if (url.length > SHEET_IMAGE_MAX_LENGTH || !isMacroImageUrl(url)) {
        throw new MacroRuntimeError(
            'Imagem inválida: use uma URL http(s) com extensão .png, .jpg, .jpeg, .gif, .svg ou .webp.'
        );
    }

    attribute.value = url;
    addTrace(state, 'step', `Definir imagem em ${block.target.section} › ${block.target.attribute}`, undefined, url);
}

function writeBar(
    state: ExecutionState,
    block: Extract<MacroBlock, { t: 'set_bar' | 'add_bar' | 'subtract_bar' }>
): void {
    const { attribute } = findTarget(state, block.target, 4, 'Alterar barra');
    const bar = asBarValue(attribute.value);
    const before = bar.actual;
    const amount = checkAbsoluteNumber(
        requireInteger(evaluateValue(state, block.value), 'Alterar barra'),
        'Alterar barra'
    );
    const candidate = block.t === 'set_bar' ? amount : block.t === 'add_bar' ? before + amount : before - amount;
    bar.actual = clampBar(bar, candidate);
    const label =
        block.t === 'set_bar' ? 'Definir barra' : block.t === 'add_bar' ? 'Somar em barra' : 'Subtrair de barra';
    addTrace(
        state,
        'step',
        `${label} ${block.target.section} › ${block.target.attribute}`,
        undefined,
        `${before} → ${bar.actual}`
    );
}

function findListItem(list: SheetListValue, name: string): { index: number; quantity: string; name: string } | null {
    const index = list.items.findIndex(item => item.name === name);

    if (index < 0) {
        return null;
    }

    const item = list.items[index] as { name: string; quantity: string };

    return { index, quantity: item.quantity, name: item.name };
}

function parsePositiveQuantity(value: MacroScalar, context: string): string {
    const quantity = requireInteger(value, context);

    if (!Number.isSafeInteger(quantity) || quantity < 1) {
        throw new MacroRuntimeError(
            `${context}: a quantidade deve ser um inteiro maior que zero dentro do limite seguro.`
        );
    }

    const text = String(quantity);

    if (text.length > SHEET_BAR_VALUE_MAX_DIGITS) {
        throw new MacroRuntimeError(`${context}: a quantidade passa de ${SHEET_BAR_VALUE_MAX_DIGITS} dígitos.`);
    }

    return text;
}

function addBigQuantity(current: string, addition: number, context: string): string {
    if (!/^\d+$/.test(current)) {
        throw new MacroRuntimeError(`${context}: quantidade inválida na lista.`);
    }

    const total = BigInt(current) + BigInt(addition);
    const limit = BigInt('9'.repeat(SHEET_BAR_VALUE_MAX_DIGITS));

    if (total > limit) {
        throw new MacroRuntimeError(`${context}: a quantidade passa de ${SHEET_BAR_VALUE_MAX_DIGITS} dígitos.`);
    }

    return total.toString();
}

function writeList(
    state: ExecutionState,
    block: Extract<MacroBlock, { t: 'add_item' | 'remove_item' | 'set_item_quantity' | 'set_list' }>
): void {
    const { attribute } = findTarget(state, block.target, 3, 'Alterar lista');
    const list = asListValue(attribute.value);

    if (block.t === 'set_list') {
        const names: string[] = [];

        for (const itemValue of block.items) {
            const name = requireTextValue(evaluateValue(state, itemValue));

            if (name.length < 1 || name.length > 32) {
                throw new MacroRuntimeError('Item de lista inválido: use de 1 a 32 caracteres.');
            }

            if (names.includes(name)) {
                throw new MacroRuntimeError(`Item repetido na lista: "${name}".`);
            }

            names.push(name);
        }

        if (names.length > SHEET_LIST_ITEMS_MAX) {
            throw new MacroRuntimeError(`A lista aceita no máximo ${SHEET_LIST_ITEMS_MAX} itens.`);
        }

        list.items = names.map(name => ({ name, quantity: '1' }));
        addTrace(
            state,
            'step',
            `Definir lista ${block.target.section} › ${block.target.attribute}`,
            undefined,
            `${names.length} itens`
        );
        return;
    }

    const name = requireTextValue(evaluateValue(state, block.name));

    if (name.length < 1 || name.length > 32) {
        throw new MacroRuntimeError('Item de lista inválido: use de 1 a 32 caracteres.');
    }

    if (block.t === 'add_item') {
        const quantity = block.quantity ? requireInteger(evaluateValue(state, block.quantity), 'Adicionar item') : 1;

        if (quantity < 1) {
            throw new MacroRuntimeError('Adicionar item: a quantidade deve ser maior que zero.');
        }

        const quantityText = parsePositiveQuantity(quantity, 'Adicionar item');
        const existing = findListItem(list, name);

        if (existing) {
            const next = addBigQuantity(existing.quantity, quantity, 'Adicionar item');
            (list.items[existing.index] as { name: string; quantity: string }).quantity = next;
            addTrace(
                state,
                'step',
                `Adicionar ${name} em ${block.target.section} › ${block.target.attribute}`,
                undefined,
                `×${next}`
            );
            return;
        }

        if (list.items.length >= SHEET_LIST_ITEMS_MAX) {
            throw new MacroRuntimeError(`A lista já tem ${SHEET_LIST_ITEMS_MAX} itens.`);
        }

        list.items.push({ name, quantity: quantityText });
        addTrace(
            state,
            'step',
            `Adicionar ${name} em ${block.target.section} › ${block.target.attribute}`,
            undefined,
            `×${quantityText}`
        );
        return;
    }

    const existing = findListItem(list, name);

    if (!existing) {
        throw new MacroRuntimeError(
            `Item não encontrado em ${block.target.section} › ${block.target.attribute}: "${name}".`
        );
    }

    if (block.t === 'remove_item') {
        list.items.splice(existing.index, 1);
        addTrace(
            state,
            'step',
            `Remover ${name} de ${block.target.section} › ${block.target.attribute}`,
            undefined,
            'removido'
        );
        return;
    }

    const quantity = parsePositiveQuantity(evaluateValue(state, block.quantity), 'Definir quantidade');
    (list.items[existing.index] as { name: string; quantity: string }).quantity = quantity;
    addTrace(
        state,
        'step',
        `Definir quantidade de ${name} em ${block.target.section} › ${block.target.attribute}`,
        undefined,
        `${existing.quantity} → ${quantity}`
    );
}

function writeStatus(state: ExecutionState, block: Extract<MacroBlock, { t: 'toggle_status' | 'set_status' }>): void {
    const { attribute } = findTarget(state, block.target, 5, 'Alterar status');
    const status = asStatusValue(attribute.value);
    const identifier = requireTextValue(evaluateValue(state, block.item));
    const item =
        status.items.find(entry => isRecord(entry) && entry.id === identifier) ??
        status.items.find(entry => isRecord(entry) && entry.name === identifier);

    if (!item || !isRecord(item) || typeof item.name !== 'string' || typeof item.active !== 'boolean') {
        throw new MacroRuntimeError(
            `Status não encontrado em ${block.target.section} › ${block.target.attribute}: "${identifier}".`
        );
    }

    const next = block.t === 'toggle_status' ? !item.active : isTruthy(evaluateValue(state, block.active));
    const before = item.active;
    item.active = next;
    addTrace(
        state,
        'step',
        `${block.t === 'toggle_status' ? 'Alternar' : next ? 'Ativar' : 'Desativar'} ${item.name} em ${block.target.section} › ${block.target.attribute}`,
        undefined,
        `${before ? 'ativo' : 'inativo'} → ${next ? 'ativo' : 'inativo'}`
    );
}

function writeTable(state: ExecutionState, block: Extract<MacroBlock, { t: 'set_table_cell' | 'set_table' }>): void {
    const { attribute } = findTarget(state, block.target, 6, 'Alterar tabela');
    const table = asTableValue(attribute.value);

    if (block.t === 'set_table') {
        if (block.rows.length > SHEET_TABLE_ROWS_MAX) {
            throw new MacroRuntimeError(`A tabela aceita no máximo ${SHEET_TABLE_ROWS_MAX} linhas.`);
        }

        const rows = block.rows.map(rowValues => {
            if (rowValues.length !== table.columns.length) {
                throw new MacroRuntimeError(
                    `A tabela ${block.target.attribute} tem ${table.columns.length} colunas; cada linha precisa ter esse tamanho.`
                );
            }

            return rowValues.map(cell => {
                const text = scalarToText(evaluateValue(state, cell));

                if (text.length > SHEET_TABLE_CELL_MAX_LENGTH) {
                    throw new MacroRuntimeError(`Célula da tabela passa de ${SHEET_TABLE_CELL_MAX_LENGTH} caracteres.`);
                }

                return text;
            });
        });

        table.rows = rows;
        addTrace(
            state,
            'step',
            `Definir tabela ${block.target.section} › ${block.target.attribute}`,
            undefined,
            `${rows.length} linhas`
        );
        return;
    }

    if (table.rows.length === 0) {
        throw new MacroRuntimeError(`A tabela ${block.target.section} › ${block.target.attribute} não tem linhas.`);
    }

    const rowNumber = requireInteger(evaluateValue(state, block.row), 'Definir célula da tabela');
    const columnValue = evaluateValue(state, block.column);
    let columnIndex: number;

    if (typeof columnValue === 'number') {
        columnIndex = requireInteger(columnValue, 'Coluna da tabela') - 1;
    } else {
        columnIndex = table.columns.indexOf(requireTextValue(columnValue));
    }

    if (columnIndex < 0 || columnIndex >= Math.min(table.columns.length, SHEET_TABLE_COLUMNS_MAX)) {
        throw new MacroRuntimeError(
            `Coluna não encontrada em ${block.target.section} › ${block.target.attribute}: "${scalarToText(columnValue)}".`
        );
    }

    if (rowNumber < 1 || rowNumber > table.rows.length) {
        throw new MacroRuntimeError(
            `Linha ${rowNumber} não existe em ${block.target.section} › ${block.target.attribute} (1 a ${table.rows.length}).`
        );
    }

    const text = scalarToText(evaluateValue(state, block.value));

    if (text.length > SHEET_TABLE_CELL_MAX_LENGTH) {
        throw new MacroRuntimeError(`Célula da tabela passa de ${SHEET_TABLE_CELL_MAX_LENGTH} caracteres.`);
    }

    const row = table.rows[rowNumber - 1] as string[];
    const previous = row[columnIndex] ?? '';
    row[columnIndex] = text;
    addTrace(
        state,
        'step',
        `Definir célula [${rowNumber}, ${table.columns[columnIndex]}] de ${block.target.section} › ${block.target.attribute}`,
        undefined,
        `"${previous}" → "${text}"`.slice(0, 300)
    );
}

function executeBlock(state: ExecutionState, block: MacroBlock): void {
    checkTimeout(state);
    chargeWork(state, 1);

    switch (block.t) {
        case 'set_var': {
            if (!state.variables.has(block.name) && state.variables.size >= MACRO_VARIABLES_MAX) {
                throw new MacroRuntimeError(`Limite de ${MACRO_VARIABLES_MAX} variáveis por execução excedido.`);
            }

            const value = evaluateValue(state, block.value);
            state.variables.set(block.name, value);
            addTrace(state, 'step', `Definir variável ${block.name}`, undefined, formatScalar(value));
            return;
        }
        case 'result': {
            const value = evaluateValue(state, block.value);
            state.finalResult = value;
            state.hasFinalResult = true;
            addTrace(state, 'result', 'Resultado final', undefined, formatScalar(value));
            return;
        }
        case 'say': {
            const value = evaluateValue(state, block.value);
            state.lastSay = value;
            addTrace(state, 'say', formatScalar(value), undefined, undefined);
            return;
        }
        case 'set_text':
            writeText(state, block);
            return;
        case 'set_number':
        case 'add_number':
        case 'subtract_number':
            writeNumberNumber(state, block);
            return;
        case 'set_image':
            writeImage(state, block);
            return;
        case 'set_bar':
        case 'add_bar':
        case 'subtract_bar':
            writeBar(state, block);
            return;
        case 'add_item':
        case 'remove_item':
        case 'set_item_quantity':
        case 'set_list':
            writeList(state, block);
            return;
        case 'toggle_status':
        case 'set_status':
            writeStatus(state, block);
            return;
        case 'set_table_cell':
        case 'set_table':
            writeTable(state, block);
            return;
        case 'if': {
            const condition = isTruthy(evaluateValue(state, block.cond));
            addTrace(state, 'branch', 'Se', undefined, condition ? 'verdadeiro' : 'falso');

            if (condition) {
                executeBlocks(state, block.then);
            } else if (block.else) {
                executeBlocks(state, block.else);
            }

            return;
        }
        case 'repeat': {
            const times = requireInteger(evaluateValue(state, block.times), 'Repetir');

            if (times < 0) {
                throw new MacroRuntimeError('Repetir: a quantidade não pode ser negativa.');
            }

            if (times > state.maxLoopIterations) {
                throw new MacroRuntimeError(`Limite de ${state.maxLoopIterations} repetições por bloco excedido.`);
            }

            addTrace(state, 'loop', `Repetir ${times} vezes`, undefined, `${times}`);

            for (let index = 0; index < times; index += 1) {
                executeBlocks(state, block.body);
            }

            return;
        }
        case 'repeat_while': {
            let iterations = 0;

            while (isTruthy(evaluateValue(state, block.cond))) {
                if (iterations >= state.maxLoopIterations) {
                    throw new MacroRuntimeError(`Limite de ${state.maxLoopIterations} repetições por bloco excedido.`);
                }

                executeBlocks(state, block.body);
                iterations += 1;
            }

            addTrace(state, 'loop', 'Repetir enquanto', undefined, `${iterations}`);
            return;
        }
        default:
            throw new MacroRuntimeError('Bloco inválido.');
    }
}

function executeBlocks(state: ExecutionState, blocks: MacroBlock[]): void {
    for (const block of blocks) {
        executeBlock(state, block);
    }
}

function computeChanges(original: SheetAttributes | null, working: SheetAttributes | null): MacroChange[] {
    if (!original || !working) {
        return [];
    }

    const changes: MacroChange[] = [];

    for (const section of working.sections) {
        const originalSection = original.sections.find(item => item.name === section.name);

        if (!originalSection) {
            continue;
        }

        for (const attribute of section.attributes) {
            const originalAttribute = originalSection.attributes.find(item => item.name === attribute.name);

            if (!originalAttribute) {
                continue;
            }

            if (JSON.stringify(originalAttribute.value) !== JSON.stringify(attribute.value)) {
                changes.push({
                    section: section.name,
                    attribute: attribute.name,
                    type: attribute.type,
                    before: formatAttributeValue(originalAttribute),
                    after: formatAttributeValue(attribute)
                });
            }
        }
    }

    return changes;
}

/**
 * Executa um botão Macro em dry-run sobre uma cópia da ficha. Erros, timeout
 * ou limites descartam todas as alterações (execução atômica).
 */
export function executeMacro(options: MacroExecutionOptions): MacroExecutionResult {
    const now = options.now ?? (() => Date.now());
    const state: ExecutionState = {
        sheet: null,
        original: null,
        variables: new Map(),
        trace: [],
        traceMax: options.traceMax ?? MACRO_TRACE_MAX,
        traceChars: 0,
        traceBudget: MAX_TRACE_TOTAL_CHARS,
        steps: 0,
        maxSteps: options.maxSteps ?? MACRO_EXECUTION_MAX_STEPS,
        maxLoopIterations: options.maxLoopIterations ?? MACRO_LOOP_MAX_ITERATIONS,
        rng: options.rng ?? createDefaultDiceRng(),
        now,
        startedAt: now(),
        timeoutMs: options.timeoutMs ?? MACRO_EXECUTION_TIMEOUT_MS,
        lastRoll: null,
        lastSay: null,
        finalResult: undefined,
        hasFinalResult: false
    };

    try {
        checkTimeout(state);

        if (options.sheet) {
            state.sheet = deepClone(options.sheet);
            state.original = deepClone(options.sheet);
        }

        executeBlocks(state, options.button.blocks);

        const fallbackValue: MacroScalar | undefined = state.lastRoll
            ? state.lastRoll.total
            : (state.lastSay ?? undefined);
        const resultValue = state.hasFinalResult ? state.finalResult : fallbackValue;
        const changes = computeChanges(state.original, state.sheet);

        return {
            status: 'ok',
            steps: state.steps,
            resultText: resultValue === undefined ? 'Concluído' : formatScalar(resultValue),
            ...(resultValue !== undefined ? { resultValue } : {}),
            ...(state.lastRoll ? { roll: state.lastRoll } : {}),
            trace: state.trace,
            changes,
            ...(state.sheet ? { attributes: state.sheet } : {})
        };
    } catch (error) {
        const rawMessage = error instanceof MacroRuntimeError ? error.message : 'Não foi possível executar o macro.';
        const message =
            rawMessage.length > MAX_ERROR_MESSAGE ? `${rawMessage.slice(0, MAX_ERROR_MESSAGE - 1)}…` : rawMessage;
        addTrace(state, 'error', message);

        return {
            status: 'error',
            steps: Math.min(state.steps, state.maxSteps),
            resultText: '',
            ...(state.lastRoll ? { roll: state.lastRoll } : {}),
            trace: state.trace,
            changes: [],
            error: message
        };
    }
}
