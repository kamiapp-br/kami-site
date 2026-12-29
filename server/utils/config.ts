import { hostname } from 'node:os';
import { z } from 'zod';

const emptyToUndefined = (value: unknown) =>
    typeof value === 'string' && value.trim().length === 0 ? undefined : value;

const emailAddressPattern = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function isValidEmailFrom(value: string): boolean {
    const namedMatch = /^([^<>\r\n]+?)\s*<([^<>\s]+)>$/.exec(value);

    if (namedMatch) {
        const displayName = namedMatch[1] ?? '';
        const address = namedMatch[2] ?? '';
        return displayName.trim().length > 0 && emailAddressPattern.test(address);
    }

    return emailAddressPattern.test(value);
}

function normalizePublicEnvironment(value: string | undefined): string {
    if (!value) {
        return 'development';
    }

    const normalized = value.trim().toLowerCase();

    if (normalized.length === 0) {
        return 'development';
    }

    if (normalized === 'desenvolvimento') {
        return 'development';
    }

    if (normalized === 'producao') {
        return 'production';
    }

    if (normalized === 'teste') {
        return 'test';
    }

    return normalized;
}

const environmentSchema = z
    .object({
        NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
        DATABASE_URL: z
            .string()
            .min(1, 'DATABASE_URL é obrigatória')
            .refine(value => value.startsWith('postgres://') || value.startsWith('postgresql://'), {
                message: 'DATABASE_URL deve usar postgres:// ou postgresql://'
            }),
        SESSION_SECRET: z.string().min(32, 'SESSION_SECRET deve ter pelo menos 32 caracteres'),
        SYNC_CODE_SECRET: z.string().min(32, 'SYNC_CODE_SECRET deve ter pelo menos 32 caracteres').optional(),
        BOT_SYNC_TOKEN: z.string().min(32, 'BOT_SYNC_TOKEN deve ter pelo menos 32 caracteres').optional(),
        DISCORD_LOG_WEBHOOK_URL: z.string().trim().optional(),
        OWNER_DISCORD_ID: z.string().trim().optional(),
        LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
        INSTANCE_NAME: z.string().trim().max(64, 'INSTANCE_NAME deve ter no máximo 64 caracteres').optional(),
        LOGGER_URL: z.preprocess(
            emptyToUndefined,
            z.string().trim().url('LOGGER_URL deve ser uma URL válida').optional()
        ),
        LOGGER_TOKEN: z.preprocess(
            emptyToUndefined,
            z.string().trim().startsWith('klp_', 'LOGGER_TOKEN deve começar com klp_').min(20).optional()
        ),
        ABUSE_GUARD_ENABLED: z
            .enum(['true', 'false'])
            .default('true')
            .transform(value => value === 'true'),
        LOG_HTTP_PAYLOADS: z
            .enum(['true', 'false'])
            .default('true')
            .transform(value => value === 'true'),
        LOG_WS_PAYLOADS: z
            .enum(['true', 'false'])
            .default('true')
            .transform(value => value === 'true'),
        LOG_PAYLOAD_MAX_BYTES: z.coerce.number().int().min(1024).max(65536).default(16384),
        DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
        DB_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(5000),
        DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(5000),
        RESEND_API_KEY: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
        EMAIL_FROM: z.preprocess(
            emptyToUndefined,
            z
                .string()
                .trim()
                .refine(value => !/[\r\n]/.test(value), 'EMAIL_FROM não pode conter quebras de linha')
                .refine(value => isValidEmailFrom(value), 'EMAIL_FROM deve ser um e-mail ou Nome <e-mail>')
                .optional()
        ),
        NUXT_PUBLIC_SITE_URL: z.preprocess(
            emptyToUndefined,
            z
                .string()
                .trim()
                .url('NUXT_PUBLIC_SITE_URL deve ser uma URL válida')
                .default('http://localhost:3000')
                .transform(value => value.replace(/\/+$/, ''))
        ),
        EMAIL_DAILY_LIMIT: z.coerce.number().int().min(1).default(100),
        EMAIL_MONTHLY_LIMIT: z.coerce.number().int().min(1).default(3000),
        NUXT_PUBLIC_ENVIRONMENT: z.preprocess(emptyToUndefined, z.string().trim().optional()),
        NUXT_PUBLIC_AMBIENTE: z.preprocess(emptyToUndefined, z.string().trim().optional())
    })
    .superRefine((data, context) => {
        if (Boolean(data.LOGGER_URL) !== Boolean(data.LOGGER_TOKEN)) {
            context.addIssue({
                code: 'custom',
                path: ['LOGGER_URL'],
                message: 'LOGGER_URL e LOGGER_TOKEN devem ser definidos juntos'
            });
        }

        if (Boolean(data.RESEND_API_KEY) !== Boolean(data.EMAIL_FROM)) {
            context.addIssue({
                code: 'custom',
                path: ['RESEND_API_KEY'],
                message: 'RESEND_API_KEY e EMAIL_FROM devem ser definidos juntos'
            });
        }

        if (data.NODE_ENV === 'production' && !data.ABUSE_GUARD_ENABLED) {
            context.addIssue({
                code: 'custom',
                path: ['ABUSE_GUARD_ENABLED'],
                message: 'ABUSE_GUARD_ENABLED=false só é permitido fora de produção'
            });
        }

        const publicEnvironment = normalizePublicEnvironment(data.NUXT_PUBLIC_ENVIRONMENT ?? data.NUXT_PUBLIC_AMBIENTE);

        if (publicEnvironment === 'production' && !data.NUXT_PUBLIC_SITE_URL.startsWith('https://')) {
            context.addIssue({
                code: 'custom',
                path: ['NUXT_PUBLIC_SITE_URL'],
                message: 'NUXT_PUBLIC_SITE_URL deve usar https:// em produção'
            });
        }
    });

export type Environment = 'development' | 'test' | 'production';
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface AppConfig {
    environment: Environment;
    production: boolean;
    publicEnvironment: string;
    databaseUrl: string;
    sessionSecret: string;
    syncCodeSecret: string | null;
    botSyncToken: string | null;
    discordLogWebhookUrl: string | null;
    ownerDiscordId: string | null;
    logLevel: LogLevel;
    instanceName: string;
    loggerUrl: string | null;
    loggerToken: string | null;
    loggerEnabled: boolean;
    abuseGuardEnabled: boolean;
    logHttpPayloads: boolean;
    logWsPayloads: boolean;
    logPayloadMaxBytes: number;
    dbPoolMax: number;
    dbConnectionTimeoutMs: number;
    dbStatementTimeoutMs: number;
    resendApiKey: string | null;
    emailFrom: string | null;
    emailEnabled: boolean;
    siteUrl: string;
    emailDailyLimit: number;
    emailMonthlyLimit: number;
}

let cache: AppConfig | null = null;

/**
 * Valida e converte o ambiente uma única vez. A mensagem de erro lista apenas os
 * nomes dos campos inválidos, nunca os valores, para não vazar credenciais no log.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
    const result = environmentSchema.safeParse(env);

    if (!result.success) {
        const errors = result.error.issues.map(issue => {
            const field = issue.path.join('.') || 'environment';
            return `${field}: ${issue.message}`;
        });
        throw new Error(`Configuração de ambiente inválida:\n${errors.join('\n')}`);
    }

    const data = result.data;
    const publicEnvironment = normalizePublicEnvironment(data.NUXT_PUBLIC_ENVIRONMENT ?? data.NUXT_PUBLIC_AMBIENTE);

    return {
        environment: data.NODE_ENV,
        production: data.NODE_ENV === 'production',
        publicEnvironment,
        databaseUrl: data.DATABASE_URL,
        sessionSecret: data.SESSION_SECRET,
        syncCodeSecret: data.SYNC_CODE_SECRET ?? null,
        botSyncToken: data.BOT_SYNC_TOKEN ?? null,
        discordLogWebhookUrl: data.DISCORD_LOG_WEBHOOK_URL || null,
        ownerDiscordId: data.OWNER_DISCORD_ID || null,
        logLevel: data.LOG_LEVEL,
        instanceName: data.INSTANCE_NAME || hostname().slice(0, 64) || 'kami-site',
        loggerUrl: data.LOGGER_URL ?? null,
        loggerToken: data.LOGGER_TOKEN ?? null,
        loggerEnabled: Boolean(data.LOGGER_URL && data.LOGGER_TOKEN),
        abuseGuardEnabled: data.ABUSE_GUARD_ENABLED,
        logHttpPayloads: data.LOG_HTTP_PAYLOADS,
        logWsPayloads: data.LOG_WS_PAYLOADS,
        logPayloadMaxBytes: data.LOG_PAYLOAD_MAX_BYTES,
        dbPoolMax: data.DB_POOL_MAX,
        dbConnectionTimeoutMs: data.DB_CONNECTION_TIMEOUT_MS,
        dbStatementTimeoutMs: data.DB_STATEMENT_TIMEOUT_MS,
        resendApiKey: data.RESEND_API_KEY ?? null,
        emailFrom: data.EMAIL_FROM ?? null,
        emailEnabled: Boolean(data.RESEND_API_KEY && data.EMAIL_FROM) && publicEnvironment === 'production',
        siteUrl: data.NUXT_PUBLIC_SITE_URL,
        emailDailyLimit: data.EMAIL_DAILY_LIMIT,
        emailMonthlyLimit: data.EMAIL_MONTHLY_LIMIT
    };
}

export function getConfig(): AppConfig {
    if (!cache) {
        cache = loadConfig();
    }

    return cache;
}

export function clearConfigCache(): void {
    cache = null;
}
