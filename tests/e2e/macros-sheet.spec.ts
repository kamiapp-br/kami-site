import { expect, test, type Route } from '@playwright/test';
import type { MacroDetail, MacroSheetCloneResponse } from '../../shared/types/macro';
import type { SheetDetail } from '../../shared/types/sheet';
import { sheetPath } from '../../shared/utils/sheet-url';
import {
    blockButton,
    createMacroViaApi,
    createSheetViaApi,
    formulaButton,
    getMacroDetail,
    getSheetDetail,
    infoSectionWithNumber,
    loginEmail,
    loginPassword,
    macroDocument,
    macroHistoryCount,
    macroSection,
    openAnonymousContext,
    origin,
    patchMacroDocument,
    patchSheetViaApi,
    publishSheetViaApi,
    saveSheetThroughUi,
    shareMacroViaApi,
    startExecutionFooterSampling,
    stopExecutionFooterSampling,
    uniqueMacroName,
    uniqueSheetName,
    waitForHydration
} from './macros.helpers';

test.use({ storageState: 'tests/e2e/.auth/sheets.json' });

test('o editor cria seção Macro pelo modal, executa dry-run e só persiste após SALVAR', async ({ page }) => {
    test.setTimeout(120_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const createdSheet = await createSheetViaApi(page.request, uniqueSheetName('Editor Macro'));
    const sheet = await patchSheetViaApi(page.request, createdSheet, {
        attributes: { sections: [infoSectionWithNumber('Info', 'Força', 12, 0)] },
        layout: null
    });

    await page.goto(sheetPath(sheet.userId, sheet.name));
    await waitForHydration(page);

    const toolbarHeights = await page.evaluate(() => {
        const selectors = [
            '.site-editor__modo-btn',
            '#secao-nome-0',
            '.site-editor__icone',
            '.site-editor__acoes--linha .kami-btn'
        ];

        return selectors.map(selector =>
            Math.round(document.querySelector(selector)?.getBoundingClientRect().height ?? 0)
        );
    });

    expect(toolbarHeights).toEqual([36, 36, 36, 36]);

    await page.getByRole('button', { name: 'ADICIONAR SEÇÃO' }).click();
    await page.getByLabel('TIPO', { exact: true }).selectOption('6');

    const importModal = page.locator('.site-macro-modal.site-macro-import');

    await expect(importModal).toBeVisible();
    await expect(importModal.getByRole('heading', { level: 2 })).toHaveText('IMPORTAR MACRO');

    const importActionHeights = await importModal
        .locator('.site-macro-modal__acoes .kami-btn')
        .evaluateAll(elements => elements.map(element => Math.round(element.getBoundingClientRect().height)));

    expect(importActionHeights.length).toBeGreaterThanOrEqual(2);
    expect(importActionHeights.every(height => height === 44)).toBe(true);

    const expectedDefaultName = `${sheet.name} - Nova seção 2`;

    await expect(importModal.locator('#macro-import-nova-nome')).toHaveValue(expectedDefaultName);

    const macroCreated = page.waitForResponse(response => {
        return (
            response.request().method() === 'POST' &&
            new URL(response.url()).pathname === '/api/macros' &&
            response.status() === 201
        );
    });

    await importModal.getByRole('button', { name: 'CRIAR E IMPORTAR' }).click();
    const createdMacro = (await (await macroCreated).json()) as MacroDetail;

    await expect(importModal).toHaveCount(0);
    await expect(page.locator('.kami-toast').filter({ hasText: 'MACRO IMPORTADO.' })).toBeVisible();

    const macroPanel = page.locator('.site-editor__macro-painel');

    await expect(macroPanel).toContainText('TROCAR MACRO');
    await expect(macroPanel.getByText('NENHUM BOTÃO AINDA')).toBeVisible();

    await saveSheetThroughUi(page);
    await expect(page.getByText('FICHA SALVA.').last()).toBeVisible();

    const savedSheet = await getSheetDetail(page.request, sheet.id);
    const savedSection = savedSheet.attributes.sections[1];
    const savedReference = savedSection?.attributes[0];

    expect(savedSection?.type).toBe(6);
    expect(savedSection?.name).toBe('Nova seção 2');
    expect(savedReference?.type).toBe(7);
    expect(savedReference?.value).toEqual({ macroId: createdMacro.id });

    const currentMacro = await getMacroDetail(page.request, createdMacro.id);
    const button = blockButton('Somar Força', [
        {
            t: 'add_number',
            target: { section: 'Info', attribute: 'Força' },
            value: { t: 'num', v: 3 }
        },
        { t: 'result', value: { t: 'text', v: 'Força +3' } }
    ]);

    await patchMacroDocument(page.request, currentMacro, macroDocument(button));

    await page.reload();
    await waitForHydration(page);
    await page.locator('.site-editor__secao-link').filter({ hasText: 'Nova seção 2' }).click();
    await expect(page.locator('.site-editor__macro-painel .site-macro-botao')).toContainText('Somar Força');

    const executeButton = page
        .locator('.site-editor__macro-painel .site-macro-botao')
        .getByRole('button', { name: 'EXECUTAR' });
    const execution = page.locator('.site-macro-modal--execucao');

    await executeButton.click();
    await expect(execution).toBeVisible({ timeout: 10_000 });
    await expect(execution.locator('.site-macro-execucao__status-titulo')).toHaveText('CONCLUÍDO', {
        timeout: 10_000
    });
    await expect(execution.locator('.site-macro-execucao__resultado-valor')).toHaveText('Força +3');
    const executionChanges = execution.locator('.site-macro-execucao__alteracoes');

    await expect(executionChanges.locator('.site-macro-execucao__destino span')).toHaveText(['Info', 'Força:']);
    await expect(executionChanges.locator('.site-macro-execucao__mudanca span')).toHaveText(['12', '15']);
    await expect(executionChanges.locator('svg')).toHaveCount(2);
    await expect(execution.locator('.site-macro-execucao__trace li').first()).toBeVisible();
    await expect(execution).toContainText('Aplicar muda somente o rascunho da ficha. Use SALVAR na ficha para gravar.');

    await execution.getByRole('button', { name: 'DESCARTAR' }).click();
    await expect(execution).toHaveCount(0);

    await page.locator('.site-editor__secao-link').filter({ hasText: 'Info' }).click();
    await expect(page.locator('#atributo-valor-0-0')).toHaveValue('12');

    const stillSaved = await getSheetDetail(page.request, sheet.id);

    expect(stillSaved.attributes.sections[0]?.attributes[0]?.value).toBe('12');

    await page.locator('.site-editor__secao-link').filter({ hasText: 'Nova seção 2' }).click();
    await executeButton.click();
    await expect(execution.locator('.site-macro-execucao__status-titulo')).toHaveText('CONCLUÍDO', {
        timeout: 10_000
    });
    await execution.getByRole('button', { name: 'APLICAR', exact: true }).click();
    await expect(execution).toHaveCount(0);
    await expect(page.locator('.kami-toast').filter({ hasText: 'MACRO APLICADO AO RASCUNHO.' })).toBeVisible();

    await page.locator('.site-editor__secao-link').filter({ hasText: 'Info' }).click();
    await expect(page.locator('#atributo-valor-0-0')).toHaveValue('15');

    const beforeSave = await getSheetDetail(page.request, sheet.id);

    expect(beforeSave.attributes.sections[0]?.attributes[0]?.value).toBe('12');

    await saveSheetThroughUi(page);
    await expect(page.getByText('FICHA SALVA.').last()).toBeVisible();

    const afterSave = await getSheetDetail(page.request, sheet.id);

    expect(afterSave.attributes.sections[0]?.attributes[0]?.value).toBe('15');

    await page.reload();
    await waitForHydration(page);
    await expect(page.locator('#atributo-valor-0-0')).toHaveValue('15');
});

test('no modo leitura ?ver=1 executar e SALVAR FICHA persiste direto na ficha', async ({ page }) => {
    test.setTimeout(90_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const macro = await createMacroViaApi(
        page.request,
        uniqueMacroName('Leitura Macro'),
        macroDocument(
            blockButton('Força 20', [
                {
                    t: 'set_number',
                    target: { section: 'Info', attribute: 'Força' },
                    value: { t: 'num', v: 20 }
                },
                { t: 'result', value: { t: 'text', v: 'Feito' } }
            ])
        )
    );
    const createdSheet = await createSheetViaApi(page.request, uniqueSheetName('Leitura Macro'));
    const sheet = await patchSheetViaApi(page.request, createdSheet, {
        attributes: {
            sections: [infoSectionWithNumber('Info', 'Força', 12, 0), macroSection('Golpes', macro.id, 1)]
        },
        layout: null
    });

    await page.goto(`${sheetPath(sheet.userId, sheet.name)}?ver=1`);
    await waitForHydration(page);
    await expect(page.locator('.site-editor__leitura')).toBeVisible();

    const macroButton = page
        .locator('.site-editor__leitura .site-macro-botao')
        .filter({ hasText: 'Força 20' })
        .getByRole('button', { name: 'EXECUTAR' });

    await macroButton.click();

    const execution = page.locator('.site-macro-modal--execucao');

    await expect(execution).toBeVisible({ timeout: 10_000 });
    await expect(execution.locator('.site-macro-execucao__status-titulo')).toHaveText('CONCLUÍDO', {
        timeout: 10_000
    });
    await expect(execution).toContainText('Aplicar salva direto na ficha, sem passar pelo rascunho.');

    const saving = page.waitForResponse(response => {
        return (
            response.request().method() === 'PATCH' &&
            new URL(response.url()).pathname === `/api/fichas/${sheet.id}` &&
            response.status() === 200
        );
    });

    await execution.getByRole('button', { name: 'SALVAR FICHA' }).click();
    await saving;
    await expect(execution).toHaveCount(0);
    await expect(page.locator('.kami-toast').filter({ hasText: 'MACRO APLICADO E FICHA SALVA.' })).toBeVisible();

    const updated = await getSheetDetail(page.request, sheet.id);

    expect(updated.attributes.sections[0]?.attributes[0]?.value).toBe('20');
    await expect(
        page
            .locator('.site-editor__leitura .site-sheetview__secao')
            .filter({ hasText: 'Info' })
            .locator('.site-sheetview__numero')
    ).toHaveText('20');
});

test('excluir o documento Macro referenciado mostra "macro não existe mais" ao recarregar', async ({ page }) => {
    test.setTimeout(90_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const macro = await createMacroViaApi(
        page.request,
        uniqueMacroName('Sumida'),
        macroDocument(formulaButton('Golpe', '1d20'))
    );
    const createdSheet = await createSheetViaApi(page.request, uniqueSheetName('Sem Macro'));
    const sheet = await patchSheetViaApi(page.request, createdSheet, {
        attributes: { sections: [macroSection('Golpes', macro.id, 0)] },
        layout: null
    });

    await page.goto(sheetPath(sheet.userId, sheet.name));
    await waitForHydration(page);
    await expect(page.locator('.site-editor__macro-painel')).toContainText('Golpe');

    const current = await getMacroDetail(page.request, macro.id);
    const deleted = await page.request.delete(`/api/macros/${macro.id}`, {
        data: { version: current.version, confirmReferences: true },
        headers: { origin }
    });

    expect(deleted.status()).toBe(204);

    await page.reload();
    await waitForHydration(page);
    await page.locator('.site-editor__secao-link').filter({ hasText: 'Golpes' }).click();

    const panel = page.locator('.site-editor__macro-painel');

    await expect(panel).toContainText('MACRO NÃO EXISTE MAIS');
    await expect(panel.getByRole('button', { name: 'ESCOLHER OUTRO' })).toBeVisible();

    const detail = await getSheetDetail(page.request, sheet.id);
    const reference = detail.attributes.sections[0]?.attributes[0]?.value as { macroId: number };

    expect(reference.macroId).toBe(macro.id);
    expect(detail.macros?.find(binding => binding.macroId === macro.id)?.missing).toBe(true);
});

test('importar link de macro de terceiro exige confirmação e cria cópia privada na seção', async ({ page }) => {
    test.setTimeout(120_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    try {
        const original = await createMacroViaApi(
            page.request,
            uniqueMacroName('Importada'),
            macroDocument(formulaButton('Golpe', '1d20'))
        );
        const shared = await shareMacroViaApi(page.request, original, { isPublic: true });
        const detailResponse = await page.request.get(
            `/api/macro/${original.userId}/${encodeURIComponent(original.name)}`
        );

        expect(detailResponse.status()).toBe(200);

        const publicDetail = (await detailResponse.json()) as MacroDetail;
        const createdSheet = await createSheetViaApi(page.request, uniqueSheetName('Importar Link'));
        const sheet = await patchSheetViaApi(page.request, createdSheet, {
            attributes: { sections: [infoSectionWithNumber('Info', 'Força', 12, 0)] },
            layout: null
        });
        const macroPath = `/api/macro/${original.userId}/${encodeURIComponent(original.name)}`;
        const routeMatcher = (url: URL) => url.pathname === macroPath;
        const routeHandler = async (route: Route): Promise<void> => {
            if (route.request().method() !== 'GET') {
                await route.fallback();
                return;
            }

            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ ...publicDetail, isOwner: false, creatorName: 'Outro E2E' })
            });
        };

        await page.route(routeMatcher, routeHandler);

        await page.goto(sheetPath(sheet.userId, sheet.name));
        await waitForHydration(page);

        await page.getByRole('button', { name: 'ADICIONAR SEÇÃO' }).click();
        await page.getByLabel('TIPO', { exact: true }).selectOption('6');

        const importModal = page.locator('.site-macro-modal.site-macro-import');

        await expect(importModal).toBeVisible();
        await importModal.getByRole('radio', { name: /IMPORTAR POR LINK/ }).check();
        await importModal
            .locator('#macro-import-link')
            .fill(`/macro/${original.userId}/${encodeURIComponent(original.name)}`);
        await importModal.getByRole('button', { name: 'RESOLVER' }).click();

        const resolved = importModal.locator('.site-macro-import__resolvida');

        await expect(resolved).toBeVisible();
        await expect(resolved).toContainText('MACRO DE OUTRA PESSOA');
        await expect(resolved.locator('.site-macro-import__resolvida-nome')).toHaveText(original.name);
        await expect(resolved).toContainText('VOCÊ SÓ PODE IMPORTAR COMO CÓPIA');

        const importButton = importModal.getByRole('button', { name: 'CLONAR E IMPORTAR' });

        await expect(importButton).toBeDisabled();
        await expect(importModal.locator('#macro-import-link-clone-nome')).toHaveValue(`${sheet.name} - Nova seção 2`);
        await importModal.getByLabel(/Entendi que o macro será copiado e não referencia o original/).check();
        await expect(importButton).toBeEnabled();

        const clonedResponse = page.waitForResponse(response => {
            return (
                response.request().method() === 'POST' &&
                response.url().endsWith(`/api/macros/${original.id}/clonar`) &&
                response.status() === 201
            );
        });

        await importButton.click();
        const cloned = (await (await clonedResponse).json()) as MacroDetail;

        await expect(importModal).toHaveCount(0);
        await expect(page.locator('.kami-toast').filter({ hasText: 'MACRO IMPORTADO.' })).toBeVisible();
        await expect(page.locator('.site-editor__macro-painel .site-macro-botao')).toContainText('Golpe');

        await saveSheetThroughUi(page);
        await expect(page.getByText('FICHA SALVA.').last()).toBeVisible();

        const saved = await getSheetDetail(page.request, sheet.id);
        const reference = saved.attributes.sections[1]?.attributes[0]?.value as { macroId: number };

        expect(cloned.id).not.toBe(original.id);
        expect(cloned.isPublic).toBe(false);
        expect(cloned.hasPassword).toBe(false);
        expect(reference.macroId).toBe(cloned.id);

        const stillOriginal = await getMacroDetail(page.request, original.id);
        const copyDetail = await getMacroDetail(page.request, cloned.id);

        expect(stillOriginal.isPublic).toBe(shared.isPublic);
        expect(copyDetail.isPublic).toBe(false);
        expect(copyDetail.document).toEqual(stillOriginal.document);
    } finally {
        await page.unrouteAll({ behavior: 'ignoreErrors' });
    }
});

test('ficha pública mostra macro somente leitura e recebe execução ao vivo até o dono salvar', async ({ page }) => {
    test.setTimeout(120_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const anonymous = await openAnonymousContext(page, { clipboard: true });

    try {
        const macro = await createMacroViaApi(
            page.request,
            uniqueMacroName('Ao Vivo'),
            macroDocument(
                blockButton('Aplicar dano', [
                    {
                        t: 'set_number',
                        target: { section: 'Info', attribute: 'Força' },
                        value: { t: 'num', v: 20 }
                    },
                    { t: 'result', value: { t: 'text', v: 'Força atualizada' } }
                ])
            )
        );
        await shareMacroViaApi(page.request, macro, { isPublic: true });

        const createdSheet = await createSheetViaApi(page.request, uniqueSheetName('Publica Macro'));

        let sheet = await patchSheetViaApi(page.request, createdSheet, {
            attributes: {
                sections: [infoSectionWithNumber('Info', 'Força', 12, 0), macroSection('Golpes', macro.id, 1)]
            },
            layout: null
        });
        sheet = await publishSheetViaApi(page.request, sheet, { isPublic: true });

        const visitorPage = await anonymous.newPage();

        await visitorPage.goto(sheetPath(sheet.userId, sheet.name));
        await waitForHydration(visitorPage);
        await expect(visitorPage.locator('.site-ficha-publica__titulo')).toHaveText(sheet.name);
        await expect(visitorPage.locator('[data-public-realtime="subscribed"]')).toBeVisible({ timeout: 10_000 });
        await expect
            .poll(async () =>
                visitorPage
                    .locator('.site-ficha-publica__selos .kami-btn')
                    .evaluate(element => Math.round(element.getBoundingClientRect().height))
            )
            .toBe(36);

        const visitorButton = visitorPage.locator('.site-macro-botao').filter({ hasText: 'Aplicar dano' });

        await expect(visitorButton).toBeVisible();
        await expect(visitorButton.getByRole('button', { name: 'EXECUTAR' })).toBeDisabled();
        await expect(visitorButton.locator('.site-macro-botao__motivo')).toContainText('SOMENTE O DONO PODE EXECUTAR.');
        await expect(visitorButton.getByRole('button', { name: 'CÓDIGO' })).toBeEnabled();
        await expect(visitorButton.getByRole('button', { name: 'COPIAR' })).toBeEnabled();

        await visitorButton.getByRole('button', { name: 'CÓDIGO' }).click();

        const codeModal = visitorPage.locator('.site-macro-modal--codigo');

        await expect(codeModal).toBeVisible();
        await expect(codeModal.locator('pre.site-macro-codigo')).toContainText('"name": "Aplicar dano"');
        await codeModal.getByRole('button', { name: 'FECHAR', exact: true }).click();

        await visitorButton.getByRole('button', { name: 'COPIAR' }).click();
        await expect(visitorPage.locator('.kami-toast').filter({ hasText: 'CÓDIGO COPIADO.' })).toBeVisible();
        expect(await visitorPage.evaluate(() => navigator.clipboard.readText())).toContain('"set_number"');

        const visitorInfo = visitorPage
            .locator('.site-ficha-publica .site-sheetview__secao')
            .filter({ hasText: 'Info' });

        await expect(visitorInfo.locator('.site-sheetview__numero')).toHaveText('12');

        await page.goto(`${sheetPath(sheet.userId, sheet.name)}?ver=1`);
        await waitForHydration(page);
        await expect(page.locator('[data-realtime-status="connected"]')).toBeVisible({ timeout: 10_000 });

        const ownerButton = page
            .locator('.site-editor__leitura .site-macro-botao')
            .filter({ hasText: 'Aplicar dano' })
            .getByRole('button', { name: 'EXECUTAR' });
        const ownerExecution = page.locator('.site-macro-modal--execucao');

        await ownerButton.click();
        await expect(ownerExecution).toBeVisible({ timeout: 10_000 });
        await expect(ownerExecution.locator('.site-macro-execucao__status-titulo')).toHaveText('CONCLUÍDO', {
            timeout: 10_000
        });

        const visitorExecution = visitorPage.locator('.site-macro-modal--execucao');

        await expect(visitorExecution).toBeVisible({ timeout: 10_000 });
        await expect(visitorExecution.getByRole('heading', { level: 2 })).toHaveText('EXECUTAR “APLICAR DANO”');
        await expect(visitorExecution.locator('.site-macro-execucao__status-titulo')).toHaveText('CONCLUÍDO', {
            timeout: 10_000
        });
        await expect(visitorExecution.locator('.site-macro-execucao__resultado-valor')).toHaveText('Força atualizada');
        const visitorChanges = visitorExecution.locator('.site-macro-execucao__alteracoes');

        await expect(visitorChanges.locator('.site-macro-execucao__destino span')).toHaveText(['Info', 'Força:']);
        await expect(visitorChanges.locator('.site-macro-execucao__mudanca span')).toHaveText(['12', '20']);
        await expect(visitorChanges.locator('svg')).toHaveCount(2);
        await expect(visitorExecution.locator('.site-macro-execucao__trace li').first()).toBeVisible();
        await expect(visitorExecution).toContainText(
            'Somente leitura: os valores só mudam quando o dono salvar a ficha.'
        );
        await expect(visitorInfo.locator('.site-sheetview__numero')).toHaveText('12');

        const beforeSave = await getSheetDetail(page.request, sheet.id);

        expect(beforeSave.attributes.sections[0]?.attributes[0]?.value).toBe('12');

        const saved = page.waitForResponse(response => {
            return (
                response.request().method() === 'PATCH' &&
                new URL(response.url()).pathname === `/api/fichas/${sheet.id}` &&
                response.status() === 200
            );
        });

        await ownerExecution.getByRole('button', { name: 'SALVAR FICHA' }).click();
        await saved;
        await expect(page.locator('.kami-toast').filter({ hasText: 'MACRO APLICADO E FICHA SALVA.' })).toBeVisible();
        await expect(visitorInfo.locator('.site-sheetview__numero')).toHaveText('20', { timeout: 10_000 });

        const afterSave = await getSheetDetail(page.request, sheet.id);

        expect(afterSave.attributes.sections[0]?.attributes[0]?.value).toBe('20');
        await visitorPage.close();
    } finally {
        await anonymous.close();
    }
});

test('clone de ficha pública exige confirmação e cria cópia privada com macros públicas clonadas', async ({ page }) => {
    test.setTimeout(120_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const first = await shareMacroViaApi(
        page.request,
        await createMacroViaApi(
            page.request,
            uniqueMacroName('Origem A'),
            macroDocument(formulaButton('Golpe', '1d20'))
        ),
        { isPublic: true }
    );
    const second = await shareMacroViaApi(
        page.request,
        await createMacroViaApi(
            page.request,
            uniqueMacroName('Origem B'),
            macroDocument(formulaButton('Magia', '2d6'))
        ),
        { isPublic: true }
    );
    const createdSheet = await createSheetViaApi(page.request, uniqueSheetName('Origem Macro'));
    const sheet = await patchSheetViaApi(page.request, createdSheet, {
        attributes: {
            sections: [
                infoSectionWithNumber('Info', 'Força', 12, 0),
                macroSection('Golpes', first.id, 1),
                macroSection('Magias', second.id, 2)
            ]
        },
        layout: null
    });
    const shared = await publishSheetViaApi(page.request, sheet, { isPublic: true });
    const cloneName = uniqueSheetName('Clone Macro');
    const clonePath = `/api/ficha/${shared.userId}/${encodeURIComponent(shared.name)}/clonar`;

    const missingConfirm = await page.request.post(clonePath, {
        data: { name: cloneName },
        headers: { origin }
    });

    expect(missingConfirm.status()).toBe(409);
    expect(((await missingConfirm.json()) as { code?: string }).code).toBe('macro_clone_confirmation_required');

    const clonedResponse = await page.request.post(clonePath, {
        data: { name: cloneName, confirmMacroClones: true },
        headers: { origin }
    });

    expect(clonedResponse.status()).toBe(201);

    const result = (await clonedResponse.json()) as MacroSheetCloneResponse;

    expect(result.sheet).toMatchObject({
        userId: shared.userId,
        name: cloneName,
        isPublic: false,
        hasPassword: false
    });
    expect(result.clonedMacros).toHaveLength(2);
    expect(result.clonedMacros.every(item => !item.isPublic && !item.hasPassword)).toBe(true);
    expect(result.clonedMacros.map(item => item.name)).toEqual([`${cloneName} - Golpes`, `${cloneName} - Magias`]);

    const clonedIds = result.clonedMacros.map(item => item.id);
    const macroRefs = result.sheet.attributes.sections
        .filter(section => section.type === 6)
        .map(section => (section.attributes[0]?.value as { macroId: number }).macroId);

    expect(macroRefs).toEqual(clonedIds);
    expect(clonedIds).not.toContain(first.id);
    expect(clonedIds).not.toContain(second.id);
    expect(result.sheet.macros?.map(binding => binding.macroId)).toEqual(clonedIds);

    const originalAfter = await getSheetDetail(page.request, sheet.id);
    const originalRefs = originalAfter.attributes.sections
        .filter(section => section.type === 6)
        .map(section => (section.attributes[0]?.value as { macroId: number }).macroId);

    expect(originalRefs).toEqual([first.id, second.id]);

    const clonedFirst = await getMacroDetail(page.request, clonedIds[0]!);
    const clonedSecond = await getMacroDetail(page.request, clonedIds[1]!);

    expect(clonedFirst).toMatchObject({ isPublic: false, hasPassword: false });
    expect(clonedSecond).toMatchObject({ isPublic: false, hasPassword: false });
    expect(clonedFirst.document).toEqual(first.document);
    expect(clonedSecond.document).toEqual(second.document);
});

test('o modal CLONAR FICHA PÚBLICA mostra macros/cota e exige confirmação antes de redirecionar', async ({ page }) => {
    test.setTimeout(90_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const macro = await createMacroViaApi(
        page.request,
        uniqueMacroName('Clone Modal'),
        macroDocument(formulaButton('Golpe', '1d20'))
    );
    await shareMacroViaApi(page.request, macro, { isPublic: true });
    const createdSheet = await createSheetViaApi(page.request, uniqueSheetName('Modal Macro'));
    let sheet = await patchSheetViaApi(page.request, createdSheet, {
        attributes: { sections: [macroSection('Golpes', macro.id, 0)] },
        layout: null
    });

    sheet = await publishSheetViaApi(page.request, sheet, { isPublic: true });
    const publicResponse = await page.request.get(`/api/ficha/${sheet.userId}/${encodeURIComponent(sheet.name)}`);

    expect(publicResponse.status()).toBe(200);

    const publicDetail = (await publicResponse.json()) as SheetDetail;
    const anonymous = await openAnonymousContext(page);
    let cloneRequest: { name?: string; confirmMacroClones?: boolean } | null = null;
    let fakeCopy: SheetDetail | null = null;

    try {
        await anonymous.route('**/api/auth/session', route => {
            return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    user: { id: 999, username: 'outro_e2e', email: 'outro-e2e@example.com', isPremium: false }
                })
            });
        });
        await anonymous.route('**/api/fichas/limite', route => {
            return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ used: 3, limit: 30, remaining: 27, isPremium: false, canCreate: true })
            });
        });
        await anonymous.route('**/api/macros/limite', route => {
            return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ used: 5, limit: 100, remaining: 95, isPremium: false, canCreate: true })
            });
        });
        await anonymous.route(/\/api\/ficha\/\d+\/[^/]+\/clonar(?:\?.*)?$/, async route => {
            if (route.request().method() !== 'POST') {
                await route.fallback();
                return;
            }

            cloneRequest = route.request().postDataJSON() as { name?: string; confirmMacroClones?: boolean };
            const copyName = cloneRequest.name ?? 'Copia';

            fakeCopy = {
                ...publicDetail,
                id: 999999,
                userId: 999,
                name: copyName,
                isPublic: false,
                hasPassword: false,
                macros: []
            };
            await route.fulfill({
                status: 201,
                contentType: 'application/json',
                body: JSON.stringify({ sheet: fakeCopy, clonedMacros: [] })
            });
        });
        await anonymous.route('**/api/fichas/por-nome/**', route => {
            return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify(fakeCopy ?? { ...publicDetail, userId: 999, name: 'Copia' })
            });
        });

        const publicPage = await anonymous.newPage();

        await publicPage.goto(`/${sheet.userId}/ficha/${encodeURIComponent(sheet.name)}`);
        await waitForHydration(publicPage);
        await publicPage
            .locator('.site-ficha-publica__topo')
            .getByRole('button', { name: 'CLONAR FICHA', exact: true })
            .click();

        const modal = publicPage.locator('.site-macro-modal--clone');

        await expect(modal).toBeVisible();
        await expect(modal.getByRole('heading', { level: 2 })).toHaveText('CLONAR FICHA PÚBLICA');
        await expect(modal).toContainText('1 MACRO SERÁ CLONADO');
        await expect(modal).toContainText('Esta ficha usa 1 documento Macro.');
        await expect(modal).toContainText('FICHAS 3/30 → 4/30 · MACROS 5/100 → 6/100');

        const defaultCopyName = `${sheet.name} (cópia)`.slice(0, 32).trim();

        await expect(modal.locator('#macro-clone-nome')).toHaveValue(defaultCopyName);

        const confirmButton = modal.getByRole('button', { name: 'CLONAR FICHA', exact: true });

        await expect(confirmButton).toBeDisabled();
        await modal.getByLabel(/Entendo que a cópia será independente do macro original/).check();
        await expect(confirmButton).toBeEnabled();
        await confirmButton.click();

        await publicPage.waitForURL(/\/999\/ficha\//);
        expect(cloneRequest).toEqual({ name: defaultCopyName, confirmMacroClones: true });
        await publicPage.close();
    } finally {
        await anonymous.close();
    }
});

test('na aba Estrutura, o dono executa botão da seção Macro em dry-run e pode descartar', async ({ page }) => {
    test.setTimeout(90_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const macro = await createMacroViaApi(
        page.request,
        uniqueMacroName('Estrutura Macro'),
        macroDocument(
            blockButton('Golpe de estrutura', [
                { t: 'say', value: { t: 'text', v: 'Golpe aplicado' } },
                {
                    t: 'add_number',
                    target: { section: 'Info', attribute: 'Força' },
                    value: { t: 'num', v: 3 }
                },
                { t: 'result', value: { t: 'num', v: 7 } }
            ])
        )
    );
    const createdSheet = await createSheetViaApi(page.request, uniqueSheetName('Estrutura Macro'));
    const sheet = await patchSheetViaApi(page.request, createdSheet, {
        attributes: {
            sections: [infoSectionWithNumber('Info', 'Força', 12, 0), macroSection('Golpes', macro.id, 1)]
        },
        layout: null
    });

    await page.goto(sheetPath(sheet.userId, sheet.name));
    await waitForHydration(page);
    await page.getByRole('button', { name: 'ESTRUTURA', exact: true }).click();

    const canvas = page.locator('.site-editor__estrutura-canvas');

    await expect(canvas).toBeVisible();

    const macroCard = canvas.locator('.site-macro-botao').filter({ hasText: 'Golpe de estrutura' });
    const executeButton = macroCard.getByRole('button', { name: 'EXECUTAR', exact: true });

    await expect(executeButton).toBeVisible();
    await expect(executeButton).toBeEnabled();
    await expect(canvas.locator('.site-macro-botao__motivo')).toHaveCount(0);
    await expect(canvas.getByText('SOMENTE O DONO PODE EXECUTAR.', { exact: true })).toHaveCount(0);

    await executeButton.click();

    const execution = page.locator('.site-macro-modal--execucao');

    await expect(execution).toBeVisible({ timeout: 10_000 });
    await expect(execution.locator('.site-macro-modal__topo .site-eyebrow')).toHaveText('EXECUÇÃO · DRY-RUN');
    await expect(execution.locator('.site-macro-execucao__status-titulo')).toHaveText('CONCLUÍDO', {
        timeout: 10_000
    });
    await expect(execution.locator('.site-macro-execucao__resultado-valor')).toHaveText('7');

    await execution.getByRole('button', { name: 'DESCARTAR' }).click();
    await expect(execution).toHaveCount(0);

    const detail = await getSheetDetail(page.request, sheet.id);

    expect(detail.attributes.sections[0]?.attributes[0]?.value).toBe('12');
});

test('execução em leitura ?ver=1 abre modal ao vivo na outra aba do dono', async ({ page }) => {
    test.setTimeout(120_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const macro = await createMacroViaApi(
        page.request,
        uniqueMacroName('Ao Vivo Leitura'),
        macroDocument(
            blockButton('Golpe ao vivo', [
                { t: 'say', value: { t: 'text', v: 'Golpe aplicado' } },
                {
                    t: 'add_number',
                    target: { section: 'Info', attribute: 'Força' },
                    value: { t: 'num', v: 3 }
                },
                { t: 'result', value: { t: 'roll', formula: '2d6+4' } }
            ])
        )
    );
    const createdSheet = await createSheetViaApi(page.request, uniqueSheetName('Leitura Ao Vivo'));
    const sheet = await patchSheetViaApi(page.request, createdSheet, {
        attributes: {
            sections: [infoSectionWithNumber('Info', 'Força', 12, 0), macroSection('Golpes', macro.id, 1)]
        },
        layout: null
    });
    const readingPath = `${sheetPath(sheet.userId, sheet.name)}?ver=1`;
    const secondPage = await page.context().newPage();

    try {
        await page.goto(readingPath);
        await waitForHydration(page);
        await expect(page.locator('.site-editor__leitura')).toBeVisible();

        await secondPage.goto(readingPath);
        await waitForHydration(secondPage);
        await expect(secondPage.locator('.site-editor__leitura')).toBeVisible();

        for (const currentPage of [page, secondPage]) {
            await expect(currentPage.locator('[data-realtime-status="connected"]')).toBeVisible({ timeout: 10_000 });
            await expect(currentPage.locator('[data-realtime-sheet="subscribed"]')).toBeVisible({ timeout: 10_000 });
        }

        const executeButton = page
            .locator('.site-editor__leitura .site-macro-botao')
            .filter({ hasText: 'Golpe ao vivo' })
            .getByRole('button', { name: 'EXECUTAR', exact: true });

        await expect(executeButton).toBeEnabled();
        await executeButton.click();

        const ownerExecution = page.locator('.site-macro-modal--execucao');

        await expect(ownerExecution).toBeVisible({ timeout: 10_000 });
        await expect(ownerExecution.locator('.site-macro-modal__topo .site-eyebrow')).toHaveText('EXECUÇÃO · DRY-RUN');
        await expect(ownerExecution.locator('.site-macro-execucao__status-titulo')).toHaveText('CONCLUÍDO', {
            timeout: 10_000
        });
        await expect(ownerExecution.getByRole('button', { name: 'SALVAR FICHA' })).toBeVisible();

        const liveExecution = secondPage.locator('.site-macro-modal--execucao');

        await expect(liveExecution).toBeVisible({ timeout: 10_000 });
        await expect(liveExecution.locator('.site-macro-modal__topo .site-eyebrow')).toHaveText('EXECUÇÃO · AO VIVO');
        await expect(liveExecution.locator('.site-macro-execucao__status-titulo')).toHaveText('CONCLUÍDO', {
            timeout: 10_000
        });
        await expect(liveExecution.getByRole('button', { name: 'EXECUTAR NOVAMENTE', exact: true })).toHaveCount(0);
        await expect(liveExecution.locator('.site-macro-execucao__mensagens')).toContainText('Golpe aplicado');

        const liveSayStep = liveExecution
            .locator('.site-macro-execucao__trace li')
            .filter({ hasText: 'Golpe aplicado' });

        await expect(liveSayStep).toHaveCount(1);
        await expect(liveSayStep).toContainText('MENSAGEM');
        await liveExecution.getByRole('button', { name: 'FECHAR', exact: true }).click();
        await expect(liveExecution).toHaveCount(0);

        await expect(page.getByText('EXECUÇÃO · AO VIVO', { exact: true })).toHaveCount(0);
        await expect(page.locator('.site-macro-modal--execucao')).toHaveCount(1);
        await expect(ownerExecution.locator('.site-macro-modal__topo .site-eyebrow')).toHaveText('EXECUÇÃO · DRY-RUN');

        await ownerExecution.getByRole('button', { name: 'DESCARTAR' }).click();
        await expect(ownerExecution).toHaveCount(0);

        const detail = await getSheetDetail(page.request, sheet.id);

        expect(detail.attributes.sections[0]?.attributes[0]?.value).toBe('12');

        const historyButton = secondPage
            .locator('.site-editor__leitura .site-sheetview__secao')
            .filter({ hasText: 'Golpes' })
            .getByRole('button', { name: 'HISTÓRICO', exact: true });

        await expect(historyButton).toBeVisible();
        await historyButton.click();

        const historyModal = secondPage.locator('.site-macro-historico');

        await expect(historyModal).toBeVisible();
        await expect(historyModal.locator('.site-macro-historico__contador')).toHaveText('1 execução');

        const historyEntries = historyModal.locator('.site-macro-historico__entrada');

        await expect(historyEntries).toHaveCount(1);
        await expect(historyEntries.locator('.site-macro-historico__botao')).toHaveText('Golpe ao vivo');
        await expect(historyEntries.locator('.site-macro-historico__fala')).toContainText('Golpe aplicado');
        await expect(historyEntries.locator('.site-macro-historico__fala-selo')).toHaveText('FALA');
        await expect(historyEntries.locator('.site-macro-historico__quebra')).toContainText('2d6');

        const historyResultText =
            (await historyEntries.locator('.site-macro-historico__resultado').textContent()) ?? '';
        const historyResult = Number(historyResultText.trim());

        expect(Number.isInteger(historyResult)).toBe(true);
        expect(historyResult).toBeGreaterThanOrEqual(6);
        expect(historyResult).toBeLessThanOrEqual(16);

        await historyModal.getByRole('button', { name: 'FECHAR', exact: true }).click();
        await expect(historyModal).toHaveCount(0);

        await secondPage.reload();
        await waitForHydration(secondPage);
        await expect(secondPage.locator('.site-editor__leitura')).toBeVisible();
        await expect(historyButton).toBeVisible();
        await historyButton.click();
        await expect(historyModal).toBeVisible();
        await expect(historyModal.locator('.site-macro-historico__contador')).toHaveText('1 execução');
        await expect(historyModal.locator('.site-macro-historico__entrada')).toHaveCount(1);
        await expect(historyModal.locator('.site-macro-historico__falas')).toContainText('Golpe aplicado');

        await historyModal.getByRole('button', { name: 'LIMPAR', exact: true }).click();
        await expect(historyModal.locator('.site-macro-historico__contador')).toHaveText('0 execuções');
        await expect(historyModal.locator('.site-macro-historico__entrada')).toHaveCount(0);
        await expect(historyModal.getByText('Nenhuma execução registrada neste aparelho ainda.')).toBeVisible();
        await historyModal.getByRole('button', { name: 'FECHAR', exact: true }).click();
        await expect(historyModal).toHaveCount(0);
    } finally {
        await secondPage.close();
    }
});

test('modal ao vivo congela durante nova execução e só troca no fim', async ({ page }) => {
    test.setTimeout(120_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const macro = await createMacroViaApi(
        page.request,
        uniqueMacroName('Congelar Ao Vivo'),
        macroDocument(
            blockButton('Primeira', [
                { t: 'say', value: { t: 'text', v: 'Primeira mensagem' } },
                { t: 'result', value: { t: 'num', v: 11 } }
            ]),
            blockButton('Segunda', [
                { t: 'say', value: { t: 'text', v: 'Segunda mensagem' } },
                { t: 'result', value: { t: 'num', v: 22 } }
            ])
        )
    );
    const createdSheet = await createSheetViaApi(page.request, uniqueSheetName('Congelar Ao Vivo'));
    const sheet = await patchSheetViaApi(page.request, createdSheet, {
        attributes: {
            sections: [infoSectionWithNumber('Info', 'Força', 12, 0), macroSection('Golpes', macro.id, 1)]
        },
        layout: null
    });
    const readingPath = `${sheetPath(sheet.userId, sheet.name)}?ver=1`;
    const secondPage = await page.context().newPage();
    const workerRoute = '**/macro-executor.worker*.js';
    let workerRouteHandler: Promise<void> | null = null;
    let workerRequested = false;

    try {
        await page.goto(readingPath);
        await waitForHydration(page);
        await expect(page.locator('.site-editor__leitura')).toBeVisible();

        await secondPage.goto(readingPath);
        await waitForHydration(secondPage);
        await expect(secondPage.locator('.site-editor__leitura')).toBeVisible();

        for (const currentPage of [page, secondPage]) {
            await expect(currentPage.locator('[data-realtime-status="connected"]')).toBeVisible({ timeout: 10_000 });
            await expect(currentPage.locator('[data-realtime-sheet="subscribed"]')).toBeVisible({ timeout: 10_000 });
        }

        const firstButton = page
            .locator('.site-editor__leitura .site-macro-botao')
            .filter({ hasText: 'Primeira' })
            .getByRole('button', { name: 'EXECUTAR', exact: true });

        await firstButton.click();

        const ownerModal = page.locator('.site-macro-modal--execucao');

        await expect(ownerModal).toBeVisible({ timeout: 10_000 });
        await expect(ownerModal.locator('.site-macro-execucao__status-titulo')).toHaveText('CONCLUÍDO', {
            timeout: 10_000
        });
        await ownerModal.getByRole('button', { name: 'FECHAR', exact: true }).click();
        await expect(ownerModal).toHaveCount(0);

        const liveModal = secondPage.locator('.site-macro-modal--execucao');

        await expect(liveModal).toBeVisible({ timeout: 10_000 });
        await expect(liveModal.locator('.site-macro-modal__topo .site-eyebrow')).toHaveText('EXECUÇÃO · AO VIVO');
        await expect(liveModal.locator('.site-macro-execucao__status-titulo')).toHaveText('CONCLUÍDO', {
            timeout: 10_000
        });
        await expect(liveModal.locator('.site-macro-execucao__mensagens')).toContainText('Primeira mensagem');
        await expect(liveModal).not.toContainText('Segunda mensagem');

        const heightBefore = (await liveModal.boundingBox())?.height ?? 0;

        expect(heightBefore).toBeGreaterThan(0);

        await page.route(workerRoute, route => {
            workerRequested = true;
            workerRouteHandler = (async () => {
                await new Promise(resolve => setTimeout(resolve, 2000));

                try {
                    await route.continue();
                } catch {
                    // A execução pode ser encerrada antes de o script do worker carregar.
                }
            })();

            return workerRouteHandler;
        });

        const secondButton = page
            .locator('.site-editor__leitura .site-macro-botao')
            .filter({ hasText: 'Segunda' })
            .getByRole('button', { name: 'EXECUTAR', exact: true });

        await secondButton.click();
        await expect.poll(() => workerRequested, { timeout: 5_000 }).toBe(true);

        await expect
            .poll(
                async () => {
                    const box = await liveModal.boundingBox();
                    const text = await liveModal.innerText();
                    const resultText =
                        (await liveModal.locator('.site-macro-execucao__resultado-valor').textContent()) ?? '';

                    return (
                        (await liveModal.isVisible()) &&
                        Boolean(box) &&
                        Math.abs((box?.height ?? 0) - heightBefore) <= 2 &&
                        resultText.trim() === '11' &&
                        text.includes('Primeira mensagem') &&
                        !text.includes('Segunda mensagem')
                    );
                },
                { timeout: 1_000, intervals: [100, 150, 250] }
            )
            .toBe(true);

        await expect(liveModal.locator('.site-macro-execucao__mensagens')).toContainText('Segunda mensagem', {
            timeout: 10_000
        });
        await expect(liveModal.locator('.site-macro-execucao__resultado-valor')).toHaveText('22');
        await expect(liveModal.locator('.site-macro-execucao__status-titulo')).toHaveText('CONCLUÍDO', {
            timeout: 10_000
        });
        await expect(liveModal).toHaveCount(1);
        await expect(liveModal).not.toContainText('Primeira mensagem');

        await liveModal.getByRole('button', { name: 'FECHAR', exact: true }).click();
        await expect(liveModal).toHaveCount(0);

        const ownerModalAfter = page.locator('.site-macro-modal--execucao');

        await expect(ownerModalAfter).toBeVisible({ timeout: 10_000 });
        await ownerModalAfter.getByRole('button', { name: 'FECHAR', exact: true }).click();
        await expect(ownerModalAfter).toHaveCount(0);
    } finally {
        await workerRouteHandler?.catch(() => undefined);
        await page.unroute(workerRoute);
        await secondPage.close();
    }
});

test('no mobile a execução com alterações usa duas linhas fixas no rodapé ao executar novamente', async ({ page }) => {
    test.setTimeout(90_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const macro = await createMacroViaApi(
        page.request,
        uniqueMacroName('Mobile Rodape'),
        macroDocument(
            blockButton('Golpe de ficha', [
                { t: 'say', value: { t: 'text', v: 'Golpe aplicado' } },
                {
                    t: 'add_number',
                    target: { section: 'Info', attribute: 'Força' },
                    value: { t: 'num', v: 3 }
                },
                { t: 'result', value: { t: 'num', v: 7 } }
            ])
        )
    );
    const createdSheet = await createSheetViaApi(page.request, uniqueSheetName('Mobile Rodape'));
    const sheet = await patchSheetViaApi(page.request, createdSheet, {
        attributes: {
            sections: [infoSectionWithNumber('Info', 'Força', 12, 0), macroSection('Golpes', macro.id, 1)]
        },
        layout: null
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${sheetPath(sheet.userId, sheet.name)}?ver=1`);
    await waitForHydration(page);
    await expect(page.locator('.site-editor__leitura')).toBeVisible();

    await page
        .locator('.site-editor__leitura .site-macro-botao')
        .filter({ hasText: 'Golpe de ficha' })
        .getByRole('button', { name: 'EXECUTAR', exact: true })
        .click();

    const execution = page.locator('.site-macro-modal--execucao');

    await expect(execution).toBeVisible({ timeout: 10_000 });
    await expect(execution.locator('.site-macro-execucao__status-titulo')).toHaveText('CONCLUÍDO', {
        timeout: 10_000
    });
    await page.waitForTimeout(650);

    const acoes = execution.locator('.site-macro-modal__acoes');
    const initialLayout = await acoes.evaluate(element => {
        const buttons = [...element.querySelectorAll<HTMLElement>('.kami-btn')].map(button => {
            const box = button.getBoundingClientRect();

            return {
                text: (button.textContent ?? '').replace(/\s+/g, ' ').trim(),
                height: Math.round(box.height),
                top: Math.round(box.top),
                left: Math.round(box.left),
                right: Math.round(box.right),
                overflow: button.scrollWidth - button.clientWidth
            };
        });

        return {
            actionsHeight: Math.round(element.getBoundingClientRect().height),
            buttons
        };
    });

    expect(initialLayout.actionsHeight).toBe(92);
    expect(initialLayout.buttons.map(button => button.text)).toEqual([
        'EXECUTAR NOVAMENTE',
        'DESCARTAR',
        'SALVAR FICHA'
    ]);
    expect(initialLayout.buttons.every(button => button.height === 44 && button.overflow === 0)).toBe(true);
    expect(initialLayout.buttons[0]?.top).toBeLessThan(initialLayout.buttons[1]?.top ?? 0);
    expect(initialLayout.buttons[1]?.top).toBe(initialLayout.buttons[2]?.top);
    expect(initialLayout.buttons[0]?.left).toBe(initialLayout.buttons[1]?.left);
    expect(initialLayout.buttons[0]?.right).toBe(initialLayout.buttons[2]?.right);
    expect(initialLayout.buttons[1]?.right).toBeLessThan(initialLayout.buttons[2]?.left ?? 0);
    expect(await macroHistoryCount(page, macro.id)).toBe(1);

    await startExecutionFooterSampling(page);
    await execution.getByRole('button', { name: 'EXECUTAR NOVAMENTE', exact: true }).click();
    await expect.poll(() => macroHistoryCount(page, macro.id), { timeout: 10_000 }).toBe(2);
    await expect(execution.getByRole('button', { name: 'EXECUTAR NOVAMENTE', exact: true })).toBeVisible();
    await page.waitForTimeout(100);

    const samples = await stopExecutionFooterSampling(page);

    expect(samples.some(sample => sample.buttons.some(button => button.text === 'CANCELAR EXECUÇÃO'))).toBe(true);
    expect(samples.every(sample => sample.actionsHeight === initialLayout.actionsHeight)).toBe(true);
    expect(samples.every(sample => sample.buttons.every(button => button.opacity >= 0.99))).toBe(true);

    await page.setViewportSize({ width: 320, height: 800 });
    await page.waitForTimeout(150);

    const narrowLayout = await acoes.evaluate(element => {
        const buttons = [...element.querySelectorAll<HTMLElement>('.kami-btn')];

        return {
            actionsHeight: Math.round(element.getBoundingClientRect().height),
            overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            buttons: buttons.map(button => ({
                height: Math.round(button.getBoundingClientRect().height),
                overflow: button.scrollWidth - button.clientWidth
            }))
        };
    });

    expect(narrowLayout.actionsHeight).toBe(92);
    expect(narrowLayout.overflowX).toBe(0);
    expect(narrowLayout.buttons.every(button => button.height === 44 && button.overflow === 0)).toBe(true);

    await execution.getByRole('button', { name: 'DESCARTAR', exact: true }).click();
    await expect(execution).toHaveCount(0);
});

test('macro privado fica protegido na ficha pública, avisa na publicação e é omitido no clone', async ({ page }) => {
    test.setTimeout(120_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const macro = await createMacroViaApi(
        page.request,
        uniqueMacroName('Protegido'),
        macroDocument(formulaButton('Segredo', '1d20'))
    );
    const createdSheet = await createSheetViaApi(page.request, uniqueSheetName('Protegida Macro'));
    let sheet = await patchSheetViaApi(page.request, createdSheet, {
        attributes: {
            sections: [infoSectionWithNumber('Info', 'Força', 12, 0), macroSection('Golpes', macro.id, 1)]
        },
        layout: null
    });

    sheet = await publishSheetViaApi(page.request, sheet, { isPublic: true });

    const publicResponse = await page.request.get(`/api/ficha/${sheet.userId}/${encodeURIComponent(sheet.name)}`);

    expect(publicResponse.status()).toBe(200);

    const publicDetail = (await publicResponse.json()) as SheetDetail;
    const binding = publicDetail.macros?.find(item => item.macroId === macro.id);

    expect(binding).toEqual({ macroId: macro.id, missing: false, protected: true });
    expect(JSON.stringify(publicDetail)).not.toContain('Segredo');

    await page.goto(sheetPath(sheet.userId, sheet.name));
    await waitForHydration(page);
    await page.getByRole('button', { name: 'CONFIGURAÇÕES', exact: true }).click();

    const config = page.locator('.site-editor__config');

    await expect(config).toContainText('MACROS PROTEGIDOS');
    await expect(config).toContainText('não será exibido nem clonado na ficha pública');
    await config.getByRole('button', { name: 'FECHAR', exact: true }).click();

    const anonymous = await openAnonymousContext(page);

    try {
        await anonymous.route('**/api/auth/session', route => {
            return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    user: { id: 999, username: 'outro_e2e', email: 'outro-e2e@example.com', isPremium: false }
                })
            });
        });
        await anonymous.route('**/api/fichas/limite', route => {
            return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ used: 3, limit: 30, remaining: 27, isPremium: false, canCreate: true })
            });
        });
        await anonymous.route('**/api/macros/limite', route => {
            return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ used: 5, limit: 100, remaining: 95, isPremium: false, canCreate: true })
            });
        });

        const visitorPage = await anonymous.newPage();

        await visitorPage.goto(`/${sheet.userId}/ficha/${encodeURIComponent(sheet.name)}`);
        await waitForHydration(visitorPage);

        const macroSectionView = visitorPage.locator('.site-macro-secao');

        await expect(macroSectionView).toContainText(
            'Este macro é privado ou tem senha e não está disponível nesta ficha pública.'
        );
        await expect(macroSectionView.locator('.site-macro-botao')).toHaveCount(0);
        await expect(macroSectionView.getByRole('button', { name: 'CÓDIGO', exact: true })).toHaveCount(0);
        await expect(macroSectionView.getByRole('button', { name: 'EXECUTAR', exact: true })).toHaveCount(0);

        await visitorPage
            .locator('.site-ficha-publica__topo')
            .getByRole('button', { name: 'CLONAR FICHA', exact: true })
            .click();

        const cloneModal = visitorPage.locator('.site-macro-modal--clone');

        await expect(cloneModal).toBeVisible();
        await expect(cloneModal).toContainText('NENHUM MACRO SERÁ CLONADO');
        await expect(cloneModal).toContainText(
            '1 macro protegido (privado ou com senha) não será copiado e ficará indisponível na cópia.'
        );
        await expect(cloneModal).toContainText('FICHAS 3/30 → 4/30 · MACROS 5/100 → 5/100');
        await visitorPage.close();
    } finally {
        await anonymous.close();
    }

    const cloneName = uniqueSheetName('Clone Omitido');
    const clonedResponse = await page.request.post(
        `/api/ficha/${sheet.userId}/${encodeURIComponent(sheet.name)}/clonar`,
        {
            data: { name: cloneName, confirmMacroClones: true },
            headers: { origin }
        }
    );

    expect(clonedResponse.status()).toBe(201);

    const cloneResult = (await clonedResponse.json()) as MacroSheetCloneResponse;

    expect(cloneResult.clonedMacros).toEqual([]);
    expect(cloneResult.omittedMacros).toBe(1);
});
