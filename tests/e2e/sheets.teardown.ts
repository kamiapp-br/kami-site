import { expect, test as teardown } from '@playwright/test';
import type { MacroListItem } from '../../shared/types/macro';
import type { SheetListItem } from '../../shared/types/panel';

const loginEmail = process.env.E2E_AUTH_EMAIL;
const baseUrl = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3000';

/**
 * A conta de E2E tem limite de fichas e de macros. Este teardown apaga o que a
 * suíte criou para a próxima execução começar do zero.
 */
teardown('limpa as fichas e macros criadas pela suíte', async ({ page }) => {
    if (!loginEmail) {
        return;
    }

    const response = await page.request.get('/api/fichas');

    expect(response.status()).toBe(200);

    const sheets = (await response.json()) as SheetListItem[];

    for (const sheet of sheets) {
        const deleted = await page.request.delete(`/api/fichas/${sheet.id}`, {
            data: { version: sheet.updatedAt },
            headers: { origin: baseUrl }
        });

        expect(deleted.status()).toBe(204);
    }

    const macrosResponse = await page.request.get('/api/macros');

    expect(macrosResponse.status()).toBe(200);

    const macros = (await macrosResponse.json()) as MacroListItem[];

    for (const macro of macros) {
        const deleted = await page.request.delete(`/api/macros/${macro.id}`, {
            data: { version: macro.updatedAt, confirmReferences: true },
            headers: { origin: baseUrl }
        });

        expect(deleted.status()).toBe(204);
    }
});
