import { describe, expect, it, vi } from 'vitest';
import {
    PASSWORD_RESET_TTL_MS,
    InvalidPasswordResetTokenError,
    createPasswordResetService,
    hashPasswordResetToken,
    type PasswordResetConfig,
    type PasswordResetDependencies,
    type PasswordResetTransaction
} from '../../server/services/password-reset.service';
import {
    EMAIL_DAILY_BUCKET,
    EMAIL_MONTHLY_BUCKET,
    emailRecipientBucket,
    nextUtcDayStart,
    startOfUtcDay,
    startOfUtcMonth
} from '../../server/services/rate-limit.service';
import type { SendEmailResult } from '../../server/utils/email';

const NOW = Date.UTC(2026, 11, 15, 15, 0, 0);
const TOKEN = 'token-de-teste-com-43-caracteres-base64url-abc';
const TOKEN_HASH = hashPasswordResetToken(TOKEN);

const config: PasswordResetConfig = {
    resendApiKey: 're_chave_de_teste',
    emailFrom: 'Kami <nao-responder@kamiapp.com.br>',
    emailEnabled: true,
    siteUrl: 'https://kamiapp.com.br/',
    emailDailyLimit: 100,
    emailMonthlyLimit: 3000
};

const okResult: SendEmailResult = {
    ok: true,
    providerMessageId: 'msg_1',
    quota: {
        dailyUsed: 1,
        dailyLimit: 100,
        monthlyUsed: 1,
        monthlyLimit: 3000,
        rateLimit: 10,
        rateLimitRemaining: 9,
        rateLimitResetSeconds: 1,
        retryAfterSeconds: null
    }
};

function createHarness(overrides: Partial<PasswordResetDependencies> = {}) {
    const transaction: PasswordResetTransaction = {
        consumeEmailBucket: vi.fn().mockResolvedValue(true),
        insertToken: vi.fn().mockResolvedValue(undefined),
        consumeToken: vi.fn().mockResolvedValue({ id: 1, userId: 42 }),
        updatePassword: vi.fn().mockResolvedValue(undefined),
        invalidateUserTokens: vi.fn().mockResolvedValue(undefined),
        deleteUserSessions: vi.fn().mockResolvedValue(undefined)
    };
    const log = {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn()
    };
    const deps: PasswordResetDependencies = {
        getConfig: () => config,
        findUser: vi.fn().mockResolvedValue({
            id: 42,
            username: 'lyra',
            email: 'lyra@example.com',
            password: '$2b$12$hash-de-senha'
        }),
        isGlobalEmailLimited: vi.fn().mockResolvedValue(false),
        consumeRecipientBucket: vi.fn().mockResolvedValue(true),
        withTransaction: vi.fn(<T>(callback: (transaction: PasswordResetTransaction) => Promise<T>) =>
            callback(transaction)
        ),
        sendEmail: vi.fn().mockResolvedValue(okResult),
        recordEmailQuota: vi.fn().mockResolvedValue(undefined),
        blockEmailBuckets: vi.fn().mockResolvedValue(undefined),
        findActiveToken: vi.fn().mockResolvedValue(true),
        invalidateUserTokens: vi.fn().mockResolvedValue(undefined),
        cleanupActionTokens: vi.fn().mockResolvedValue(0),
        cleanupRateLimitBuckets: vi.fn().mockResolvedValue(0),
        hashPassword: vi.fn().mockResolvedValue('hash-novo'),
        generateToken: () => TOKEN,
        hashToken: hashPasswordResetToken,
        now: () => NOW,
        sleep: vi.fn().mockResolvedValue(undefined),
        log,
        ...overrides
    };
    const service = createPasswordResetService(deps);

    return { service, deps, transaction, log };
}

describe('serviço de recuperação de senha', () => {
    it('aceita e envia o e-mail para usuário elegível', async () => {
        const { service, deps, transaction, log } = createHarness();

        const outcome = await service.requestReset(' Lyra@Example.com ');

        expect(outcome).toBe('accepted');
        expect(deps.findUser).toHaveBeenCalledWith('lyra@example.com');
        expect(deps.isGlobalEmailLimited).toHaveBeenCalledWith(new Date(NOW), config);
        expect(deps.consumeRecipientBucket).toHaveBeenCalledWith(
            emailRecipientBucket('lyra@example.com'),
            2,
            startOfUtcDay(new Date(NOW))
        );
        expect(transaction.consumeEmailBucket).toHaveBeenNthCalledWith(
            1,
            EMAIL_DAILY_BUCKET,
            100,
            startOfUtcDay(new Date(NOW))
        );
        expect(transaction.consumeEmailBucket).toHaveBeenNthCalledWith(
            2,
            EMAIL_MONTHLY_BUCKET,
            3000,
            startOfUtcMonth(new Date(NOW))
        );
        expect(transaction.insertToken).toHaveBeenCalledWith({
            userId: 42,
            tokenHash: TOKEN_HASH,
            expiresAt: new Date(NOW + PASSWORD_RESET_TTL_MS),
            metadata: {}
        });

        const sent = (deps.sendEmail as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as {
            to: string;
            html: string;
            text: string;
        };

        expect(sent.to).toBe('lyra@example.com');
        expect(sent.html).toContain(`https://kamiapp.com.br/redefinir-senha#token=${TOKEN}`);
        expect(sent.html).not.toContain('?token=');
        expect(sent.text).toContain(`https://kamiapp.com.br/redefinir-senha#token=${TOKEN}`);
        expect(sent.text).toContain('24 horas');
        expect(deps.recordEmailQuota).toHaveBeenCalledWith(okResult.quota);
        expect(deps.blockEmailBuckets).not.toHaveBeenCalled();
        expect(deps.sleep).toHaveBeenCalledWith(400);
        expect(log.info).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({ event: 'auth.password_reset.requested' })
        );
        expect(log.info).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({ event: 'auth.password_reset.email_sent', user_id: 42 })
        );
    });

    it('responde genérico para e-mail inexistente, sem token e sem cota global', async () => {
        const { service, deps, transaction } = createHarness();
        (deps.findUser as ReturnType<typeof vi.fn>).mockResolvedValue(null);

        const outcome = await service.requestReset('ninguem@example.com');

        expect(outcome).toBe('accepted');
        expect(deps.consumeRecipientBucket).toHaveBeenCalledTimes(1);
        expect(deps.sleep).toHaveBeenCalledWith(400);
        expect(deps.withTransaction).not.toHaveBeenCalled();
        expect(transaction.insertToken).not.toHaveBeenCalled();
        expect(transaction.consumeEmailBucket).not.toHaveBeenCalled();
        expect(deps.sendEmail).not.toHaveBeenCalled();
    });

    it('responde genérico para conta sem senha bcrypt', async () => {
        const { service, deps, transaction } = createHarness();
        (deps.findUser as ReturnType<typeof vi.fn>).mockResolvedValue({
            id: 7,
            username: 'bot_only',
            email: 'bot@example.com',
            password: 'texto-puro-legado'
        });

        const outcome = await service.requestReset('bot@example.com');

        expect(outcome).toBe('accepted');
        expect(deps.consumeRecipientBucket).toHaveBeenCalledTimes(1);
        expect(deps.sleep).toHaveBeenCalledWith(400);
        expect(deps.withTransaction).not.toHaveBeenCalled();
        expect(transaction.consumeEmailBucket).not.toHaveBeenCalled();
        expect(transaction.insertToken).not.toHaveBeenCalled();
        expect(deps.sendEmail).not.toHaveBeenCalled();
    });

    it('devolve rate_limited ao exceder a cota diária do destinatário', async () => {
        const { service, deps, log } = createHarness();
        (deps.consumeRecipientBucket as ReturnType<typeof vi.fn>).mockResolvedValue(false);

        const outcome = await service.requestReset('lyra@example.com');

        expect(outcome).toBe('rate_limited');
        expect(deps.findUser).not.toHaveBeenCalled();
        expect(deps.sendEmail).not.toHaveBeenCalled();
        expect(log.warn).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({ event: 'auth.password_reset.rate_limited' })
        );
    });

    it('devolve email_limited antes de consultar usuário quando o limite global está bloqueado', async () => {
        const { service, deps, log } = createHarness();
        (deps.isGlobalEmailLimited as ReturnType<typeof vi.fn>).mockResolvedValue(true);

        const outcome = await service.requestReset('lyra@example.com');

        expect(outcome).toBe('email_limited');
        expect(deps.findUser).not.toHaveBeenCalled();
        expect(deps.consumeRecipientBucket).not.toHaveBeenCalled();
        expect(deps.sendEmail).not.toHaveBeenCalled();
        expect(log.warn).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({ event: 'auth.password_reset.email_limited' })
        );
    });

    it('devolve email_limited quando o mês esgota depois do dia e não envia', async () => {
        const { service, deps, transaction } = createHarness();
        (transaction.consumeEmailBucket as ReturnType<typeof vi.fn>)
            .mockResolvedValueOnce(true)
            .mockResolvedValueOnce(false);

        const outcome = await service.requestReset('lyra@example.com');

        expect(outcome).toBe('email_limited');
        expect(transaction.insertToken).not.toHaveBeenCalled();
        expect(deps.sendEmail).not.toHaveBeenCalled();
    });

    it('mantém a resposta genérica quando o provedor falha e aplica pausa de rate limit', async () => {
        const { service, deps, log } = createHarness();
        (deps.sendEmail as ReturnType<typeof vi.fn>).mockResolvedValue({
            ok: false,
            reason: 'rate_limit_exceeded',
            quota: {
                ...okResult.quota,
                dailyUsed: null,
                monthlyUsed: null,
                retryAfterSeconds: 30
            }
        });

        const outcome = await service.requestReset('lyra@example.com');

        expect(outcome).toBe('accepted');
        expect(log.error).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({
                event: 'auth.password_reset.email_failed',
                error_code: 'rate_limit_exceeded',
                user_id: 42
            })
        );
        expect(deps.blockEmailBuckets).toHaveBeenCalledWith(new Date(NOW + 30_000));
        expect(deps.sleep).toHaveBeenCalledWith(400);
    });

    it('mantém o piso de tempo e a resposta genérica quando o envio lança exceção', async () => {
        const { service, deps, log } = createHarness();
        (deps.sendEmail as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('timeout'));

        const outcome = await service.requestReset('lyra@example.com');

        expect(outcome).toBe('accepted');
        expect(log.error).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({
                event: 'auth.password_reset.email_failed',
                error_code: 'provider_unavailable',
                user_id: 42
            })
        );
        expect(deps.sleep).toHaveBeenCalledWith(400);
    });

    it('bloqueia o próximo reset UTC quando a quota diária do Resend chega ao limite', async () => {
        const { service, deps } = createHarness();
        (deps.sendEmail as ReturnType<typeof vi.fn>).mockResolvedValue({
            ok: true,
            providerMessageId: 'msg_2',
            quota: {
                ...okResult.quota,
                dailyUsed: 100,
                dailyLimit: 100
            }
        });

        await service.requestReset('lyra@example.com');

        expect(deps.blockEmailBuckets).toHaveBeenCalledWith(nextUtcDayStart(new Date(NOW)));
    });

    it('valida token ativo e rejeita token inválido', async () => {
        const { service, deps } = createHarness();

        await expect(service.validateToken(TOKEN)).resolves.toBe(true);
        expect(deps.findActiveToken).toHaveBeenCalledWith(TOKEN_HASH);

        (deps.findActiveToken as ReturnType<typeof vi.fn>).mockResolvedValue(false);
        await expect(service.validateToken(TOKEN)).resolves.toBe(false);
        await expect(service.validateToken('')).resolves.toBe(false);
        expect(deps.findActiveToken).toHaveBeenCalledTimes(2);
    });

    it('redefine a senha em transação, consome token, invalida outros tokens e apaga sessões', async () => {
        const { service, deps, transaction } = createHarness();

        const result = await service.resetPassword(TOKEN, 'nova-senha-forte');

        expect(result).toEqual({ userId: 42 });
        expect(deps.hashPassword).toHaveBeenCalledWith('nova-senha-forte');
        expect(transaction.consumeToken).toHaveBeenCalledWith(TOKEN_HASH);
        expect(transaction.updatePassword).toHaveBeenCalledWith(42, 'hash-novo');
        expect(transaction.invalidateUserTokens).toHaveBeenCalledWith(42);
        expect(transaction.deleteUserSessions).toHaveBeenCalledWith(42);
    });

    it('lança InvalidPasswordResetTokenError para token expirado, usado ou inválido', async () => {
        const { service, transaction } = createHarness();
        (transaction.consumeToken as ReturnType<typeof vi.fn>).mockResolvedValue(null);

        await expect(service.resetPassword(TOKEN, 'nova-senha-forte')).rejects.toBeInstanceOf(
            InvalidPasswordResetTokenError
        );
        expect(transaction.updatePassword).not.toHaveBeenCalled();
        expect(transaction.invalidateUserTokens).not.toHaveBeenCalled();
        expect(transaction.deleteUserSessions).not.toHaveBeenCalled();
    });

    it('rejeita token inativo antes de calcular bcrypt ou abrir transação', async () => {
        const { service, deps } = createHarness();
        (deps.findActiveToken as ReturnType<typeof vi.fn>).mockResolvedValue(false);

        await expect(service.resetPassword(TOKEN, 'nova-senha-forte')).rejects.toBeInstanceOf(
            InvalidPasswordResetTokenError
        );
        expect(deps.findActiveToken).toHaveBeenCalledWith(TOKEN_HASH);
        expect(deps.hashPassword).not.toHaveBeenCalled();
        expect(deps.withTransaction).not.toHaveBeenCalled();
    });

    it('não redefine a senha duas vezes com o mesmo token', async () => {
        const { service, transaction } = createHarness();
        let uses = 0;
        (transaction.consumeToken as ReturnType<typeof vi.fn>).mockImplementation(async () => {
            uses += 1;
            return uses === 1 ? { id: 1, userId: 42 } : null;
        });

        await expect(service.resetPassword(TOKEN, 'nova-senha-forte')).resolves.toEqual({ userId: 42 });
        await expect(service.resetPassword(TOKEN, 'outra-senha-forte')).rejects.toBeInstanceOf(
            InvalidPasswordResetTokenError
        );
        expect(transaction.updatePassword).toHaveBeenCalledTimes(1);
        expect(transaction.updatePassword).toHaveBeenCalledWith(42, 'hash-novo');
        expect(transaction.deleteUserSessions).toHaveBeenCalledTimes(1);
    });

    it('rejeita token vazio sem gerar hash nem abrir transação', async () => {
        const { service, deps } = createHarness();

        await expect(service.resetPassword('', 'nova-senha-forte')).rejects.toBeInstanceOf(
            InvalidPasswordResetTokenError
        );
        expect(deps.hashPassword).not.toHaveBeenCalled();
        expect(deps.withTransaction).not.toHaveBeenCalled();
    });

    it('invalida tokens do usuário e limpa dados expirados', async () => {
        const { service, deps } = createHarness();

        await service.invalidateTokensForUser(42);
        expect(deps.invalidateUserTokens).toHaveBeenCalledWith(42);

        await service.cleanupExpiredData();
        expect(deps.cleanupActionTokens).toHaveBeenCalledTimes(1);
        expect(deps.cleanupRateLimitBuckets).toHaveBeenCalledTimes(1);
    });

    it('informa se o e-mail está configurado', () => {
        const configured = createHarness();

        expect(configured.service.isEmailConfigured()).toBe(true);

        const unconfigured = createHarness({
            getConfig: () => ({
                ...config,
                resendApiKey: null,
                emailFrom: null,
                emailEnabled: false
            })
        });

        expect(unconfigured.service.isEmailConfigured()).toBe(false);
    });
});
