import type { AuthUser } from './auth';
import type {
    MacroExecutionAck,
    MacroExecutionFinishPayload,
    MacroExecutionFinishedEvent,
    MacroExecutionStartPayload,
    MacroExecutionStartedEvent,
    MacroExecutionStepEvent,
    MacroExecutionStepsPayload
} from './macro';
import type { RealtimeServiceRoom } from '../constants/realtime';

export type SheetRealtimeEventType =
    'sheet.created' | 'sheet.updated' | 'sheet.deleted' | 'sheet.unpublished' | 'sheet.access_changed';

/**
 * Minimal payload for every sheet event. Consumers must fetch the canonical
 * sheet state from the database/API when they need the content.
 */
export interface SheetDeletedIrtMessage {
    channelId: string;
    messageId: string;
}

export interface SheetRealtimeEvent {
    id: string;
    type: SheetRealtimeEventType;
    occurredAt: string;
    resource: 'sheet';
    resourceId: number;
    userId: number;
    version: string;
    name?: string;
    /**
     * Presente em `sheet.deleted`: vínculos IRT que existiam antes de a ficha
     * ser apagada. O bot usa esses ids para remover o botão das mensagens.
     */
    irtSheets?: SheetDeletedIrtMessage[];
}

export interface SheetSubscribePayload {
    sheetId: number;
}

export interface SheetSubscribeResponse {
    ok: boolean;
    code?: 'invalid_sheet' | 'sheet_not_found' | 'sheet_password_required' | 'too_many_subscriptions';
}

export interface UserLinkedRealtimeEvent {
    id: string;
    type: 'user.linked';
    occurredAt: string;
    resource: 'user';
    resourceId: number;
    discordId: string;
    discordUsername: string | null;
}

export type MacroRealtimeEventType = 'macro.updated' | 'macro.deleted';

/** Minimal payload for macro document changes; clients refetch the canonical state. */
export interface MacroRealtimeEvent {
    id: string;
    type: MacroRealtimeEventType;
    occurredAt: string;
    resource: 'macro';
    resourceId: number;
    userId: number;
    version?: string;
    name?: string;
}

export interface MacroSubscribePayload {
    macroId: number;
}

export interface MacroSubscribeResponse {
    ok: boolean;
    code?: 'invalid_macro' | 'macro_not_found' | 'too_many_subscriptions' | 'rate_limited' | 'subscription_cancelled';
}

export interface UserMergedRealtimeEvent {
    id: string;
    type: 'user.merged';
    occurredAt: string;
    resource: 'user';
    resourceId: number;
    fromUserId: number;
    toUserId: number;
    discordId: string;
}

/** Events emitted by the server to site users and service consumers. */
export interface ServerToClientEvents {
    'sheet.created': (event: SheetRealtimeEvent) => void;
    'sheet.updated': (event: SheetRealtimeEvent) => void;
    'sheet.deleted': (event: SheetRealtimeEvent) => void;
    'sheet.unpublished': (event: SheetRealtimeEvent) => void;
    'sheet.access_changed': (event: SheetRealtimeEvent) => void;
    'user.linked': (event: UserLinkedRealtimeEvent) => void;
    'user.merged': (event: UserMergedRealtimeEvent) => void;
    'macro.updated': (event: MacroRealtimeEvent) => void;
    'macro.deleted': (event: MacroRealtimeEvent) => void;
    'macro.execution.started': (event: MacroExecutionStartedEvent) => void;
    'macro.execution.step': (event: MacroExecutionStepEvent) => void;
    'macro.execution.finished': (event: MacroExecutionFinishedEvent) => void;
}

/** Events accepted from browser clients. */
export interface ClientToServerEvents {
    'sheet.subscribe': (payload: SheetSubscribePayload, callback: (response: SheetSubscribeResponse) => void) => void;
    'sheet.unsubscribe': (payload: SheetSubscribePayload) => void;
    'public-sheet.subscribe': (
        payload: SheetSubscribePayload,
        callback: (response: SheetSubscribeResponse) => void
    ) => void;
    'public-sheet.unsubscribe': (payload: SheetSubscribePayload) => void;
    'macro.subscribe': (payload: MacroSubscribePayload, callback: (response: MacroSubscribeResponse) => void) => void;
    'macro.unsubscribe': (payload: MacroSubscribePayload) => void;
    'macro.execution.started': (
        payload: MacroExecutionStartPayload,
        callback?: (response: MacroExecutionAck) => void
    ) => void;
    'macro.execution.step': (
        payload: MacroExecutionStepsPayload,
        callback?: (response: MacroExecutionAck) => void
    ) => void;
    'macro.execution.finished': (
        payload: MacroExecutionFinishPayload,
        callback?: (response: MacroExecutionAck) => void
    ) => void;
}

export interface AbuseBlocklistChange {
    ipHash: string;
    blockedUntil: string | null;
}

export interface InterServerEvents {
    'abuse.blocklist.changed': (change: AbuseBlocklistChange) => void;
}

export interface RealtimeSocketData {
    kind: 'user' | 'public' | 'service';
    user?: AuthUser;
    rooms?: RealtimeServiceRoom[];
    /** Hash da sessão usada no handshake, para revalidar e revogar o socket. */
    sessionTokenHash?: string;
}
