/** Tempo de vida do registro efêmero de uma execução de macro no realtime. */
export const MACRO_EXECUTION_REGISTRY_TTL_MS = 5 * 60 * 1000;

/** Teto de execuções registradas simultaneamente no processo. */
export const MACRO_EXECUTION_REGISTRY_MAX_ENTRIES = 2000;

/** Teto de execuções ativas por usuário (agregando todos os sockets dele). */
export const MACRO_EXECUTION_REGISTRY_MAX_ACTIVE_PER_USER = 20;

export interface MacroExecutionOwner {
    userId: number;
    socketId?: string;
}

export interface MacroExecutionRegistryOptions {
    ttlMs?: number;
    maxEntries?: number;
    maxActivePerUser?: number;
    now?: () => number;
}

export interface MacroExecutionRegistry {
    /**
     * Registra o início de uma execução. Devolve `false` quando o
     * `executionId` já foi iniciado ou finalizado dentro do TTL, quando o
     * usuário atingiu o teto de execuções ativas ou quando o registro está
     * cheio só de execuções ativas.
     */
    start(executionId: string, owner: MacroExecutionOwner): boolean;
    /** Remove o registro de um início que não passou na validação do alvo. */
    discard(executionId: string): void;
    /** Remove execuções (ativas ou finalizadas) iniciadas por um socket desconectado. */
    discardSocket(socketId: string): void;
    /** `true` quando a execução foi iniciada e ainda não terminou. */
    isActive(executionId: string): boolean;
    /** Reserva o término único; `false` sem início prévio, repetido ou expirado. */
    finish(executionId: string): boolean;
}

interface MacroExecutionEntry {
    expiresAt: number;
    finished: boolean;
    userId: number;
    socketId: string | null;
}

export function createMacroExecutionRegistry(options: MacroExecutionRegistryOptions = {}): MacroExecutionRegistry {
    const ttlMs = Math.max(1, Math.trunc(options.ttlMs ?? MACRO_EXECUTION_REGISTRY_TTL_MS));
    const maxEntries = Math.max(1, Math.trunc(options.maxEntries ?? MACRO_EXECUTION_REGISTRY_MAX_ENTRIES));
    const maxActivePerUser = Math.max(
        1,
        Math.trunc(options.maxActivePerUser ?? MACRO_EXECUTION_REGISTRY_MAX_ACTIVE_PER_USER)
    );
    const now = options.now ?? (() => Date.now());
    const entries = new Map<string, MacroExecutionEntry>();

    function prune(instant: number): void {
        for (const [key, entry] of entries) {
            if (entry.expiresAt <= instant) {
                entries.delete(key);
            }
        }
    }

    function activeCountForUser(userId: number): number {
        let count = 0;

        for (const entry of entries.values()) {
            if (!entry.finished && entry.userId === userId) {
                count += 1;
            }
        }

        return count;
    }

    /**
     * Abre espaço só com entradas já finalizadas (mais antigas primeiro).
     * Se o registro estiver cheio apenas de execuções ativas, devolve `false`
     * para o novo `start` ser recusado em vez de expulsar execuções alheias
     * em andamento; entradas órfãs expiram pelo TTL.
     */
    function evictFinishedOldest(instant: number): boolean {
        prune(instant);

        while (entries.size >= maxEntries) {
            let evicted = false;

            for (const [key, entry] of entries) {
                if (entry.finished) {
                    entries.delete(key);
                    evicted = true;
                    break;
                }
            }

            if (!evicted) {
                return false;
            }
        }

        return true;
    }

    return {
        start(executionId, owner) {
            const instant = now();
            prune(instant);

            if (entries.has(executionId)) {
                return false;
            }

            if (activeCountForUser(owner.userId) >= maxActivePerUser) {
                return false;
            }

            if (!evictFinishedOldest(instant)) {
                return false;
            }

            entries.set(executionId, {
                expiresAt: instant + ttlMs,
                finished: false,
                userId: owner.userId,
                socketId: owner.socketId ?? null
            });
            return true;
        },
        discard(executionId) {
            const current = entries.get(executionId);

            if (current && !current.finished) {
                entries.delete(executionId);
            }
        },
        discardSocket(socketId) {
            if (!socketId) {
                return;
            }

            for (const [key, entry] of entries) {
                if (entry.socketId === socketId) {
                    entries.delete(key);
                }
            }
        },
        isActive(executionId) {
            const instant = now();
            prune(instant);
            const current = entries.get(executionId);
            return Boolean(current && !current.finished);
        },
        finish(executionId) {
            const instant = now();
            prune(instant);
            const current = entries.get(executionId);

            if (!current || current.finished) {
                return false;
            }

            current.finished = true;
            current.expiresAt = instant + ttlMs;
            return true;
        }
    };
}
