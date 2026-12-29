import type { DiceRollResult, MacroExecutionResult } from '~~/shared/types/macro';

export interface MacroHistoryEntry {
    at: number;
    executionId?: string;
    buttonId?: string;
    buttonName: string;
    resultText: string;
    roll?: DiceRollResult | null;
    messages: string[];
    steps: number;
}

// Histórico local por macro: newest-first, teto de 50 entradas.
const HISTORY_LIMIT = 50;

function storageKey(macroId: number): string {
    return `kami:macro-history:${macroId}`;
}

function isValidMacroId(macroId: number): boolean {
    return Number.isInteger(macroId) && macroId > 0;
}

function parseEntry(value: unknown): MacroHistoryEntry | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return null;
    }

    const record = value as Record<string, unknown>;
    const at = record.at;
    const buttonName = record.buttonName;

    if (typeof at !== 'number' || !Number.isFinite(at) || typeof buttonName !== 'string' || !buttonName) {
        return null;
    }

    const messages = Array.isArray(record.messages)
        ? record.messages.filter((message): message is string => typeof message === 'string')
        : [];
    const steps =
        typeof record.steps === 'number' && Number.isFinite(record.steps) && record.steps >= 0 ? record.steps : 0;
    const roll =
        record.roll && typeof record.roll === 'object' && !Array.isArray(record.roll)
            ? (record.roll as DiceRollResult)
            : null;

    return {
        at,
        ...(typeof record.executionId === 'string' && record.executionId ? { executionId: record.executionId } : {}),
        ...(typeof record.buttonId === 'string' && record.buttonId ? { buttonId: record.buttonId } : {}),
        buttonName,
        resultText: typeof record.resultText === 'string' ? record.resultText : '',
        roll,
        messages,
        steps
    };
}

export function readMacroHistory(macroId: number): MacroHistoryEntry[] {
    if (!isValidMacroId(macroId) || typeof window === 'undefined') {
        return [];
    }

    try {
        const raw = window.localStorage.getItem(storageKey(macroId));

        if (!raw) {
            return [];
        }

        const parsed = JSON.parse(raw) as unknown;

        if (!Array.isArray(parsed)) {
            return [];
        }

        return parsed
            .map(entry => parseEntry(entry))
            .filter((entry): entry is MacroHistoryEntry => entry !== null)
            .slice(0, HISTORY_LIMIT);
    } catch {
        return [];
    }
}

export function recordMacroHistory(macroId: number, entry: MacroHistoryEntry): void {
    if (!isValidMacroId(macroId)) {
        return;
    }

    const hasResult = Boolean(entry.resultText?.trim()) || entry.roll != null || (entry.messages?.length ?? 0) > 0;

    if (!hasResult || typeof window === 'undefined') {
        return;
    }

    const normalized: MacroHistoryEntry = {
        ...entry,
        at: Number.isFinite(entry.at) ? entry.at : Date.now(),
        messages: Array.isArray(entry.messages) ? entry.messages : [],
        roll: entry.roll ?? null
    };

    try {
        const current = readMacroHistory(macroId);

        if (normalized.executionId && current.some(entry => entry.executionId === normalized.executionId)) {
            return;
        }

        const entries = [normalized, ...current].slice(0, HISTORY_LIMIT);

        window.localStorage.setItem(storageKey(macroId), JSON.stringify(entries));
    } catch {
        // Quota/indisponibilidade: histórico é best-effort, nunca bloqueia a execução.
    }
}

export function clearMacroHistory(macroId: number): void {
    if (!isValidMacroId(macroId) || typeof window === 'undefined') {
        return;
    }

    try {
        window.localStorage.removeItem(storageKey(macroId));
    } catch {
        // Idem: limpar é best-effort.
    }
}

export function historyEntryFromResult(
    button: { id: string; name: string },
    result: MacroExecutionResult,
    at = Date.now(),
    executionId?: string
): MacroHistoryEntry {
    return {
        at,
        ...(executionId ? { executionId } : {}),
        buttonId: button.id,
        buttonName: button.name,
        resultText: result.resultText ?? '',
        roll: result.roll ?? null,
        messages: result.trace.filter(entry => entry.kind === 'say' && entry.text.trim()).map(entry => entry.text),
        steps: result.steps
    };
}
