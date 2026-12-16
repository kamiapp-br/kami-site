import { hash as hashBcrypt } from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import type { PoolClient, QueryResultRow } from 'pg';
import SQL from 'sql-template-strings';
import type { AppConfig } from '../utils/config';
import { getConfig as readAppConfig } from '../utils/config';
import { query, queryOne, withTransaction as runInTransaction, type Query } from '../utils/database';
import { emailSender, type EmailMessage, type EmailQuota, type SendEmailResult } from '../utils/email';
import { logger } from '../logs';
import { isBcryptHash } from './auth.service';
import { buildPasswordResetEmail } from './password-reset-email';
import {
    EMAIL_DAILY_BUCKET,
    EMAIL_MONTHLY_BUCKET,
    PASSWORD_RESET_RECIPIENT_DAILY_LIMIT,
    blockRateLimitBuckets,
    checkRateLimitState,
    cleanupRateLimits,
    consumeRateLimitBucket,
    createRateLimitRunner,
    emailRecipientBucket,
    nextUtcDayStart,
    nextUtcMonthStart,
    normalizeEmailAddress,
    rateLimitRunner,
    startOfUtcDay,
    startOfUtcMonth,
    updateRateLimitMetadata
} from './rate-limit.service';

export const PASSWORD_RESET_KIND = 'password_reset';
export const PASSWORD_RESET_TTL_MS = 24 * 60 * 60 * 1000;
export const PASSWORD_RESET_TOKEN_BYTES = 32;
export const PASSWORD_RESET_MIN_RESPONSE_MS = 400;
export const ACTION_TOKEN_CLEANUP_BATCH_SIZE = 500;
export const ACTION_TOKEN_CLEANUP_MAX_BATCHES = 100;

export type PasswordResetOutcome = 'accepted' | 'rate_limited' | 'email_limited';

export type PasswordResetConfig = Pick<
    AppConfig,
    'resendApiKey' | 'emailFrom' | 'emailEnabled' | 'siteUrl' | 'emailDailyLimit' | 'emailMonthlyLimit'
>;

export interface PasswordResetUserRow extends QueryResultRow {
    id: number;
    username: string | null;
    email: string | null;
    password: string | null;
}

export interface PasswordResetTransaction {
    consumeEmailBucket(id: string, limit: number, windowStart: Date): Promise<boolean>;
    insertToken(input: {
        userId: number;
        tokenHash: string;
        expiresAt: Date;
        metadata: Record<string, unknown>;
    }): Promise<void>;
    consumeToken(tokenHash: string): Promise<{ id: number; userId: number } | null>;
    updatePassword(userId: number, passwordHash: string): Promise<void>;
    invalidateUserTokens(userId: number): Promise<void>;
    deleteUserSessions(userId: number): Promise<void>;
}

export interface PasswordResetLogger {
    info(message: string, context?: unknown): void;
    warn(message: string, context?: unknown): void;
    error(message: string, context?: unknown): void;
}

export interface PasswordResetDependencies {
    getConfig: () => PasswordResetConfig;
    findUser: (email: string) => Promise<PasswordResetUserRow | null>;
    isGlobalEmailLimited: (instant: Date, config: PasswordResetConfig) => Promise<boolean>;
    consumeRecipientBucket: (bucketId: string, limit: number, windowStart: Date) => Promise<boolean>;
    withTransaction: <T>(callback: (transaction: PasswordResetTransaction) => Promise<T>) => Promise<T>;
    sendEmail: (message: EmailMessage) => Promise<SendEmailResult>;
    recordEmailQuota: (snapshot: EmailQuota) => Promise<void>;
    blockEmailBuckets: (blockedUntil: Date) => Promise<void>;
    findActiveToken: (tokenHash: string) => Promise<boolean>;
    invalidateUserTokens: (userId: number) => Promise<void>;
    cleanupActionTokens: () => Promise<number>;
    cleanupRateLimitBuckets: () => Promise<number>;
    hashPassword: (password: string) => Promise<string>;
    generateToken: () => string;
    hashToken: (token: string) => string;
    now: () => number;
    sleep: (ms: number) => Promise<void>;
    log: PasswordResetLogger;
}

interface ActionTokenRow extends QueryResultRow {
    id: number;
    user_id: number;
}

interface IdRow extends QueryResultRow {
    id: number;
}

class EmailLimitReachedError extends Error {
    constructor() {
        super('Limite global de e-mails atingido');
        this.name = 'EmailLimitReachedError';
    }
}

export class InvalidPasswordResetTokenError extends Error {
    constructor() {
        super('Token de redefinição de senha inválido ou expirado');
        this.name = 'InvalidPasswordResetTokenError';
    }
}

export function hashPasswordResetToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
}

export function generatePasswordResetToken(): string {
    return randomBytes(PASSWORD_RESET_TOKEN_BYTES).toString('base64url');
}

function buildResetUrl(siteUrl: string, token: string): string {
    const base = siteUrl.replace(/\/+$/, '');
    return `${base}/redefinir-senha#token=${encodeURIComponent(token)}`;
}

async function runClientStatement(client: PoolClient, statement: Query): Promise<QueryResultRow[]> {
    const result = await client.query<QueryResultRow>(statement.text, statement.values);
    return result.rows;
}

function createPasswordResetTransaction(client: PoolClient): PasswordResetTransaction {
    const runner = createRateLimitRunner(client);

    return {
        async consumeEmailBucket(id: string, limit: number, windowStart: Date): Promise<boolean> {
            const result = await consumeRateLimitBucket(runner, { id, limit, windowStart });
            return result.consumed;
        },
        async insertToken(input): Promise<void> {
            const metadataJson = JSON.stringify(input.metadata);
            await runClientStatement(
                client,
                SQL`
                    INSERT INTO action_tokens (user_id, kind, token_hash, metadata, expires_at)
                    VALUES (
                        ${input.userId},
                        ${PASSWORD_RESET_KIND},
                        ${input.tokenHash},
                        ${metadataJson}::jsonb,
                        ${input.expiresAt.toISOString()}::timestamptz
                    )
                `
            );
        },
        async consumeToken(tokenHash: string): Promise<{ id: number; userId: number } | null> {
            const rows = await runClientStatement(
                client,
                SQL`
                    UPDATE action_tokens
                    SET used_at = NOW()
                    WHERE token_hash = ${tokenHash}
                      AND kind = ${PASSWORD_RESET_KIND}
                      AND used_at IS NULL
                      AND expires_at > NOW()
                    RETURNING id, user_id
                `
            );
            const row = rows[0] as ActionTokenRow | undefined;

            if (!row) {
                return null;
            }

            return { id: Number(row.id), userId: Number(row.user_id) };
        },
        async updatePassword(userId: number, passwordHash: string): Promise<void> {
            await runClientStatement(client, SQL`UPDATE users SET password = ${passwordHash} WHERE id = ${userId}`);
        },
        async invalidateUserTokens(userId: number): Promise<void> {
            await runClientStatement(
                client,
                SQL`
                    UPDATE action_tokens
                    SET used_at = NOW()
                    WHERE user_id = ${userId}
                      AND kind = ${PASSWORD_RESET_KIND}
                      AND used_at IS NULL
                `
            );
        },
        async deleteUserSessions(userId: number): Promise<void> {
            await runClientStatement(client, SQL`DELETE FROM site_sessions WHERE user_id = ${userId}`);
        }
    };
}

const defaultLog: PasswordResetLogger = {
    info: (message, context) => logger.info(message, context),
    warn: (message, context) => logger.warn(message, context),
    error: (message, context) => logger.error(message, context)
};

async function defaultFindUser(email: string): Promise<PasswordResetUserRow | null> {
    return queryOne<PasswordResetUserRow>(SQL`
        SELECT id, username, email, password
        FROM users
        WHERE lower(email) = lower(${email})
        LIMIT 1
    `);
}

async function defaultIsGlobalEmailLimited(instant: Date, config: PasswordResetConfig): Promise<boolean> {
    const daily = await checkRateLimitState(rateLimitRunner, {
        id: EMAIL_DAILY_BUCKET,
        limit: config.emailDailyLimit,
        windowStart: startOfUtcDay(instant)
    });

    if (daily.blocked || daily.exhausted) {
        return true;
    }

    const monthly = await checkRateLimitState(rateLimitRunner, {
        id: EMAIL_MONTHLY_BUCKET,
        limit: config.emailMonthlyLimit,
        windowStart: startOfUtcMonth(instant)
    });

    return monthly.blocked || monthly.exhausted;
}

async function defaultConsumeRecipientBucket(bucketId: string, limit: number, windowStart: Date): Promise<boolean> {
    const result = await consumeRateLimitBucket(rateLimitRunner, { id: bucketId, limit, windowStart });
    return result.consumed;
}

async function defaultRecordEmailQuota(snapshot: EmailQuota): Promise<void> {
    const metadata = { quota: snapshot };
    await updateRateLimitMetadata(rateLimitRunner, EMAIL_DAILY_BUCKET, metadata);
    await updateRateLimitMetadata(rateLimitRunner, EMAIL_MONTHLY_BUCKET, metadata);
}

async function defaultBlockEmailBuckets(blockedUntil: Date): Promise<void> {
    await blockRateLimitBuckets(rateLimitRunner, [EMAIL_DAILY_BUCKET, EMAIL_MONTHLY_BUCKET], blockedUntil);
}

async function defaultFindActiveToken(tokenHash: string): Promise<boolean> {
    const row = await queryOne<IdRow>(SQL`
        SELECT id
        FROM action_tokens
        WHERE token_hash = ${tokenHash}
          AND kind = ${PASSWORD_RESET_KIND}
          AND used_at IS NULL
          AND expires_at > NOW()
        LIMIT 1
    `);

    return row !== null;
}

async function defaultInvalidateUserTokens(userId: number): Promise<void> {
    await query(SQL`
        UPDATE action_tokens
        SET used_at = NOW()
        WHERE user_id = ${userId}
          AND kind = ${PASSWORD_RESET_KIND}
          AND used_at IS NULL
    `);
}

async function defaultCleanupActionTokens(): Promise<number> {
    let deleted = 0;

    for (let batch = 0; batch < ACTION_TOKEN_CLEANUP_MAX_BATCHES; batch += 1) {
        const rows = await query<QueryResultRow>(SQL`
            WITH doomed AS (
                SELECT id
                FROM action_tokens
                WHERE expires_at < NOW() - INTERVAL '48 hours'
                   OR used_at < NOW() - INTERVAL '48 hours'
                ORDER BY id
                LIMIT ${ACTION_TOKEN_CLEANUP_BATCH_SIZE}
                FOR UPDATE SKIP LOCKED
            )
            DELETE FROM action_tokens
            WHERE id IN (SELECT id FROM doomed)
            RETURNING id
        `);
        const removed = rows.length;
        deleted += removed;

        if (removed < ACTION_TOKEN_CLEANUP_BATCH_SIZE) {
            break;
        }
    }

    return deleted;
}

async function defaultCleanupRateLimitBuckets(): Promise<number> {
    return cleanupRateLimits(rateLimitRunner);
}

function hasQuotaData(quota: EmailQuota): boolean {
    return (
        quota.dailyUsed !== null ||
        quota.monthlyUsed !== null ||
        quota.rateLimit !== null ||
        quota.rateLimitRemaining !== null ||
        quota.rateLimitResetSeconds !== null ||
        quota.retryAfterSeconds !== null
    );
}

export function createPasswordResetService(dependencies: Partial<PasswordResetDependencies> = {}) {
    const getConfig: PasswordResetDependencies['getConfig'] = dependencies.getConfig ?? (() => readAppConfig());
    const findUser = dependencies.findUser ?? defaultFindUser;
    const isGlobalEmailLimited = dependencies.isGlobalEmailLimited ?? defaultIsGlobalEmailLimited;
    const consumeRecipientBucket = dependencies.consumeRecipientBucket ?? defaultConsumeRecipientBucket;
    const withTransaction: PasswordResetDependencies['withTransaction'] =
        dependencies.withTransaction ??
        (callback => runInTransaction(client => callback(createPasswordResetTransaction(client))));
    const sendEmail = dependencies.sendEmail ?? ((message: EmailMessage) => emailSender.send(message));
    const recordEmailQuota = dependencies.recordEmailQuota ?? defaultRecordEmailQuota;
    const blockEmailBuckets = dependencies.blockEmailBuckets ?? defaultBlockEmailBuckets;
    const findActiveToken = dependencies.findActiveToken ?? defaultFindActiveToken;
    const invalidateUserTokens = dependencies.invalidateUserTokens ?? defaultInvalidateUserTokens;
    const cleanupActionTokens = dependencies.cleanupActionTokens ?? defaultCleanupActionTokens;
    const cleanupRateLimitBuckets = dependencies.cleanupRateLimitBuckets ?? defaultCleanupRateLimitBuckets;
    const hashPassword = dependencies.hashPassword ?? ((password: string) => hashBcrypt(password, 12));
    const generateToken = dependencies.generateToken ?? generatePasswordResetToken;
    const hashToken = dependencies.hashToken ?? hashPasswordResetToken;
    const now = dependencies.now ?? (() => Date.now());
    const sleep = dependencies.sleep ?? ((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)));
    const log = dependencies.log ?? defaultLog;

    function isEmailConfigured(): boolean {
        const config = getConfig();
        return Boolean(config.emailEnabled && config.resendApiKey && config.emailFrom);
    }

    async function waitForMinimumResponse(startedAt: number): Promise<void> {
        const remaining = PASSWORD_RESET_MIN_RESPONSE_MS - (now() - startedAt);

        if (remaining > 0) {
            await sleep(remaining);
        }
    }

    async function applySuccessQuotaState(result: SendEmailResult, instant: Date): Promise<void> {
        if (!result.ok) {
            return;
        }

        const config = getConfig();

        try {
            await recordEmailQuota(result.quota);

            const dailyLimit = result.quota.dailyLimit ?? config.emailDailyLimit;
            const monthlyLimit = result.quota.monthlyLimit ?? config.emailMonthlyLimit;
            let blockedUntil: Date | null = null;

            if (result.quota.dailyUsed !== null && result.quota.dailyUsed >= dailyLimit) {
                blockedUntil = nextUtcDayStart(instant);
            } else if (result.quota.monthlyUsed !== null && result.quota.monthlyUsed >= monthlyLimit) {
                blockedUntil = nextUtcMonthStart(instant);
            }

            if (blockedUntil) {
                await blockEmailBuckets(blockedUntil);
            }
        } catch (error) {
            log.warn('Falha ao registrar estado de quota de e-mail', {
                error_name: error instanceof Error ? error.name : 'unknown'
            });
        }
    }

    async function applyFailureQuotaState(result: SendEmailResult, instant: Date): Promise<void> {
        if (result.ok) {
            return;
        }

        try {
            if (hasQuotaData(result.quota)) {
                await recordEmailQuota(result.quota);
            }

            let blockedUntil: Date | null = null;

            if (result.reason === 'daily_quota_exceeded') {
                blockedUntil = nextUtcDayStart(instant);
            } else if (result.reason === 'monthly_quota_exceeded') {
                blockedUntil = nextUtcMonthStart(instant);
            } else if (result.reason === 'rate_limit_exceeded') {
                const retryAfterSeconds = Math.max(result.quota.retryAfterSeconds ?? 1, 1);
                blockedUntil = new Date(instant.getTime() + retryAfterSeconds * 1000);
            }

            if (blockedUntil) {
                await blockEmailBuckets(blockedUntil);
            }
        } catch (error) {
            log.warn('Falha ao registrar bloqueio de e-mail', {
                error_name: error instanceof Error ? error.name : 'unknown'
            });
        }
    }

    async function requestReset(rawEmail: string): Promise<PasswordResetOutcome> {
        const startedAt = now();
        const instant = new Date(startedAt);
        const config = getConfig();
        const email = normalizeEmailAddress(rawEmail);

        log.info('Pedido de recuperação de senha recebido', {
            event: 'auth.password_reset.requested'
        });

        if (await isGlobalEmailLimited(instant, config)) {
            log.warn('Limite global de e-mails atingido', {
                event: 'auth.password_reset.email_limited',
                error_code: 'email_limit_reached'
            });
            return 'email_limited';
        }

        const recipientBucket = emailRecipientBucket(email);
        const recipientConsumed = await consumeRecipientBucket(
            recipientBucket,
            PASSWORD_RESET_RECIPIENT_DAILY_LIMIT,
            startOfUtcDay(instant)
        );

        if (!recipientConsumed) {
            log.warn('Limite diário de recuperação por e-mail atingido', {
                event: 'auth.password_reset.rate_limited',
                error_code: 'password_reset_daily_limit'
            });
            return 'rate_limited';
        }

        const user = await findUser(email);

        if (!user || !user.password || !isBcryptHash(user.password)) {
            await waitForMinimumResponse(startedAt);
            return 'accepted';
        }

        const token = generateToken();
        const tokenHash = hashToken(token);
        const issuedAt = new Date(now());
        const expiresAt = new Date(issuedAt.getTime() + PASSWORD_RESET_TTL_MS);
        const dailyWindowStart = startOfUtcDay(issuedAt);
        const monthlyWindowStart = startOfUtcMonth(issuedAt);

        try {
            await withTransaction(async transaction => {
                const dailyConsumed = await transaction.consumeEmailBucket(
                    EMAIL_DAILY_BUCKET,
                    config.emailDailyLimit,
                    dailyWindowStart
                );

                if (!dailyConsumed) {
                    throw new EmailLimitReachedError();
                }

                const monthlyConsumed = await transaction.consumeEmailBucket(
                    EMAIL_MONTHLY_BUCKET,
                    config.emailMonthlyLimit,
                    monthlyWindowStart
                );

                if (!monthlyConsumed) {
                    throw new EmailLimitReachedError();
                }

                await transaction.insertToken({
                    userId: user.id,
                    tokenHash,
                    expiresAt,
                    metadata: {}
                });
            });
        } catch (error) {
            if (error instanceof EmailLimitReachedError) {
                log.warn('Limite global de e-mails atingido', {
                    event: 'auth.password_reset.email_limited',
                    error_code: 'email_limit_reached',
                    user_id: user.id
                });
                return 'email_limited';
            }

            throw error;
        }

        const resetUrl = buildResetUrl(config.siteUrl, token);
        const content = buildPasswordResetEmail({ username: user.username, resetUrl });
        const message: EmailMessage = {
            to: user.email ?? email,
            subject: content.subject,
            html: content.html,
            text: content.text
        };

        let result: SendEmailResult | null = null;

        try {
            result = await sendEmail(message);
        } catch (error) {
            log.error('Falha ao enviar e-mail de recuperação de senha', {
                event: 'auth.password_reset.email_failed',
                error_code: 'provider_unavailable',
                error_name: error instanceof Error ? error.name : 'unknown',
                user_id: user.id
            });
        }

        if (!result) {
            await waitForMinimumResponse(startedAt);
            return 'accepted';
        }

        if (result.ok) {
            log.info('E-mail de recuperação de senha enviado', {
                event: 'auth.password_reset.email_sent',
                user_id: user.id
            });
            await applySuccessQuotaState(result, issuedAt);
            await waitForMinimumResponse(startedAt);
            return 'accepted';
        }

        log.error('Falha ao enviar e-mail de recuperação de senha', {
            event: 'auth.password_reset.email_failed',
            error_code: result.reason,
            user_id: user.id
        });
        await applyFailureQuotaState(result, issuedAt);
        await waitForMinimumResponse(startedAt);

        return 'accepted';
    }

    async function validateToken(token: string): Promise<boolean> {
        if (token.length === 0) {
            return false;
        }

        return findActiveToken(hashToken(token));
    }

    async function resetPassword(token: string, newPassword: string): Promise<{ userId: number }> {
        if (token.length === 0) {
            throw new InvalidPasswordResetTokenError();
        }

        const tokenHash = hashToken(token);

        if (!(await findActiveToken(tokenHash))) {
            throw new InvalidPasswordResetTokenError();
        }

        const passwordHash = await hashPassword(newPassword);
        const result = await withTransaction(async transaction => {
            const consumed = await transaction.consumeToken(tokenHash);

            if (!consumed) {
                return null;
            }

            await transaction.updatePassword(consumed.userId, passwordHash);
            await transaction.invalidateUserTokens(consumed.userId);
            await transaction.deleteUserSessions(consumed.userId);

            return { userId: consumed.userId };
        });

        if (!result) {
            throw new InvalidPasswordResetTokenError();
        }

        return result;
    }

    async function invalidateTokensForUser(userId: number): Promise<void> {
        await invalidateUserTokens(userId);
    }

    async function cleanupExpiredData(): Promise<void> {
        await cleanupActionTokens();
        await cleanupRateLimitBuckets();
    }

    return {
        isEmailConfigured,
        requestReset,
        validateToken,
        resetPassword,
        invalidateTokensForUser,
        cleanupExpiredData
    };
}

export type PasswordResetService = ReturnType<typeof createPasswordResetService>;

export const passwordResetService = createPasswordResetService();
