import { expect, test, type Page } from '@playwright/test';

const baseUrl = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3000';

test.use({ storageState: 'tests/e2e/.auth/sheets.json' });

async function waitForHydration(page: Page): Promise<void> {
    await page.waitForFunction(() =>
        Boolean((document.querySelector('#__nuxt') as { __vue_app__?: unknown } | null)?.__vue_app__)
    );
}

test('usuário autenticado envia um reporte de problema pela topbar', async ({ page }) => {
    await page.goto('/painel');
    await waitForHydration(page);

    let reportBody: { message?: string; page?: string } | null = null;

    await page.route('**/api/suporte/reportar', async route => {
        reportBody = route.request().postDataJSON() as { message?: string; page?: string };
        await route.fulfill({ status: 204, body: '' });
    });

    await page
        .getByRole('button', { name: /REPORTAR PROBLEMA/ })
        .first()
        .click();

    const dialog = page.getByRole('dialog', { name: 'REPORTAR PROBLEMA' });

    await expect(dialog).toBeVisible();
    await expect(dialog.locator('#report-message')).not.toBeFocused();

    await page.goBack();
    await expect(dialog).toHaveCount(0);
    expect(page.url()).toContain('/painel');

    await page
        .getByRole('button', { name: /REPORTAR PROBLEMA/ })
        .first()
        .click();
    await expect(dialog).toBeVisible();
    await dialog.locator('#report-message').fill('A ficha não salvou a descrição.');
    await dialog.getByRole('button', { name: 'ENVIAR REPORTE' }).click();

    await expect(page.getByText('REPORTE ENVIADO.', { exact: true })).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => reportBody?.message).toBe('A ficha não salvou a descrição.');
    expect(reportBody?.page).toContain(`${baseUrl}/painel`);
});

test('o link de ajuda do reporte abre em nova aba sem fechar o modal', async ({ page, context }) => {
    await page.goto('/painel');
    await waitForHydration(page);
    await page
        .getByRole('button', { name: /REPORTAR PROBLEMA/ })
        .first()
        .click();

    const dialog = page.getByRole('dialog', { name: 'REPORTAR PROBLEMA' });
    const link = dialog.locator('a.site-tutorial-link[href="/tutoriais/reportar-problema-e-suporte"]');

    await expect(dialog).toBeVisible();
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(link).toContainText('(abre em nova aba)');

    const [popup] = await Promise.all([context.waitForEvent('page'), link.click()]);

    await popup.waitForLoadState('domcontentloaded');
    expect(popup.url()).toContain('/tutoriais/reportar-problema-e-suporte');
    await expect(popup.getByRole('heading', { level: 1, name: 'Reportar problema e suporte' })).toBeVisible();
    await expect(dialog).toBeVisible();
    await popup.close();
});

test('voltar durante o envio mantém o modal protegido e depois fecha só o overlay', async ({ page }) => {
    await page.goto('/');
    await page.goto('/painel');
    await waitForHydration(page);

    let releaseRequest: (() => void) | null = null;

    await page.route('**/api/suporte/reportar', async route => {
        await new Promise<void>(resolve => {
            releaseRequest = resolve;
        });
        await route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Falha de teste.' })
        });
    });

    await page
        .getByRole('button', { name: /REPORTAR PROBLEMA/ })
        .first()
        .click();

    const dialog = page.getByRole('dialog', { name: 'REPORTAR PROBLEMA' });

    await expect(dialog).toBeVisible();
    await dialog.locator('#report-message').fill('A ficha não salvou a descrição.');
    await dialog.getByRole('button', { name: 'ENVIAR REPORTE' }).click();
    await expect.poll(() => Boolean(releaseRequest)).toBe(true);

    await page.goBack();
    await expect(dialog).toBeVisible();
    expect(page.url()).toContain('/painel');
    await page.waitForFunction(() => Boolean((history.state as { __kamiTrapId?: string } | null)?.__kamiTrapId));

    releaseRequest!();
    await expect(dialog.getByRole('button', { name: 'ENVIAR REPORTE' })).toBeVisible();

    await page.goBack();
    await expect(dialog).toHaveCount(0);
    expect(page.url()).toContain('/painel');
    await page.waitForFunction(() => !(history.state as { __kamiTrapId?: string } | null)?.__kamiTrapId);

    await page.goBack();
    await expect.poll(() => page.url()).not.toContain('/painel');
});
