import { describe, expect, it, vi } from 'vitest';
import { RESEND_API_URL, createEmailSender, type EmailFetch, type EmailSenderConfig } from '../../server/utils/email';

const config: EmailSenderConfig = {
    resendApiKey: 're_chave_de_teste',
    emailFrom: 'Kami <nao-responder@kamiapp.com.br>',
    emailDailyLimit: 100,
    emailMonthlyLimit: 3000
};

const message = {
    to: 'lyra@example.com',
    subject: 'Redefina sua senha no Kami',
    html: '<p>Olá</p>',
    text: 'Olá'
};

function createSender(fetchImpl: ReturnType<typeof vi.fn>) {
    return createEmailSender({
        fetchImpl: fetchImpl as unknown as EmailFetch,
        getConfig: () => config,
        timeoutMs: 5000
    });
}

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            'content-type': 'application/json',
            ...headers
        }
    });
}

describe('cliente Resend', () => {
    it('envia o e-mail e lê mensagem e quotas dos headers', async () => {
        const fetchImpl = vi.fn().mockResolvedValue(
            jsonResponse(
                200,
                { id: 'msg_123' },
                {
                    'x-resend-daily-quota': '99',
                    'x-resend-monthly-quota': '1200',
                    'ratelimit-limit': '10',
                    'ratelimit-remaining': '9',
                    'ratelimit-reset': '1'
                }
            )
        );
        const sender = createSender(fetchImpl);

        const result = await sender.send(message);

        expect(result).toEqual({
            ok: true,
            providerMessageId: 'msg_123',
            quota: {
                dailyUsed: 99,
                dailyLimit: 100,
                monthlyUsed: 1200,
                monthlyLimit: 3000,
                rateLimit: 10,
                rateLimitRemaining: 9,
                rateLimitResetSeconds: 1,
                retryAfterSeconds: null
            }
        });

        const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
        const headers = init.headers as Record<string, string>;

        expect(url).toBe(RESEND_API_URL);
        expect(init.method).toBe('POST');
        expect(headers.Authorization).toBe('Bearer re_chave_de_teste');
        expect(headers['Content-Type']).toBe('application/json');
        expect(JSON.parse(String(init.body))).toEqual({
            from: config.emailFrom,
            to: ['lyra@example.com'],
            subject: message.subject,
            html: message.html,
            text: message.text
        });
        expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it('classifica os 429 de quota e de rate limit', async () => {
        const cases = [
            { name: 'daily_quota_exceeded', reason: 'daily_quota_exceeded' },
            { name: 'monthly_quota_exceeded', reason: 'monthly_quota_exceeded' },
            { name: 'rate_limit_exceeded', reason: 'rate_limit_exceeded' },
            { name: 'outro_erro', reason: 'rate_limit_exceeded' }
        ] as const;

        for (const item of cases) {
            const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(429, { name: item.name }, { 'retry-after': '5' }));
            const sender = createSender(fetchImpl);

            const result = await sender.send(message);

            expect(result.ok).toBe(false);

            if (!result.ok) {
                expect(result.reason).toBe(item.reason);
                expect(result.quota.retryAfterSeconds).toBe(5);
            }
        }
    });

    it('classifica 5xx e falha de rede/timeout como provedor indisponível', async () => {
        const serverError = vi.fn().mockResolvedValue(jsonResponse(500, { message: 'erro interno' }));
        const networkError = vi.fn().mockRejectedValue(new Error('sem rede'));
        const timeoutError = vi.fn().mockRejectedValue(new DOMException('The operation timed out.', 'TimeoutError'));

        for (const fetchImpl of [serverError, networkError, timeoutError]) {
            const result = await createSender(fetchImpl).send(message);

            expect(result.ok).toBe(false);

            if (!result.ok) {
                expect(result.reason).toBe('provider_unavailable');
            }
        }
    });

    it('classifica outros 4xx como requisição inválida', async () => {
        const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(422, { message: 'inválido' }));

        const result = await createSender(fetchImpl).send(message);

        expect(result.ok).toBe(false);

        if (!result.ok) {
            expect(result.reason).toBe('invalid_request');
        }
    });

    it('recusa enviar quando a chave ou o remetente não está configurado', async () => {
        const fetchImpl = vi.fn();
        const sender = createEmailSender({
            fetchImpl: fetchImpl as unknown as EmailFetch,
            getConfig: () => ({ ...config, resendApiKey: null, emailFrom: null }),
            timeoutMs: 5000
        });

        await expect(sender.send(message)).rejects.toThrow('Serviço de e-mail não configurado');
        expect(fetchImpl).not.toHaveBeenCalled();
    });

    it('trata headers de quota inválidos e resposta sem id como nulos', async () => {
        const fetchImpl = vi.fn().mockResolvedValue(
            jsonResponse(
                200,
                {},
                {
                    'x-resend-daily-quota': 'abc',
                    'ratelimit-remaining': '-1'
                }
            )
        );
        const sender = createSender(fetchImpl);

        const result = await sender.send(message);

        expect(result).toEqual({
            ok: true,
            providerMessageId: null,
            quota: {
                dailyUsed: null,
                dailyLimit: 100,
                monthlyUsed: null,
                monthlyLimit: 3000,
                rateLimit: null,
                rateLimitRemaining: null,
                rateLimitResetSeconds: null,
                retryAfterSeconds: null
            }
        });
    });
});
