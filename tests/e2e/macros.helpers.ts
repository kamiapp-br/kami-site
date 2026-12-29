import { expect, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';
import type { MacroButton, MacroDetail, MacroDocument, MacroListItem } from '../../shared/types/macro';
import type { SheetAttributes, SheetDetail, SheetSection } from '../../shared/types/sheet';

export const loginEmail = process.env.E2E_AUTH_EMAIL;
export const loginPassword = process.env.E2E_AUTH_PASSWORD;
export const baseUrl = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3000';
export const origin = new URL(baseUrl).origin;

export async function waitForHydration(page: Page): Promise<void> {
    await page.waitForFunction(() =>
        Boolean((document.querySelector('#__nuxt') as { __vue_app__?: unknown } | null)?.__vue_app__)
    );
}

export function uniqueMacroName(prefix = 'Macro E2E'): string {
    const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

    return `${prefix} ${suffix}`.slice(0, 64);
}

export function uniqueSheetName(prefix = 'Ficha Macro'): string {
    const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

    return `${prefix} ${suffix}`.slice(0, 32);
}

function uniqueButtonId(): string {
    return `e2e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function formulaButton(name: string, formula = '2d6+4'): MacroButton {
    return {
        id: uniqueButtonId(),
        name,
        formula,
        blocks: [{ t: 'result', value: { t: 'roll', formula } }]
    };
}

export function blockButton(name: string, blocks: MacroButton['blocks']): MacroButton {
    return {
        id: uniqueButtonId(),
        name,
        blocks
    };
}

export function macroDocument(...buttons: MacroButton[]): MacroDocument {
    return { version: 1, buttons };
}

export function macroSection(name: string, macroId: number, position: number): SheetSection {
    return {
        name,
        type: 6,
        position,
        attributes: [{ name: 'Macro', type: 7, position: 0, value: { macroId } }]
    };
}

export function infoSectionWithNumber(name: string, attributeName: string, value: number, position = 0): SheetSection {
    return {
        name,
        type: 0,
        position,
        attributes: [{ name: attributeName, type: 1, position: 0, value: String(value) }]
    };
}

export async function createMacroViaApi(
    request: APIRequestContext,
    name: string,
    document?: MacroDocument
): Promise<MacroDetail> {
    const created = await request.post('/api/macros', {
        data: { name },
        headers: { origin }
    });

    expect(created.status()).toBe(201);

    const detail = (await created.json()) as MacroDetail;

    if (!document) {
        return detail;
    }

    return patchMacroDocument(request, detail, document);
}

export async function getMacroDetail(request: APIRequestContext, macroId: number): Promise<MacroDetail> {
    const response = await request.get(`/api/macros/${macroId}`);

    expect(response.status()).toBe(200);

    return (await response.json()) as MacroDetail;
}

export async function patchMacroDocument(
    request: APIRequestContext,
    macro: Pick<MacroDetail, 'id' | 'version'>,
    document: MacroDocument
): Promise<MacroDetail> {
    const response = await request.patch(`/api/macros/${macro.id}`, {
        data: { version: macro.version, document },
        headers: { origin }
    });

    expect(response.status()).toBe(200);

    return (await response.json()) as MacroDetail;
}

export async function shareMacroViaApi(
    request: APIRequestContext,
    macro: Pick<MacroDetail, 'id' | 'version'>,
    data: { isPublic: boolean; password?: string | null }
): Promise<MacroDetail> {
    const response = await request.patch(`/api/macros/${macro.id}/publicacao`, {
        data: { version: macro.version, ...data },
        headers: { origin }
    });

    expect(response.status()).toBe(200);

    return (await response.json()) as MacroDetail;
}

export async function findMacroByName(request: APIRequestContext, name: string): Promise<MacroListItem> {
    const response = await request.get('/api/macros');

    expect(response.status()).toBe(200);

    const items = (await response.json()) as MacroListItem[];
    const item = items.find(entry => entry.name === name);

    if (!item) {
        throw new Error(`Macro "${name}" não encontrada na listagem.`);
    }

    return item;
}

export async function createSheetViaApi(request: APIRequestContext, name: string): Promise<SheetDetail> {
    const response = await request.post('/api/fichas', {
        data: { name },
        headers: { origin }
    });

    expect(response.status()).toBe(201);

    return (await response.json()) as SheetDetail;
}

export async function getSheetDetail(request: APIRequestContext, sheetId: number): Promise<SheetDetail> {
    const response = await request.get(`/api/fichas/${sheetId}`);

    expect(response.status()).toBe(200);

    return (await response.json()) as SheetDetail;
}

export async function patchSheetViaApi(
    request: APIRequestContext,
    sheet: Pick<SheetDetail, 'id' | 'version' | 'name'>,
    data: { name?: string; attributes?: SheetAttributes; layout?: SheetDetail['layout'] }
): Promise<SheetDetail> {
    const body: Record<string, unknown> = {
        name: data.name ?? sheet.name,
        version: sheet.version
    };

    if (data.attributes !== undefined) {
        body.attributes = data.attributes;
    }

    if (data.layout !== undefined) {
        body.layout = data.layout;
    }

    const response = await request.patch(`/api/fichas/${sheet.id}`, {
        data: body,
        headers: { origin }
    });

    expect(response.status()).toBe(200);

    return (await response.json()) as SheetDetail;
}

export async function publishSheetViaApi(
    request: APIRequestContext,
    sheet: Pick<SheetDetail, 'id' | 'version'>,
    data: { isPublic: boolean; password?: string | null }
): Promise<SheetDetail> {
    const response = await request.patch(`/api/fichas/${sheet.id}/publicacao`, {
        data: { version: sheet.version, ...data },
        headers: { origin }
    });

    expect(response.status()).toBe(200);

    return (await response.json()) as SheetDetail;
}

export async function openAnonymousContext(page: Page, options: { clipboard?: boolean } = {}): Promise<BrowserContext> {
    const browser = page.context().browser();

    if (!browser) {
        throw new Error('Navegador indisponível para o contexto anônimo.');
    }

    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });

    if (options.clipboard) {
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    }

    return context;
}

export async function saveSheetThroughUi(page: Page): Promise<void> {
    const saveButton = page.getByRole('button', { name: 'SALVAR', exact: true });
    const topo = page.locator('.site-editor__topo');
    const previousVersion = await topo.getAttribute('data-sheet-version');
    const saved = page.waitForResponse(response => {
        const path = new URL(response.url()).pathname;

        return (
            response.request().method() === 'PATCH' && /^\/api\/fichas\/\d+$/.test(path) && response.status() === 200
        );
    });

    await saveButton.click();
    await saved;
    await expect(topo).not.toHaveAttribute('data-sheet-version', previousVersion ?? '');
}

export interface ExecutionFooterSample {
    actionsHeight: number;
    actionsTop: number;
    modalHeight: number;
    modalTop: number;
    buttons: Array<{ text: string; opacity: number }>;
}

export async function startExecutionFooterSampling(page: Page): Promise<void> {
    await page.evaluate(() => {
        const win = window as unknown as {
            __execFooterSamples?: ExecutionFooterSample[];
            __stopExecFooterSampling?: () => void;
        };
        const modal = document.querySelector('.site-macro-modal--execucao');
        const acoes = modal?.querySelector('.site-macro-modal__acoes');
        const samples: ExecutionFooterSample[] = [];

        win.__execFooterSamples = samples;

        const record = (): void => {
            const actionsRect = acoes?.getBoundingClientRect();
            const modalRect = modal?.getBoundingClientRect();

            samples.push({
                actionsHeight: Math.round(actionsRect?.height ?? 0),
                actionsTop: Math.round(actionsRect?.top ?? 0),
                modalHeight: Math.round(modalRect?.height ?? 0),
                modalTop: Math.round(modalRect?.top ?? 0),
                buttons: [...(acoes?.querySelectorAll('.kami-btn') ?? [])].map(button => ({
                    text: (button.textContent ?? '').replace(/\s+/g, ' ').trim(),
                    opacity: Number(window.getComputedStyle(button).opacity)
                }))
            });
        };
        const observer = new MutationObserver(record);

        if (modal) {
            observer.observe(modal, { childList: true, subtree: true, characterData: true, attributes: true });
        }

        let frame = 0;
        const loop = (): void => {
            record();
            frame = requestAnimationFrame(loop);
        };

        record();
        frame = requestAnimationFrame(loop);
        win.__stopExecFooterSampling = () => {
            observer.disconnect();
            cancelAnimationFrame(frame);
        };
    });
}

export async function stopExecutionFooterSampling(page: Page): Promise<ExecutionFooterSample[]> {
    return page.evaluate(() => {
        const win = window as unknown as {
            __execFooterSamples?: ExecutionFooterSample[];
            __stopExecFooterSampling?: () => void;
        };

        win.__stopExecFooterSampling?.();

        return win.__execFooterSamples ?? [];
    });
}

export async function macroHistoryCount(page: Page, macroId: number): Promise<number> {
    return page.evaluate(key => {
        const raw = window.localStorage.getItem(key);
        const parsed = raw ? (JSON.parse(raw) as unknown) : [];

        return Array.isArray(parsed) ? parsed.length : 0;
    }, `kami:macro-history:${macroId}`);
}
