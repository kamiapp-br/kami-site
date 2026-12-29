import { describe, expect, it } from 'vitest';
import { MACRO_REALTIME_EVENTS_PER_SECOND } from '../../shared/constants/macro';
import { consumeMacroExecutionRate, shouldLogMacroExecutionRateLimited } from '../../server/utils/macro-realtime-limit';

describe('rate limit de execução de macro em realtime', () => {
    it('limita os eventos por usuário, compartilhado entre sockets', () => {
        const userId = 991001;

        for (let index = 0; index < MACRO_REALTIME_EVENTS_PER_SECOND; index += 1) {
            expect(consumeMacroExecutionRate(userId)).toBe(true);
        }

        expect(consumeMacroExecutionRate(userId)).toBe(false);
        expect(consumeMacroExecutionRate(userId + 1)).toBe(true);
    });

    it('limita o log de negação por janela para evitar flood', () => {
        const userId = 991002;

        expect(shouldLogMacroExecutionRateLimited(userId)).toBe(true);
        expect(shouldLogMacroExecutionRateLimited(userId)).toBe(false);
    });
});
