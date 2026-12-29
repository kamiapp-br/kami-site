import { describe, expect, it } from 'vitest';
import { DiceFormulaError, rollFormula, validateDiceFormula, type DiceRng } from '../../shared/macros/dice';

function sequence(values: number[]): DiceRng {
    let index = 0;

    return () => values[index++] ?? 0;
}

describe('motor de dados (porte do bot)', () => {
    it('rola 1d20 com RNG determinístico', () => {
        const result = rollFormula('1d20', () => 0.7);

        expect(result.total).toBe(15);
        expect(result.terms[0]).toMatchObject({
            quantity: 1,
            faces: 20,
            rolls: [15],
            mode: 'sum'
        });
        expect(result.breakdown).toBe('1d20 [15] = 15');
    });

    it('trata número puro como 1dN, como o /roll legado', () => {
        const result = rollFormula('20', () => 0.7);

        expect(result.terms[0]).toMatchObject({
            quantity: 1,
            faces: 20,
            rolls: [15]
        });
        expect(result.total).toBe(15);
    });

    it('soma modificador e respeita precedência', () => {
        const sum = rollFormula('3d6+2', sequence([0, 0.5, 0.999]));
        const precedence = rollFormula('2d6+4*2', sequence([0.5, 0.5]));

        expect(sum.terms[0]?.rolls).toEqual([1, 4, 6]);
        expect(sum.total).toBe(13);
        expect(precedence.total).toBe(16);
    });

    it('aplica vantagem (maior) e desvantagem (menor, segundo d)', () => {
        const advantage = rollFormula('2d20v', sequence([0.1, 0.9]));
        const single = rollFormula('1d20v', sequence([0.1, 0.9]));
        const disadvantage = rollFormula('4d6d1', sequence([0.9, 0.5, 0.2, 0.99]));

        expect(advantage.total).toBe(19);
        expect(advantage.terms[0]?.mode).toBe('highest');
        expect(single.total).toBe(3);
        expect(disadvantage.terms[0]).toMatchObject({
            quantity: 4,
            faces: 6,
            mode: 'lowest'
        });
        expect(disadvantage.total).toBe(2);
    });

    it('aplica limiares > e <', () => {
        const greater = rollFormula('2d20>10', sequence([0.7, 0.2]));
        const less = rollFormula('1d20<5', () => 0.1);
        const lessMiss = rollFormula('1d20<5', () => 0.9);

        expect(greater.total).toBe(15);
        expect(greater.terms[0]?.kept).toEqual([15]);
        expect(less.total).toBe(3);
        expect(lessMiss.total).toBe(0);
    });

    it('arredonda divisão em duas casas e rejeita divisão por zero', () => {
        expect(rollFormula('10/3').total).toBe(3.33);
        expect(() => rollFormula('10/0')).toThrow(DiceFormulaError);
    });

    it('rejeita fórmulas inválidas e fora dos limites do bot', () => {
        for (const formula of ['', 'abc', '1d', 'd', '0d6', '1d1001', '1001d6', '1d20>', '1d20>100001', '2+']) {
            expect(validateDiceFormula(formula)).toBe(false);
            expect(() => rollFormula(formula)).toThrow(DiceFormulaError);
        }

        expect(validateDiceFormula('2d6+4')).toBe(true);
    });

    it('limita o total de dados somando todos os termos da fórmula', () => {
        expect(validateDiceFormula('1000d6+1000d6')).toBe(true);
        expect(validateDiceFormula('1000d6+1000d6+1d6')).toBe(false);
        expect(() => rollFormula('1000d6+1000d6+1d6')).toThrow(DiceFormulaError);
    });

    it('rola 2d8+2 com modificador numérico fora de 1dN', () => {
        const result = rollFormula('2d8+2', sequence([0, 0.5]));

        expect(result.terms[0]).toMatchObject({ quantity: 2, faces: 8, rolls: [1, 5] });
        expect(result.total).toBe(8);
        expect(result.breakdown).toBe('2d8 [1, 5] + 2 = 8');
    });

    it('normaliza espaços e barra invertida como divisão', () => {
        const spaced = rollFormula(' 2d6 + 4 * 2 ', sequence([0.5, 0.5]));
        const backslash = rollFormula('10\\2');

        expect(spaced.total).toBe(16);
        expect(spaced.normalized).toBe('2d6+4*2');
        expect(backslash.total).toBe(5);
        expect(backslash.normalized).toBe('10/2');
        expect(backslash.breakdown).toBe('10 ÷ 2 = 5');
    });

    it('trata números puros dentro de expressão sem convertê-los em dados', () => {
        const sum = rollFormula('20+1');
        const mixed = rollFormula('2d6+4', sequence([0.5, 0.5]));
        const plain = rollFormula('20', () => 0.99);

        expect(sum.total).toBe(21);
        expect(sum.isDice).toBe(false);
        expect(sum.terms).toEqual([]);
        expect(mixed.isDice).toBe(true);
        expect(mixed.total).toBe(12);
        expect(plain.isDice).toBe(true);
        expect(plain.terms[0]?.faces).toBe(20);
    });

    it('rejeita fórmula longa demais, número puro e limiar acima do teto', () => {
        expect(validateDiceFormula('1+1'.repeat(101))).toBe(false);
        expect(validateDiceFormula('100001')).toBe(false);
        expect(validateDiceFormula('100000')).toBe(true);
        expect(validateDiceFormula('1d20>100000')).toBe(true);
        expect(validateDiceFormula('1d20>100001')).toBe(false);
        expect(validateDiceFormula('1d20>0')).toBe(false);
        expect(validateDiceFormula('1d20<5')).toBe(true);
    });

    it('rejeita operadores sem operando e caracteres fora da sintaxe', () => {
        for (const formula of ['+2', '2+', '2++2', '1d20*', '1d20x', '1d20>', '1d20<', '1d20.5', '  ']) {
            expect(validateDiceFormula(formula)).toBe(false);
            expect(() => rollFormula(formula)).toThrow(DiceFormulaError);
        }
    });

    it('normaliza amostras de RNG fora do intervalo [0, 1)', () => {
        expect(rollFormula('1d6', () => -0.5).total).toBe(1);
        expect(rollFormula('1d6', () => 1).total).toBe(6);
        expect(rollFormula('1d6', () => 0.9999999999999999).total).toBe(6);
        expect(rollFormula('1d6', () => Number.NaN).total).toBe(1);
        expect(rollFormula('1d6', () => Number.POSITIVE_INFINITY).total).toBe(1);
    });

    it('trunca a quebra de rolagem quando há muitas rolagens', () => {
        const many = rollFormula('100d6', () => 0);
        const small = rollFormula('10d6', () => 0);

        expect(many.total).toBe(100);
        expect(many.terms[0]?.rolls).toHaveLength(100);
        expect(many.breakdown).toContain('… (+76)');
        expect(many.breakdown.length).toBeLessThan(200);
        expect(small.breakdown).not.toContain('…');
    });

    it('detalha limiares e vantagem sem repetir o total em termo único com modo', () => {
        const greater = rollFormula('2d20>10', sequence([0.7, 0.2]));
        const less = rollFormula('2d20<5', sequence([0.1, 0.1]));
        const advantage = rollFormula('2d20v', sequence([0.1, 0.9]));
        const disadvantage = rollFormula('2d20d', sequence([0.1, 0.9]));
        const miss = rollFormula('1d20>19', () => 0.1);
        const withOperator = rollFormula('2d6+4*2', sequence([0.5, 0.5]));

        expect(greater.total).toBe(15);
        expect(greater.breakdown).toBe('2d20>10 [15, 5] → (15) = 15');
        expect(less.breakdown).toBe('2d20<5 [3, 3] → (3, 3) = 6');
        expect(advantage.total).toBe(19);
        expect(advantage.breakdown).toBe('2d20v [3, 19] → 19');
        expect(disadvantage.total).toBe(3);
        expect(disadvantage.breakdown).toBe('2d20d [3, 19] → 3');
        expect(miss.total).toBe(0);
        expect(miss.breakdown).toBe('1d20>19 [3] → (0) = 0');
        expect(withOperator.breakdown).toBe('2d6 [4, 4] + 4 × 2 = 16');
    });
});
