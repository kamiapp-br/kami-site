export interface DiceTermResult {
    source: string;
    quantity: number;
    faces: number;
    /** Todos os resultados sorteados, na ordem. */
    rolls: number[];
    /** Resultados considerados depois de vantagem/desvantagem/limiar. */
    kept: number[];
    /** Valor do termo depois do modo aplicado. */
    value: number;
    mode: 'sum' | 'highest' | 'lowest' | 'greater' | 'less';
    threshold?: number;
}

export interface DiceRollResult {
    formula: string;
    normalized: string;
    total: number;
    terms: DiceTermResult[];
    /** `true` quando pelo menos um termo rolou dados. */
    isDice: boolean;
    /** Quebra legível, ex.: `2d6 [5, 6] + 4 = 15`. */
    breakdown: string;
}

export type DiceRng = () => number;

export class DiceFormulaError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'DiceFormulaError';
    }
}

const ALLOWED_FORMULA = /^[0-9dDvV<>+\-*/]+$/;
export const MAX_DICE_QUANTITY = 1000;
export const MAX_DICE_FACES = 1000;
export const MAX_PLAIN_NUMBER = 100_000;
export const MAX_THRESHOLD = 100_000;
export const MAX_FORMULA_LENGTH = 200;
/** Teto de termos (operadores separam termos de 1 caractere). */
export const MAX_FORMULA_TERMS = Math.floor((MAX_FORMULA_LENGTH + 1) / 2);
/** Soma das quantidades de todos os termos da fórmula (limite de dados por rolagem). */
export const MAX_TOTAL_DICE_PER_FORMULA = 2000;

interface ParsedDiceTerm {
    kind: 'dice';
    quantity: number;
    faces: number;
    source: string;
    advantage: boolean;
    disadvantage: boolean;
    greaterThan?: number;
    lessThan?: number;
}

interface ParsedNumberTerm {
    kind: 'number';
    value: number;
}

type ParsedTerm = ParsedDiceTerm | ParsedNumberTerm;

interface TokenizedFormula {
    terms: string[];
    operators: string[];
    rawTerms: string[];
}

function normalizeFormula(formula: string): string {
    return formula.replace(/\s+/g, '').replace(/\\/g, '/');
}

function tokenize(normalized: string): TokenizedFormula {
    const terms: string[] = [];
    const operators: string[] = [];
    let current = '';

    for (const char of normalized) {
        if (char === '+' || char === '-' || char === '*' || char === '/') {
            if (!current) {
                throw new DiceFormulaError('Fórmula inválida: operador sem operando.');
            }

            terms.push(current);
            operators.push(char);
            current = '';
            continue;
        }

        current += char;
    }

    if (!current) {
        throw new DiceFormulaError('Fórmula inválida: operador sem operando.');
    }

    terms.push(current);

    return { terms, operators, rawTerms: [...terms] };
}

function parseDiceTerm(term: string, wholeIsDigits: boolean): ParsedTerm {
    if (/^\d+$/.test(term)) {
        const value = Number(term);

        if (wholeIsDigits) {
            if (!Number.isInteger(value) || value <= 0 || value > MAX_PLAIN_NUMBER) {
                throw new DiceFormulaError('Número inválido: use de 1 a 100000.');
            }

            return {
                kind: 'dice',
                quantity: 1,
                faces: value,
                source: `1d${value}`,
                advantage: false,
                disadvantage: false
            };
        }

        if (!Number.isInteger(value) || value <= 0 || value > MAX_PLAIN_NUMBER) {
            throw new DiceFormulaError('Número inválido: use de 1 a 100000.');
        }

        return { kind: 'number', value };
    }

    const match = /^(\d*)[dD](\d+)(.*)$/.exec(term);

    if (!match) {
        throw new DiceFormulaError(`Termo inválido: ${term}`);
    }

    const rawQuantity = match[1] ?? '';
    const rawFaces = match[2] ?? '';
    const tail = match[3] ?? '';
    const quantity = rawQuantity === '' ? 1 : Number(rawQuantity);
    const faces = Number(rawFaces);

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_DICE_QUANTITY) {
        throw new DiceFormulaError('Quantidade de dados inválida: use de 1 a 1000.');
    }

    if (!Number.isInteger(faces) || faces < 1 || faces > MAX_DICE_FACES) {
        throw new DiceFormulaError('Faces do dado inválidas: use de 1 a 1000.');
    }

    let advantage = false;
    let disadvantage = false;
    let greaterThan: number | undefined;
    let lessThan: number | undefined;
    let index = 0;

    while (index < tail.length) {
        const char = tail[index];

        if (char === 'v' || char === 'V') {
            advantage = true;
            index += 1;
            continue;
        }

        if (char === 'd' || char === 'D') {
            disadvantage = true;
            index += 1;

            // O bot legado aceita (e ignora) dígitos depois do segundo `d`.
            continue;
        }

        if (char === '>' || char === '<') {
            let digits = '';
            index += 1;

            while (index < tail.length && /\d/.test(tail[index] ?? '')) {
                digits += tail[index];
                index += 1;
            }

            if (!digits) {
                throw new DiceFormulaError('Informe o número depois de > ou <.');
            }

            const threshold = Number(digits);

            if (!Number.isInteger(threshold) || threshold <= 0 || threshold > MAX_THRESHOLD) {
                throw new DiceFormulaError('Limiar inválido: use de 1 a 100000.');
            }

            if (char === '>') {
                greaterThan = threshold;
            } else {
                lessThan = threshold;
            }

            continue;
        }

        if (/\d/.test(char ?? '')) {
            // Dígitos soltos depois de `v`/`d` são aceitos e ignorados, como no bot.
            index += 1;
            continue;
        }

        throw new DiceFormulaError(`Trecho inválido na fórmula: ${char}`);
    }

    return {
        kind: 'dice',
        quantity,
        faces,
        source: `${quantity}d${faces}${advantage ? 'v' : ''}${disadvantage ? 'd' : ''}`,
        advantage,
        disadvantage,
        ...(greaterThan !== undefined ? { greaterThan } : {}),
        ...(lessThan !== undefined ? { lessThan } : {})
    };
}

function parseFormula(formula: string): {
    terms: ParsedTerm[];
    operators: string[];
    normalized: string;
} {
    if (typeof formula !== 'string') {
        throw new DiceFormulaError('Fórmula inválida.');
    }

    const trimmed = formula.trim();

    if (!trimmed || trimmed.length > MAX_FORMULA_LENGTH) {
        throw new DiceFormulaError('Fórmula inválida: informe uma expressão de até 200 caracteres.');
    }

    const normalized = normalizeFormula(trimmed);

    if (!normalized || !ALLOWED_FORMULA.test(normalized)) {
        throw new DiceFormulaError('Fórmula inválida: use números, dados (NdX), +, -, *, /, v, d, > e <.');
    }

    const tokenized = tokenize(normalized);
    const wholeIsDigits = tokenized.terms.length === 1 && /^\d+$/.test(tokenized.terms[0] ?? '');
    const terms = tokenized.terms.map(term => parseDiceTerm(term, wholeIsDigits));
    const totalDice = terms.reduce((total, term) => total + (term.kind === 'dice' ? term.quantity : 0), 0);

    if (totalDice > MAX_TOTAL_DICE_PER_FORMULA) {
        throw new DiceFormulaError(`A fórmula passa do limite de ${MAX_TOTAL_DICE_PER_FORMULA} dados.`);
    }

    return { terms, operators: tokenized.operators, normalized };
}

export function validateDiceFormula(formula: string): boolean {
    try {
        parseFormula(formula);
        return true;
    } catch {
        return false;
    }
}

export function createDefaultDiceRng(): DiceRng {
    const buffer = new Uint32Array(1);

    return () => {
        globalThis.crypto.getRandomValues(buffer);
        return (buffer[0] ?? 0) / 0x1_0000_0000;
    };
}

function rollDie(faces: number, rng: DiceRng): number {
    const sample = rng();
    const normalized = Number.isFinite(sample) ? Math.min(Math.max(sample, 0), 0.9999999999999999) : 0;

    return Math.floor(normalized * faces) + 1;
}

export const MAX_ROLLS_IN_BREAKDOWN = 24;

function formatRollList(rolls: number[]): string {
    if (rolls.length <= MAX_ROLLS_IN_BREAKDOWN) {
        return rolls.join(', ');
    }

    return `${rolls.slice(0, MAX_ROLLS_IN_BREAKDOWN).join(', ')}, … (+${rolls.length - MAX_ROLLS_IN_BREAKDOWN})`;
}

function formatTermText(term: ParsedDiceTerm, result: DiceTermResult): string {
    const rolls = formatRollList(result.rolls);

    if (result.mode === 'highest') {
        return `${term.quantity}d${term.faces}v [${rolls}] → ${result.value}`;
    }

    if (result.mode === 'lowest') {
        return `${term.quantity}d${term.faces}d [${rolls}] → ${result.value}`;
    }

    if (result.mode === 'greater') {
        const kept = formatRollList(result.kept) || '0';

        return `${term.quantity}d${term.faces}>${result.threshold} [${rolls}] → (${kept}) = ${result.value}`;
    }

    if (result.mode === 'less') {
        const kept = formatRollList(result.kept) || '0';

        return `${term.quantity}d${term.faces}<${result.threshold} [${rolls}] → (${kept}) = ${result.value}`;
    }

    return `${term.quantity}d${term.faces} [${rolls}]`;
}

function evaluateDiceTerm(term: ParsedDiceTerm, rng: DiceRng): { value: number; result: DiceTermResult; text: string } {
    const rolls: number[] = [];

    for (let index = 0; index < term.quantity; index += 1) {
        rolls.push(rollDie(term.faces, rng));
    }

    let mode: DiceTermResult['mode'] = 'sum';
    let kept = rolls;
    let threshold: number | undefined;

    if (term.advantage) {
        mode = 'highest';
        kept = [Math.max(...rolls)];
    } else if (term.disadvantage) {
        mode = 'lowest';
        kept = [Math.min(...rolls)];
    } else if (term.greaterThan !== undefined) {
        mode = 'greater';
        threshold = term.greaterThan;
        kept = rolls.filter(roll => roll > term.greaterThan!);
    } else if (term.lessThan !== undefined) {
        mode = 'less';
        threshold = term.lessThan;
        kept = rolls.filter(roll => roll < term.lessThan!);
    }

    const value = kept.reduce((total, roll) => total + roll, 0);
    const result: DiceTermResult = {
        source: term.source,
        quantity: term.quantity,
        faces: term.faces,
        rolls,
        kept,
        value,
        mode,
        ...(threshold !== undefined ? { threshold } : {})
    };

    return { value, result, text: formatTermText(term, result) };
}

const DISPLAY_OPERATOR: Record<string, string> = {
    '+': '+',
    '-': '-',
    '*': '×',
    '/': '÷'
};

/**
 * Porte puro do motor de dados do bot (`NdX`, `v`/`d`, `>`/`<`, + - * /).
 * Strings só com dígitos viram `1dN`, como no `/roll` legado.
 */
export function rollFormula(formula: string, rng: DiceRng = createDefaultDiceRng()): DiceRollResult {
    const parsed = parseFormula(formula);
    const values: number[] = [];
    const texts: string[] = [];
    const terms: DiceTermResult[] = [];
    let isDice = false;

    for (const term of parsed.terms) {
        if (term.kind === 'number') {
            values.push(term.value);
            texts.push(String(term.value));
            continue;
        }

        isDice = true;
        const evaluated = evaluateDiceTerm(term, rng);
        values.push(evaluated.value);
        texts.push(evaluated.text);
        terms.push(evaluated.result);
    }

    const operators = [...parsed.operators];

    const applyAt = (index: number): void => {
        const operator = operators[index] ?? '';
        const left = values[index] ?? 0;
        const right = values[index + 1] ?? 0;
        let result: number;

        switch (operator) {
            case '+':
                result = left + right;
                break;
            case '-':
                result = left - right;
                break;
            case '*':
                result = left * right;
                break;
            case '/':
                if (right === 0) {
                    throw new DiceFormulaError('Divisão por zero na fórmula.');
                }

                result = left / right;
                break;
            default:
                throw new DiceFormulaError('Operador inválido na fórmula.');
        }

        const leftText = texts[index] ?? String(left);
        const rightText = texts[index + 1] ?? String(right);

        values.splice(index, 2, result);
        texts.splice(index, 2, `${leftText} ${DISPLAY_OPERATOR[operator] ?? operator} ${rightText}`);
        operators.splice(index, 1);
    };

    for (let index = 0; index < operators.length;) {
        const operator = operators[index];

        if (operator === '*' || operator === '/') {
            applyAt(index);
            index = Math.max(0, index - 1);
        } else {
            index += 1;
        }
    }

    for (let index = 0; index < operators.length;) {
        applyAt(index);
        index = Math.max(0, index - 1);
    }

    const rawTotal = values[0];

    if (typeof rawTotal !== 'number' || !Number.isFinite(rawTotal)) {
        throw new DiceFormulaError('Não foi possível calcular a fórmula.');
    }

    const total = Number.isInteger(rawTotal) ? rawTotal : Math.round((rawTotal + Number.EPSILON) * 100) / 100;
    const hasOperators = parsed.operators.length > 0;
    const singleTermShowsTotal =
        !hasOperators && terms.length === 1 && terms[0] !== undefined && terms[0].mode !== 'sum';
    const breakdown = singleTermShowsTotal ? (texts[0] ?? '') : `${texts[0] ?? ''} = ${total}`;

    return {
        formula: formula.trim(),
        normalized: parsed.normalized,
        total,
        terms,
        isDice,
        breakdown
    };
}
