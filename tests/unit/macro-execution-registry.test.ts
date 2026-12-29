import { describe, expect, it } from 'vitest';
import { createMacroExecutionRegistry, type MacroExecutionOwner } from '../../server/utils/macro-execution-registry';

function owner(userId = 1, socketId?: string): MacroExecutionOwner {
    return socketId ? { userId, socketId } : { userId };
}

describe('registro efêmero de execução de macro', () => {
    it('exige started antes de step e finished, e aceita um único finished', () => {
        const registry = createMacroExecutionRegistry();

        expect(registry.isActive('exec-1')).toBe(false);
        expect(registry.finish('exec-1')).toBe(false);
        expect(registry.start('exec-1', owner())).toBe(true);
        expect(registry.start('exec-1', owner())).toBe(false);
        expect(registry.isActive('exec-1')).toBe(true);
        expect(registry.finish('exec-1')).toBe(true);
        expect(registry.isActive('exec-1')).toBe(false);
        expect(registry.finish('exec-1')).toBe(false);
        expect(registry.start('exec-1', owner())).toBe(false);
    });

    it('descarta início que falhou na validação e expira registros por TTL', () => {
        let now = 1000;
        const registry = createMacroExecutionRegistry({
            ttlMs: 500,
            maxEntries: 2,
            now: () => now
        });

        expect(registry.start('a', owner())).toBe(true);
        registry.discard('a');
        expect(registry.isActive('a')).toBe(false);
        expect(registry.finish('a')).toBe(false);

        expect(registry.start('b', owner())).toBe(true);
        expect(registry.start('c', owner())).toBe(true);

        now += 500;
        expect(registry.isActive('c')).toBe(false);
        expect(registry.finish('c')).toBe(false);
    });

    it('com o registro cheio de execuções ativas recusa o novo início sem expulsar as atuais', () => {
        const registry = createMacroExecutionRegistry({
            maxEntries: 2,
            maxActivePerUser: 10,
            now: () => 1000
        });

        expect(registry.start('b', owner(1))).toBe(true);
        expect(registry.start('c', owner(2))).toBe(true);
        expect(registry.start('d', owner(3))).toBe(false);
        expect(registry.isActive('b')).toBe(true);
        expect(registry.isActive('c')).toBe(true);

        expect(registry.finish('b')).toBe(true);
        expect(registry.start('d', owner(3))).toBe(true);
        expect(registry.isActive('d')).toBe(true);
    });

    it('aplica teto de execuções ativas por usuário somando todos os sockets dele', () => {
        let now = 1000;
        const registry = createMacroExecutionRegistry({
            ttlMs: 500,
            maxEntries: 10,
            maxActivePerUser: 2,
            now: () => now
        });

        expect(registry.start('a1', owner(1, 'socket-1'))).toBe(true);
        expect(registry.start('a2', owner(1, 'socket-2'))).toBe(true);
        expect(registry.start('a3', owner(1, 'socket-3'))).toBe(false);
        expect(registry.start('b1', owner(2, 'socket-1'))).toBe(true);

        expect(registry.finish('a1')).toBe(true);
        expect(registry.start('a3', owner(1, 'socket-3'))).toBe(true);

        now += 500;
        expect(registry.start('a4', owner(1, 'socket-2'))).toBe(true);
    });

    it('descarta no disconnect do socket as execuções iniciadas por ele', () => {
        const registry = createMacroExecutionRegistry({ maxEntries: 10 });

        expect(registry.start('a', owner(1, 'socket-1'))).toBe(true);
        expect(registry.start('b', owner(1, 'socket-2'))).toBe(true);
        expect(registry.start('c', owner(2, 'socket-1'))).toBe(true);

        registry.discardSocket('socket-1');

        expect(registry.isActive('a')).toBe(false);
        expect(registry.isActive('b')).toBe(true);
        expect(registry.isActive('c')).toBe(false);
    });

    it('disconnect libera cota e remove também execuções finalizadas do socket', () => {
        const registry = createMacroExecutionRegistry({ maxEntries: 10, maxActivePerUser: 2 });

        expect(registry.start('a', owner(1, 'socket-1'))).toBe(true);
        expect(registry.start('b', owner(1, 'socket-1'))).toBe(true);
        expect(registry.start('c', owner(1, 'socket-2'))).toBe(false);

        registry.discardSocket('socket-1');
        expect(registry.start('c', owner(1, 'socket-2'))).toBe(true);

        expect(registry.finish('c')).toBe(true);
        expect(registry.start('c', owner(1, 'socket-2'))).toBe(false);

        registry.discardSocket('socket-2');

        expect(registry.isActive('c')).toBe(false);
        expect(registry.finish('c')).toBe(false);
        expect(registry.start('c', owner(1, 'socket-2'))).toBe(true);
    });
});
