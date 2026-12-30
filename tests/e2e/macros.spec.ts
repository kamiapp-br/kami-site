import { expect, test, type Page } from '@playwright/test';
import type { MacroButton, MacroDetail, MacroErrorResponse, MacroUseResponse } from '../../shared/types/macro';
import {
    baseUrl,
    blockButton,
    createMacroViaApi,
    createSheetViaApi,
    findMacroByName,
    formulaButton,
    getMacroDetail,
    loginEmail,
    loginPassword,
    macroDocument,
    macroHistoryCount,
    macroSection,
    openAnonymousContext,
    origin,
    patchSheetViaApi,
    shareMacroViaApi,
    startExecutionFooterSampling,
    stopExecutionFooterSampling,
    uniqueMacroName,
    waitForHydration
} from './macros.helpers';

test.use({ storageState: 'tests/e2e/.auth/sheets.json' });

interface MacroFilterCounts {
    todas: number;
    publicas: number;
    privadas: number;
}

async function readMacroFilterCounts(page: Page): Promise<MacroFilterCounts> {
    const labels = await page.getByRole('group', { name: 'Filtrar macros' }).getByRole('button').allTextContents();

    const read = (prefix: string): number => {
        const match = labels
            .map(label => label.trim())
            .find(label => label.startsWith(`${prefix} (`))
            ?.match(/\((\d+)\)$/);

        expect(match, `contador do filtro ${prefix}`).toBeTruthy();

        return Number(match?.[1]);
    };

    return {
        todas: read('TODOS'),
        publicas: read('PÚBLICOS'),
        privadas: read('PRIVADOS')
    };
}

test('a lista /macros cria, duplica e exclui macro pela UI e protege a rota', async ({ page }) => {
    test.setTimeout(90_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const listResponse = await page.goto('/macros');

    expect(listResponse?.status()).toBe(200);
    expect(listResponse?.headers()['x-robots-tag']).toContain('noindex');
    expect(listResponse?.headers()['cache-control']).toContain('private, no-store');
    await waitForHydration(page);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('MACROS.');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');

    const robots = await page.request.get('/robots.txt');

    expect(robots.status()).toBe(200);
    expect(await robots.text()).toContain('Disallow: /macros');

    const invalidName = `Macro # ${Date.now().toString(36)}`;

    await page.locator('#nova-macro').fill(invalidName);
    await page.getByRole('button', { name: 'CRIAR MACRO' }).click();
    await expect(page.getByRole('alert')).toHaveText('O nome não pode conter /, \\, ? nem #.');

    const name = uniqueMacroName('Lista E2E');

    await page.locator('#nova-macro').fill(name);
    await page.getByRole('button', { name: 'CRIAR MACRO' }).click();
    await page.waitForURL(/\/macro\/\d+\/[^/]+$/);
    await waitForHydration(page);
    await expect(page.locator('.site-macro-pagina__titulo')).toContainText(name);

    const panelNav = page.locator('.site-painel-nav');
    await expect(panelNav).toBeVisible();
    for (const label of ['VISÃO GERAL', 'FICHAS', 'AO VIVO', 'MACROS', 'CONFIGURAÇÕES']) {
        await expect(panelNav.getByRole('link', { name: label, exact: true })).toBeVisible();
    }
    await expect(panelNav.getByRole('link', { name: 'MACROS', exact: true })).toHaveClass(
        /site-painel-nav__link--ativo/
    );
    await expect(page.locator('.site-topbar').getByRole('link', { name: 'SAIR', exact: true })).toHaveClass(
        /kami-btn--danger/
    );
    await expect(page.locator('.site-topbar__nav')).toHaveCount(0);
    await expect(page.locator('.site-macro-pagina--painel')).toBeVisible();

    const selosHeights = await page
        .locator('.site-macro-editor-dono__selos')
        .evaluate(element =>
            [...element.children]
                .filter(child => child.getClientRects().length > 0)
                .map(child => Math.round(child.getBoundingClientRect().height))
        );

    expect(selosHeights).toHaveLength(3);
    expect(new Set(selosHeights)).toEqual(new Set([36]));

    const created = await findMacroByName(page.request, name);

    await page.goto('/macros');
    await waitForHydration(page);

    const card = page.locator('.site-fichas__card').filter({ hasText: name });

    await expect(card).toBeVisible();
    await expect(card.getByText('PRIVADO', { exact: true })).toBeVisible();

    const filterGroup = page.getByRole('group', { name: 'Filtrar macros' });
    const filterGeometry = await page.evaluate(() => {
        const input = document.querySelector('.site-fichas__busca .kami-input')?.getBoundingClientRect();
        const button = document.querySelector('.site-fichas__filtros-botoes .kami-btn')?.getBoundingClientRect();

        return input && button
            ? {
                  inputHeight: Math.round(input.height),
                  buttonHeight: Math.round(button.height),
                  topOffset: Math.abs(Math.round(input.top - button.top))
              }
            : null;
    });

    expect(filterGeometry).toEqual({ inputHeight: 36, buttonHeight: 36, topOffset: 0 });

    const beforeDuplicate = await readMacroFilterCounts(page);

    expect(beforeDuplicate.todas).toBeGreaterThan(0);

    const duplicated = page.waitForResponse(response => {
        return (
            response.request().method() === 'POST' &&
            response.url().includes(`/api/macros/${created.id}/duplicar`) &&
            response.status() === 201
        );
    });

    await card.getByRole('button', { name: 'DUPLICAR' }).click();
    const copy = (await (await duplicated).json()) as MacroDetail;

    await expect(page.locator('.kami-toast').filter({ hasText: 'CÓPIA CRIADA.' })).toBeVisible();
    await expect(page.locator('.site-fichas__card').filter({ hasText: copy.name })).toBeVisible();
    await expect(
        filterGroup.getByRole('button', { name: `TODOS (${beforeDuplicate.todas + 1})`, exact: true })
    ).toBeVisible();
    await expect(
        filterGroup.getByRole('button', { name: `PRIVADOS (${beforeDuplicate.privadas + 1})`, exact: true })
    ).toBeVisible();
    await expect(
        filterGroup.getByRole('button', { name: `PÚBLICOS (${beforeDuplicate.publicas})`, exact: true })
    ).toBeVisible();

    const copyCard = page.locator('.site-fichas__card').filter({ hasText: copy.name });

    await copyCard.getByRole('button', { name: 'EXCLUIR' }).click();

    const deleteModal = page.locator('.site-macro-modal');

    await expect(deleteModal).toBeVisible();
    await expect(deleteModal.getByRole('heading', { level: 2 })).toHaveText(`EXCLUIR “${copy.name.toUpperCase()}”?`);
    await expect(deleteModal).toContainText('Essa ação não pode ser desfeita.');

    const deleteHeights = await deleteModal
        .locator('.site-macro-modal__acoes .kami-btn')
        .evaluateAll(elements => elements.map(element => Math.round(element.getBoundingClientRect().height)));

    expect(deleteHeights).toEqual([44, 44]);

    const deleted = page.waitForResponse(response => {
        return (
            response.request().method() === 'DELETE' &&
            response.url().endsWith(`/api/macros/${copy.id}`) &&
            response.status() === 204
        );
    });

    await deleteModal.getByRole('button', { name: 'CONFIRMAR EXCLUSÃO' }).click();
    await deleted;
    await expect(page.locator('.kami-toast').filter({ hasText: 'MACRO EXCLUÍDO.' })).toBeVisible();
    await expect(copyCard).toHaveCount(0);
    await expect(
        filterGroup.getByRole('button', { name: `TODOS (${beforeDuplicate.todas})`, exact: true })
    ).toBeVisible();
    await expect(
        filterGroup.getByRole('button', { name: `PRIVADOS (${beforeDuplicate.privadas})`, exact: true })
    ).toBeVisible();
    await expect(
        filterGroup.getByRole('button', { name: `PÚBLICOS (${beforeDuplicate.publicas})`, exact: true })
    ).toBeVisible();
});

test('excluir macro referenciada mostra o modal de referências e exige confirmação', async ({ page }) => {
    test.setTimeout(90_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const macro = await createMacroViaApi(
        page.request,
        uniqueMacroName('Referenciada'),
        macroDocument(formulaButton('Golpe', '1d20'))
    );
    const sheetName = `Ficha ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    const createdSheet = await createSheetViaApi(page.request, sheetName);
    const sheet = await patchSheetViaApi(page.request, createdSheet, {
        attributes: { sections: [macroSection('Golpes', macro.id, 0)] },
        layout: null
    });
    const expectedReferences = [{ sheetId: sheet.id, sheetName: sheet.name, sectionName: 'Golpes' }];

    // Contrato do servidor: DELETE sem confirmReferences responde 409 com as referências.
    const conflict = await page.request.delete(`/api/macros/${macro.id}`, {
        data: { version: macro.version },
        headers: { origin }
    });

    expect(conflict.status()).toBe(409);

    const conflictBody = (await conflict.json()) as MacroErrorResponse;

    expect(conflictBody.code).toBe('macro_in_use');
    expect(conflictBody.references).toEqual(expectedReferences);

    await page.goto('/macros');
    await waitForHydration(page);

    const card = page.locator('.site-fichas__card').filter({ hasText: macro.name });

    await expect(card).toBeVisible();

    const deleteRequests: string[] = [];

    page.on('request', request => {
        if (request.method() === 'DELETE' && new URL(request.url()).pathname === `/api/macros/${macro.id}`) {
            deleteRequests.push(request.url());
        }
    });

    const usagePath = `/api/macros/${macro.id}/uso`;
    const usageMatcher = (url: URL): boolean => url.pathname === usagePath;
    let releaseUsage!: () => void;
    const usageGate = new Promise<void>(resolve => {
        releaseUsage = resolve;
    });

    await page.route(usageMatcher, async route => {
        await usageGate;
        await route.fallback();
    });

    const usage = page.waitForResponse(response => {
        return (
            response.request().method() === 'GET' &&
            new URL(response.url()).pathname === usagePath &&
            response.status() === 200
        );
    });

    await card.getByRole('button', { name: 'EXCLUIR' }).click();

    const modal = page.locator('.site-macro-modal');

    await expect(modal).toBeVisible();
    await expect(modal).toContainText('Consultando uso do macro...');
    await expect(modal.getByRole('button', { name: 'CONSULTANDO...', exact: true })).toBeDisabled();

    releaseUsage();
    const usageBody = (await (await usage).json()) as MacroUseResponse;

    await page.unroute(usageMatcher);
    expect(usageBody.references).toEqual(expectedReferences);

    await expect(modal).toContainText('ESTE MACRO É USADO POR FICHAS');
    await expect(modal).toContainText(`Ficha ${sheet.name} · seção Golpes`);

    const confirmButton = modal.getByRole('button', { name: 'CONFIRMAR EXCLUSÃO' });

    await expect(confirmButton).toBeDisabled();
    expect(deleteRequests).toHaveLength(0);

    await modal.getByLabel(/Entendo que as seções acima ficarão sem este macro/).check();
    await expect(confirmButton).toBeEnabled();

    const deleted = page.waitForResponse(response => {
        return (
            response.request().method() === 'DELETE' &&
            response.url().endsWith(`/api/macros/${macro.id}`) &&
            response.status() === 204
        );
    });

    await confirmButton.click();
    const deletedResponse = await deleted;

    expect(deletedResponse.request().postDataJSON()).toEqual({
        version: macro.version,
        confirmReferences: true
    });
    await expect(page.locator('.kami-toast').filter({ hasText: 'MACRO EXCLUÍDO.' })).toBeVisible();
    await expect(card).toHaveCount(0);
    expect(deleteRequests).toHaveLength(1);

    const updatedSheet = await page.request.get(`/api/fichas/${sheet.id}`);

    expect(updatedSheet.status()).toBe(200);

    const body = (await updatedSheet.json()) as {
        macros?: Array<{ macroId: number; missing: boolean }>;
    };

    expect(body.macros?.find(binding => binding.macroId === macro.id)?.missing).toBe(true);
});

test('o editor cria botão em fórmula, edita via código JSON e publica com senha', async ({ page }) => {
    test.setTimeout(90_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const macro = await createMacroViaApi(page.request, uniqueMacroName('Editor'));

    await page.goto(`/macro/${macro.userId}/${encodeURIComponent(macro.name)}`);
    await waitForHydration(page);

    await expect(page.locator('.site-macro-pagina__titulo')).toContainText(macro.name);
    await expect(page.locator('.site-macro-compartilhamento')).toBeVisible();

    await page.getByRole('button', { name: 'ADICIONAR BOTÃO' }).click();

    const editor = page.locator('.site-macro-modal');

    await expect(editor).toBeVisible();
    await expect(editor.getByRole('heading', { level: 2 })).toHaveText('NOVO BOTÃO');
    await expect(editor.getByRole('tab', { name: 'FÓRMULA', exact: true })).toBeVisible();
    await expect(editor.getByRole('tab', { name: 'VISUAL', exact: true })).toBeVisible();

    const editorActionHeights = await editor
        .locator('.site-macro-modal__acoes .kami-btn')
        .evaluateAll(elements => elements.map(element => Math.round(element.getBoundingClientRect().height)));

    expect(editorActionHeights).toEqual([44, 44]);
    await editor.locator('#macro-botao-nome').fill('Golpe');
    await editor.locator('#macro-botao-formula').fill('2d6+4');

    const firstPatch = page.waitForResponse(response => {
        return (
            response.request().method() === 'PATCH' &&
            response.url().endsWith(`/api/macros/${macro.id}`) &&
            response.status() === 200
        );
    });

    await editor.getByRole('button', { name: 'SALVAR BOTÃO' }).click();
    await firstPatch;
    await expect(page.locator('.kami-toast').filter({ hasText: 'BOTÃO SALVO.' }).last()).toBeVisible();
    await expect(editor).toHaveCount(0);

    const row = page.locator('.site-macro-editor-dono__linha').filter({ hasText: 'Golpe' });

    await expect(row).toBeVisible();
    await expect(row.getByText('FÓRMULA', { exact: true })).toBeVisible();
    await expect(row.locator('.site-macro-botao__preview')).toHaveText('2d6+4');

    const saved = await getMacroDetail(page.request, macro.id);
    const savedButton = saved.document.buttons[0];

    expect(saved.document.buttons).toHaveLength(1);
    expect(savedButton?.name).toBe('Golpe');
    expect(savedButton?.formula).toBe('2d6+4');
    expect(savedButton?.blocks).toEqual([{ t: 'result', value: { t: 'roll', formula: '2d6+4' } }]);

    await row.getByRole('button', { name: 'EDITAR' }).click();

    const editDialog = page.locator('.site-macro-modal');

    await expect(editDialog.getByRole('heading', { level: 2 })).toHaveText('EDITAR BOTÃO');
    await editDialog.getByRole('tab', { name: 'CÓDIGO JSON', exact: true }).click();
    await editDialog.locator('#macro-botao-codigo').fill('{ inválido');
    await editDialog.getByRole('button', { name: 'INTERPRETAR / APLICAR CÓDIGO' }).click();
    await expect(editDialog.getByRole('alert')).toHaveText('JSON inválido: confira vírgulas, aspas e chaves.');

    const validJson = JSON.stringify(
        {
            id: savedButton?.id,
            name: 'Golpe JSON',
            blocks: [{ t: 'result', value: { t: 'num', v: 7 } }]
        },
        null,
        2
    );

    await editDialog.locator('#macro-botao-codigo').fill(validJson);
    await editDialog.getByRole('button', { name: 'INTERPRETAR / APLICAR CÓDIGO' }).click();
    await expect(editDialog.getByRole('alert')).toHaveCount(0);

    await editDialog.getByRole('tab', { name: 'VISUAL', exact: true }).click();
    await expect(editDialog.getByRole('tab', { name: 'VISUAL', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(editDialog.locator('.site-macro-instrucao__titulo')).toHaveText('Resultado do botão');
    await expect(editDialog.locator('.site-macro-receita__resumo')).toContainText('O BOTÃO VAI FAZER');

    const secondPatch = page.waitForResponse(response => {
        return (
            response.request().method() === 'PATCH' &&
            response.url().endsWith(`/api/macros/${macro.id}`) &&
            response.status() === 200
        );
    });

    await editDialog.getByRole('button', { name: 'SALVAR BOTÃO' }).click();
    await secondPatch;
    await expect(page.locator('.kami-toast').filter({ hasText: 'BOTÃO SALVO.' }).last()).toBeVisible();
    await expect(editDialog).toHaveCount(0);
    await expect(page.locator('.site-macro-editor-dono__linha').filter({ hasText: 'Golpe JSON' })).toContainText(
        'BLOCOS'
    );

    const afterJson = await getMacroDetail(page.request, macro.id);
    const jsonButton = afterJson.document.buttons[0];

    expect(jsonButton?.name).toBe('Golpe JSON');
    expect('formula' in (jsonButton ?? {})).toBe(false);
    expect(jsonButton?.blocks).toEqual([{ t: 'result', value: { t: 'num', v: 7 } }]);

    const sharing = page.locator('.site-macro-compartilhamento');

    await sharing.getByRole('checkbox', { name: 'PÚBLICO (acesso por link)' }).check();
    await sharing.locator('#macro-senha-publicacao').fill('senha-macro');

    const shared = page.waitForResponse(response => {
        return (
            response.request().method() === 'PATCH' &&
            response.url().endsWith(`/api/macros/${macro.id}/publicacao`) &&
            response.status() === 200
        );
    });

    await sharing.getByRole('button', { name: 'SALVAR', exact: true }).click();
    await shared;
    await expect(page.locator('.kami-toast').filter({ hasText: 'COMPARTILHAMENTO ATUALIZADO.' })).toBeVisible();
    await expect(page.locator('.site-macro-editor-dono__status-chip')).toHaveText('PÚBLICO');

    const published = await getMacroDetail(page.request, macro.id);

    expect(published.isPublic).toBe(true);
    expect(published.hasPassword).toBe(true);
});

test('o editor visual em blocos monta mensagem e rolagem, e a execução standalone destaca MENSAGENS', async ({
    page
}) => {
    test.setTimeout(90_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const macro = await createMacroViaApi(page.request, uniqueMacroName('Mensagens'));

    await page.goto(`/macro/${macro.userId}/${encodeURIComponent(macro.name)}`);
    await waitForHydration(page);

    await page.getByRole('button', { name: 'ADICIONAR BOTÃO' }).click();

    const editor = page.locator('.site-macro-modal');

    await expect(editor).toBeVisible();
    await editor.locator('#macro-botao-nome').fill('Grito de guerra');

    const visualTab = editor.getByRole('tab', { name: 'VISUAL', exact: true });

    await visualTab.click();
    await expect(visualTab).toHaveAttribute('aria-selected', 'true');

    const titles = editor.locator('.site-macro-instrucao__titulo');

    await expect(titles).toHaveCount(1);
    await expect(titles.first()).toHaveText('Resultado do botão');
    await expect(editor.locator('.site-macro-instrucao__numero').first()).toHaveText('1');

    const formulaInput = editor.getByLabel('Fórmula do resultado: fórmula de dados para rolar');

    await expect(formulaInput).toHaveValue('1d20');
    await formulaInput.fill('2d6+4');

    const picker = editor.getByRole('button', { name: /ESCOLHER O QUE ACONTECE/ });

    await expect(picker).toHaveAttribute('aria-expanded', 'false');
    await picker.click();
    await expect(picker).toHaveAttribute('aria-expanded', 'true');

    for (const group of ['Preparar', 'Acontece', 'Decisão', 'Repetição']) {
        await expect(editor.getByRole('heading', { name: group, exact: true })).toBeVisible();
    }

    const attributeAction = editor.getByRole('button', { name: /Definir número/ });

    await expect(attributeAction).toBeDisabled();
    await expect(attributeAction).toContainText('REQUER FICHA');

    await editor.getByRole('button', { name: 'Mostrar mensagem', exact: true }).click();
    await editor.getByLabel('Mensagem: texto').fill('Golpe aplicado');

    await expect(titles).toHaveCount(2);
    await expect(titles.nth(0)).toHaveText('Mostrar “Golpe aplicado”');
    await expect(titles.nth(1)).toHaveText('Resultado do botão');
    await expect(editor.locator('.site-macro-instrucao__numero').nth(0)).toHaveText('1');
    await expect(editor.locator('.site-macro-instrucao__numero').nth(1)).toHaveText('2');
    await expect(editor.locator('.site-macro-receita__resumo')).toContainText('O BOTÃO VAI FAZER');
    await expect(editor.locator('.site-macro-receita__resumo .site-macro-receita__resumo-texto')).toHaveText(
        'Mostrar “Golpe aplicado”. Definir resultado como rolar 2d6+4.'
    );

    await picker.click();
    await expect(picker).toHaveAttribute('aria-expanded', 'false');

    const firstPatch = page.waitForResponse(response => {
        return (
            response.request().method() === 'PATCH' &&
            response.url().endsWith(`/api/macros/${macro.id}`) &&
            response.status() === 200
        );
    });

    await editor.getByRole('button', { name: 'SALVAR BOTÃO' }).click();
    await firstPatch;
    await expect(page.locator('.kami-toast').filter({ hasText: 'BOTÃO SALVO.' }).last()).toBeVisible();
    await expect(editor).toHaveCount(0);

    const row = page.locator('.site-macro-editor-dono__linha').filter({ hasText: 'Grito de guerra' });

    await expect(row).toBeVisible();
    await expect(row.getByText('BLOCOS', { exact: true })).toBeVisible();
    await expect(row.locator('.site-macro-botao__preview')).toHaveText('2 instruções');

    const saved = await getMacroDetail(page.request, macro.id);
    const savedButton = saved.document.buttons[0];

    expect(savedButton?.name).toBe('Grito de guerra');
    expect('formula' in (savedButton ?? {})).toBe(false);
    expect(savedButton?.blocks).toEqual([
        { t: 'say', value: { t: 'text', v: 'Golpe aplicado' } },
        { t: 'result', value: { t: 'roll', formula: '2d6+4' } }
    ]);

    await row.getByRole('button', { name: 'EXECUTAR' }).click();

    const execution = page.locator('.site-macro-modal--execucao');

    await expect(execution).toBeVisible({ timeout: 10_000 });
    await expect(execution.locator('.site-macro-execucao__status-titulo')).toHaveText('CONCLUÍDO', {
        timeout: 10_000
    });

    const resultado = execution.locator('.site-macro-execucao__resultado');

    await expect(resultado.locator('.site-macro-execucao__resultado-rotulo')).toHaveText('RESULTADO');

    const resultText = (await resultado.locator('.site-macro-execucao__resultado-valor').textContent()) ?? '';
    const resultNumber = Number(resultText.trim());

    expect(Number.isInteger(resultNumber)).toBe(true);
    expect(resultNumber).toBeGreaterThanOrEqual(6);
    expect(resultNumber).toBeLessThanOrEqual(16);
    await expect(resultado.locator('.site-macro-execucao__quebra')).toContainText('2d6');

    const mensagens = execution.locator('.site-macro-execucao__mensagens');

    await expect(resultado).toBeVisible();
    await expect(mensagens).toBeVisible();
    expect(
        await execution.evaluate(node => {
            return [...node.querySelectorAll('.site-macro-execucao__resultado, .site-macro-execucao__mensagens')].map(
                section => (section.classList.contains('site-macro-execucao__resultado') ? 'resultado' : 'mensagens')
            );
        })
    ).toEqual(['resultado', 'mensagens']);
    await expect(mensagens.locator('.site-macro-execucao__mensagens-titulo')).toContainText('MENSAGENS');
    await expect(mensagens.locator('.site-macro-execucao__mensagens-contador')).toHaveText('1 mensagem');

    const messageCard = mensagens.locator('.site-macro-execucao__mensagem');

    await expect(messageCard).toHaveCount(1);
    await expect(messageCard.locator('.site-macro-execucao__mensagem-indice')).toHaveText('1.');
    await expect(messageCard.locator('.site-macro-execucao__mensagem-selo')).toHaveText('FALA');
    await expect(messageCard.locator('.site-macro-execucao__mensagem-texto')).toHaveText('Golpe aplicado');

    const traceSteps = execution.locator('.site-macro-execucao__trace li');

    await expect(traceSteps).toHaveCount(3);
    await expect(traceSteps.nth(0).locator('.site-macro-execucao__trace-numero')).toHaveText('1.');
    await expect(traceSteps.nth(0)).toContainText('Golpe aplicado');
    await expect(traceSteps.nth(1).locator('.site-macro-execucao__trace-numero')).toHaveText('2.');
    await expect(traceSteps.nth(1)).toContainText('Rolar 2d6+4');
    await expect(traceSteps.nth(2).locator('.site-macro-execucao__trace-numero')).toHaveText('3.');
    await expect(traceSteps.nth(2)).toContainText('Resultado final');

    const sayStep = execution.locator('.site-macro-execucao__trace li.site-macro-execucao__trace--say');

    await expect(sayStep).toHaveCount(1);
    await expect(sayStep.locator('.site-macro-execucao__trace-numero')).toHaveText('1.');
    await expect(sayStep.locator('.site-macro-execucao__trace-selo')).toHaveText('MENSAGEM');
    await expect(sayStep).toContainText('Golpe aplicado');

    await execution.getByRole('button', { name: 'FECHAR', exact: true }).click();
    await expect(execution).toHaveCount(0);
});

test('no editor visual do macro os botões de ação usam ícones SVG, sem glifos ASCII', async ({ page }) => {
    test.setTimeout(60_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const macro = await createMacroViaApi(page.request, uniqueMacroName('Icones'));

    await page.goto(`/macro/${macro.userId}/${encodeURIComponent(macro.name)}`);
    await waitForHydration(page);
    await page.getByRole('button', { name: 'ADICIONAR BOTÃO' }).click();

    const editor = page.locator('.site-macro-modal');

    await expect(editor).toBeVisible();
    await editor.locator('#macro-botao-nome').fill('Icones SVG');
    await editor.getByRole('tab', { name: 'VISUAL', exact: true }).click();

    await expect(editor.locator('.site-macro-pilha__dica svg.kami-icon')).toHaveCount(2);
    await expect(editor.locator('.site-macro-bloco__fluxo svg.kami-icon')).toHaveCount(1);

    const picker = editor.getByRole('button', { name: /ESCOLHER O QUE ACONTECE/ });

    await expect(picker.locator('svg.kami-icon')).toHaveCount(1);
    await expect(picker.locator('.site-macro-receita__escolher-longo')).toHaveText('ESCOLHER O QUE ACONTECE');
    await expect(picker.locator('.site-macro-receita__escolher-longo')).toBeVisible();
    await expect(picker.locator('.site-macro-receita__escolher-curto')).toBeHidden();

    await picker.click();
    await editor.getByRole('button', { name: 'Se / senão', exact: true }).click();

    await expect(
        editor.locator('.site-macro-instrucao__titulo').filter({ hasText: 'Se resultado é pelo menos 0' })
    ).toBeVisible();
    await expect(editor.locator('.site-macro-instrucao__titulo').filter({ hasText: 'Se condição' })).toHaveCount(0);

    await editor.getByRole('button', { name: 'Repetir enquanto', exact: true }).click();
    await expect(editor.locator('.site-macro-instrucao__titulo').filter({ hasText: 'Repetir enquanto' })).toBeVisible();

    await editor.locator('.site-macro-receita__testar').click();
    await expect(editor.locator('.site-macro-receita__resumo .site-macro-receita__teste')).toContainText('Resultado:');
    await expect(editor.locator('.site-macro-receita__teste--erro')).toHaveCount(0);

    const addAction = editor.locator('.site-macro-bloco__adicionar .kami-btn').first();

    await expect(addAction).toHaveText('AÇÃO');
    await expect(addAction.locator('svg.kami-icon')).toHaveCount(1);

    const asciiButtonLabels = await editor
        .locator('button')
        .evaluateAll(buttons =>
            buttons.map(button => (button.textContent ?? '').trim()).filter(label => /^\+\s|^×/.test(label))
        );

    expect(asciiButtonLabels).toEqual([]);
});

test('macro pública com senha libera botões, copia código, executa avulso e exige login para clonar', async ({
    page
}) => {
    test.setTimeout(90_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    let macro = await createMacroViaApi(
        page.request,
        uniqueMacroName('Publica'),
        macroDocument(formulaButton('Golpe', '2d6+4'))
    );
    macro = await shareMacroViaApi(page.request, macro, { isPublic: true, password: 'senha-macro' });

    const publicPath = `/macro/${macro.userId}/${encodeURIComponent(macro.name)}`;
    const anonymous = await openAnonymousContext(page, { clipboard: true });

    try {
        const blocked = await anonymous.request.get(
            `${baseUrl}/api/macro/${macro.userId}/${encodeURIComponent(macro.name)}`
        );

        expect(blocked.status()).toBe(401);
        expect(((await blocked.json()) as { code?: string }).code).toBe('macro_password_required');
        expect(blocked.headers()['x-robots-tag']).toContain('noindex');
        expect(blocked.headers()['cache-control']).toContain('private, no-store');

        const publicPage = await anonymous.newPage();

        await publicPage.goto(publicPath);
        await waitForHydration(publicPage);
        await expect(publicPage.locator('.site-painel-nav')).toHaveCount(0);
        await expect(publicPage.locator('.site-topbar--com-nav')).toBeVisible();
        await expect(publicPage.locator('.site-topbar__nav')).toBeVisible();
        await expect(publicPage.getByRole('heading', { level: 1, name: 'Este macro precisa de senha.' })).toBeVisible();
        await expect(publicPage.locator('.site-macro-secao')).toHaveCount(0);
        await expect(publicPage.locator('meta[property="og:title"]')).toHaveCount(0);
        await expect(publicPage.locator('meta[property="og:description"]')).toHaveCount(0);
        await expect(publicPage.locator('meta[property="og:image"]')).toHaveCount(0);
        await expect(publicPage.locator('link[rel="canonical"]')).toHaveCount(0);

        await publicPage.locator('#macro-senha').fill('senha-incorreta');
        await publicPage.getByRole('button', { name: 'LIBERAR MACRO' }).click();
        await expect(publicPage.getByRole('alert')).toHaveText('Senha incorreta.');
        await expect(publicPage.getByRole('heading', { level: 1, name: 'Este macro precisa de senha.' })).toBeVisible();

        await publicPage.locator('#macro-senha').fill('senha-macro');
        await publicPage.getByRole('button', { name: 'LIBERAR MACRO' }).click();
        await expect(publicPage.getByRole('heading', { level: 1, name: macro.name, exact: true })).toBeVisible({
            timeout: 10_000
        });
        await waitForHydration(publicPage);

        const authorized = await anonymous.request.get(
            `${baseUrl}/api/macro/${macro.userId}/${encodeURIComponent(macro.name)}`
        );

        expect(authorized.status()).toBe(200);

        const authorizedBody = (await authorized.json()) as MacroDetail;

        expect(authorizedBody.isOwner).toBe(false);
        expect(authorizedBody.document.buttons).toHaveLength(1);

        const row = publicPage.locator('.site-macro-botao').filter({ hasText: 'Golpe' });

        await expect(row).toBeVisible();
        await expect(row.getByText('FÓRMULA', { exact: true })).toBeVisible();

        await row.getByRole('button', { name: 'CÓDIGO' }).click();

        const codeModal = publicPage.locator('.site-macro-modal--codigo');

        await expect(codeModal).toBeVisible();
        await expect(codeModal.locator('pre.site-macro-codigo')).toContainText('"formula": "2d6+4"');
        await codeModal.getByRole('button', { name: 'FECHAR', exact: true }).click();
        await expect(codeModal).toHaveCount(0);

        await row.getByRole('button', { name: 'COPIAR' }).click();
        await expect(publicPage.locator('.kami-toast').filter({ hasText: 'CÓDIGO COPIADO.' })).toBeVisible();

        const clipboard = await publicPage.evaluate(() => navigator.clipboard.readText());

        expect(clipboard).toContain('"formula": "2d6+4"');

        await row.getByRole('button', { name: 'EXECUTAR' }).click();

        const execution = publicPage.locator('.site-macro-modal--execucao');

        await expect(execution).toBeVisible({ timeout: 10_000 });
        await expect(execution.getByRole('heading', { level: 2 })).toHaveText('EXECUTAR “GOLPE”');
        await expect(execution.locator('.site-macro-execucao__status-titulo')).toHaveText('CONCLUÍDO', {
            timeout: 10_000
        });
        await expect(execution.locator('.site-macro-execucao__resultado')).toBeVisible();
        await expect(execution.locator('.site-macro-execucao__mensagens')).toHaveCount(0);
        await expect(execution.getByRole('heading', { name: /MENSAGENS/ })).toHaveCount(0);

        const resultText = (await execution.locator('.site-macro-execucao__resultado-valor').textContent()) ?? '';
        const resultNumber = Number(resultText.trim());

        expect(Number.isInteger(resultNumber)).toBe(true);
        expect(resultNumber).toBeGreaterThanOrEqual(6);
        expect(resultNumber).toBeLessThanOrEqual(16);
        await expect(execution.locator('.site-macro-execucao__quebra')).toContainText('2d6');
        const traceText = await execution.locator('.site-macro-execucao__trace').innerText();

        expect(traceText).toContain('Rolar 2d6+4');
        expect(traceText).not.toMatch(/= \d+ = \d+/);
        await expect(execution).toContainText('Execução local avulsa: não altera nenhuma ficha.');

        const storedHistoryCount = (): Promise<number> =>
            publicPage.evaluate(key => {
                const raw = window.localStorage.getItem(key);
                const parsed = raw ? (JSON.parse(raw) as unknown) : [];

                return Array.isArray(parsed) ? parsed.length : 0;
            }, `kami:macro-history:${macro.id}`);

        expect(await storedHistoryCount()).toBe(1);

        await publicPage.evaluate(() => {
            const win = window as unknown as {
                __macroRerunCancelSeen?: boolean;
                __macroRerunCancelObserver?: MutationObserver;
            };
            const modal = document.querySelector('.site-macro-modal--execucao');
            const check = (): void => {
                const button = modal?.querySelector<HTMLElement>(
                    '.site-macro-modal__acoes .site-macro-botao__cancelar'
                );

                if (!button) {
                    return;
                }

                const style = window.getComputedStyle(button);

                if (button.getClientRects().length > 0 && style.visibility !== 'hidden' && style.display !== 'none') {
                    win.__macroRerunCancelSeen = true;
                }
            };

            win.__macroRerunCancelSeen = false;
            win.__macroRerunCancelObserver?.disconnect();
            check();

            if (modal) {
                const observer = new MutationObserver(check);

                win.__macroRerunCancelObserver = observer;
                observer.observe(modal, { childList: true, characterData: true, subtree: true });
            }
        });

        await execution.getByRole('button', { name: 'EXECUTAR NOVAMENTE', exact: true }).click();
        await expect.poll(storedHistoryCount, { timeout: 10_000 }).toBe(2);
        await expect(execution.locator('.site-macro-execucao__status-titulo')).toHaveText('CONCLUÍDO', {
            timeout: 10_000
        });
        await expect(execution).toBeVisible();
        expect(
            await publicPage.evaluate(() =>
                Boolean((window as unknown as { __macroRerunCancelSeen?: boolean }).__macroRerunCancelSeen)
            )
        ).toBe(true);

        await execution.getByRole('button', { name: 'FECHAR', exact: true }).click();
        await expect(execution).toHaveCount(0);

        await publicPage
            .locator('.site-macro-clonar-box')
            .getByRole('button', { name: 'CLONAR MACRO', exact: true })
            .click();
        await publicPage.waitForURL(/\/entrar\?redirecionar=/);
        expect(new URL(publicPage.url()).searchParams.get('redirecionar')).toBe(publicPath);
        await publicPage.close();

        const clonedName = uniqueMacroName('Copia Publica');
        const clonedResponse = await page.request.post(`/api/macros/${macro.id}/clonar`, {
            data: { name: clonedName },
            headers: { origin }
        });

        expect(clonedResponse.status()).toBe(201);

        const cloned = (await clonedResponse.json()) as MacroDetail;

        expect(cloned.name).toBe(clonedName);
        expect(cloned.userId).toBe(macro.userId);
        expect(cloned.isPublic).toBe(false);
        expect(cloned.hasPassword).toBe(false);
        expect(cloned.document).toEqual(macro.document);
    } finally {
        await anonymous.close();
    }
});

test('o preview do macro público expõe nome, criador, imagem e Twitter card', async ({ page }) => {
    test.setTimeout(90_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    let macro = await createMacroViaApi(
        page.request,
        uniqueMacroName('Preview'),
        macroDocument(formulaButton('Golpe', '2d6+4'))
    );
    macro = await shareMacroViaApi(page.request, macro, { isPublic: true });

    const sessionResponse = await page.request.get('/api/auth/session');
    const session = (await sessionResponse.json()) as { user?: { username?: string | null } };
    const username = session.user?.username;

    expect(username).toBeTruthy();

    const publicUrl = `${origin}/macro/${macro.userId}/${encodeURIComponent(macro.name)}`;
    const ogTitle = `Macro "${macro.name}" - Kami`;
    const description = `Criado por: ${username}. Macro compartilhado no Kami.`;
    const anonymous = await openAnonymousContext(page);

    try {
        const publicPage = await anonymous.newPage();
        const response = await publicPage.goto(publicUrl);

        expect(response?.status()).toBe(200);
        await expect(publicPage.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
        await expect(publicPage.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website');
        await expect(publicPage.locator('meta[property="og:site_name"]')).toHaveAttribute('content', 'Kami');
        await expect(publicPage.locator('meta[property="og:title"]')).toHaveAttribute('content', ogTitle);
        await expect(publicPage.locator('meta[property="og:description"]')).toHaveAttribute('content', description);
        await expect(publicPage.locator('meta[property="og:url"]')).toHaveAttribute('content', publicUrl);
        await expect(publicPage.locator('meta[property="og:image"]')).toHaveAttribute(
            'content',
            `${origin}/og/macro.png`
        );
        await expect(publicPage.locator('meta[property="og:image:alt"]')).toHaveAttribute(
            'content',
            'Kami - macros de dados para RPG'
        );
        await expect(publicPage.locator('meta[property="og:image:type"]')).toHaveAttribute('content', 'image/png');
        await expect(publicPage.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200');
        await expect(publicPage.locator('meta[property="og:image:height"]')).toHaveAttribute('content', '630');
        await expect(publicPage.locator('meta[property="og:locale"]')).toHaveAttribute('content', 'pt_BR');
        await expect(publicPage.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
        await expect(publicPage.locator('meta[name="twitter:title"]')).toHaveAttribute('content', ogTitle);
        await expect(publicPage.locator('meta[name="twitter:description"]')).toHaveAttribute('content', description);
        await expect(publicPage.locator('meta[name="twitter:image"]')).toHaveAttribute(
            'content',
            `${origin}/og/macro.png`
        );
        await expect(publicPage.locator('link[rel="canonical"]')).toHaveAttribute('href', publicUrl);
        expect((await anonymous.request.get(`${origin}/og/macro.png`)).status()).toBe(200);
        await expect(publicPage.locator('.site-macro-secao__topo')).toHaveCount(0);
        const cloneTutorial = publicPage.locator(
            '.site-macro-clonar-box a.site-tutorial-link[href="/tutoriais/publicar-e-importar"]'
        );
        await expect(cloneTutorial).toBeVisible();
        await expect(cloneTutorial).toHaveText('COMO CLONAR E IMPORTAR MACROS');
        await publicPage.close();
    } finally {
        await anonymous.close();
    }
});

test('executar na página da macro roda em background e permite cancelar antes de abrir o modal', async ({ page }) => {
    test.setTimeout(90_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const loopBody: MacroButton['blocks'] = [
        { t: 'say', value: { t: 'text', v: 'Golpe aplicado' } },
        { t: 'result', value: { t: 'num', v: 7 } }
    ];
    // 1000 + 1000 + 400 iterações de say+result = 9606 passos (abaixo do teto de 10.000).
    const macro = await createMacroViaApi(
        page.request,
        uniqueMacroName('Cancelar Macro'),
        macroDocument(
            blockButton('Laço longo', [
                { t: 'repeat', times: { t: 'num', v: 1000 }, body: loopBody },
                { t: 'repeat', times: { t: 'num', v: 1000 }, body: loopBody },
                { t: 'repeat', times: { t: 'num', v: 400 }, body: loopBody }
            ])
        )
    );

    await page.goto(`/macro/${macro.userId}/${encodeURIComponent(macro.name)}`);
    await waitForHydration(page);

    const row = page.locator('.site-macro-editor-dono__linha').filter({ hasText: 'Laço longo' });

    await expect(row).toBeVisible();

    const workerRoute = '**/macro-executor.worker*.js';
    let workerRouteHandler: Promise<void> | null = null;

    await page.route(workerRoute, route => {
        workerRouteHandler = (async () => {
            await new Promise(resolve => setTimeout(resolve, 2000));

            try {
                await route.continue();
            } catch {
                // A execução pode ser cancelada antes de o script do worker carregar.
            }
        })();

        return workerRouteHandler;
    });

    try {
        await row.getByRole('button', { name: 'EXECUTAR', exact: true }).click();

        const cancelButton = row.getByRole('button', { name: 'CANCELAR EXECUÇÃO', exact: true });

        await expect(cancelButton).toBeVisible();
        await expect(cancelButton).toHaveClass(/kami-btn--danger/);
        await expect(cancelButton.locator('.kami-spinner')).toBeVisible();
        await expect(page.locator('.site-macro-modal--execucao')).toHaveCount(0);

        await cancelButton.click();

        const execution = page.locator('.site-macro-modal--execucao');

        await expect(execution).toBeVisible({ timeout: 10_000 });
        await expect(execution.locator('.site-macro-execucao__status-titulo')).toHaveText('EXECUÇÃO CANCELADA', {
            timeout: 10_000
        });

        await execution.getByRole('button', { name: 'FECHAR', exact: true }).click();
        await expect(execution).toHaveCount(0);
    } finally {
        await workerRouteHandler?.catch(() => undefined);
        await page.unroute(workerRoute);
    }
});

test('no mobile o editor de botão vira página inteira com rodapé fixo e ações de 44px', async ({ page }) => {
    test.setTimeout(90_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const longBlocks: MacroButton['blocks'] = [
        ...Array.from({ length: 6 }, (_, index) => ({
            t: 'say' as const,
            value: { t: 'text' as const, v: `Mensagem ${index + 1}` }
        })),
        { t: 'result', value: { t: 'roll', formula: '2d6+4' } }
    ];
    const macro = await createMacroViaApi(
        page.request,
        uniqueMacroName('Mobile Editor'),
        macroDocument(blockButton('Visual longo', longBlocks))
    );

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/macro/${macro.userId}/${encodeURIComponent(macro.name)}`);
    await waitForHydration(page);
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
        'content',
        /interactive-widget=resizes-content/
    );

    const row = page.locator('.site-macro-editor-dono__linha').filter({ hasText: 'Visual longo' });

    await row.getByRole('button', { name: 'EDITAR', exact: true }).click();

    const editor = page.locator('.site-macro-modal--editor');

    await expect(editor).toBeVisible();
    await expect(editor.locator('#macro-botao-nome')).toBeVisible();
    await expect(editor.locator('#macro-botao-nome')).not.toBeFocused();
    await expect(editor.getByRole('tab', { name: 'VISUAL', exact: true })).toHaveAttribute('aria-selected', 'true');

    const geometry = await editor.evaluate(element => {
        const box = (selector: string) => {
            const node = element.querySelector<HTMLElement>(selector);
            return node ? node.getBoundingClientRect().toJSON() : null;
        };
        const body = element.querySelector<HTMLElement>('.site-macro-editor__corpo');

        return {
            rect: element.getBoundingClientRect().toJSON(),
            topo: box('.site-macro-modal__topo'),
            rodape: box('.site-macro-modal__rodape'),
            corpo: box('.site-macro-editor__corpo'),
            scrollHeight: body?.scrollHeight ?? 0,
            clientHeight: body?.clientHeight ?? 0,
            position: getComputedStyle(element).position
        };
    });

    expect(geometry.position).toBe('fixed');
    expect(geometry.rect.left).toBeGreaterThanOrEqual(-1);
    expect(geometry.rect.top).toBeGreaterThanOrEqual(-1);
    expect(geometry.rect.width).toBeGreaterThanOrEqual(389);
    expect(geometry.rect.height).toBeGreaterThanOrEqual(843);
    expect(geometry.topo).toBeTruthy();
    expect(geometry.rodape).toBeTruthy();
    expect(geometry.corpo).toBeTruthy();
    expect(geometry.scrollHeight).toBeGreaterThan(geometry.clientHeight);

    if (geometry.topo && geometry.rodape && geometry.corpo) {
        expect(geometry.topo.top).toBeGreaterThanOrEqual(0);
        expect(geometry.rodape.bottom).toBeLessThanOrEqual(845);
        expect(geometry.corpo.top).toBeGreaterThanOrEqual(geometry.topo.bottom - 1);
        expect(geometry.corpo.bottom).toBeLessThanOrEqual(geometry.rodape.top + 1);
    }

    for (const label of ['CANCELAR', 'SALVAR BOTÃO']) {
        const actionBox = await editor.getByRole('button', { name: label, exact: true }).boundingBox();

        expect(actionBox?.height, `${label} com 44px`).toBeGreaterThanOrEqual(44);
    }

    const closeBox = await editor.getByRole('button', { name: 'Fechar editor de botão' }).boundingBox();

    expect(closeBox?.width).toBeGreaterThanOrEqual(44);
    expect(closeBox?.height).toBeGreaterThanOrEqual(44);

    await editor.locator('.site-macro-editor__corpo').evaluate(element => {
        element.scrollTop = element.scrollHeight;
    });

    const afterScroll = await editor.evaluate(element => {
        const box = (selector: string) => {
            const node = element.querySelector<HTMLElement>(selector);
            return node ? node.getBoundingClientRect().toJSON() : null;
        };
        const body = element.querySelector<HTMLElement>('.site-macro-editor__corpo');

        return {
            topo: box('.site-macro-modal__topo'),
            rodape: box('.site-macro-modal__rodape'),
            scrollTop: body?.scrollTop ?? 0
        };
    });

    expect(afterScroll.scrollTop).toBeGreaterThan(0);
    expect(afterScroll.topo?.top).toBe(geometry.topo?.top);
    expect(afterScroll.rodape?.bottom).toBe(geometry.rodape?.bottom);

    await editor.getByRole('button', { name: 'CANCELAR', exact: true }).click();
    await expect(editor).toHaveCount(0);

    await page.locator('.site-macro-editor-dono__mais').click();
    const macroActionsSheet = page.locator('.site-macro-folha');

    await expect(macroActionsSheet).toBeVisible();

    const macroUrlBeforeSheetBack = page.url();

    await page.goBack();
    await expect(macroActionsSheet).toHaveCount(0);
    expect(page.url()).toBe(macroUrlBeforeSheetBack);

    await page.locator('.site-macro-editor-dono__mais').click();
    await expect(macroActionsSheet).toBeVisible();
    await macroActionsSheet.getByRole('button', { name: 'EXCLUIR MACRO', exact: true }).click();
    await expect(macroActionsSheet).toHaveCount(0);

    const deleteDialog = page.locator('.site-macro-modal').filter({ hasText: 'Essa ação não pode ser desfeita.' });

    await expect(deleteDialog).toBeVisible();

    for (const label of ['CONFIRMAR EXCLUSÃO', 'CANCELAR']) {
        const actionBox = await deleteDialog.getByRole('button', { name: label, exact: true }).boundingBox();

        expect(actionBox?.height, `${label} com 44px no modal de exclusão`).toBeGreaterThanOrEqual(44);
    }

    await deleteDialog.getByRole('button', { name: 'CANCELAR', exact: true }).click();
    await expect(deleteDialog).toHaveCount(0);

    await page.setViewportSize({ width: 1280, height: 800 });
    await row.getByRole('button', { name: 'EDITAR', exact: true }).click();

    const desktopEditor = page.locator('.site-macro-modal--editor');

    await expect(desktopEditor).toBeVisible();

    const desktopRect = await desktopEditor.evaluate(element => element.getBoundingClientRect().toJSON());

    expect(desktopRect.left).toBeLessThanOrEqual(1);
    expect(desktopRect.top).toBeLessThanOrEqual(1);
    expect(desktopRect.width).toBeGreaterThanOrEqual(1279);
    expect(desktopRect.height).toBeGreaterThanOrEqual(799);

    await desktopEditor.getByRole('button', { name: 'CANCELAR', exact: true }).click();
    await expect(desktopEditor).toHaveCount(0);
});

test('em paisagem o editor de botão usa página única rolável com rodapé visível', async ({ page }) => {
    test.setTimeout(90_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const longBlocks: MacroButton['blocks'] = [
        ...Array.from({ length: 6 }, (_, index) => ({
            t: 'say' as const,
            value: { t: 'text' as const, v: `Mensagem ${index + 1}` }
        })),
        { t: 'result', value: { t: 'roll', formula: '2d6+4' } }
    ];
    const macro = await createMacroViaApi(
        page.request,
        uniqueMacroName('Paisagem Editor'),
        macroDocument(blockButton('Visual paisagem', longBlocks))
    );

    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto(`/macro/${macro.userId}/${encodeURIComponent(macro.name)}`);
    await waitForHydration(page);

    const row = page.locator('.site-macro-editor-dono__linha').filter({ hasText: 'Visual paisagem' });

    await row.getByRole('button', { name: 'EDITAR', exact: true }).click();

    const editor = page.locator('.site-macro-modal--editor');

    await expect(editor).toBeVisible();

    const geometry = await editor.evaluate(element => {
        const box = (selector: string) => {
            const node = element.querySelector<HTMLElement>(selector);
            return node ? node.getBoundingClientRect().toJSON() : null;
        };
        const body = element.querySelector<HTMLElement>('.site-macro-editor__corpo');

        return {
            rect: element.getBoundingClientRect().toJSON(),
            topo: box('.site-macro-modal__topo'),
            rodape: box('.site-macro-modal__rodape'),
            scrollHeight: body?.scrollHeight ?? 0,
            clientHeight: body?.clientHeight ?? 0,
            overflowY: body ? getComputedStyle(body).overflowY : ''
        };
    });

    expect(geometry.rect.height).toBeGreaterThanOrEqual(389);
    expect(geometry.rect.height).toBeLessThanOrEqual(391);
    expect(geometry.topo).toBeTruthy();
    expect(geometry.rodape).toBeTruthy();
    expect(geometry.overflowY).toBe('auto');
    expect(geometry.scrollHeight).toBeGreaterThan(geometry.clientHeight);

    if (geometry.topo && geometry.rodape) {
        expect(geometry.rodape.bottom).toBeLessThanOrEqual(391);
        expect(geometry.rodape.top).toBeGreaterThanOrEqual(geometry.topo.bottom - 1);
    }

    await editor.locator('.site-macro-editor__corpo').evaluate(element => {
        element.scrollTop = element.scrollHeight;
    });

    const rodapeAfterScroll = await editor.evaluate(element => {
        const node = element.querySelector<HTMLElement>('.site-macro-modal__rodape');
        const body = element.querySelector<HTMLElement>('.site-macro-editor__corpo');

        return {
            rodapeBottom: node ? node.getBoundingClientRect().bottom : null,
            scrollTop: body?.scrollTop ?? 0
        };
    });

    expect(rodapeAfterScroll.scrollTop).toBeGreaterThan(0);
    expect(rodapeAfterScroll.rodapeBottom).toBeLessThanOrEqual(391);

    const macroUrlBeforeBack = page.url();

    await page.goBack();
    await expect(editor).toHaveCount(0);
    expect(page.url()).toBe(macroUrlBeforeBack);
});

test('links de ajuda dentro do editor de botão abrem em nova aba sem fechar o editor', async ({ page, context }) => {
    test.setTimeout(90_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const macro = await createMacroViaApi(
        page.request,
        uniqueMacroName('Editor Ajuda'),
        macroDocument(formulaButton('Golpe', '2d6+4'))
    );

    await page.goto(`/macro/${macro.userId}/${encodeURIComponent(macro.name)}`);
    await waitForHydration(page);
    await page
        .locator('.site-macro-editor-dono__linha')
        .first()
        .getByRole('button', { name: 'EDITAR', exact: true })
        .click();

    const editor = page.locator('.site-macro-modal--editor');

    await expect(editor).toBeVisible();
    await editor.getByRole('tab', { name: 'VISUAL', exact: true }).click();
    const visualLink = editor.locator('a.site-tutorial-link[href="/tutoriais/condicao-e-resultado"]');

    await expect(visualLink).toHaveAttribute('target', '_blank');
    await expect(visualLink).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(visualLink).toContainText('(abre em nova aba)');

    const [visualPopup] = await Promise.all([context.waitForEvent('page'), visualLink.click()]);

    await visualPopup.waitForLoadState('domcontentloaded');
    expect(visualPopup.url()).toContain('/tutoriais/condicao-e-resultado');
    await expect(visualPopup.getByRole('heading', { level: 1, name: 'Condição e resultado' })).toBeVisible();
    await expect(editor).toBeVisible();
    await visualPopup.close();

    await editor.getByRole('tab', { name: 'CÓDIGO JSON', exact: true }).click();
    const codeLink = editor.locator('a.site-tutorial-link[href="/tutoriais/codigo-json-do-botao"]');

    await expect(codeLink).toHaveAttribute('target', '_blank');
    await expect(codeLink).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(codeLink).toContainText('(abre em nova aba)');
    const [codePopup] = await Promise.all([context.waitForEvent('page'), codeLink.click()]);

    await codePopup.waitForLoadState('domcontentloaded');
    expect(codePopup.url()).toContain('/tutoriais/codigo-json-do-botao');
    await expect(codePopup.getByRole('heading', { level: 1, name: 'Código JSON do botão' })).toBeVisible();
    await expect(editor).toBeVisible();
    await codePopup.close();
});

test('no formulário de renomear o input tem a mesma altura dos botões em desktop e mobile', async ({ page }) => {
    test.setTimeout(60_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const macro = await createMacroViaApi(page.request, uniqueMacroName('Renomear Altura'));

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/macro/${macro.userId}/${encodeURIComponent(macro.name)}`);
    await waitForHydration(page);
    await page.getByRole('button', { name: 'Renomear macro' }).click();

    const form = page.locator('.site-macro-editor-dono__renomear');

    await expect(form).toBeVisible();

    const readHeights = () =>
        form.evaluate(element => {
            const input = element.querySelector<HTMLElement>('.kami-input');
            const buttons = [...element.querySelectorAll<HTMLElement>('.kami-btn')];
            const round = (value: number): number => Math.round(value);

            return {
                input: input ? round(input.getBoundingClientRect().height) : 0,
                inputTop: input ? round(input.getBoundingClientRect().top) : 0,
                buttons: buttons.map(button => round(button.getBoundingClientRect().height)),
                firstButtonTop: buttons[0] ? round(buttons[0].getBoundingClientRect().top) : 0
            };
        });

    const desktop = await readHeights();

    expect(desktop.input).toBe(36);
    expect(desktop.buttons).toEqual([36, 36]);
    expect(desktop.inputTop).toBe(desktop.firstButtonTop);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);

    const mobile = await readHeights();

    expect(mobile.input).toBe(40);
    expect(mobile.buttons).toEqual([40, 40]);
    expect(mobile.inputTop).toBe(mobile.firstButtonTop);

    await form.getByRole('button', { name: 'CANCELAR', exact: true }).click();
    await expect(form).toHaveCount(0);
});

test('no mobile o dono compartilha e acessa ações do macro em sheets', async ({ page }) => {
    test.setTimeout(90_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const macro = await createMacroViaApi(
        page.request,
        uniqueMacroName('Mobile Sheets'),
        macroDocument(formulaButton('Golpe', '2d6+4'), formulaButton('Cura', '1d8+2'))
    );

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.goto(`/macro/${macro.userId}/${encodeURIComponent(macro.name)}`);
    await waitForHydration(page);

    await expect(page.locator('.site-macro-editor-dono__compartilhamento')).toBeHidden();
    await expect(page.locator('.site-macro-editor-dono__botoes .kami-panel__head')).toContainText('BOTÕES');

    const listGap = await page.locator('.site-macro-editor-dono__botoes').evaluate(element => {
        const head = element.querySelector<HTMLElement>(':scope > .kami-panel__head');
        const firstCard = element.querySelector<HTMLElement>('.site-macro-editor-dono__linha');

        return head && firstCard
            ? Math.round(firstCard.getBoundingClientRect().top - head.getBoundingClientRect().bottom)
            : -1;
    });

    expect(listGap).toBeGreaterThanOrEqual(8);

    const statusButton = page.locator('.site-macro-editor-dono__status-btn');

    await expect(statusButton).toBeVisible();
    await expect(statusButton).toContainText('PRIVADO');
    await expect(page.locator('.site-macro-editor-dono__selos .site-macro-icone')).toHaveCount(1);

    const row = page.locator('.site-macro-editor-dono__linha').filter({ hasText: 'Golpe' });

    await expect(row.getByRole('button', { name: 'EXECUTAR', exact: true })).toBeVisible();
    await expect(row.getByRole('button', { name: 'EDITAR', exact: true })).toBeVisible();
    await expect(row.getByRole('button', { name: 'CÓDIGO', exact: true })).toBeHidden();
    await expect(row.getByRole('button', { name: 'COPIAR', exact: true })).toBeHidden();

    await statusButton.click();

    const sharingSheet = page.locator('.site-macro-editor-dono__compartilhamento--aberta');

    await expect(sharingSheet).toBeVisible();
    await expect(sharingSheet).toContainText('Estado salvo · sem senha');

    const sharing = page.locator('.site-macro-compartilhamento');

    await sharing.getByRole('checkbox', { name: 'PÚBLICO (acesso por link)' }).check();
    await expect(sharingSheet).toContainText('Alterações não salvas');
    await sharing.locator('#macro-senha-publicacao').fill('senha-macro');

    const shared = page.waitForResponse(response => {
        return (
            response.request().method() === 'PATCH' &&
            response.url().endsWith(`/api/macros/${macro.id}/publicacao`) &&
            response.status() === 200
        );
    });

    await sharing.getByRole('button', { name: 'SALVAR', exact: true }).click();
    await shared;
    await expect(page.locator('.kami-toast').filter({ hasText: 'COMPARTILHAMENTO ATUALIZADO.' })).toBeVisible();
    await expect(sharingSheet).toContainText('Estado salvo · com senha');
    await expect(statusButton).toContainText('PÚBLICO');

    const macroUrlBeforeBack = page.url();

    await page.goBack();
    await expect(sharingSheet).toBeHidden();
    expect(page.url()).toBe(macroUrlBeforeBack);

    await statusButton.click();
    await expect(sharingSheet).toBeVisible();
    await sharingSheet.getByRole('button', { name: 'Fechar compartilhamento' }).click();
    await expect(sharingSheet).toBeHidden();

    await row.getByRole('button', { name: 'Ações do botão Golpe', exact: true }).click();

    const buttonSheet = page.locator('.site-macro-folha');

    await expect(buttonSheet).toBeVisible();
    await expect(buttonSheet.locator('.site-eyebrow')).toHaveText('AÇÕES DO BOTÃO');
    await expect(buttonSheet.locator('.site-macro-folha__titulo')).toHaveText('GOLPE');

    for (const action of [
        'CÓDIGO JSON',
        'COPIAR CÓDIGO',
        'MOVER PARA CIMA',
        'MOVER PARA BAIXO',
        'DUPLICAR',
        'EXCLUIR'
    ]) {
        await expect(buttonSheet.getByRole('button', { name: action, exact: true })).toBeVisible();
    }

    const duplicated = page.waitForResponse(response => {
        return (
            response.request().method() === 'PATCH' &&
            response.url().endsWith(`/api/macros/${macro.id}`) &&
            response.status() === 200
        );
    });

    await buttonSheet.getByRole('button', { name: 'DUPLICAR', exact: true }).click();
    await duplicated;
    await expect(buttonSheet).toHaveCount(0);

    const saved = await getMacroDetail(page.request, macro.id);

    expect(saved.document.buttons).toHaveLength(3);

    await page.locator('.site-macro-editor-dono__mais').click();

    const macroSheet = page.locator('.site-macro-folha');

    await expect(macroSheet).toBeVisible();
    await expect(macroSheet.locator('.site-eyebrow')).toHaveText('AÇÕES DO MACRO');
    await expect(macroSheet.getByRole('button', { name: 'EXCLUIR MACRO', exact: true })).toBeVisible();
    await macroSheet.getByRole('button', { name: 'Fechar ações' }).click();
    await expect(macroSheet).toHaveCount(0);

    await statusButton.click();
    await expect(sharingSheet).toBeVisible();
    await sharingSheet.getByRole('button', { name: 'Fechar compartilhamento' }).click();
    await expect(sharingSheet).toBeHidden();
    await page.waitForFunction(() => !(history.state as { __kamiTrapId?: string } | null)?.__kamiTrapId);

    const macroUrlBeforeLeaving = page.url();

    await page.goBack();
    await expect.poll(() => page.url()).not.toBe(macroUrlBeforeLeaving);
});

test('realtime adia compartilhamento aberto e o SALVAR antigo recebe conflito', async ({ page }) => {
    test.setTimeout(90_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const macro = await createMacroViaApi(
        page.request,
        uniqueMacroName('Sharing Concorrente'),
        macroDocument(formulaButton('Golpe', '1d20'))
    );
    let noteMacroEvent!: () => void;
    const macroEventSeen = new Promise<void>(resolve => {
        noteMacroEvent = resolve;
    });

    page.on('websocket', socket => {
        socket.on('framereceived', frame => {
            if (String(frame.payload).includes('macro.updated')) {
                noteMacroEvent();
            }
        });
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/macro/${macro.userId}/${encodeURIComponent(macro.name)}`);
    await waitForHydration(page);
    await expect(page.locator('[data-macro-realtime="subscribed"]')).toBeVisible({ timeout: 10_000 });

    await page.locator('.site-macro-editor-dono__status-btn').click();

    const sharingSheet = page.locator('.site-macro-editor-dono__compartilhamento--aberta');

    await expect(sharingSheet).toBeVisible();

    const published = await shareMacroViaApi(page.request, macro, { isPublic: true });

    await macroEventSeen;
    await page.waitForTimeout(100);

    const conflict = page.waitForResponse(
        response =>
            response.request().method() === 'PATCH' && response.url().endsWith(`/api/macros/${macro.id}/publicacao`)
    );

    await sharingSheet.getByRole('button', { name: 'SALVAR', exact: true }).click();

    const response = await conflict;

    expect(response.status()).toBe(409);
    await expect(
        page.locator('.kami-toast').filter({ hasText: 'O macro foi alterado em outra janela.' })
    ).toBeVisible();

    const remote = await getMacroDetail(page.request, macro.id);

    expect(remote.isPublic).toBe(true);
    expect(remote.version).toBe(published.version);

    await sharingSheet.getByRole('button', { name: 'Fechar compartilhamento' }).click();
    await expect(page.locator('.site-macro-editor-dono__status-btn')).toContainText('PÚBLICO');
});

test('no mobile o editor visual usa foco único, ramos exclusivos e ações em sheet', async ({ page }) => {
    test.setTimeout(90_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const macro = await createMacroViaApi(
        page.request,
        uniqueMacroName('Mobile Visual'),
        macroDocument(
            blockButton('Golpe do bardo', [
                { t: 'set_var', name: 'roll', value: { t: 'roll', formula: '4d6+2' } },
                {
                    t: 'if',
                    cond: { t: 'compare', op: '>', l: { t: 'var', name: 'roll' }, r: { t: 'num', v: 10 } },
                    then: [
                        { t: 'say', value: { t: 'text', v: 'Acerto crítico!' } },
                        { t: 'say', value: { t: 'text', v: 'Dano dobrado.' } }
                    ],
                    else: [{ t: 'say', value: { t: 'text', v: 'Golpe normal.' } }]
                },
                { t: 'result', value: { t: 'var', name: 'roll' } }
            ])
        )
    );

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/macro/${macro.userId}/${encodeURIComponent(macro.name)}`);
    await waitForHydration(page);

    await page
        .locator('.site-macro-editor-dono__linha')
        .filter({ hasText: 'Golpe do bardo' })
        .getByRole('button', { name: 'EDITAR', exact: true })
        .click();

    const editor = page.locator('.site-macro-modal--editor');

    await expect(editor).toBeVisible();
    await expect(editor.getByRole('tab', { name: 'VISUAL', exact: true })).toHaveAttribute('aria-selected', 'true');

    const topBlocks = editor.locator(
        '.site-macro-blocos.site-macro-receita:not(.site-macro-blocos--aninhado) > .site-macro-receita__coluna > .site-macro-pilha > .site-macro-bloco'
    );

    await expect(topBlocks).toHaveCount(3);
    await expect(topBlocks.nth(0).locator('.site-macro-bloco__resumo').first()).toHaveText('roll = 4d6+2');
    await expect(topBlocks.nth(1).locator('.site-macro-bloco__resumo').first()).toHaveText('SE 2 ações · SENÃO 1 ação');

    const readTopBlockWidths = async (): Promise<{ pile: number; widths: number[] }> => {
        return editor.evaluate(element => {
            const blocks = [
                ...element.querySelectorAll<HTMLElement>(
                    '.site-macro-blocos.site-macro-receita:not(.site-macro-blocos--aninhado) > .site-macro-receita__coluna > .site-macro-pilha > .site-macro-bloco'
                )
            ];
            const pile = blocks[0]?.closest<HTMLElement>('.site-macro-pilha');

            return {
                pile: pile ? Math.round(pile.getBoundingClientRect().width) : 0,
                widths: blocks.map(block => Math.round(block.getBoundingClientRect().width))
            };
        });
    };

    const collapsedWidths = await readTopBlockWidths();

    expect(collapsedWidths.widths).toHaveLength(3);
    expect(Math.max(...collapsedWidths.widths) - Math.min(...collapsedWidths.widths)).toBeLessThanOrEqual(1);
    expect(collapsedWidths.widths.every(width => Math.abs(width - collapsedWidths.pile) <= 1)).toBe(true);
    expect(collapsedWidths.pile).toBeGreaterThanOrEqual(350);

    for (let index = 0; index < 3; index += 1) {
        const block = topBlocks.nth(index);

        await expect(block.locator('.site-macro-bloco__corpo').first()).toBeHidden();
        await expect(block.locator('.site-macro-bloco__acao').first()).toBeHidden();
        await expect(block.locator('.site-macro-bloco__alca').first()).toBeHidden();
        await expect(block.locator('.site-macro-bloco__acoes-mais').first()).toBeVisible();
    }

    await expect(editor.getByRole('button', { name: 'ADICIONAR BLOCO', exact: true })).toBeVisible();
    await expect(editor.locator('.site-macro-receita__barra .site-macro-pilha__titulo')).toHaveText(
        '6 INSTRUÇÕES · VARIÁVEIS: roll'
    );

    const mobileSummary = editor.locator('.site-macro-receita__resumo-mobile');

    await expect(mobileSummary).toBeVisible();
    await expect(mobileSummary).toContainText('O BOTÃO VAI FAZER');
    await expect(mobileSummary).toContainText('Guardar rolagem');

    const summaryAfterAdd = await editor.evaluate(element => {
        const addButton = element.querySelector<HTMLElement>('.site-macro-receita__escolher');
        const card = element.querySelector<HTMLElement>('.site-macro-receita__resumo-mobile');

        return {
            addTop: addButton?.getBoundingClientRect().top ?? 0,
            cardTop: card?.getBoundingClientRect().top ?? 0,
            cardWidth: card ? Math.round(card.getBoundingClientRect().width) : 0
        };
    });

    expect(summaryAfterAdd.cardTop).toBeGreaterThan(summaryAfterAdd.addTop);
    expect(summaryAfterAdd.cardWidth).toBe(collapsedWidths.pile);

    await topBlocks.nth(0).locator('.site-macro-bloco__titulos').first().click();

    await expect(topBlocks.nth(0)).toHaveClass(/site-macro-bloco--aberta/);
    await expect(topBlocks.nth(0).locator('.site-macro-bloco__corpo').first()).toBeVisible();
    await expect(topBlocks.nth(1).locator('.site-macro-bloco__corpo').first()).toBeHidden();

    await topBlocks.nth(1).locator('.site-macro-bloco__titulos').first().click();

    await expect(topBlocks.nth(0)).not.toHaveClass(/site-macro-bloco--aberta/);
    await expect(topBlocks.nth(0).locator('.site-macro-bloco__corpo').first()).toBeHidden();
    await expect(topBlocks.nth(1)).toHaveClass(/site-macro-bloco--aberta/);
    await expect(topBlocks.nth(1).locator('.site-macro-bloco__corpo').first()).toBeVisible();

    const expandedWidths = await readTopBlockWidths();

    expect(expandedWidths.widths).toEqual(collapsedWidths.widths);
    expect(expandedWidths.pile).toBe(collapsedWidths.pile);

    const comparator = topBlocks.nth(1).getByLabel('Condição do se: operador de comparação');

    await expect(comparator).toHaveValue('>');
    expect((await comparator.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(64);
    expect(await comparator.evaluate(element => getComputedStyle(element).appearance)).toBe('none');

    const branchSe = topBlocks.nth(1).locator('.site-macro-receita__faixa--se').first();
    const branchSenao = topBlocks.nth(1).locator('.site-macro-receita__faixa--senao').first();

    await expect(branchSe.locator('.site-macro-blocos').first()).toBeHidden();
    await expect(branchSenao.locator('.site-macro-blocos').first()).toBeHidden();

    await branchSe.locator('.site-macro-receita__faixa-toggle').first().click();

    await expect(branchSe).toHaveClass(/site-macro-receita__faixa--aberta/);
    await expect(branchSe.locator('.site-macro-blocos').first()).toBeVisible();
    await expect(branchSe.locator('.site-macro-bloco__resumo')).toHaveCount(0);
    await expect(branchSenao).not.toHaveClass(/site-macro-receita__faixa--aberta/);
    await expect(branchSenao.locator('.site-macro-blocos').first()).toBeHidden();

    await branchSenao.locator('.site-macro-receita__faixa-toggle').first().click();

    await expect(branchSe).not.toHaveClass(/site-macro-receita__faixa--aberta/);
    await expect(branchSe.locator('.site-macro-blocos').first()).toBeHidden();
    await expect(branchSenao).toHaveClass(/site-macro-receita__faixa--aberta/);
    await expect(branchSenao.locator('.site-macro-blocos').first()).toBeVisible();

    await topBlocks.nth(1).locator('.site-macro-bloco__acoes-mais').first().click();

    const blockSheet = page.locator('.site-macro-folha');

    await expect(blockSheet).toBeVisible();
    await expect(blockSheet.locator('.site-eyebrow')).toHaveText('AÇÕES DO BLOCO 2');
    await expect(blockSheet.locator('.site-macro-folha__titulo')).toHaveText('SE ROLL É MAIOR QUE 10');

    for (const action of ['MOVER PARA CIMA', 'MOVER PARA BAIXO', 'DUPLICAR', 'EXCLUIR']) {
        await expect(blockSheet.getByRole('button', { name: action, exact: true })).toBeVisible();
    }

    await blockSheet.getByRole('button', { name: 'DUPLICAR', exact: true }).click();
    await expect(blockSheet).toHaveCount(0);
    await expect(topBlocks).toHaveCount(4);

    await editor.getByRole('button', { name: 'TESTAR', exact: true }).click();

    const feedback = editor.locator('.site-macro-receita__mobile-feedback');

    await expect(feedback).toBeVisible();
    await expect(feedback).toContainText('Resultado:');

    const feedbackBox = await feedback.boundingBox();
    const feedbackBorder = await feedback.evaluate(element => getComputedStyle(element).borderTopWidth);

    expect(feedbackBox?.height ?? 999).toBeLessThanOrEqual(192);
    expect(Number.parseFloat(feedbackBorder)).toBeGreaterThanOrEqual(1);

    await editor.getByRole('button', { name: 'ADICIONAR BLOCO', exact: true }).click();

    const palettePanel = editor.locator('.site-macro-receita__painel');

    await expect(palettePanel).toBeVisible();

    const paletteGeometry = await editor.evaluate(element => {
        const corpo = element.querySelector<HTMLElement>('.site-macro-editor__corpo');
        const panel = element.querySelector<HTMLElement>('.site-macro-receita__painel');
        const corpoRect = corpo?.getBoundingClientRect();
        const panelRect = panel?.getBoundingClientRect();

        return {
            corpoTop: corpoRect?.top ?? 0,
            corpoBottom: corpoRect?.bottom ?? 0,
            panelTop: panelRect?.top ?? 0
        };
    });

    expect(paletteGeometry.panelTop).toBeGreaterThanOrEqual(paletteGeometry.corpoTop - 1);
    expect(paletteGeometry.panelTop).toBeLessThan(paletteGeometry.corpoBottom);

    await editor.getByRole('button', { name: 'CANCELAR', exact: true }).click();
    await expect(editor).toHaveCount(0);
});

test('no mobile o rodapé da execução mantém altura e opacidade ao executar novamente', async ({ page }) => {
    test.setTimeout(90_000);
    test.skip(!loginEmail || !loginPassword, 'Defina E2E_AUTH_EMAIL e E2E_AUTH_PASSWORD');

    const macro = await createMacroViaApi(
        page.request,
        uniqueMacroName('Mobile Reexecucao'),
        macroDocument(formulaButton('Golpe mobile', '2d6+4'))
    );

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/macro/${macro.userId}/${encodeURIComponent(macro.name)}`);
    await waitForHydration(page);

    const row = page.locator('.site-macro-editor-dono__linha').filter({ hasText: 'Golpe mobile' });

    await row.getByRole('button', { name: 'EXECUTAR', exact: true }).click();

    const execution = page.locator('.site-macro-modal--execucao');

    await expect(execution).toBeVisible({ timeout: 10_000 });
    await expect(execution.locator('.site-macro-execucao__status-titulo')).toHaveText('CONCLUÍDO', {
        timeout: 10_000
    });
    await page.waitForTimeout(650);

    const acoes = execution.locator('.site-macro-modal__acoes');
    const initialGeometry = await acoes.evaluate(element => {
        const modal = element.closest('.site-macro-modal');
        const actionsRect = element.getBoundingClientRect();
        const modalRect = modal?.getBoundingClientRect();

        return {
            actionsHeight: Math.round(actionsRect.height),
            actionsTop: Math.round(actionsRect.top),
            modalHeight: Math.round(modalRect?.height ?? 0),
            modalTop: Math.round(modalRect?.top ?? 0),
            buttonHeights: [...element.querySelectorAll<HTMLElement>('.kami-btn')].map(button =>
                Math.round(button.getBoundingClientRect().height)
            )
        };
    });

    expect(initialGeometry.actionsHeight).toBe(92);
    expect(initialGeometry.buttonHeights).toEqual([44, 44]);
    expect(await macroHistoryCount(page, macro.id)).toBe(1);

    await startExecutionFooterSampling(page);
    await execution.getByRole('button', { name: 'EXECUTAR NOVAMENTE', exact: true }).click();
    await expect.poll(() => macroHistoryCount(page, macro.id), { timeout: 10_000 }).toBe(2);
    await expect(execution.getByRole('button', { name: 'EXECUTAR NOVAMENTE', exact: true })).toBeVisible();
    await page.waitForTimeout(100);

    const samples = await stopExecutionFooterSampling(page);

    expect(samples.some(sample => sample.buttons.some(button => button.text === 'CANCELAR EXECUÇÃO'))).toBe(true);
    expect(samples.every(sample => sample.actionsHeight === initialGeometry.actionsHeight)).toBe(true);
    expect(samples.every(sample => sample.actionsTop === initialGeometry.actionsTop)).toBe(true);
    expect(samples.every(sample => sample.modalHeight === initialGeometry.modalHeight)).toBe(true);
    expect(samples.every(sample => sample.modalTop === initialGeometry.modalTop)).toBe(true);
    expect(samples.every(sample => sample.buttons.every(button => button.opacity >= 0.99))).toBe(true);

    const afterGeometry = await acoes.evaluate(element => ({
        actionsHeight: Math.round(element.getBoundingClientRect().height),
        actionsTop: Math.round(element.getBoundingClientRect().top)
    }));

    expect(afterGeometry).toEqual({ actionsHeight: 92, actionsTop: initialGeometry.actionsTop });

    await execution.getByRole('button', { name: 'FECHAR', exact: true }).click();
    await expect(execution).toHaveCount(0);
});
