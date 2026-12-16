import { getConfig as loadAppConfig, type AppConfig } from './config';

export const RESEND_API_URL = 'https://api.resend.com/emails';
export const EMAIL_SEND_TIMEOUT_MS = 5000;

export interface EmailSenderConfig {
    resendApiKey: string | null;
    emailFrom: string | null;
    emailDailyLimit: number;
    emailMonthlyLimit: number;
}

export interface EmailMessage {
    to: string;
    subject: string;
    html: string;
    text: string;
}

export interface EmailQuota {
    dailyUsed: number | null;
    dailyLimit: number | null;
    monthlyUsed: number | null;
    monthlyLimit: number | null;
    rateLimit: number | null;
    rateLimitRemaining: number | null;
    rateLimitResetSeconds: number | null;
    retryAfterSeconds: number | null;
}

export type EmailFailureReason =
    | 'daily_quota_exceeded'
    | 'monthly_quota_exceeded'
    | 'rate_limit_exceeded'
    | 'provider_unavailable'
    | 'invalid_request';

export type SendEmailResult =
    | {
          ok: true;
          providerMessageId: string | null;
          quota: EmailQuota;
      }
    | {
          ok: false;
          reason: EmailFailureReason;
          quota: EmailQuota;
      };

export type EmailFetch = typeof fetch;

export interface EmailSenderDependencies {
    fetchImpl: EmailFetch;
    getConfig: () => EmailSenderConfig;
    timeoutMs: number;
}

function parseHeaderNumber(headers: Headers, name: string): number | null {
    const raw = headers.get(name);

    if (raw === null || raw.trim().length === 0) {
        return null;
    }

    const value = Number(raw.trim());

    if (!Number.isFinite(value) || value < 0) {
        return null;
    }

    return Math.trunc(value);
}

function readQuota(headers: Headers, config: EmailSenderConfig): EmailQuota {
    return {
        dailyUsed: parseHeaderNumber(headers, 'x-resend-daily-quota'),
        dailyLimit: config.emailDailyLimit,
        monthlyUsed: parseHeaderNumber(headers, 'x-resend-monthly-quota'),
        monthlyLimit: config.emailMonthlyLimit,
        rateLimit: parseHeaderNumber(headers, 'ratelimit-limit'),
        rateLimitRemaining: parseHeaderNumber(headers, 'ratelimit-remaining'),
        rateLimitResetSeconds: parseHeaderNumber(headers, 'ratelimit-reset'),
        retryAfterSeconds: parseHeaderNumber(headers, 'retry-after')
    };
}

function emptyQuota(config: EmailSenderConfig): EmailQuota {
    return {
        dailyUsed: null,
        dailyLimit: config.emailDailyLimit,
        monthlyUsed: null,
        monthlyLimit: config.emailMonthlyLimit,
        rateLimit: null,
        rateLimitRemaining: null,
        rateLimitResetSeconds: null,
        retryAfterSeconds: null
    };
}

async function readJsonObject(response: Response): Promise<Record<string, unknown> | null> {
    try {
        const data: unknown = await response.json();

        if (data && typeof data === 'object' && !Array.isArray(data)) {
            return data as Record<string, unknown>;
        }

        return null;
    } catch {
        return null;
    }
}

export function createEmailSender(dependencies: Partial<EmailSenderDependencies> = {}) {
    const fetchImpl: EmailFetch = dependencies.fetchImpl ?? ((input, init) => fetch(input, init));
    const getConfig =
        dependencies.getConfig ??
        ((): EmailSenderConfig => {
            const config: AppConfig = loadAppConfig();
            return {
                resendApiKey: config.resendApiKey,
                emailFrom: config.emailFrom,
                emailDailyLimit: config.emailDailyLimit,
                emailMonthlyLimit: config.emailMonthlyLimit
            };
        });
    const timeoutMs = dependencies.timeoutMs ?? EMAIL_SEND_TIMEOUT_MS;

    async function send(message: EmailMessage): Promise<SendEmailResult> {
        const config = getConfig();

        if (!config.resendApiKey || !config.emailFrom) {
            throw new Error('Serviço de e-mail não configurado');
        }

        const payload = {
            from: config.emailFrom,
            to: [message.to],
            subject: message.subject,
            html: message.html,
            text: message.text
        };

        let response: Response;

        try {
            response = await fetchImpl(RESEND_API_URL, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${config.resendApiKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(payload),
                signal: AbortSignal.timeout(timeoutMs)
            });
        } catch {
            return { ok: false, reason: 'provider_unavailable', quota: emptyQuota(config) };
        }

        const quota = readQuota(response.headers, config);

        if (response.ok) {
            const body = await readJsonObject(response);
            const id = body?.id;
            return {
                ok: true,
                providerMessageId: typeof id === 'string' && id.length > 0 ? id : null,
                quota
            };
        }

        if (response.status === 429) {
            const body = await readJsonObject(response);
            const name = typeof body?.name === 'string' ? body.name : '';
            let reason: EmailFailureReason = 'rate_limit_exceeded';

            if (name === 'daily_quota_exceeded') {
                reason = 'daily_quota_exceeded';
            } else if (name === 'monthly_quota_exceeded') {
                reason = 'monthly_quota_exceeded';
            }

            return { ok: false, reason, quota };
        }

        if (response.status >= 500) {
            return { ok: false, reason: 'provider_unavailable', quota };
        }

        return { ok: false, reason: 'invalid_request', quota };
    }

    return { send };
}

export type EmailSender = ReturnType<typeof createEmailSender>;

export const emailSender = createEmailSender();
