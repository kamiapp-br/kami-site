import { MACRO_EXECUTION_TIMEOUT_MS } from '~~/shared/constants/macro';
import { macroButtonSchema } from '~~/shared/macros/program';
import type { MacroButton, MacroExecutionResult } from '~~/shared/types/macro';
import type { SheetAttributes } from '~~/shared/types/sheet';
import { historyEntryFromResult, recordMacroHistory } from './macro-history';

export interface MacroExecutionInput {
    button: MacroButton;
    sheet?: SheetAttributes | null;
    macroId?: number;
    executionId?: string;
}

export interface MacroExecutionOutcome {
    status: 'ok' | 'error' | 'cancelled' | 'timeout';
    result?: MacroExecutionResult;
    error?: string;
}

export interface MacroExecutionOptions {
    timeoutMs?: number;
    onProgress?: (status: MacroExecutionOutcome['status']) => void;
}

export interface MacroExecutionHandle extends Promise<MacroExecutionOutcome> {
    promise: Promise<MacroExecutionOutcome>;
    cancel: () => void;
}

interface WorkerResponse {
    result?: MacroExecutionResult;
    error?: string;
}

type ParsedButton = { button: MacroButton } | { error: string };

function parseButton(button: MacroButton): ParsedButton {
    const parsed = macroButtonSchema.safeParse(button);

    if (parsed.success) {
        // O resultado do Zod é um objeto simples novo (sem Proxies do Vue),
        // seguro para postMessage ao worker.
        return { button: parsed.data };
    }

    const issue = parsed.error.issues[0];

    return { error: issue ? `Botão inválido: ${issue.message}` : 'Botão inválido.' };
}

function cloneSheet(sheet: SheetAttributes | null | undefined): SheetAttributes | null {
    if (!sheet) {
        return null;
    }

    // Ficha vinda de estado reativo do Vue é Proxy e não é clonável pelo
    // postMessage; a ida e volta pelo JSON produz objeto simples.
    return JSON.parse(JSON.stringify(sheet)) as SheetAttributes;
}

/**
 * Executa um botão Macro num Web Worker dedicado. O interpretador roda fora
 * da main thread; timeout ou cancelamento encerram o worker em vez de
 * esperar a execução terminar. Sem `Worker` (navegador antigo ou SSR), cai
 * para uma importação dinâmica tardia na main thread, ainda limitada pelos
 * tetos do interpretador — esse caminho nunca é o padrão em navegador atual.
 */
export function runMacroExecution(
    input: MacroExecutionInput,
    options: MacroExecutionOptions = {}
): MacroExecutionHandle {
    const timeoutMs = options.timeoutMs ?? MACRO_EXECUTION_TIMEOUT_MS;
    let worker: Worker | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let settled = false;
    let resolvePromise: (outcome: MacroExecutionOutcome) => void = () => undefined;

    const promise = new Promise<MacroExecutionOutcome>(resolve => {
        resolvePromise = resolve;
    });

    function finish(outcome: MacroExecutionOutcome): void {
        if (settled) {
            return;
        }

        if (
            outcome.status === 'ok' &&
            outcome.result &&
            input.macroId !== undefined &&
            Number.isInteger(input.macroId) &&
            input.macroId > 0
        ) {
            recordMacroHistory(
                input.macroId,
                historyEntryFromResult(input.button, outcome.result, Date.now(), input.executionId)
            );
        }

        settled = true;

        if (timer !== null) {
            clearTimeout(timer);
            timer = null;
        }

        if (worker) {
            worker.terminate();
            worker = null;
        }

        options.onProgress?.(outcome.status);
        resolvePromise(outcome);
    }

    function cancel(): void {
        finish({ status: 'cancelled', error: 'Execução cancelada.' });
    }

    const handle: MacroExecutionHandle = {
        promise,
        cancel,
        then: promise.then.bind(promise),
        catch: promise.catch.bind(promise),
        finally: promise.finally.bind(promise),
        [Symbol.toStringTag]: 'Promise'
    };

    const parsed = parseButton(input.button);

    if ('error' in parsed) {
        finish({ status: 'error', error: parsed.error });

        return handle;
    }

    const parsedButton = parsed.button;
    let clonedSheet: SheetAttributes | null;

    try {
        clonedSheet = cloneSheet(input.sheet);
    } catch {
        finish({ status: 'error', error: 'Não foi possível iniciar a execução do macro.' });

        return handle;
    }

    if (typeof Worker === 'undefined') {
        // Fallback tardio: adia para o próximo tick e usa import dinâmico para
        // não embutir o interpretador no bundle principal.
        timer = setTimeout(() => {
            void import('~~/shared/macros/interpreter')
                .then(({ executeMacro }) => {
                    if (settled) {
                        return;
                    }

                    try {
                        const result = executeMacro({ button: parsedButton, sheet: clonedSheet });

                        finish(
                            result.status === 'ok'
                                ? { status: 'ok', result }
                                : {
                                      status: 'error',
                                      result,
                                      error: result.error ?? 'Não foi possível executar o macro.'
                                  }
                        );
                    } catch {
                        finish({ status: 'error', error: 'Não foi possível executar o macro.' });
                    }
                })
                .catch(() => {
                    finish({ status: 'error', error: 'Não foi possível executar o macro.' });
                });
        }, 10);
    } else {
        try {
            worker = new Worker(new URL('../workers/macro-executor.worker.ts', import.meta.url), { type: 'module' });
        } catch {
            worker = null;
        }

        if (!worker) {
            timer = setTimeout(() => {
                finish({ status: 'error', error: 'Não foi possível iniciar a execução do macro.' });
            }, 10);
        } else {
            const activeWorker = worker;

            activeWorker.onmessage = (event: MessageEvent<WorkerResponse>): void => {
                const response = event.data;

                if (response.result) {
                    finish(
                        response.result.status === 'ok'
                            ? { status: 'ok', result: response.result }
                            : {
                                  status: 'error',
                                  result: response.result,
                                  error: response.result.error ?? 'Não foi possível executar o macro.'
                              }
                    );
                    return;
                }

                finish({ status: 'error', error: response.error ?? 'Não foi possível executar o macro.' });
            };
            activeWorker.onerror = (): void => {
                finish({ status: 'error', error: 'Não foi possível executar o macro.' });
            };

            try {
                activeWorker.postMessage({ button: parsedButton, sheet: clonedSheet });
            } catch {
                // Nunca ficar preso em "EXECUTANDO…": encerra e reporta erro.
                finish({ status: 'error', error: 'Não foi possível iniciar a execução do macro.' });

                return handle;
            }

            timer = setTimeout(() => {
                finish({ status: 'timeout', error: 'Tempo limite de execução excedido.' });
            }, timeoutMs);
        }
    }

    return handle;
}
