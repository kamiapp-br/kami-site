import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../server/utils/config';

const validEnvironment = {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://kami_app:segredo@127.0.0.1:5432/kami_prod',
    SESSION_SECRET: 'a'.repeat(48),
    LOG_LEVEL: 'warn',
    INSTANCE_NAME: 'test-instance',
    DB_POOL_MAX: '7',
    DB_CONNECTION_TIMEOUT_MS: '1500',
    DB_STATEMENT_TIMEOUT_MS: '2500'
};

describe('loadConfig', () => {
    it('converte o ambiente validado para a configuração da aplicação', () => {
        const config = loadConfig(validEnvironment);

        expect(config).toEqual({
            environment: 'production',
            production: true,
            publicEnvironment: 'development',
            databaseUrl: validEnvironment.DATABASE_URL,
            sessionSecret: validEnvironment.SESSION_SECRET,
            syncCodeSecret: null,
            botSyncToken: null,
            discordLogWebhookUrl: null,
            ownerDiscordId: null,
            logLevel: 'warn',
            instanceName: 'test-instance',
            loggerUrl: null,
            loggerToken: null,
            loggerEnabled: false,
            abuseGuardEnabled: true,
            logHttpPayloads: true,
            logWsPayloads: true,
            logPayloadMaxBytes: 16384,
            dbPoolMax: 7,
            dbConnectionTimeoutMs: 1500,
            dbStatementTimeoutMs: 2500,
            resendApiKey: null,
            emailFrom: null,
            emailEnabled: false,
            siteUrl: 'http://localhost:3000',
            emailDailyLimit: 100,
            emailMonthlyLimit: 3000
        });
    });

    it('aplica os padrões quando as variáveis opcionais estão ausentes', () => {
        const config = loadConfig({
            DATABASE_URL: validEnvironment.DATABASE_URL,
            SESSION_SECRET: validEnvironment.SESSION_SECRET
        });
        expect(config.environment).toBe('development');
        expect(config.logLevel).toBe('info');
        expect(config.syncCodeSecret).toBeNull();
        expect(config.botSyncToken).toBeNull();
        expect(config.dbPoolMax).toBe(10);
        expect(config.dbConnectionTimeoutMs).toBe(5000);
        expect(config.dbStatementTimeoutMs).toBe(5000);
        expect(config.siteUrl).toBe('http://localhost:3000');
        expect(config.emailEnabled).toBe(false);
        expect(config.emailDailyLimit).toBe(100);
        expect(config.emailMonthlyLimit).toBe(3000);
    });

    it('carrega o par Resend/EMAIL_FROM e os limites de e-mail em produção', () => {
        const config = loadConfig({
            ...validEnvironment,
            NUXT_PUBLIC_ENVIRONMENT: 'production',
            RESEND_API_KEY: 're_teste',
            EMAIL_FROM: 'Kami <nao-responder@kamiapp.com.br>',
            NUXT_PUBLIC_SITE_URL: 'https://kamiapp.com.br/',
            EMAIL_DAILY_LIMIT: '50',
            EMAIL_MONTHLY_LIMIT: '1500'
        });

        expect(config.publicEnvironment).toBe('production');
        expect(config.resendApiKey).toBe('re_teste');
        expect(config.emailFrom).toBe('Kami <nao-responder@kamiapp.com.br>');
        expect(config.emailEnabled).toBe(true);
        expect(config.siteUrl).toBe('https://kamiapp.com.br');
        expect(config.emailDailyLimit).toBe(50);
        expect(config.emailMonthlyLimit).toBe(1500);
    });

    it('não habilita envio de e-mail fora de produção mesmo com as chaves definidas', () => {
        const config = loadConfig({
            ...validEnvironment,
            NUXT_PUBLIC_ENVIRONMENT: 'development',
            RESEND_API_KEY: 're_teste',
            EMAIL_FROM: 'Kami <nao-responder@kamiapp.com.br>',
            NUXT_PUBLIC_SITE_URL: 'https://kamiapp.com.br'
        });

        expect(config.publicEnvironment).toBe('development');
        expect(config.resendApiKey).toBe('re_teste');
        expect(config.emailEnabled).toBe(false);
    });

    it('exige NUXT_PUBLIC_SITE_URL com https:// em produção', () => {
        expect(() =>
            loadConfig({
                ...validEnvironment,
                NUXT_PUBLIC_ENVIRONMENT: 'production',
                RESEND_API_KEY: 're_teste',
                EMAIL_FROM: 'Kami <nao-responder@kamiapp.com.br>'
            })
        ).toThrow(/NUXT_PUBLIC_SITE_URL/);
        expect(() =>
            loadConfig({
                ...validEnvironment,
                NUXT_PUBLIC_ENVIRONMENT: 'production',
                RESEND_API_KEY: 're_teste',
                EMAIL_FROM: 'Kami <nao-responder@kamiapp.com.br>',
                NUXT_PUBLIC_SITE_URL: 'http://kamiapp.com.br'
            })
        ).toThrow(/NUXT_PUBLIC_SITE_URL/);
    });

    it('normaliza o ambiente público incluindo producao e o fallback legado', () => {
        const config = loadConfig({
            ...validEnvironment,
            NUXT_PUBLIC_ENVIRONMENT: ' Producao ',
            RESEND_API_KEY: 're_teste',
            EMAIL_FROM: 'Kami <nao-responder@kamiapp.com.br>',
            NUXT_PUBLIC_SITE_URL: 'https://kamiapp.com.br'
        });

        expect(config.publicEnvironment).toBe('production');
        expect(config.emailEnabled).toBe(true);

        const legacy = loadConfig({
            ...validEnvironment,
            NUXT_PUBLIC_AMBIENTE: 'teste'
        });

        expect(legacy.publicEnvironment).toBe('test');
    });

    it('aceita desligar o abuse guard fora de produção e recusa em produção', () => {
        const development = loadConfig({
            ...validEnvironment,
            NODE_ENV: 'development',
            ABUSE_GUARD_ENABLED: 'false'
        });

        expect(development.abuseGuardEnabled).toBe(false);

        const test = loadConfig({
            ...validEnvironment,
            NODE_ENV: 'test',
            ABUSE_GUARD_ENABLED: 'false'
        });

        expect(test.abuseGuardEnabled).toBe(false);
        expect(() =>
            loadConfig({
                ...validEnvironment,
                NODE_ENV: 'production',
                ABUSE_GUARD_ENABLED: 'false'
            })
        ).toThrow(/ABUSE_GUARD_ENABLED/);
    });

    it('exige RESEND_API_KEY e EMAIL_FROM juntos', () => {
        expect(() =>
            loadConfig({
                ...validEnvironment,
                RESEND_API_KEY: 're_teste'
            })
        ).toThrow(/RESEND_API_KEY/);
        expect(() =>
            loadConfig({
                ...validEnvironment,
                EMAIL_FROM: 'Kami <nao-responder@kamiapp.com.br>'
            })
        ).toThrow(/EMAIL_FROM/);
    });

    it('recusa EMAIL_FROM com quebra de linha ou formato inválido', () => {
        expect(() =>
            loadConfig({
                ...validEnvironment,
                RESEND_API_KEY: 're_teste',
                EMAIL_FROM: 'Kami <nao-responder@kamiapp.com.br>\r\nBcc: x@y.com'
            })
        ).toThrow(/EMAIL_FROM/);
        expect(() =>
            loadConfig({
                ...validEnvironment,
                RESEND_API_KEY: 're_teste',
                EMAIL_FROM: 'sem-email'
            })
        ).toThrow(/EMAIL_FROM/);
    });

    it('carrega o token de serviço usado pelo bot', () => {
        const token = 'b'.repeat(48);
        const config = loadConfig({
            ...validEnvironment,
            BOT_SYNC_TOKEN: token
        });

        expect(config.botSyncToken).toBe(token);
    });

    it('carrega o segredo dos códigos de vínculo', () => {
        const secret = 'c'.repeat(48);
        const config = loadConfig({
            ...validEnvironment,
            SYNC_CODE_SECRET: secret
        });

        expect(config.syncCodeSecret).toBe(secret);
    });

    it('carrega o webhook de reportes e o owner do Discord', () => {
        const config = loadConfig({
            ...validEnvironment,
            DISCORD_LOG_WEBHOOK_URL: 'https://discord.com/api/webhooks/123/token',
            OWNER_DISCORD_ID: '123456789012345678'
        });

        expect(config.discordLogWebhookUrl).toBe('https://discord.com/api/webhooks/123/token');
        expect(config.ownerDiscordId).toBe('123456789012345678');
    });

    it('carrega o logger remoto e as flags de payload', () => {
        const config = loadConfig({
            ...validEnvironment,
            LOGGER_URL: 'https://logger.example.com',
            LOGGER_TOKEN: `klp_${'x'.repeat(32)}`,
            LOG_HTTP_PAYLOADS: 'false',
            LOG_WS_PAYLOADS: 'false',
            LOG_PAYLOAD_MAX_BYTES: '8192'
        });

        expect(config.loggerUrl).toBe('https://logger.example.com');
        expect(config.loggerToken).toBe(`klp_${'x'.repeat(32)}`);
        expect(config.loggerEnabled).toBe(true);
        expect(config.logHttpPayloads).toBe(false);
        expect(config.logWsPayloads).toBe(false);
        expect(config.logPayloadMaxBytes).toBe(8192);
    });

    it('exige LOGGER_URL e LOGGER_TOKEN juntos', () => {
        expect(() =>
            loadConfig({
                ...validEnvironment,
                LOGGER_URL: 'https://logger.example.com'
            })
        ).toThrow(/LOGGER_URL/);
    });

    it('usa um nome de instância padrão quando INSTANCE_NAME não é definido', () => {
        const config = loadConfig({ ...validEnvironment, INSTANCE_NAME: undefined });

        expect(config.instanceName.length).toBeGreaterThan(0);
    });

    it('recusa uma URL que não aponta para o Postgres', () => {
        expect(() =>
            loadConfig({
                ...validEnvironment,
                DATABASE_URL: 'mysql://kami_app:segredo@127.0.0.1:3306/kami_prod'
            })
        ).toThrow(/DATABASE_URL/);
    });

    it('exige um segredo de sessão com pelo menos 32 caracteres', () => {
        expect(() =>
            loadConfig({
                ...validEnvironment,
                SESSION_SECRET: 'curto'
            })
        ).toThrow(/SESSION_SECRET/);
    });

    it('não inclui valores sensíveis na mensagem de erro', () => {
        const secret = 'segredo-que-nao-pode-vazar';
        let message = '';

        try {
            loadConfig({
                ...validEnvironment,
                DATABASE_URL: `mysql://kami_app:${secret}@127.0.0.1:3306/kami_prod`
            });
        } catch (error) {
            message = error instanceof Error ? error.message : String(error);
        }

        expect(message).toContain('DATABASE_URL');
        expect(message).not.toContain(secret);
    });
});
