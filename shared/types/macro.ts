import type { DiceRollResult } from '../macros/dice';
import type { SheetAttributeType, SheetAttributes, SheetDetail } from './sheet';

export type { DiceRollResult, DiceTermResult, DiceRng } from '../macros/dice';

export interface MacroAttrRef {
    section: string;
    attribute: string;
}

export type MacroAttrProp = 'value' | 'actual' | 'min' | 'max' | 'count';
export type MacroScalar = number | string | boolean;
export type MacroArithOp = '+' | '-' | '*' | '/' | '%';
export type MacroCompareOp = '==' | '!=' | '>' | '>=' | '<' | '<=';
export type MacroLogicOp = 'and' | 'or';
export type MacroUnaryOp = 'not' | 'neg' | 'abs' | 'round' | 'floor' | 'ceil';

export type MacroValue =
    | { t: 'num'; v: number }
    | { t: 'text'; v: string }
    | { t: 'bool'; v: boolean }
    | { t: 'var'; name: string }
    | { t: 'roll'; formula: string }
    | { t: 'attr'; target: MacroAttrRef; prop?: MacroAttrProp }
    | { t: 'math'; op: MacroArithOp; l: MacroValue; r: MacroValue }
    | { t: 'compare'; op: MacroCompareOp; l: MacroValue; r: MacroValue }
    | { t: 'logic'; op: MacroLogicOp; l: MacroValue; r: MacroValue }
    | { t: 'unary'; op: MacroUnaryOp; v: MacroValue }
    | { t: 'minmax'; op: 'min' | 'max'; l: MacroValue; r: MacroValue }
    | { t: 'concat'; sep: string; parts: MacroValue[] }
    | { t: 'convert'; to: 'number' | 'text' | 'bool'; v: MacroValue };

export type MacroBlock =
    | { t: 'set_var'; name: string; value: MacroValue }
    | { t: 'result'; value: MacroValue }
    | { t: 'say'; value: MacroValue }
    | { t: 'set_text'; target: MacroAttrRef; value: MacroValue }
    | { t: 'set_number'; target: MacroAttrRef; value: MacroValue }
    | { t: 'add_number'; target: MacroAttrRef; value: MacroValue }
    | { t: 'subtract_number'; target: MacroAttrRef; value: MacroValue }
    | { t: 'set_image'; target: MacroAttrRef; value: MacroValue }
    | { t: 'add_item'; target: MacroAttrRef; name: MacroValue; quantity?: MacroValue }
    | { t: 'remove_item'; target: MacroAttrRef; name: MacroValue }
    | { t: 'set_item_quantity'; target: MacroAttrRef; name: MacroValue; quantity: MacroValue }
    | { t: 'set_list'; target: MacroAttrRef; items: MacroValue[] }
    | { t: 'set_bar'; target: MacroAttrRef; value: MacroValue }
    | { t: 'add_bar'; target: MacroAttrRef; value: MacroValue }
    | { t: 'subtract_bar'; target: MacroAttrRef; value: MacroValue }
    | { t: 'toggle_status'; target: MacroAttrRef; item: MacroValue }
    | { t: 'set_status'; target: MacroAttrRef; item: MacroValue; active: MacroValue }
    | { t: 'set_table_cell'; target: MacroAttrRef; row: MacroValue; column: MacroValue; value: MacroValue }
    | { t: 'set_table'; target: MacroAttrRef; rows: MacroValue[][] }
    | { t: 'if'; cond: MacroValue; then: MacroBlock[]; else?: MacroBlock[] }
    | { t: 'repeat'; times: MacroValue; body: MacroBlock[] }
    | { t: 'repeat_while'; cond: MacroValue; body: MacroBlock[] };

export type MacroButtonMode = 'formula' | 'blocks';

export interface MacroButton {
    id: string;
    name: string;
    blocks: MacroBlock[];
    /** Texto original quando o botão está em modo fórmula; ausente no modo blocos. */
    formula?: string;
}

export interface MacroDocument {
    version: 1;
    buttons: MacroButton[];
}

export interface MacroListItem {
    id: number;
    userId: number;
    name: string;
    isPublic: boolean;
    hasPassword: boolean;
    buttonCount: number;
    updatedAt: string;
    createdAt: string;
}

export interface MacroDetail {
    id: number;
    userId: number;
    name: string;
    isPublic: boolean;
    hasPassword: boolean;
    document: MacroDocument;
    /** Versão otimista (`last_use` em milissegundos), usada em PATCH. */
    version: string;
    createdAt: string;
    updatedAt: string;
    /** Preenchido apenas na visão pública/por link. */
    creatorName?: string | null;
    /** `true` quando quem pediu é o dono autenticado. */
    isOwner?: boolean;
}

export interface MacroQuota {
    used: number;
    /** `null` quando a conta é premium. */
    limit: number | null;
    remaining: number | null;
    isPremium: boolean;
    canCreate: boolean;
}

export interface MacroReference {
    sheetId: number;
    sheetName: string;
    sectionName: string;
}

export type MacroErrorCode =
    | 'invalid_macro'
    | 'macro_not_found'
    | 'macro_conflict'
    | 'macro_name_taken'
    | 'macro_limit_reached'
    | 'macro_in_use'
    | 'macro_password_required'
    | 'invalid_password'
    | 'sheet_not_found'
    | 'sheet_conflict'
    | 'sheet_name_taken'
    | 'sheet_limit_reached'
    | 'macro_clone_confirmation_required'
    | 'rate_limited'
    | 'unauthenticated';

export interface MacroErrorResponse {
    message: string;
    code?: MacroErrorCode;
    references?: MacroReference[];
    retryAfterSeconds?: number;
}

export interface MacroCreateInput {
    name: string;
}

export interface MacroUpdateInput {
    name?: string;
    document?: MacroDocument;
    version: string;
}

export interface MacroSharingInput {
    version: string;
    isPublic: boolean;
    /** `undefined` mantém a senha atual; `null` ou vazio remove. */
    password?: string | null;
}

export interface MacroDeleteInput {
    version: string;
    confirmReferences?: boolean;
}

export interface MacroCloneInput {
    name?: string;
}

export interface MacroUseResponse {
    references: MacroReference[];
}

export interface MacroSheetCloneInput {
    name: string;
    confirmMacroClones?: boolean;
}

export interface MacroSheetCloneResponse {
    sheet: SheetDetail;
    clonedMacros: MacroListItem[];
    /** Referências Macro da origem que não foram copiadas (privadas/protegidas/ausentes). */
    omittedMacros?: number;
}

export type MacroTraceKind = 'step' | 'roll' | 'branch' | 'loop' | 'say' | 'result' | 'change' | 'error';

export interface MacroTraceEntry {
    index: number;
    kind: MacroTraceKind;
    text: string;
    detail?: string;
    value?: string;
}

export interface MacroChange {
    section: string;
    attribute: string;
    type: SheetAttributeType;
    before: string;
    after: string;
}

export type MacroExecutionStatus = 'running' | 'ok' | 'error' | 'cancelled' | 'timeout';

export interface MacroExecutionResult {
    status: 'ok' | 'error';
    steps: number;
    resultText: string;
    resultValue?: MacroScalar;
    roll?: DiceRollResult;
    trace: MacroTraceEntry[];
    changes: MacroChange[];
    /** Cópia completa da ficha com as alterações aplicadas; ausente sem ficha ou em erro. */
    attributes?: SheetAttributes;
    error?: string;
}

export type MacroExecutionEventType = 'macro.execution.started' | 'macro.execution.step' | 'macro.execution.finished';

export interface MacroExecutionEventBase {
    id: string;
    executionId: string;
    sheetId: number;
    sectionName: string;
    macroId: number;
    macroName: string;
    buttonId: string;
    buttonName: string;
    occurredAt: string;
}

export interface MacroExecutionStartedEvent extends MacroExecutionEventBase {
    type: 'macro.execution.started';
    mode: MacroButtonMode;
}

export interface MacroExecutionStepEvent extends MacroExecutionEventBase {
    type: 'macro.execution.step';
    steps: MacroTraceEntry[];
}

export interface MacroExecutionFinishedEvent extends MacroExecutionEventBase {
    type: 'macro.execution.finished';
    status: MacroExecutionStatus;
    steps: number;
    resultText: string;
    resultValue?: MacroScalar;
    roll?: DiceRollResult;
    changes: MacroChange[];
    trace: MacroTraceEntry[];
    error?: string;
}

export interface MacroExecutionStartPayload {
    executionId: string;
    sheetId: number;
    sectionName: string;
    macroId: number;
    macroName: string;
    buttonId: string;
    buttonName: string;
    mode: MacroButtonMode;
}

export interface MacroExecutionStepsPayload {
    executionId: string;
    sheetId: number;
    sectionName: string;
    macroId: number;
    macroName: string;
    buttonId: string;
    buttonName: string;
    steps: MacroTraceEntry[];
}

export interface MacroExecutionFinishPayload {
    executionId: string;
    sheetId: number;
    sectionName: string;
    macroId: number;
    macroName: string;
    buttonId: string;
    buttonName: string;
    status: MacroExecutionStatus;
    steps: number;
    resultText: string;
    resultValue?: MacroScalar;
    roll?: DiceRollResult;
    changes: MacroChange[];
    trace: MacroTraceEntry[];
    error?: string;
}

export interface MacroExecutionAck {
    ok: boolean;
    code?: 'invalid_payload' | 'sheet_not_found' | 'rate_limited';
}
