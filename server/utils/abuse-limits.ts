// Limiares do guard anti-scanner e do bloqueio persistente de IP reincidente.
// Este é o único lugar para ajustar os valores; o restante do código importa daqui.
// O desligamento em runtime é controlado por ABUSE_GUARD_ENABLED no config
// (apenas fora de produção; o E2E local usa false).
export const ABUSE_GUARD_ENABLED = true;

// Nível 3 — genérico por IP: requisições que não são scanner nem caminho
// ignorado (inclui os 404 comuns); nunca gera strike nem bloqueio temporário.
export const ABUSE_GENERIC_LIMIT = 180;
export const ABUSE_GENERIC_WINDOW_MS = 60_000;

// Nível 1 — agressivo (scanner): 404 de assinatura, 10 em 10 minutos.
export const ABUSE_SCANNER_LIMIT = 10;
export const ABUSE_SCANNER_WINDOW_MS = 10 * 60_000;

// Nível 2 — moderado (404 comum fora da assinatura): 30 em 5 minutos,
// exigindo também 20 caminhos distintos para pegar varredura distribuída de
// paths sem bloquear quem repete o mesmo 404.
export const ABUSE_NOT_FOUND_LIMIT = 30;
export const ABUSE_NOT_FOUND_WINDOW_MS = 5 * 60_000;
export const ABUSE_NOT_FOUND_DISTINCT_LIMIT = 20;

// Bloqueio temporário local em memória (também dura dez minutos).
export const ABUSE_TEMP_BLOCK_MS = 10 * 60_000;

// Strikes persistentes entre instâncias: 3 bloqueios temporários em 7 dias.
export const ABUSE_PERSISTENT_STRIKE_LIMIT = 3;
export const ABUSE_PERSISTENT_STRIKE_WINDOW_MS = 7 * 24 * 60 * 60_000;

// Duração dos bloqueios persistentes por nível: 24h, 7 dias e 30 dias (teto).
export const ABUSE_PERSISTENT_BLOCK_DURATIONS_MS = [
    24 * 60 * 60_000,
    7 * 24 * 60 * 60_000,
    30 * 24 * 60 * 60_000
] as const;

// Fallback de sincronização; o push entre instâncias via Socket.IO é imediato.
export const ABUSE_PERSISTENT_BLOCK_REFRESH_MS = 5 * 60_000;
export const ABUSE_PERSISTENT_BLOCK_CACHE_MAX = 50_000;
export const ABUSE_LIMITER_MAX_ENTRIES = 50_000;
export const ABUSE_CLEANUP_INACTIVE_DAYS = 90;

// Visão agrupada para leitura e documentação.
export const ABUSE_LIMITS = {
    enabled: ABUSE_GUARD_ENABLED,
    generic: { limit: ABUSE_GENERIC_LIMIT, windowMs: ABUSE_GENERIC_WINDOW_MS },
    scanner: { limit: ABUSE_SCANNER_LIMIT, windowMs: ABUSE_SCANNER_WINDOW_MS },
    notFound: {
        limit: ABUSE_NOT_FOUND_LIMIT,
        windowMs: ABUSE_NOT_FOUND_WINDOW_MS,
        distinctLimit: ABUSE_NOT_FOUND_DISTINCT_LIMIT
    },
    tempBlockMs: ABUSE_TEMP_BLOCK_MS,
    persistent: {
        strikeLimit: ABUSE_PERSISTENT_STRIKE_LIMIT,
        strikeWindowMs: ABUSE_PERSISTENT_STRIKE_WINDOW_MS,
        blockDurationsMs: ABUSE_PERSISTENT_BLOCK_DURATIONS_MS,
        refreshMs: ABUSE_PERSISTENT_BLOCK_REFRESH_MS,
        cacheMax: ABUSE_PERSISTENT_BLOCK_CACHE_MAX
    },
    limiterMaxEntries: ABUSE_LIMITER_MAX_ENTRIES,
    cleanupInactiveDays: ABUSE_CLEANUP_INACTIVE_DAYS
} as const;
