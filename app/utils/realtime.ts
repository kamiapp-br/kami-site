import { io, type Socket } from 'socket.io-client';
import { readonly, ref } from 'vue';
import { REALTIME_PATH } from '~~/shared/constants/realtime';
import type {
    MacroExecutionAck,
    MacroExecutionFinishPayload,
    MacroExecutionFinishedEvent,
    MacroExecutionStartPayload,
    MacroExecutionStartedEvent,
    MacroExecutionStepEvent,
    MacroExecutionStepsPayload
} from '~~/shared/types/macro';
import type {
    ClientToServerEvents,
    MacroSubscribeResponse,
    ServerToClientEvents,
    SheetSubscribeResponse
} from '~~/shared/types/realtime';

export type RealtimeSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
export type RealtimeStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export interface MacroExecutionEventHandlers {
    started?: (event: MacroExecutionStartedEvent) => void;
    step?: (event: MacroExecutionStepEvent) => void;
    finished?: (event: MacroExecutionFinishedEvent) => void;
}

const SUBSCRIBE_TIMEOUT_MS = 5000;
const MACRO_ACK_TIMEOUT_MS = 5000;

let socket: RealtimeSocket | null = null;
let hasConnected = false;
const status = ref<RealtimeStatus>('connecting');

export const realtimeStatus = readonly(status);

export function getRealtimeSocket(): RealtimeSocket | null {
    return socket;
}

export function isRealtimeConnected(): boolean {
    return Boolean(socket?.connected);
}

export function connectRealtime(): RealtimeSocket | null {
    if (!import.meta.client) {
        return null;
    }

    if (socket) {
        if (!socket.connected) {
            status.value = hasConnected ? 'reconnecting' : 'connecting';
            socket.connect();
        } else {
            status.value = 'connected';
        }

        return socket;
    }

    status.value = 'connecting';
    socket = io({
        path: REALTIME_PATH,
        transports: ['websocket'],
        withCredentials: true,
        autoConnect: false,
        reconnection: true
    });

    socket.on('connect', () => {
        hasConnected = true;
        status.value = 'connected';
    });
    socket.on('disconnect', reason => {
        status.value =
            reason === 'io client disconnect' || reason === 'io server disconnect' ? 'offline' : 'reconnecting';
    });
    socket.on('connect_error', () => {
        status.value = hasConnected ? 'reconnecting' : 'offline';
    });
    socket.io.on('reconnect_attempt', () => {
        status.value = 'reconnecting';
    });
    socket.io.on('reconnect_failed', () => {
        status.value = 'offline';
    });

    socket.connect();

    return socket;
}

export function subscribeSheet(sheetId: number): Promise<boolean> {
    const current = socket;

    if (!current?.connected) {
        return Promise.resolve(false);
    }

    return new Promise(resolve => {
        const timer = setTimeout(() => resolve(false), SUBSCRIBE_TIMEOUT_MS);

        current.emit('sheet.subscribe', { sheetId }, response => {
            clearTimeout(timer);
            resolve(Boolean(response?.ok));
        });
    });
}

export function unsubscribeSheet(sheetId: number): void {
    if (socket?.connected) {
        socket.emit('sheet.unsubscribe', { sheetId });
    }
}

export function subscribePublicSheet(sheetId: number): Promise<SheetSubscribeResponse | null> {
    const current = socket;

    if (!current?.connected) {
        return Promise.resolve(null);
    }

    return new Promise(resolve => {
        const timer = setTimeout(() => resolve(null), SUBSCRIBE_TIMEOUT_MS);

        current.emit('public-sheet.subscribe', { sheetId }, response => {
            clearTimeout(timer);
            resolve(response ?? null);
        });
    });
}

export function unsubscribePublicSheet(sheetId: number): void {
    if (socket?.connected) {
        socket.emit('public-sheet.unsubscribe', { sheetId });
    }
}

export function subscribeMacro(macroId: number): Promise<MacroSubscribeResponse | null> {
    const current = socket;

    if (!current?.connected) {
        return Promise.resolve(null);
    }

    return new Promise(resolve => {
        const timer = setTimeout(() => resolve(null), SUBSCRIBE_TIMEOUT_MS);

        current.emit('macro.subscribe', { macroId }, response => {
            clearTimeout(timer);
            resolve(response ?? null);
        });
    });
}

export function unsubscribeMacro(macroId: number): void {
    if (socket?.connected) {
        socket.emit('macro.unsubscribe', { macroId });
    }
}

function emitMacroWithAck(
    sender: (current: RealtimeSocket, callback: (response: MacroExecutionAck) => void) => void
): Promise<MacroExecutionAck> {
    const current = socket;

    if (!current?.connected) {
        return Promise.resolve({ ok: false });
    }

    return new Promise(resolve => {
        const timer = setTimeout(() => resolve({ ok: false }), MACRO_ACK_TIMEOUT_MS);

        sender(current, response => {
            clearTimeout(timer);
            resolve(response ?? { ok: false });
        });
    });
}

export function publishMacroExecutionStart(payload: MacroExecutionStartPayload): Promise<MacroExecutionAck> {
    return emitMacroWithAck((current, callback) => {
        current.emit('macro.execution.started', payload, callback);
    });
}

/** Envia um lote de passos com os metadados da seção, macro e botão. */
export function publishMacroExecutionSteps(payload: MacroExecutionStepsPayload): Promise<MacroExecutionAck> {
    return emitMacroWithAck((current, callback) => {
        current.emit('macro.execution.step', payload, callback);
    });
}

export function publishMacroExecutionFinish(payload: MacroExecutionFinishPayload): Promise<MacroExecutionAck> {
    return emitMacroWithAck((current, callback) => {
        current.emit('macro.execution.finished', payload, callback);
    });
}

export function onMacroExecutionEvents(handlers: MacroExecutionEventHandlers): () => void {
    const current = socket;

    if (!current) {
        return () => undefined;
    }

    const handleStarted = (event: MacroExecutionStartedEvent): void => {
        handlers.started?.(event);
    };
    const handleStep = (event: MacroExecutionStepEvent): void => {
        handlers.step?.(event);
    };
    const handleFinished = (event: MacroExecutionFinishedEvent): void => {
        handlers.finished?.(event);
    };

    if (handlers.started) {
        current.on('macro.execution.started', handleStarted);
    }

    if (handlers.step) {
        current.on('macro.execution.step', handleStep);
    }

    if (handlers.finished) {
        current.on('macro.execution.finished', handleFinished);
    }

    return () => {
        if (handlers.started) {
            current.off('macro.execution.started', handleStarted);
        }

        if (handlers.step) {
            current.off('macro.execution.step', handleStep);
        }

        if (handlers.finished) {
            current.off('macro.execution.finished', handleFinished);
        }
    };
}

export function disconnectRealtime(): void {
    socket?.disconnect();
    socket = null;
    hasConnected = false;
    status.value = 'offline';
}
