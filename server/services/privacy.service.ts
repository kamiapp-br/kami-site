import type { QueryResultRow } from 'pg';
import SQL from 'sql-template-strings';
import type {
    AccountDataExport,
    AccountDataExportNotice,
    AccountExportAccount,
    AccountExportAccountMerge,
    AccountExportActivityLog,
    AccountExportAnnouncementSeen,
    AccountExportConfiguration,
    AccountExportLiveLink,
    AccountExportMacro,
    AccountExportModeration,
    AccountExportSession,
    AccountExportSheet,
    AccountExportSyncCode
} from '~~/shared/types/privacy';
import { query as defaultQuery, queryOne as defaultQueryOne, withTransaction, type Query } from '../utils/database';
import { emailRecipientBucket } from './rate-limit.service';
import { AccountNotFoundError } from './user-errors';

export type PrivacyQueryRunner = (statement: Query) => Promise<QueryResultRow[]>;
export type PrivacyQueryOneRunner = (statement: Query) => Promise<QueryResultRow | null>;

export interface PrivacyTransactionClient {
    query: PrivacyQueryRunner;
}

export type PrivacyTransactionRunner = <T>(callback: (client: PrivacyTransactionClient) => Promise<T>) => Promise<T>;

export interface PrivacyDependencies {
    query: PrivacyQueryRunner;
    queryOne: PrivacyQueryOneRunner;
    withTransaction: PrivacyTransactionRunner;
    now: () => number;
}

interface UserExportRow extends QueryResultRow {
    id: number;
    username: string | null;
    email: string | null;
    avatar: string | null;
    discord_id: string | null;
    is_beta: boolean;
    is_premium: boolean;
    last_use: Date | string | null;
    created_at: Date | string | null;
    terms_accepted_at: Date | string | null;
    email_verified_at: Date | string | null;
}

interface SheetExportRow extends QueryResultRow {
    id: number;
    sheet_name: string;
    attributes: unknown;
    sheet_layout: unknown;
    legacy: boolean;
    is_public: boolean;
    password_protected: boolean;
    last_use: Date | string | null;
    created_at: Date | string | null;
}

interface LiveLinkExportRow extends QueryResultRow {
    id: number;
    sheet_id: number;
    msg_id: string;
    channel_id: string;
    last_synced_at: Date | string | null;
    sync_failures: number;
    last_use: Date | string | null;
    created_at: Date | string | null;
}

interface MacroExportRow extends QueryResultRow {
    id: number;
    macro_name: string;
    document: unknown;
    is_public: boolean;
    password_protected: boolean;
    last_use: Date | string | null;
    created_at: Date | string | null;
}

interface ConfigurationExportRow extends QueryResultRow {
    language: string;
    secret_roll: boolean;
    secret_insan: boolean;
    secret_general: boolean;
    secret_sheet: boolean;
    secret_send: boolean;
    last_use: Date | string | null;
    created_at: Date | string | null;
}

interface AnnouncementSeenRow extends QueryResultRow {
    announcement_id: number;
    first_seen: Date | string | null;
    last_seen_date: Date | string | null;
}

interface ModerationExportRow extends QueryResultRow {
    id: number;
    ban_count: number;
    current_ban: string;
    ban_duration: Date | string | null;
    last_use: Date | string | null;
    created_at: Date | string | null;
}

interface SessionExportRow extends QueryResultRow {
    id: number;
    created_at: Date | string | null;
    last_seen_at: Date | string | null;
    expires_at: Date | string | null;
    ip: string | null;
    user_agent: string | null;
}

interface SyncCodeExportRow extends QueryResultRow {
    id: number;
    status: string;
    claimed_discord_id: string | null;
    claimed_discord_username: string | null;
    claimed_at: Date | string | null;
    confirmed_at: Date | string | null;
    expires_at: Date | string | null;
    created_at: Date | string | null;
}

interface AccountMergeRow extends QueryResultRow {
    id: number;
    from_user_id: number;
    to_user_id: number;
    discord_id: string;
    snapshot: unknown;
    created_at: Date | string | null;
}

interface ActivityLogRow extends QueryResultRow {
    id: number;
    action_type: string;
    action_target: string;
    timestamp: Date | string | null;
    status: string | null;
    source_system: string | null;
}

interface DeleteUserRow extends QueryResultRow {
    id: number;
    email: string | null;
}

export const ACCOUNT_EXPORT_NOTICE: AccountDataExportNotice = {
    retention:
        'Logs técnicos de acesso e eventos podem permanecer no logger remoto por até 90 dias. Mensagens enviadas no Discord e backups seguem as políticas próprias desses serviços.',
    notIncluded: [
        'Senha da conta (password), senha das fichas (sheet_password) e senha dos macros (site_macros.password_hash), mesmo em hash',
        'Hashes de sessão e de tokens internos (token_hash, code_hash, action_tokens.token_hash)',
        'Tokens internos de redefinição de senha e de vínculo (action_tokens)',
        'Logs técnicos mantidos no logger remoto por até 90 dias',
        'Dados mantidos por terceiros (Discord, Cloudflare, Resend e backups)'
    ]
};

function toIsoOrNull(value: Date | string | null | undefined): string | null {
    if (value === null || value === undefined) {
        return null;
    }

    const date = value instanceof Date ? value : new Date(value);

    if (Number.isNaN(date.getTime())) {
        throw new Error('Data inválida no relatório de privacidade');
    }

    return date.toISOString();
}

function createDefaultTransactionRunner(): PrivacyTransactionRunner {
    return function run<T>(callback: (client: PrivacyTransactionClient) => Promise<T>): Promise<T> {
        return withTransaction(async client =>
            callback({
                query: async statement => {
                    const result = await client.query(statement.text, statement.values);
                    return result.rows as QueryResultRow[];
                }
            })
        );
    };
}

export function createPrivacyService(dependencies: Partial<PrivacyDependencies> = {}) {
    const runQuery: PrivacyQueryRunner = dependencies.query ?? (statement => defaultQuery<QueryResultRow>(statement));
    const findOne: PrivacyQueryOneRunner =
        dependencies.queryOne ?? (statement => defaultQueryOne<QueryResultRow>(statement));
    const runTransaction = dependencies.withTransaction ?? createDefaultTransactionRunner();
    const now = dependencies.now ?? (() => Date.now());

    async function exportAccountData(userId: number): Promise<AccountDataExport> {
        const accountRow = (await findOne(SQL`
            SELECT
                id,
                username,
                email,
                avatar,
                discord_id,
                is_beta,
                is_premium,
                last_use,
                created_at,
                terms_accepted_at,
                email_verified_at
            FROM users
            WHERE id = ${userId}
            LIMIT 1
        `)) as UserExportRow | null;

        if (!accountRow) {
            throw new AccountNotFoundError();
        }

        const sheetRows = (await runQuery(SQL`
            SELECT
                id,
                sheet_name,
                attributes,
                sheet_layout,
                legacy,
                is_public,
                (sheet_password IS NOT NULL) AS password_protected,
                last_use,
                created_at
            FROM sheets
            WHERE user_id = ${userId}
            ORDER BY id
        `)) as SheetExportRow[];

        const liveLinkRows = (await runQuery(SQL`
            SELECT
                id,
                sheet_id,
                msg_id,
                channel_id,
                last_synced_at,
                sync_failures,
                last_use,
                created_at
            FROM irt_sheets
            WHERE user_id = ${userId}
               OR sheet_id IN (SELECT id FROM sheets WHERE user_id = ${userId})
            ORDER BY id
        `)) as LiveLinkExportRow[];

        const macroRows = (await runQuery(SQL`
            SELECT
                id,
                macro_name,
                document,
                is_public,
                (password_hash IS NOT NULL AND password_hash <> '') AS password_protected,
                last_use,
                created_at
            FROM site_macros
            WHERE user_id = ${userId}
            ORDER BY id
        `)) as MacroExportRow[];

        const configurationRow = (await findOne(SQL`
            SELECT
                language,
                secret_roll,
                secret_insan,
                secret_general,
                secret_sheet,
                secret_send,
                last_use,
                created_at
            FROM users_config
            WHERE user_id = ${userId}
            LIMIT 1
        `)) as ConfigurationExportRow | null;

        const announcementRows = (await runQuery(SQL`
            SELECT
                announcement_id,
                first_seen,
                last_seen_date
            FROM announcements_seen
            WHERE user_id = ${userId}
            ORDER BY id
        `)) as AnnouncementSeenRow[];

        const moderationRows = (await runQuery(SQL`
            SELECT
                id,
                ban_count,
                current_ban,
                ban_duration,
                last_use,
                created_at
            FROM blocked_users
            WHERE user_id = ${userId}
            ORDER BY id
        `)) as ModerationExportRow[];

        const sessionRows = (await runQuery(SQL`
            SELECT
                id,
                created_at,
                last_seen_at,
                expires_at,
                ip::text AS ip,
                user_agent
            FROM site_sessions
            WHERE user_id = ${userId}
            ORDER BY id
        `)) as SessionExportRow[];

        const syncCodeRows = (await runQuery(SQL`
            SELECT
                id,
                status,
                claimed_discord_id,
                claimed_discord_username,
                claimed_at,
                confirmed_at,
                expires_at,
                created_at
            FROM site_sync_codes
            WHERE user_id = ${userId}
            ORDER BY id
        `)) as SyncCodeExportRow[];

        const mergeRows = (await runQuery(SQL`
            SELECT
                id,
                from_user_id,
                to_user_id,
                discord_id,
                snapshot,
                created_at
            FROM site_account_merges
            WHERE from_user_id = ${userId}
               OR to_user_id = ${userId}
            ORDER BY id
        `)) as AccountMergeRow[];

        const logRows = (await runQuery(SQL`
            SELECT
                id,
                action_type,
                action_target,
                timestamp,
                status,
                source_system
            FROM logs
            WHERE user_id = ${userId}
            ORDER BY id
        `)) as ActivityLogRow[];

        const account: AccountExportAccount = {
            id: accountRow.id,
            username: accountRow.username,
            email: accountRow.email,
            avatar: accountRow.avatar,
            discordId: accountRow.discord_id,
            isBeta: Boolean(accountRow.is_beta),
            isPremium: Boolean(accountRow.is_premium),
            lastUse: toIsoOrNull(accountRow.last_use),
            createdAt: toIsoOrNull(accountRow.created_at),
            termsAcceptedAt: toIsoOrNull(accountRow.terms_accepted_at),
            emailVerifiedAt: toIsoOrNull(accountRow.email_verified_at)
        };

        const sheets: AccountExportSheet[] = sheetRows.map(row => ({
            id: row.id,
            name: row.sheet_name,
            attributes: row.attributes,
            layout: row.sheet_layout,
            legacy: Boolean(row.legacy),
            isPublic: Boolean(row.is_public),
            passwordProtected: Boolean(row.password_protected),
            lastUse: toIsoOrNull(row.last_use),
            createdAt: toIsoOrNull(row.created_at)
        }));

        const liveLinks: AccountExportLiveLink[] = liveLinkRows.map(row => ({
            id: row.id,
            sheetId: row.sheet_id,
            messageId: row.msg_id,
            channelId: row.channel_id,
            lastSyncedAt: toIsoOrNull(row.last_synced_at),
            syncFailures: Number(row.sync_failures),
            lastUse: toIsoOrNull(row.last_use),
            createdAt: toIsoOrNull(row.created_at)
        }));

        const macros: AccountExportMacro[] = macroRows.map(row => ({
            id: row.id,
            name: row.macro_name,
            content: row.document,
            isPublic: Boolean(row.is_public),
            passwordProtected: Boolean(row.password_protected),
            lastUse: toIsoOrNull(row.last_use),
            createdAt: toIsoOrNull(row.created_at)
        }));

        const configuration: AccountExportConfiguration | null = configurationRow
            ? {
                  language: configurationRow.language,
                  secretRoll: Boolean(configurationRow.secret_roll),
                  secretInsan: Boolean(configurationRow.secret_insan),
                  secretGeneral: Boolean(configurationRow.secret_general),
                  secretSheet: Boolean(configurationRow.secret_sheet),
                  secretSend: Boolean(configurationRow.secret_send),
                  lastUse: toIsoOrNull(configurationRow.last_use),
                  createdAt: toIsoOrNull(configurationRow.created_at)
              }
            : null;

        const announcementsSeen: AccountExportAnnouncementSeen[] = announcementRows.map(row => ({
            announcementId: row.announcement_id,
            firstSeen: toIsoOrNull(row.first_seen),
            lastSeenDate: toIsoOrNull(row.last_seen_date)
        }));

        const moderation: AccountExportModeration[] = moderationRows.map(row => ({
            id: row.id,
            banCount: Number(row.ban_count),
            currentBan: row.current_ban,
            banDuration: toIsoOrNull(row.ban_duration),
            lastUse: toIsoOrNull(row.last_use),
            createdAt: toIsoOrNull(row.created_at)
        }));

        const sessions: AccountExportSession[] = sessionRows.map(row => ({
            id: row.id,
            createdAt: toIsoOrNull(row.created_at),
            lastSeenAt: toIsoOrNull(row.last_seen_at),
            expiresAt: toIsoOrNull(row.expires_at),
            ip: row.ip,
            userAgent: row.user_agent
        }));

        const syncCodes: AccountExportSyncCode[] = syncCodeRows.map(row => ({
            id: row.id,
            status: row.status,
            claimedDiscordId: row.claimed_discord_id,
            claimedDiscordUsername: row.claimed_discord_username,
            claimedAt: toIsoOrNull(row.claimed_at),
            confirmedAt: toIsoOrNull(row.confirmed_at),
            expiresAt: toIsoOrNull(row.expires_at),
            createdAt: toIsoOrNull(row.created_at)
        }));

        const accountMerges: AccountExportAccountMerge[] = mergeRows.map(row => ({
            id: row.id,
            fromUserId: row.from_user_id,
            toUserId: row.to_user_id,
            discordId: row.discord_id,
            snapshot: row.snapshot,
            createdAt: toIsoOrNull(row.created_at)
        }));

        const activityLogs: AccountExportActivityLog[] = logRows.map(row => ({
            id: row.id,
            actionType: row.action_type,
            actionTarget: row.action_target,
            timestamp: toIsoOrNull(row.timestamp),
            status: row.status,
            sourceSystem: row.source_system
        }));

        return {
            exportedAt: new Date(now()).toISOString(),
            notice: {
                retention: ACCOUNT_EXPORT_NOTICE.retention,
                notIncluded: [...ACCOUNT_EXPORT_NOTICE.notIncluded]
            },
            account,
            sheets,
            liveLinks,
            macros,
            configuration,
            announcementsSeen,
            moderation,
            sessions,
            syncCodes,
            accountMerges,
            activityLogs
        };
    }

    async function deleteAccount(userId: number): Promise<void> {
        await runTransaction(async client => {
            const userRows = await client.query(SQL`
                SELECT id, email
                FROM users
                WHERE id = ${userId}
                FOR UPDATE
            `);
            const user = userRows[0] as DeleteUserRow | undefined;

            if (!user) {
                throw new AccountNotFoundError();
            }

            await client.query(SQL`
                DELETE FROM irt_sheets
                WHERE user_id = ${userId}
                   OR sheet_id IN (SELECT id FROM sheets WHERE user_id = ${userId})
            `);
            await client.query(SQL`DELETE FROM sheets WHERE user_id = ${userId}`);
            await client.query(SQL`DELETE FROM site_macros WHERE user_id = ${userId}`);
            await client.query(SQL`DELETE FROM users_config WHERE user_id = ${userId}`);
            await client.query(SQL`DELETE FROM blocked_users WHERE user_id = ${userId}`);
            await client.query(SQL`DELETE FROM announcements_seen WHERE user_id = ${userId}`);
            await client.query(SQL`DELETE FROM site_sessions WHERE user_id = ${userId}`);
            await client.query(SQL`DELETE FROM site_sync_codes WHERE user_id = ${userId}`);
            await client.query(SQL`DELETE FROM action_tokens WHERE user_id = ${userId}`);
            await client.query(SQL`
                DELETE FROM site_account_merges
                WHERE from_user_id = ${userId}
                   OR to_user_id = ${userId}
            `);
            await client.query(SQL`DELETE FROM logs WHERE user_id = ${userId}`);

            if (user.email) {
                const bucket = emailRecipientBucket(user.email);
                await client.query(SQL`DELETE FROM rate_limits WHERE id = ${bucket}`);
            }

            await client.query(SQL`DELETE FROM users WHERE id = ${userId}`);
        });
    }

    return { exportAccountData, deleteAccount };
}

export const privacyService = createPrivacyService();
