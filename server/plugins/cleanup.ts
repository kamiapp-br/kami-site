import type { NitroApp } from 'nitropack';
import { cleanupInactiveAbuseBlocks } from '../services/abuse-block.service';
import { passwordResetService } from '../services/password-reset.service';
import { logger } from '../logs';

export const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

async function runCleanup(): Promise<void> {
    try {
        await passwordResetService.cleanupExpiredData();
    } catch (error) {
        logger.warn('Falha ao limpar dados expirados', { event: 'app.cleanup.failed', error });
    }

    try {
        await cleanupInactiveAbuseBlocks();
    } catch (error) {
        logger.warn('Falha ao limpar bloqueios de abuso inativos', {
            event: 'abuse.blocklist.cleanup_failed',
            error
        });
    }
}

export default defineNitroPlugin((nitroApp: NitroApp) => {
    const timer = setInterval(() => {
        void runCleanup();
    }, CLEANUP_INTERVAL_MS);

    timer.unref?.();

    nitroApp.hooks.hook('close', () => {
        clearInterval(timer);
    });
});
