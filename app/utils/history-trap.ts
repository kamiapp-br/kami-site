/**
 * Armadilha do botão voltar para overlays com estado/perda (sheets, editor de
 * botão e modal de reporte): empilha uma entrada de histórico ao abrir para o
 * BACK do Android fechar somente o overlay, em vez de sair da página.
 *
 * Uso: `const trap = trapOverlayHistory(() => this.close())` ao abrir e
 * `trap.release()` ao fechar por botão/Escape/desmontagem. Quando o BACK
 * consome a entrada, `release()` vira no-op (a pilha já voltou). Overlays
 * aninhados são atendidos em ordem LIFO: só o topo da pilha responde a cada
 * `popstate`; liberar um overlay que não é o topo apenas o remove da pilha
 * (o histórico do navegador não permite apagar uma entrada do meio).
 *
 * A entrada empilhada preserva o `history.state` existente (vue-router inclui
 * `position`, `current`, `back` e `forward`) e só acrescenta `__kamiTrapId`.
 * `release()` só chama `history.back()` quando a entrada atual ainda é a deste
 * trap — assim uma navegação SPA que desmonta o overlay não é desfeita.
 */

export type OverlayBackHandler = () => boolean | void;

export interface OverlayHistoryTrap {
    id: string;
    release(): void;
}

export const OVERLAY_TRAP_STATE_KEY = '__kamiTrapId';

interface TrapEntry {
    id: string;
    onBack: OverlayBackHandler;
    active: boolean;
}

const stack: TrapEntry[] = [];
let suppressPopstateCount = 0;
let listening = false;
let trapSequence = 0;

function currentTrapId(): string | null {
    const state = window.history.state as Record<string, unknown> | null | undefined;
    const value = state?.[OVERLAY_TRAP_STATE_KEY];

    return typeof value === 'string' ? value : null;
}

function pushTrapEntry(id: string): void {
    const current = (window.history.state ?? {}) as Record<string, unknown>;

    window.history.pushState({ ...current, [OVERLAY_TRAP_STATE_KEY]: id }, '', window.location.href);
}

function removeFromStack(entry: TrapEntry): void {
    const index = stack.indexOf(entry);

    if (index >= 0) {
        stack.splice(index, 1);
    }
}

function cleanOrphanTrapState(): void {
    const state = window.history.state as Record<string, unknown> | null | undefined;

    if (!state || !(OVERLAY_TRAP_STATE_KEY in state)) {
        return;
    }

    const next = { ...state };

    delete next[OVERLAY_TRAP_STATE_KEY];
    window.history.replaceState(next, '', window.location.href);
}

function handlePopState(): void {
    if (suppressPopstateCount > 0) {
        suppressPopstateCount -= 1;
        return;
    }

    const top = stack[stack.length - 1];

    if (!top?.active) {
        cleanOrphanTrapState();
        return;
    }

    // `false` significa que o overlay recusou fechar (ex.: envio em andamento):
    // mantém a armadilha ativa e repõe a entrada no histórico.
    if (top.onBack() === false) {
        pushTrapEntry(top.id);
        return;
    }

    if (top.active) {
        top.active = false;
        removeFromStack(top);
    }
}

function ensureListener(): void {
    if (listening || typeof window === 'undefined') {
        return;
    }

    window.addEventListener('popstate', handlePopState);
    listening = true;
}

export function trapOverlayHistory(onBack: OverlayBackHandler): OverlayHistoryTrap {
    trapSequence += 1;
    const id = `trap-${Date.now().toString(36)}-${trapSequence}`;
    const entry: TrapEntry = { id, onBack, active: true };

    stack.push(entry);
    ensureListener();
    pushTrapEntry(id);

    return {
        id,
        release(): void {
            if (!entry.active) {
                return;
            }

            const wasTop = stack[stack.length - 1] === entry;
            entry.active = false;
            removeFromStack(entry);

            // Fecha programaticamente: consome a entrada empilhada apenas se o
            // navegador ainda estiver nela. Se o overlay desmontou porque a rota
            // mudou (link SPA), a entrada atual é a da nova página e não se
            // chama history.back() para não desfazer a navegação.
            if (wasTop && currentTrapId() === id) {
                suppressPopstateCount += 1;
                window.history.back();
            }
        }
    };
}
