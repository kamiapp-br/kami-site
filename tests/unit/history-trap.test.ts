import { afterEach, describe, expect, it, vi } from 'vitest';

interface HistoryEntry {
    state: Record<string, unknown> | null;
    url: string;
}

interface FakeBrowser {
    window: Window;
    entries: HistoryEntry[];
    index: () => number;
    backCalls: () => number;
    pushRoute: (url: string, position: number) => void;
    flush: () => Promise<void>;
}

function createFakeBrowser(): FakeBrowser {
    const entries: HistoryEntry[] = [{ state: { position: 1, current: '/painel' }, url: 'http://test/painel' }];
    let index = 0;
    let backs = 0;
    const listeners = new Map<string, Set<(event: PopStateEvent) => void>>();
    const location = { href: entries[0]!.url };

    // O navegador real dispara `popstate` de forma assíncrona depois de
    // `history.back()`/`forward()`; o fake usa microtarefa para reproduzir isso.
    const dispatchPopState = (): void => {
        queueMicrotask(() => {
            const event = { state: entries[index]?.state ?? null } as PopStateEvent;

            for (const listener of listeners.get('popstate') ?? []) {
                listener(event);
            }
        });
    };

    const history = {
        get state() {
            return entries[index]?.state ?? null;
        },
        get length() {
            return entries.length;
        },
        pushState(state: Record<string, unknown> | null, _title: string, url?: string | URL | null) {
            entries.splice(index + 1);
            const nextUrl = url ? String(url) : location.href;

            entries.push({ state, url: nextUrl });
            index += 1;
            location.href = nextUrl;
        },
        replaceState(state: Record<string, unknown> | null, _title: string, url?: string | URL | null) {
            const nextUrl = url ? String(url) : location.href;

            entries[index] = { state, url: nextUrl };
            location.href = nextUrl;
        },
        back() {
            backs += 1;

            if (index > 0) {
                index -= 1;
                location.href = entries[index]!.url;
                dispatchPopState();
            }
        },
        forward() {
            if (index < entries.length - 1) {
                index += 1;
                location.href = entries[index]!.url;
                dispatchPopState();
            }
        }
    };

    const fakeWindow = {
        history,
        location,
        addEventListener(type: string, listener: (event: PopStateEvent) => void) {
            if (!listeners.has(type)) {
                listeners.set(type, new Set());
            }
            listeners.get(type)!.add(listener);
        }
    } as unknown as Window;

    return {
        window: fakeWindow,
        entries,
        index: () => index,
        backCalls: () => backs,
        flush: () => new Promise<void>(resolve => setTimeout(resolve, 0)),
        pushRoute(url: string, position: number) {
            history.pushState({ position, current: url }, '', url);
        }
    };
}

async function loadTrap() {
    vi.resetModules();
    return import('../../app/utils/history-trap');
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('armadilha de histórico dos overlays', () => {
    it('preserva o history.state do router e o BACK fecha o overlay sem sair da página', async () => {
        const browser = createFakeBrowser();

        vi.stubGlobal('window', browser.window);
        const { trapOverlayHistory, OVERLAY_TRAP_STATE_KEY } = await loadTrap();
        const onBack = vi.fn(() => true);
        const trap = trapOverlayHistory(onBack);

        expect(browser.window.history.state).toEqual({
            position: 1,
            current: '/painel',
            [OVERLAY_TRAP_STATE_KEY]: trap.id
        });

        browser.window.history.back();
        await browser.flush();

        expect(onBack).toHaveBeenCalledTimes(1);
        expect(browser.window.location.href).toBe('http://test/painel');
        expect(browser.index()).toBe(0);

        trap.release();
        await browser.flush();

        expect(onBack).toHaveBeenCalledTimes(1);
        expect(browser.backCalls()).toBe(1);
    });

    it('release programático consome a entrada empilhada e suprime o popstate', async () => {
        const browser = createFakeBrowser();

        vi.stubGlobal('window', browser.window);
        const { trapOverlayHistory, OVERLAY_TRAP_STATE_KEY } = await loadTrap();
        const trap = trapOverlayHistory(vi.fn());

        expect(browser.index()).toBe(1);
        trap.release();
        await browser.flush();

        expect(browser.index()).toBe(0);
        expect(browser.window.history.state).toEqual({ position: 1, current: '/painel' });
        expect(OVERLAY_TRAP_STATE_KEY in (browser.window.history.state ?? {})).toBe(false);
    });

    it('não desfaz navegação SPA quando o overlay desmonta pela troca de rota', async () => {
        const browser = createFakeBrowser();

        vi.stubGlobal('window', browser.window);
        const { trapOverlayHistory } = await loadTrap();
        const trap = trapOverlayHistory(vi.fn());

        browser.pushRoute('/tutoriais/condicao-e-resultado', 2);
        const backsBeforeRelease = browser.backCalls();
        trap.release();
        await browser.flush();

        expect(browser.backCalls()).toBe(backsBeforeRelease);
        expect(browser.window.location.href).toBe('/tutoriais/condicao-e-resultado');
        expect(browser.window.history.state).toEqual({
            position: 2,
            current: '/tutoriais/condicao-e-resultado'
        });
    });

    it('mantém a armadilha ativa e repõe a entrada quando o overlay recusa fechar', async () => {
        const browser = createFakeBrowser();

        vi.stubGlobal('window', browser.window);
        const { trapOverlayHistory, OVERLAY_TRAP_STATE_KEY } = await loadTrap();
        const onBack = vi.fn<() => boolean | void>().mockReturnValueOnce(false).mockReturnValueOnce(true);
        const trap = trapOverlayHistory(onBack);

        browser.window.history.back();
        await browser.flush();

        expect(onBack).toHaveBeenCalledTimes(1);
        expect(browser.index()).toBe(1);
        expect(browser.window.history.state).toEqual({
            position: 1,
            current: '/painel',
            [OVERLAY_TRAP_STATE_KEY]: trap.id
        });

        browser.window.history.back();
        await browser.flush();

        expect(onBack).toHaveBeenCalledTimes(2);
        expect(browser.index()).toBe(0);
    });

    it('recusa de BACK seguida de release programático consome a entrada sem chamar onBack de novo', async () => {
        const browser = createFakeBrowser();

        vi.stubGlobal('window', browser.window);
        const { trapOverlayHistory, OVERLAY_TRAP_STATE_KEY } = await loadTrap();
        const onBack = vi.fn(() => false);
        const trap = trapOverlayHistory(onBack);

        browser.window.history.back();
        await browser.flush();

        expect(browser.index()).toBe(1);

        trap.release();
        await browser.flush();

        expect(onBack).toHaveBeenCalledTimes(1);
        expect(browser.index()).toBe(0);
        expect(browser.window.history.state).toEqual({ position: 1, current: '/painel' });
        expect(OVERLAY_TRAP_STATE_KEY in (browser.window.history.state ?? {})).toBe(false);
    });

    it('fecha overlays aninhados em LIFO: cada BACK atende só o topo', async () => {
        const browser = createFakeBrowser();

        vi.stubGlobal('window', browser.window);
        const { trapOverlayHistory, OVERLAY_TRAP_STATE_KEY } = await loadTrap();
        const onBackFirst = vi.fn(() => true);
        const onBackSecond = vi.fn(() => true);
        const first = trapOverlayHistory(onBackFirst);
        const second = trapOverlayHistory(onBackSecond);

        expect(browser.index()).toBe(2);
        expect(browser.window.history.state).toEqual({
            position: 1,
            current: '/painel',
            [OVERLAY_TRAP_STATE_KEY]: second.id
        });

        browser.window.history.back();
        await browser.flush();

        expect(onBackSecond).toHaveBeenCalledTimes(1);
        expect(onBackFirst).not.toHaveBeenCalled();
        expect(browser.index()).toBe(1);
        expect(browser.window.history.state).toEqual({
            position: 1,
            current: '/painel',
            [OVERLAY_TRAP_STATE_KEY]: first.id
        });

        browser.window.history.back();
        await browser.flush();

        expect(onBackFirst).toHaveBeenCalledTimes(1);
        expect(browser.index()).toBe(0);
        expect(browser.window.history.state).toEqual({ position: 1, current: '/painel' });
    });

    it('liberar overlay que não é o topo não fecha o de cima nem mexe no histórico', async () => {
        const browser = createFakeBrowser();

        vi.stubGlobal('window', browser.window);
        const { trapOverlayHistory, OVERLAY_TRAP_STATE_KEY } = await loadTrap();
        const onBackFirst = vi.fn(() => true);
        const onBackSecond = vi.fn(() => true);
        const first = trapOverlayHistory(onBackFirst);
        const second = trapOverlayHistory(onBackSecond);

        first.release();
        await browser.flush();

        expect(browser.backCalls()).toBe(0);
        expect(browser.index()).toBe(2);
        expect(browser.window.history.state).toEqual({
            position: 1,
            current: '/painel',
            [OVERLAY_TRAP_STATE_KEY]: second.id
        });

        browser.window.history.back();
        await browser.flush();

        expect(onBackSecond).toHaveBeenCalledTimes(1);
        expect(onBackFirst).not.toHaveBeenCalled();
        expect(browser.index()).toBe(1);

        browser.window.history.back();
        await browser.flush();

        expect(browser.index()).toBe(0);
        expect(onBackFirst).not.toHaveBeenCalled();

        browser.window.history.forward();
        await browser.flush();

        expect(browser.window.history.state).toEqual({ position: 1, current: '/painel' });
        expect(OVERLAY_TRAP_STATE_KEY in (browser.window.history.state ?? {})).toBe(false);
    });

    it('limpa a marca órfã ao cair numa entrada antiga do trap sem overlay ativo', async () => {
        const browser = createFakeBrowser();

        vi.stubGlobal('window', browser.window);
        const { trapOverlayHistory, OVERLAY_TRAP_STATE_KEY } = await loadTrap();
        const trap = trapOverlayHistory(vi.fn());

        trap.release();
        await browser.flush();
        browser.window.history.forward();
        await browser.flush();

        expect(browser.window.history.state).toEqual({ position: 1, current: '/painel' });
        expect(OVERLAY_TRAP_STATE_KEY in (browser.window.history.state ?? {})).toBe(false);
    });
});
