import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    clearMacroHistory,
    historyEntryFromResult,
    readMacroHistory,
    recordMacroHistory,
    type MacroHistoryEntry
} from '../../app/utils/macro-history';
import type { MacroExecutionResult } from '../../shared/types/macro';

class MemoryStorage {
    private readonly items = new Map<string, string>();

    getItem(key: string): string | null {
        return this.items.get(key) ?? null;
    }

    setItem(key: string, value: string): void {
        this.items.set(key, String(value));
    }

    removeItem(key: string): void {
        this.items.delete(key);
    }

    clear(): void {
        this.items.clear();
    }

    key(index: number): string | null {
        return [...this.items.keys()][index] ?? null;
    }

    get length(): number {
        return this.items.size;
    }
}

let storage: MemoryStorage;

beforeEach(() => {
    storage = new MemoryStorage();
    vi.stubGlobal('window', { localStorage: storage });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

function entry(overrides: Partial<MacroHistoryEntry> = {}): MacroHistoryEntry {
    return {
        at: 1_700_000_000_000,
        buttonName: 'Golpe',
        resultText: '7',
        roll: null,
        messages: [],
        steps: 2,
        ...overrides
    };
}

function sampleRoll(): NonNullable<MacroHistoryEntry['roll']> {
    return {
        formula: '2d6+4',
        normalized: '2d6+4',
        total: 11,
        isDice: true,
        breakdown: '2d6 [3, 4] + 4 = 11',
        terms: [
            {
                source: '2d6',
                quantity: 2,
                faces: 6,
                rolls: [3, 4],
                kept: [3, 4],
                value: 7,
                mode: 'sum'
            }
        ]
    };
}

describe('histórico local de execuções de macros', () => {
    it('grava e lê newest-first preservando resultado, falas e rolagem', () => {
        const first = entry({ at: 1000, resultText: 'Antigo', steps: 1, executionId: 'exec-1' });
        const second = entry({
            at: 2000,
            resultText: '11',
            messages: ['Golpe aplicado'],
            roll: sampleRoll(),
            steps: 3,
            executionId: 'exec-2'
        });

        recordMacroHistory(7, first);
        recordMacroHistory(7, second);

        expect(storage.getItem('kami:macro-history:7')).not.toBeNull();
        expect(readMacroHistory(7)).toEqual([second, first]);
    });

    it('mantém no máximo 50 entradas, descartando as mais antigas', () => {
        for (let index = 1; index <= 55; index += 1) {
            recordMacroHistory(1, entry({ at: index, resultText: `r${index}` }));
        }

        const history = readMacroHistory(1);

        expect(history).toHaveLength(50);
        expect(history[0]?.resultText).toBe('r55');
        expect(history[49]?.resultText).toBe('r6');
        expect(history.some(item => item.resultText === 'r1')).toBe(false);
    });

    it('deduplica por executionId, mas mantém ids diferentes e entradas sem id', () => {
        recordMacroHistory(3, entry({ executionId: 'mesmo', resultText: 'primeiro' }));
        recordMacroHistory(3, entry({ executionId: 'mesmo', resultText: 'repetido' }));

        expect(readMacroHistory(3).map(item => item.resultText)).toEqual(['primeiro']);

        recordMacroHistory(3, entry({ executionId: 'outro', resultText: 'terceiro' }));
        recordMacroHistory(3, entry({ resultText: 'sem id 1' }));
        recordMacroHistory(3, entry({ resultText: 'sem id 2' }));

        expect(readMacroHistory(3)).toHaveLength(4);
        expect(readMacroHistory(3).map(item => item.resultText)).toEqual([
            'sem id 2',
            'sem id 1',
            'terceiro',
            'primeiro'
        ]);
    });

    it('ignora macroId inválido e entradas sem resultado, rolagem ou falas', () => {
        for (const macroId of [0, -1, 1.5, Number.NaN]) {
            recordMacroHistory(macroId, entry({ resultText: 'não deve gravar' }));
        }

        expect(storage.length).toBe(0);

        recordMacroHistory(5, entry({ resultText: '   ', roll: null, messages: [] }));
        recordMacroHistory(5, entry({ resultText: '', roll: null, messages: [] }));
        expect(storage.getItem('kami:macro-history:5')).toBeNull();

        recordMacroHistory(5, entry({ resultText: '', roll: sampleRoll(), messages: [] }));
        recordMacroHistory(5, entry({ resultText: '', roll: null, messages: ['Só fala'] }));

        expect(readMacroHistory(5).map(item => item.messages)).toEqual([['Só fala'], []]);
    });

    it('tolera storage vazio, ausente, com falha, corrompido ou malformado e filtra itens inválidos', () => {
        expect(readMacroHistory(9)).toEqual([]);

        storage.setItem('kami:macro-history:9', '{ inválido');
        expect(() => readMacroHistory(9)).not.toThrow();
        expect(readMacroHistory(9)).toEqual([]);

        storage.setItem('kami:macro-history:9', '{"itens":[]}');
        expect(readMacroHistory(9)).toEqual([]);

        storage.setItem(
            'kami:macro-history:9',
            JSON.stringify([
                { at: 10, buttonName: 'Certo', resultText: 'ok', roll: null, messages: ['fala'], steps: 1 },
                { at: 'quebrado', buttonName: 'Ruim', resultText: 'x' },
                { at: 20, buttonName: 'Outro', resultText: 'ok 2', roll: null, messages: [], steps: 0 },
                null
            ])
        );

        const history = readMacroHistory(9);

        expect(history).toHaveLength(2);
        expect(history.map(item => item.buttonName)).toEqual(['Certo', 'Outro']);
        expect(history[0]).toMatchObject({ resultText: 'ok', messages: ['fala'], steps: 1, roll: null });

        vi.stubGlobal('window', {});
        expect(readMacroHistory(9)).toEqual([]);

        const failingStorage = {
            getItem: () => {
                throw new Error('storage indisponível');
            },
            setItem: () => {
                throw new Error('storage indisponível');
            },
            removeItem: () => {
                throw new Error('storage indisponível');
            }
        };

        vi.stubGlobal('window', { localStorage: failingStorage });
        expect(() => readMacroHistory(9)).not.toThrow();
        expect(readMacroHistory(9)).toEqual([]);
        expect(() => recordMacroHistory(9, entry())).not.toThrow();
        expect(() => clearMacroHistory(9)).not.toThrow();
    });

    it('limpa apenas a chave do macro informado', () => {
        recordMacroHistory(4, entry({ resultText: 'apagar' }));
        recordMacroHistory(5, entry({ resultText: 'manter' }));

        clearMacroHistory(4);

        expect(storage.getItem('kami:macro-history:4')).toBeNull();
        expect(readMacroHistory(4)).toEqual([]);
        expect(storage.getItem('kami:macro-history:5')).not.toBeNull();
        expect(readMacroHistory(5).map(item => item.resultText)).toEqual(['manter']);
    });

    it('extrai o histórico de um resultado com falas, rolagem, passos e metadados', () => {
        const roll = sampleRoll();
        const result: MacroExecutionResult = {
            status: 'ok',
            steps: 5,
            resultText: '11',
            roll,
            trace: [
                { index: 1, kind: 'say', text: 'Golpe aplicado' },
                { index: 2, kind: 'step', text: 'Somar número em Info › Força' },
                { index: 3, kind: 'say', text: '   ' },
                { index: 4, kind: 'say', text: 'Outra fala' },
                { index: 5, kind: 'roll', text: 'Rolar 2d6+4', value: '11' }
            ],
            changes: []
        };

        expect(historyEntryFromResult({ id: 'b1', name: 'Golpe' }, result, 1234, 'exec-1')).toEqual({
            at: 1234,
            executionId: 'exec-1',
            buttonId: 'b1',
            buttonName: 'Golpe',
            resultText: '11',
            roll,
            messages: ['Golpe aplicado', 'Outra fala'],
            steps: 5
        });

        const minimal = historyEntryFromResult(
            { id: 'b2', name: 'Simples' },
            { status: 'ok', steps: 0, resultText: '', trace: [], changes: [] }
        );

        expect(minimal.executionId).toBeUndefined();
        expect(minimal.roll).toBeNull();
        expect(minimal.messages).toEqual([]);
        expect(typeof minimal.at).toBe('number');
    });
});
