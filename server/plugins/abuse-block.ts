import type { NitroApp } from 'nitropack';
import { startPersistentBlockSync, stopPersistentBlockSync } from '../services/abuse-block.service';

/**
 * Carrega a blocklist persistente no boot e agenda o refresh periódico. O
 * encerramento limpa o timer para o PM2 sair sem esperar.
 */
export default defineNitroPlugin((nitroApp: NitroApp) => {
    startPersistentBlockSync();

    nitroApp.hooks.hook('close', () => {
        stopPersistentBlockSync();
    });
});
