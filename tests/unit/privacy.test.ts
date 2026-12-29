import type { QueryResultRow } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { deleteAccountSchema, exportAccountDataSchema } from '../../server/schemas/account';
import { createAccountService } from '../../server/services/account.service';
import {
    createPrivacyService,
    type PrivacyTransactionClient,
    type PrivacyTransactionRunner
} from '../../server/services/privacy.service';
import { emailRecipientBucket } from '../../server/services/rate-limit.service';
import { AccountNotFoundError, InvalidCurrentPasswordError } from '../../server/services/user-errors';
import type { Query } from '../../server/utils/database';
import {
    ACCOUNT_DELETE_LIMIT,
    ACCOUNT_DELETE_WINDOW_MS,
    ACCOUNT_EXPORT_LIMIT,
    ACCOUNT_EXPORT_WINDOW_MS,
    accountDeleteLimiter,
    accountExportLimiter,
    consumeAccountDelete,
    consumeAccountExport
} from '../../server/utils/rate-limit';

type ExportFixture = ReturnType<typeof buildExportRows>;

function setField(target: object, field: string, value: unknown): void {
    (target as Record<string, unknown>)[field] = value;
}

function normalizeSql(statement: Query): string {
    return statement.text.replace(/\s+/g, ' ').trim();
}

function findCall(calls: Query[], fragment: string): Query {
    const found = calls.find(statement => normalizeSql(statement).includes(fragment));

    if (!found) {
        throw new Error(`Consulta não encontrada: ${fragment}`);
    }

    return found;
}

function selectList(text: string): string {
    return text.match(/^SELECT (.*?) FROM /)?.[1] ?? '';
}

function iso(value: string): Date {
    return new Date(value);
}

function createPasswordHarness(row: { password: string | null } | null, matches = true) {
    const findPassword = vi.fn().mockResolvedValue(row);
    const compare = vi.fn().mockResolvedValue(matches);
    const hash = vi.fn().mockResolvedValue('hash-nova');
    const updatePassword = vi.fn().mockResolvedValue(undefined);
    const service = createAccountService({ findPassword, compare, hash, updatePassword });

    return { service, findPassword, compare, hash, updatePassword };
}

function buildExportRows() {
    return {
        account: {
            id: 42,
            username: 'Lyra',
            email: 'lyra@example.com',
            avatar: null,
            discord_id: '123456789',
            is_beta: true,
            is_premium: false,
            last_use: iso('2026-03-04T05:06:07.000Z'),
            created_at: iso('2025-01-02T03:04:05.000Z'),
            terms_accepted_at: iso('2025-01-02T03:05:00.000Z'),
            email_verified_at: null,
            password: 'senha-hash-secreta',
            password_hash: 'hash-extra-secreto'
        },
        sheet: {
            id: 7,
            sheet_name: 'Lyra Voss',
            attributes: { forca: 3 },
            sheet_layout: { colunas: 12 },
            legacy: false,
            is_public: true,
            password_protected: true,
            last_use: iso('2026-02-03T04:05:06.000Z'),
            created_at: iso('2025-02-03T04:05:06.000Z'),
            sheet_password: 'ficha-hash-secreta'
        },
        liveLink: {
            id: 3,
            sheet_id: 7,
            msg_id: '111',
            channel_id: '222',
            last_synced_at: iso('2026-02-04T00:00:00.000Z'),
            sync_failures: 2,
            last_use: iso('2026-02-05T00:00:00.000Z'),
            created_at: iso('2026-01-05T00:00:00.000Z'),
            token_hash: 'vinculo-hash-secreto'
        },
        macro: {
            id: 9,
            macro_name: 'Ataque',
            document: { rolagens: [1, 2] },
            is_public: false,
            last_use: iso('2026-02-06T00:00:00.000Z'),
            created_at: iso('2026-01-06T00:00:00.000Z'),
            token_hash: 'macro-hash-secreto',
            password_protected: true,
            password_hash: 'macro-password-hash-secreto'
        },
        configuration: {
            language: 'pt-br',
            secret_roll: true,
            secret_insan: false,
            secret_general: true,
            secret_sheet: false,
            secret_send: true,
            last_use: iso('2026-02-07T00:00:00.000Z'),
            created_at: iso('2026-01-07T00:00:00.000Z'),
            secret_token: 'config-segredo-secreto'
        },
        announcement: {
            announcement_id: 5,
            first_seen: iso('2026-01-08T00:00:00.000Z'),
            last_seen_date: iso('2026-02-08T00:00:00.000Z')
        },
        moderation: {
            id: 2,
            ban_count: 1,
            current_ban: 'TEMPORARY',
            ban_duration: iso('2026-02-09T00:00:00.000Z'),
            last_use: iso('2026-02-10T00:00:00.000Z'),
            created_at: iso('2026-01-10T00:00:00.000Z')
        },
        session: {
            id: 11,
            created_at: iso('2026-01-11T00:00:00.000Z'),
            last_seen_at: iso('2026-02-11T00:00:00.000Z'),
            expires_at: iso('2026-03-13T00:00:00.000Z'),
            ip: '203.0.113.10',
            user_agent: 'AgenteTeste/1.0',
            token_hash: 'sessao-hash-secreta'
        },
        syncCode: {
            id: 12,
            status: 'pending',
            claimed_discord_id: '987654321',
            claimed_discord_username: 'lyra',
            claimed_at: iso('2026-02-12T00:00:00.000Z'),
            confirmed_at: null,
            expires_at: iso('2026-02-12T00:10:00.000Z'),
            created_at: iso('2026-02-12T00:00:00.000Z'),
            code_hash: 'codigo-hash-secreto'
        },
        merge: {
            id: 13,
            from_user_id: 41,
            to_user_id: 42,
            discord_id: '123456789',
            snapshot: { origem: 'bot' },
            created_at: iso('2026-01-13T00:00:00.000Z')
        },
        log: {
            id: 14,
            action_type: 'COMMAND',
            action_target: 'roll',
            timestamp: iso('2026-02-14T00:00:00.000Z'),
            status: 'SUCCESS',
            source_system: 'discord'
        }
    };
}

function createExportHarness(
    overrides: {
        account?: QueryResultRow | null;
        configuration?: QueryResultRow | null;
        rows?: ExportFixture;
        failOn?: string;
        nowMs?: number;
    } = {}
) {
    const rows = overrides.rows ?? buildExportRows();
    const account = overrides.account === undefined ? rows.account : overrides.account;
    const configuration = overrides.configuration === undefined ? rows.configuration : overrides.configuration;
    const now = vi.fn(() => overrides.nowMs ?? Date.parse('2026-12-18T12:00:00.000Z'));

    const queryOne = vi.fn(async (statement: Query): Promise<QueryResultRow | null> => {
        const text = normalizeSql(statement);

        if (overrides.failOn && text.includes(overrides.failOn)) {
            throw new Error('falha simulada');
        }

        if (text.includes('FROM users_config')) {
            return configuration;
        }

        if (text.includes('FROM users')) {
            return account;
        }

        return null;
    });

    const query = vi.fn(async (statement: Query): Promise<QueryResultRow[]> => {
        const text = normalizeSql(statement);

        if (overrides.failOn && text.includes(overrides.failOn)) {
            throw new Error('falha simulada');
        }

        if (text.includes('FROM irt_sheets')) {
            return [rows.liveLink];
        }

        if (text.includes('FROM sheets')) {
            return [rows.sheet];
        }

        if (text.includes('FROM site_macros')) {
            return [rows.macro];
        }

        if (text.includes('FROM announcements_seen')) {
            return [rows.announcement];
        }

        if (text.includes('FROM blocked_users')) {
            return [rows.moderation];
        }

        if (text.includes('FROM site_sessions')) {
            return [rows.session];
        }

        if (text.includes('FROM site_sync_codes')) {
            return [rows.syncCode];
        }

        if (text.includes('FROM site_account_merges')) {
            return [rows.merge];
        }

        if (text.includes('FROM logs')) {
            return [rows.log];
        }

        return [];
    });

    const service = createPrivacyService({ query, queryOne, now });

    return { service, query, queryOne, now };
}

function collectKeys(value: unknown, keys = new Set<string>()): Set<string> {
    if (Array.isArray(value)) {
        for (const item of value) {
            collectKeys(item, keys);
        }
    } else if (value && typeof value === 'object') {
        for (const [key, child] of Object.entries(value)) {
            keys.add(key);
            collectKeys(child, keys);
        }
    }

    return keys;
}

function createDeleteHarness(options: { email?: string | null; failOn?: string } = {}) {
    const calls: Query[] = [];
    const email = options.email === undefined ? 'lyra@example.com' : options.email;
    let committed = false;
    let rolledBack = false;

    const withTransaction: PrivacyTransactionRunner = async <T>(
        callback: (client: PrivacyTransactionClient) => Promise<T>
    ): Promise<T> => {
        try {
            const result = await callback({
                query: async statement => {
                    const text = normalizeSql(statement);
                    calls.push(statement);

                    if (text.startsWith('SELECT id, email FROM users')) {
                        return [{ id: 42, email }];
                    }

                    if (options.failOn && text.startsWith(options.failOn)) {
                        throw new Error('falha simulada');
                    }

                    return [];
                }
            });
            committed = true;
            return result;
        } catch (error) {
            rolledBack = true;
            throw error;
        }
    };

    const service = createPrivacyService({ withTransaction });

    return { service, calls, isCommitted: () => committed, isRolledBack: () => rolledBack };
}

describe('conta: verificação de senha atual', () => {
    it('aceita a senha atual quando o hash confere', async () => {
        const harness = createPasswordHarness({ password: 'hash-atual' });

        await expect(harness.service.verifyCurrentPassword(42, 'senha-atual')).resolves.toBeUndefined();
        expect(harness.findPassword).toHaveBeenCalledWith(42);
        expect(harness.compare).toHaveBeenCalledWith('senha-atual', 'hash-atual');
    });

    it('recusa a senha atual quando o hash não confere', async () => {
        const harness = createPasswordHarness({ password: 'hash-atual' }, false);

        await expect(harness.service.verifyCurrentPassword(42, 'senha-errada')).rejects.toBeInstanceOf(
            InvalidCurrentPasswordError
        );
    });

    it('recusa quando a conta não existe ou não tem senha', async () => {
        const semSenha = createPasswordHarness({ password: null });

        await expect(semSenha.service.verifyCurrentPassword(42, 'senha-atual')).rejects.toBeInstanceOf(
            InvalidCurrentPasswordError
        );
        expect(semSenha.compare).not.toHaveBeenCalled();

        const semConta = createPasswordHarness(null);

        await expect(semConta.service.verifyCurrentPassword(42, 'senha-atual')).rejects.toBeInstanceOf(
            InvalidCurrentPasswordError
        );
    });
});

describe('privacidade: exportação de dados', () => {
    it('exporta os dados da conta com datas ISO e sem segredos', async () => {
        const { service, now } = createExportHarness();

        const report = await service.exportAccountData(42);

        expect(now).toHaveBeenCalledTimes(1);
        expect(report.exportedAt).toBe('2026-12-18T12:00:00.000Z');
        expect(report.account).toMatchObject({
            id: 42,
            username: 'Lyra',
            email: 'lyra@example.com',
            discordId: '123456789',
            isBeta: true,
            isPremium: false,
            createdAt: '2025-01-02T03:04:05.000Z',
            termsAcceptedAt: '2025-01-02T03:05:00.000Z',
            emailVerifiedAt: null
        });
        expect(report.sheets[0]).toMatchObject({
            id: 7,
            name: 'Lyra Voss',
            passwordProtected: true,
            lastUse: '2026-02-03T04:05:06.000Z'
        });
        expect(report.liveLinks[0]).toMatchObject({
            id: 3,
            sheetId: 7,
            messageId: '111',
            channelId: '222',
            lastSyncedAt: '2026-02-04T00:00:00.000Z',
            syncFailures: 2
        });
        expect(report.macros[0]).toMatchObject({
            id: 9,
            name: 'Ataque',
            content: { rolagens: [1, 2] },
            passwordProtected: true
        });
        expect(report.configuration).toMatchObject({ language: 'pt-br', secretRoll: true, secretSend: true });
        expect(report.announcementsSeen[0]).toMatchObject({
            announcementId: 5,
            firstSeen: '2026-01-08T00:00:00.000Z'
        });
        expect(report.moderation[0]).toMatchObject({ id: 2, currentBan: 'TEMPORARY', banCount: 1 });
        expect(report.sessions[0]).toMatchObject({
            id: 11,
            createdAt: '2026-01-11T00:00:00.000Z',
            expiresAt: '2026-03-13T00:00:00.000Z',
            ip: '203.0.113.10',
            userAgent: 'AgenteTeste/1.0'
        });
        expect(report.syncCodes[0]).toMatchObject({
            id: 12,
            status: 'pending',
            claimedDiscordId: '987654321',
            expiresAt: '2026-02-12T00:10:00.000Z'
        });
        expect(report.accountMerges[0]).toMatchObject({ id: 13, fromUserId: 41, toUserId: 42 });
        expect(report.activityLogs[0]).toMatchObject({
            id: 14,
            actionType: 'COMMAND',
            timestamp: '2026-02-14T00:00:00.000Z',
            status: 'SUCCESS',
            sourceSystem: 'discord'
        });

        const keys = collectKeys(report);
        for (const forbidden of [
            'password',
            'password_hash',
            'passwordHash',
            'token_hash',
            'tokenHash',
            'code_hash',
            'codeHash',
            'sheet_password',
            'sheetPassword',
            'secret_token',
            'secretToken'
        ]) {
            expect(keys.has(forbidden)).toBe(false);
        }

        const json = JSON.stringify(report);
        for (const secret of [
            'senha-hash-secreta',
            'hash-extra-secreto',
            'ficha-hash-secreta',
            'vinculo-hash-secreto',
            'macro-hash-secreto',
            'macro-password-hash-secreto',
            'config-segredo-secreto',
            'sessao-hash-secreta',
            'codigo-hash-secreto'
        ]) {
            expect(json).not.toContain(secret);
        }

        const notice = report.notice.notIncluded.join(' ');
        expect(notice).toContain('password');
        expect(notice).toContain('sheet_password');
        expect(notice).toContain('site_macros.password_hash');
        expect(notice).toContain('token_hash');
        expect(notice).toContain('code_hash');
        expect(notice).toContain('action_tokens');
        expect(notice).toContain('logger remoto');
        expect(notice).toContain('90 dias');
        expect(notice).toContain('terceiros');
        for (const provider of ['Discord', 'Cloudflare', 'Resend', 'backups']) {
            expect(notice).toContain(provider);
        }
        expect(report.notice.retention).toContain('90 dias');
        expect(report.notice.retention).toContain('Discord');
    });

    it('recusa exportar quando a conta não existe', async () => {
        const { service, query } = createExportHarness({ account: null });

        await expect(service.exportAccountData(999)).rejects.toBeInstanceOf(AccountNotFoundError);
        expect(query).not.toHaveBeenCalled();
    });

    it('filtra cada consulta pelo usuário e não seleciona colunas sensíveis', async () => {
        const { service, query, queryOne } = createExportHarness();

        await service.exportAccountData(42);

        expect(queryOne).toHaveBeenCalledTimes(2);
        expect(query).toHaveBeenCalledTimes(9);

        const oneCalls = queryOne.mock.calls.map(call => call[0]);
        const listCalls = query.mock.calls.map(call => call[0]);
        const allCalls = [...oneCalls, ...listCalls];

        for (const call of allCalls) {
            const text = normalizeSql(call);
            expect(text).toContain('WHERE');
            expect(text).not.toMatch(/SELECT\s+\*/i);
            expect(call.values.length).toBeGreaterThan(0);
            expect(call.values.every(value => value === 42)).toBe(true);
        }

        const usersCall = findCall(oneCalls, 'FROM users WHERE id = $1 LIMIT 1');
        const configurationCall = findCall(oneCalls, 'FROM users_config WHERE user_id = $1 LIMIT 1');
        const sheetsCall = findCall(listCalls, 'FROM sheets WHERE user_id = $1 ORDER BY id');
        const liveLinksCall = findCall(
            listCalls,
            'FROM irt_sheets WHERE user_id = $1 OR sheet_id IN (SELECT id FROM sheets WHERE user_id = $2)'
        );
        const macrosCall = findCall(listCalls, 'FROM site_macros WHERE user_id = $1 ORDER BY id');
        const announcementsCall = findCall(listCalls, 'FROM announcements_seen WHERE user_id = $1 ORDER BY id');
        const moderationCall = findCall(listCalls, 'FROM blocked_users WHERE user_id = $1 ORDER BY id');
        const sessionsCall = findCall(listCalls, 'FROM site_sessions WHERE user_id = $1 ORDER BY id');
        const syncCodesCall = findCall(listCalls, 'FROM site_sync_codes WHERE user_id = $1 ORDER BY id');
        const mergesCall = findCall(
            listCalls,
            'FROM site_account_merges WHERE from_user_id = $1 OR to_user_id = $2 ORDER BY id'
        );
        const logsCall = findCall(listCalls, 'FROM logs WHERE user_id = $1 ORDER BY id');

        expect(usersCall.values).toEqual([42]);
        expect(configurationCall.values).toEqual([42]);
        expect(sheetsCall.values).toEqual([42]);
        expect(liveLinksCall.values).toEqual([42, 42]);
        expect(macrosCall.values).toEqual([42]);
        expect(announcementsCall.values).toEqual([42]);
        expect(moderationCall.values).toEqual([42]);
        expect(sessionsCall.values).toEqual([42]);
        expect(syncCodesCall.values).toEqual([42]);
        expect(mergesCall.values).toEqual([42, 42]);
        expect(logsCall.values).toEqual([42]);

        expect(allCalls.map(call => normalizeSql(call)).join(' ')).not.toContain('action_tokens');

        const usersColumns = selectList(normalizeSql(usersCall));
        expect(usersColumns).not.toMatch(/\bpassword\b/);

        const sheetColumns = selectList(normalizeSql(sheetsCall))
            .split(',')
            .map(column => column.trim());
        expect(sheetColumns).toContain('(sheet_password IS NOT NULL) AS password_protected');
        expect(sheetColumns).not.toContain('sheet_password');

        const sessionColumns = selectList(normalizeSql(sessionsCall));
        expect(sessionColumns).not.toContain('token_hash');

        const syncCodeColumns = selectList(normalizeSql(syncCodesCall));
        expect(syncCodeColumns).not.toContain('code_hash');

        const macroColumns = selectList(normalizeSql(macrosCall));
        expect(macroColumns).toContain('document');
        expect(macroColumns).toContain('is_public');
        expect(macroColumns).toContain("(password_hash IS NOT NULL AND password_hash <> '') AS password_protected");
        expect(macroColumns).not.toMatch(/(^|,)\s*password_hash\s*(,|$)/);
    });

    it('deriva passwordProtected da flag e ignora senha devolvida pelo banco', async () => {
        const rows = buildExportRows();
        setField(rows.sheet, 'password_protected', false);
        setField(rows.sheet, 'sheet_password', 'ficha-hash-malicioso');
        const { service } = createExportHarness({ rows });

        const report = await service.exportAccountData(42);

        expect(report.sheets[0].passwordProtected).toBe(false);
        expect(JSON.stringify(report)).not.toContain('ficha-hash-malicioso');
    });

    it('converte datas em Date, ISO e nulo, incluindo configuração ausente', async () => {
        const rows = buildExportRows();
        setField(rows.account, 'last_use', '2026-03-04T05:06:07.000Z');
        setField(rows.account, 'created_at', null);
        setField(rows.sheet, 'last_use', '2026-02-03T04:05:06.000Z');
        setField(rows.liveLink, 'last_synced_at', null);
        setField(rows.session, 'expires_at', '2026-03-13T00:00:00.000Z');
        setField(rows.log, 'timestamp', null);
        const { service } = createExportHarness({ rows, configuration: null });

        const report = await service.exportAccountData(42);

        expect(report.account.lastUse).toBe('2026-03-04T05:06:07.000Z');
        expect(report.account.createdAt).toBeNull();
        expect(report.sheets[0].lastUse).toBe('2026-02-03T04:05:06.000Z');
        expect(report.liveLinks[0].lastSyncedAt).toBeNull();
        expect(report.configuration).toBeNull();
        expect(report.sessions[0].expiresAt).toBe('2026-03-13T00:00:00.000Z');
        expect(report.activityLogs[0].timestamp).toBeNull();
    });

    it('rejeita datas inválidas em qualquer seção do relatório', async () => {
        const accountRows = buildExportRows();
        setField(accountRows.account, 'created_at', 'data-invalida');
        const first = createExportHarness({ rows: accountRows });

        await expect(first.service.exportAccountData(42)).rejects.toThrow('Data inválida no relatório de privacidade');

        const sheetRows = buildExportRows();
        setField(sheetRows.sheet, 'last_use', '0000-invalida');
        const second = createExportHarness({ rows: sheetRows });

        await expect(second.service.exportAccountData(42)).rejects.toThrow('Data inválida no relatório de privacidade');
    });

    it('propaga erro de consulta sem devolver relatório parcial', async () => {
        const listFailure = createExportHarness({ failOn: 'FROM site_macros' });
        await expect(listFailure.service.exportAccountData(42)).rejects.toThrow('falha simulada');

        const oneFailure = createExportHarness({ failOn: 'FROM users_config' });
        await expect(oneFailure.service.exportAccountData(42)).rejects.toThrow('falha simulada');
    });
});

describe('privacidade: exclusão de conta', () => {
    it('exclui todas as linhas na ordem segura e remove o bucket de e-mail', async () => {
        const harness = createDeleteHarness();

        await harness.service.deleteAccount(42);

        const deleteStatements = harness.calls.filter(statement => normalizeSql(statement).startsWith('DELETE '));
        const deleteCalls = deleteStatements.map(normalizeSql).map(text => text.split(' ').slice(0, 3).join(' '));

        expect(deleteCalls).toEqual([
            'DELETE FROM irt_sheets',
            'DELETE FROM sheets',
            'DELETE FROM site_macros',
            'DELETE FROM users_config',
            'DELETE FROM blocked_users',
            'DELETE FROM announcements_seen',
            'DELETE FROM site_sessions',
            'DELETE FROM site_sync_codes',
            'DELETE FROM action_tokens',
            'DELETE FROM site_account_merges',
            'DELETE FROM logs',
            'DELETE FROM rate_limits',
            'DELETE FROM users'
        ]);
        expect(deleteCalls.at(-1)).toBe('DELETE FROM users');
        expect(harness.isCommitted()).toBe(true);
        expect(harness.isRolledBack()).toBe(false);

        const rateLimitCalls = deleteStatements.filter(statement =>
            normalizeSql(statement).startsWith('DELETE FROM rate_limits')
        );
        expect(rateLimitCalls).toHaveLength(1);
        expect(normalizeSql(rateLimitCalls[0])).toBe('DELETE FROM rate_limits WHERE id = $1');
        expect(rateLimitCalls[0].values).toEqual([emailRecipientBucket('lyra@example.com')]);

        for (const statement of deleteStatements) {
            const text = normalizeSql(statement);
            const joinedValues = statement.values.join(' ');

            expect(text).not.toContain('abuse:');
            expect(text).not.toContain('emails:daily');
            expect(text).not.toContain('emails:monthly');
            expect(joinedValues).not.toMatch(/abuse:ip:|emails:(daily|monthly)/);
        }

        const userLock = harness.calls.map(normalizeSql).find(text => text.startsWith('SELECT id, email FROM users'));
        expect(userLock).toContain('FOR UPDATE');
    });

    it('normaliza o e-mail antes de calcular o bucket removido', async () => {
        const harness = createDeleteHarness({ email: ' User@Example.COM ' });

        await harness.service.deleteAccount(42);

        const rateLimitCall = harness.calls.find(statement =>
            normalizeSql(statement).startsWith('DELETE FROM rate_limits')
        );
        const expectedBucket = emailRecipientBucket('user@example.com');

        expect(expectedBucket).toMatch(/^password_reset:email:[a-f0-9]{64}$/);
        expect(rateLimitCall?.values).toEqual([expectedBucket]);
    });

    it('não apaga bucket de e-mail quando a conta não tem e-mail', async () => {
        const harness = createDeleteHarness({ email: null });

        await harness.service.deleteAccount(42);

        const texts = harness.calls.map(normalizeSql);
        expect(texts.some(text => text.startsWith('DELETE FROM rate_limits'))).toBe(false);
        expect(texts.some(text => text.startsWith('DELETE FROM users'))).toBe(true);
    });

    it('faz rollback quando uma exclusão falha no meio da transação', async () => {
        const harness = createDeleteHarness({ failOn: 'DELETE FROM site_macros' });

        await expect(harness.service.deleteAccount(42)).rejects.toThrow('falha simulada');
        expect(harness.isRolledBack()).toBe(true);
        expect(harness.isCommitted()).toBe(false);

        const texts = harness.calls.map(normalizeSql);
        expect(texts.some(text => text.startsWith('DELETE FROM users_config'))).toBe(false);
        expect(texts.some(text => text.startsWith('DELETE FROM users'))).toBe(false);
    });

    it('recusa excluir quando a conta não existe antes de qualquer DELETE', async () => {
        const calls: Query[] = [];
        const service = createPrivacyService({
            withTransaction: async <T>(callback: (client: PrivacyTransactionClient) => Promise<T>) =>
                callback({
                    query: async statement => {
                        calls.push(statement);
                        return [];
                    }
                })
        });

        await expect(service.deleteAccount(999)).rejects.toBeInstanceOf(AccountNotFoundError);

        const texts = calls.map(normalizeSql);
        expect(texts).toHaveLength(1);
        expect(texts[0]).toContain('SELECT id, email FROM users');
        expect(texts[0]).toContain('FOR UPDATE');
        expect(calls[0].values).toEqual([999]);
        expect(texts.some(text => text.startsWith('DELETE '))).toBe(false);
    });
});

describe('privacidade: schemas e limites', () => {
    it('valida a senha atual e a confirmação EXCLUIR', () => {
        expect(exportAccountDataSchema.safeParse({ currentPassword: 'atual' }).success).toBe(true);

        const missingExport = exportAccountDataSchema.safeParse({});
        expect(missingExport.success).toBe(false);
        if (!missingExport.success) {
            expect(missingExport.error.issues[0]?.path).toEqual(['currentPassword']);
        }

        expect(exportAccountDataSchema.safeParse({ currentPassword: '' }).success).toBe(false);
        expect(exportAccountDataSchema.safeParse({ currentPassword: 123 }).success).toBe(false);
        expect(exportAccountDataSchema.safeParse({ currentPassword: 'x'.repeat(257) }).success).toBe(false);

        expect(deleteAccountSchema.safeParse({ currentPassword: 'atual', confirmation: 'EXCLUIR' }).success).toBe(true);
        expect(deleteAccountSchema.safeParse({ currentPassword: 'atual', confirmation: 'excluir' }).success).toBe(
            false
        );
        expect(deleteAccountSchema.safeParse({ currentPassword: 'atual', confirmation: ' EXCLUIR' }).success).toBe(
            false
        );
        expect(deleteAccountSchema.safeParse({ currentPassword: 'atual', confirmation: 'EXCLUIR ' }).success).toBe(
            false
        );
        expect(deleteAccountSchema.safeParse({ currentPassword: 'atual', confirmation: 'EXCLUIR!' }).success).toBe(
            false
        );

        const missingConfirmation = deleteAccountSchema.safeParse({ currentPassword: 'atual' });
        expect(missingConfirmation.success).toBe(false);
        if (!missingConfirmation.success) {
            expect(missingConfirmation.error.issues[0]?.path).toEqual(['confirmation']);
        }

        expect(deleteAccountSchema.safeParse({ currentPassword: '', confirmation: 'EXCLUIR' }).success).toBe(false);
        expect(deleteAccountSchema.safeParse({ confirmation: 'EXCLUIR' }).success).toBe(false);
        expect(deleteAccountSchema.safeParse({ currentPassword: 123, confirmation: 'EXCLUIR' }).success).toBe(false);
    });

    it('limita exportação e exclusão por usuário', () => {
        expect([ACCOUNT_EXPORT_LIMIT, ACCOUNT_EXPORT_WINDOW_MS]).toEqual([5, 60 * 60 * 1000]);
        expect([ACCOUNT_DELETE_LIMIT, ACCOUNT_DELETE_WINDOW_MS]).toEqual([5, 15 * 60 * 1000]);

        const exportUser = 987001;
        accountExportLimiter.reset(`user:${exportUser}`);

        for (let index = 0; index < ACCOUNT_EXPORT_LIMIT; index += 1) {
            expect(consumeAccountExport(exportUser).allowed).toBe(true);
        }

        expect(consumeAccountExport(exportUser).allowed).toBe(false);
        accountExportLimiter.reset(`user:${exportUser}`);

        const deleteUser = 987002;
        accountDeleteLimiter.reset(`user:${deleteUser}`);

        for (let index = 0; index < ACCOUNT_DELETE_LIMIT; index += 1) {
            expect(consumeAccountDelete(deleteUser).allowed).toBe(true);
        }

        expect(consumeAccountDelete(deleteUser).allowed).toBe(false);
        accountDeleteLimiter.reset(`user:${deleteUser}`);
    });

    it('separa exportação e exclusão por usuário e limita retryAfter à janela', () => {
        const exportUserA = 987101;
        const exportUserB = 987102;
        const deleteUserA = 987103;
        const deleteUserB = 987104;
        const keys = [`user:${exportUserA}`, `user:${exportUserB}`, `user:${deleteUserA}`, `user:${deleteUserB}`];

        for (const key of keys) {
            accountExportLimiter.reset(key);
            accountDeleteLimiter.reset(key);
        }

        try {
            for (let index = 0; index < 5; index += 1) {
                expect(consumeAccountExport(exportUserA).allowed).toBe(true);
            }

            const exportBlocked = consumeAccountExport(exportUserA);
            expect(exportBlocked.allowed).toBe(false);
            expect(exportBlocked.retryAfterSeconds).toBeGreaterThan(0);
            expect(exportBlocked.retryAfterSeconds).toBeLessThanOrEqual(3600);
            expect(consumeAccountExport(exportUserB).allowed).toBe(true);
            expect(consumeAccountDelete(exportUserA).allowed).toBe(true);

            for (let index = 0; index < 5; index += 1) {
                expect(consumeAccountDelete(deleteUserA).allowed).toBe(true);
            }

            const deleteBlocked = consumeAccountDelete(deleteUserA);
            expect(deleteBlocked.allowed).toBe(false);
            expect(deleteBlocked.retryAfterSeconds).toBeGreaterThan(0);
            expect(deleteBlocked.retryAfterSeconds).toBeLessThanOrEqual(900);
            expect(consumeAccountExport(deleteUserA).allowed).toBe(true);
            expect(consumeAccountDelete(deleteUserB).allowed).toBe(true);
        } finally {
            for (const key of keys) {
                accountExportLimiter.reset(key);
                accountDeleteLimiter.reset(key);
            }
        }
    });
});
