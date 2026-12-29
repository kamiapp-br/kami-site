/// <reference lib="webworker" />
import type { MacroButton, MacroExecutionResult } from '../../shared/types/macro';
import type { SheetAttributes } from '../../shared/types/sheet';
import { executeMacro } from '../../shared/macros/interpreter';

export interface MacroWorkerRequest {
    button: MacroButton;
    sheet: SheetAttributes | null;
}

export interface MacroWorkerResponse {
    result?: MacroExecutionResult;
    error?: string;
}

self.onmessage = (event: MessageEvent<MacroWorkerRequest>): void => {
    const { button, sheet } = event.data;

    try {
        const result = executeMacro({ button, sheet: sheet ?? null });
        const response: MacroWorkerResponse = { result };

        self.postMessage(response);
    } catch {
        const response: MacroWorkerResponse = { error: 'Não foi possível executar o macro.' };

        self.postMessage(response);
    }
};
