import type { H3Event } from 'h3';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountDataExport, AccountDeleteResponse } from '~~/shared/types/privacy';
import { AccountNotFoundError, InvalidCurrentPasswordError } from '../../server/services/user-errors';

const logMocks = vi.hoisted(() => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    forRequest: vi.fn()
}));

vi.mock('../../server/logs', () => ({
    logger: { forRequest: logMocks.forRequest }
}));

const accountMocks = vi.hoisted(() => ({
    verifyCurrentPassword: vi.fn(),
    changePassword: vi.fn(),
    changeUsername: vi.fn()
}));

vi.mock('../../server/services/account.service', () => ({
    accountService: accountMocks
}));

const privacyMocks = vi.hoisted(() => ({
    exportAccountData: vi.fn(),
    deleteAccount: vi.fn()
}));

vi.mock('../../server/services/privacy.service', () => ({
    privacyService: privacyMocks
}));

const realtimeMocks = vi.hoisted(() => ({
    disconnectUserSessions: vi.fn()
}));

vi.mock('../../server/services/realtime.service', () => realtimeMocks);

const sessionCookieMocks = vi.hoisted(() => ({
    clearSessionCookie: vi.fn()
}));

vi.mock('../../server/utils/session-cookie', () => sessionCookieMocks);

const rateLimitMocks = vi.hoisted(() => ({
    consumeAccountExport: vi.fn(),
    consumeAccountDelete: vi.fn()
}));

vi.mock('../../server/utils/rate-limit', () => rateLimitMocks);

class FakeResponse {
    statusCode = 200;
    headers: Record<string, string> = {};
}

interface TestEventState {
    res: FakeResponse;
    body: unknown;
    shouldThrowBody: boolean;
    headers: Record<string, string | undefined>;
}

type TestEvent = H3Event & { __test: TestEventState };

type ExportHandler = (event: H3Event) => Promise<AccountDataExport | { message: string }>;
type DeleteHandler = (event: H3Event) => Promise<AccountDeleteResponse | { message: string }>;

interface CreateEventOptions {
    user?: { id: number; username: string | null } | null;
    body?: unknown;
    bodyThrows?: boolean;
    headers?: Record<string, string | undefined>;
}

let exportHandler: ExportHandler;
let deleteHandler: DeleteHandler;

function createEvent(options: CreateEventOptions = {}): { event: H3Event; res: FakeResponse } {
    const res = new FakeResponse();
    const state: TestEventState = {
        res,
        body: options.body,
        shouldThrowBody: options.bodyThrows === true,
        headers: {
            origin: 'http://localhost',
            host: 'localhost',
            protocol: 'http',
            ...options.headers
        }
    };
    const event = {
        path: '/api/conta/dados',
        method: 'POST',
        node: { res },
        context: {},
        __test: state
    } as unknown as H3Event;

    if (options.user !== null) {
        const user = options.user ?? { id: 42, username: 'Lyra Voss!!' };
        event.context.auth = { user } as unknown as NonNullable<H3Event['context']['auth']>;
    }

    return { event, res };
}

function createReport(): AccountDataExport {
    return {
        exportedAt: '2026-12-18T12:00:00.000Z',
        notice: {
            retention: 'Logs podem permanecer por até 90 dias.',
            notIncluded: ['Senha da conta (password)', 'Hashes (token_hash, code_hash)']
        },
        account: {
            id: 42,
            username: 'lyra',
            email: 'lyra@example.com',
            avatar: null,
            discordId: null,
            isBeta: false,
            isPremium: false,
            lastUse: null,
            createdAt: '2025-01-02T03:04:05.000Z',
            termsAcceptedAt: null,
            emailVerifiedAt: null
        },
        sheets: [],
        liveLinks: [],
        macros: [],
        configuration: null,
        announcementsSeen: [],
        moderation: [],
        sessions: [],
        syncCodes: [],
        accountMerges: [],
        activityLogs: []
    };
}

beforeAll(async () => {
    vi.stubGlobal('defineEventHandler', (fn: unknown) => fn);
    vi.stubGlobal('getRequestHeader', (event: unknown, name: string) => {
        return (event as TestEvent).__test.headers[name.toLowerCase()];
    });
    vi.stubGlobal('getRequestHost', (event: unknown) => {
        return (event as TestEvent).__test.headers.host ?? '';
    });
    vi.stubGlobal('getRequestProtocol', (event: unknown) => {
        return (event as TestEvent).__test.headers.protocol ?? '';
    });
    vi.stubGlobal('createError', (input: { statusCode?: number; message?: string; statusMessage?: string }) => {
        return Object.assign(new Error(input.message ?? input.statusMessage ?? 'Erro'), {
            statusCode: input.statusCode
        });
    });
    vi.stubGlobal('readBody', async (event: unknown) => {
        const state = (event as TestEvent).__test;

        if (state.shouldThrowBody) {
            throw new Error('corpo inválido');
        }

        return state.body;
    });
    vi.stubGlobal('setHeader', (event: unknown, name: string, value: string | number) => {
        (event as TestEvent).__test.res.headers[name.toLowerCase()] = String(value);
    });
    vi.stubGlobal('setResponseStatus', (event: unknown, status: number) => {
        (event as TestEvent).__test.res.statusCode = status;
    });

    const dadosModule = await import('../../server/api/conta/dados.post');
    const excluirModule = await import('../../server/api/conta/excluir.post');

    exportHandler = dadosModule.default as unknown as ExportHandler;
    deleteHandler = excluirModule.default as unknown as DeleteHandler;
});

afterAll(() => {
    vi.unstubAllGlobals();
});

beforeEach(() => {
    logMocks.info.mockReset();
    logMocks.warn.mockReset();
    logMocks.error.mockReset();
    logMocks.forRequest.mockReset();
    logMocks.forRequest.mockReturnValue(logMocks);

    accountMocks.verifyCurrentPassword.mockReset();
    accountMocks.verifyCurrentPassword.mockResolvedValue(undefined);
    accountMocks.changePassword.mockReset();
    accountMocks.changeUsername.mockReset();

    privacyMocks.exportAccountData.mockReset();
    privacyMocks.deleteAccount.mockReset();
    privacyMocks.deleteAccount.mockResolvedValue(undefined);

    realtimeMocks.disconnectUserSessions.mockReset();
    realtimeMocks.disconnectUserSessions.mockResolvedValue(0);

    sessionCookieMocks.clearSessionCookie.mockReset();

    rateLimitMocks.consumeAccountExport.mockReset();
    rateLimitMocks.consumeAccountExport.mockReturnValue({ allowed: true, retryAfterSeconds: 0 });
    rateLimitMocks.consumeAccountDelete.mockReset();
    rateLimitMocks.consumeAccountDelete.mockReturnValue({ allowed: true, retryAfterSeconds: 0 });
});

describe('handler POST /api/conta/dados', () => {
    it('responde 401 sem sessão e não consulta senha, serviço ou limite', async () => {
        const { event, res } = createEvent({ user: null, body: { currentPassword: 'atual' } });

        const result = await exportHandler(event);

        expect(res.statusCode).toBe(401);
        expect(res.headers['cache-control']).toBe('private, no-store');
        expect(result).toEqual({ message: 'Não autenticado.' });
        expect(rateLimitMocks.consumeAccountExport).not.toHaveBeenCalled();
        expect(accountMocks.verifyCurrentPassword).not.toHaveBeenCalled();
        expect(privacyMocks.exportAccountData).not.toHaveBeenCalled();
    });

    it('responde 429 com retry-after ao esgotar o limite por usuário', async () => {
        rateLimitMocks.consumeAccountExport.mockReturnValue({ allowed: false, retryAfterSeconds: 120 });
        const { event, res } = createEvent({ body: { currentPassword: 'atual' } });

        const result = await exportHandler(event);

        expect(res.statusCode).toBe(429);
        expect(res.headers['cache-control']).toBe('private, no-store');
        expect(res.headers['retry-after']).toBe('120');
        expect(result).toEqual({ message: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' });
        expect(rateLimitMocks.consumeAccountExport).toHaveBeenCalledWith(42);
        expect(accountMocks.verifyCurrentPassword).not.toHaveBeenCalled();
        expect(privacyMocks.exportAccountData).not.toHaveBeenCalled();
    });

    it('responde 400 quando o corpo não tem senha ou não pode ser lido', async () => {
        const empty = createEvent({ body: {} });

        const emptyResult = await exportHandler(empty.event);

        expect(empty.res.statusCode).toBe(400);
        expect(empty.res.headers['cache-control']).toBe('private, no-store');
        expect(emptyResult).toEqual({ message: 'Informe sua senha atual.' });

        const broken = createEvent({ bodyThrows: true });

        const brokenResult = await exportHandler(broken.event);

        expect(broken.res.statusCode).toBe(400);
        expect(broken.res.headers['cache-control']).toBe('private, no-store');
        expect(brokenResult).toEqual({ message: 'Informe sua senha atual.' });
        expect(accountMocks.verifyCurrentPassword).not.toHaveBeenCalled();
        expect(privacyMocks.exportAccountData).not.toHaveBeenCalled();
    });

    it('responde 400 e não exporta quando a senha atual é inválida', async () => {
        accountMocks.verifyCurrentPassword.mockRejectedValue(new InvalidCurrentPasswordError());
        const { event, res } = createEvent({ body: { currentPassword: 'senha-errada' } });

        const result = await exportHandler(event);

        expect(res.statusCode).toBe(400);
        expect(res.headers['cache-control']).toBe('private, no-store');
        expect(result).toEqual({ message: 'Senha atual incorreta.' });
        expect(accountMocks.verifyCurrentPassword).toHaveBeenCalledWith(42, 'senha-errada');
        expect(privacyMocks.exportAccountData).not.toHaveBeenCalled();
        expect(logMocks.warn).toHaveBeenCalledWith(
            'Senha atual incorreta na exportação de dados',
            expect.objectContaining({
                event: 'privacy.export_denied',
                error_code: 'invalid_current_password',
                user_id: 42
            })
        );
        expect(JSON.stringify(logMocks.warn.mock.calls)).not.toContain('senha-errada');
    });

    it('responde 404 quando a conta não existe', async () => {
        privacyMocks.exportAccountData.mockRejectedValue(new AccountNotFoundError());
        const { event, res } = createEvent({ body: { currentPassword: 'atual' } });

        const result = await exportHandler(event);

        expect(res.statusCode).toBe(404);
        expect(res.headers['cache-control']).toBe('private, no-store');
        expect(result).toEqual({ message: 'Conta não encontrada.' });
    });

    it('exporta o relatório com cabeçalhos seguros e nome de arquivo sanitizado', async () => {
        const report = createReport();
        privacyMocks.exportAccountData.mockResolvedValue(report);
        const { event, res } = createEvent({
            user: { id: 42, username: '  Lyra Voss!! ' },
            body: { currentPassword: 'senha-atual' }
        });

        const result = await exportHandler(event);

        expect(res.statusCode).toBe(200);
        expect(result).toEqual(report);
        expect(res.headers['content-disposition']).toBe('attachment; filename="kami-dados-lyra_voss-2026-12-18.json"');
        expect(res.headers['cache-control']).toBe('private, no-store');
        expect(accountMocks.verifyCurrentPassword).toHaveBeenCalledWith(42, 'senha-atual');
        expect(privacyMocks.exportAccountData).toHaveBeenCalledWith(42);
        expect(logMocks.info).toHaveBeenCalledWith(
            'Dados da conta exportados',
            expect.objectContaining({ event: 'privacy.data_exported', user_id: 42 })
        );
        expect(JSON.stringify(logMocks.info.mock.calls)).not.toContain('senha-atual');
    });

    it('usa conta no nome do arquivo quando o username é nulo', async () => {
        privacyMocks.exportAccountData.mockResolvedValue(createReport());
        const { event, res } = createEvent({
            user: { id: 42, username: null },
            body: { currentPassword: 'senha-atual' }
        });

        await exportHandler(event);

        expect(res.headers['content-disposition']).toBe('attachment; filename="kami-dados-conta-2026-12-18.json"');
    });

    it('responde 503 genérico e registra o erro quando a exportação falha', async () => {
        privacyMocks.exportAccountData.mockRejectedValue(new Error('SQL SECRETO password=abc'));
        const { event, res } = createEvent({ body: { currentPassword: 'atual' } });

        const result = await exportHandler(event);

        expect(res.statusCode).toBe(503);
        expect(res.headers['cache-control']).toBe('private, no-store');
        expect(result).toEqual({ message: 'Não foi possível gerar o relatório. Tente novamente em instantes.' });
        expect(JSON.stringify(result)).not.toContain('SQL SECRETO');
        expect(JSON.stringify(result)).not.toContain('abc');
        expect(logMocks.error).toHaveBeenCalledWith(
            'Falha ao gerar relatório de dados da conta',
            expect.objectContaining({ event: 'privacy.export_failed', user_id: 42 })
        );
    });
});

describe('handler POST /api/conta/excluir', () => {
    it('responde 401 sem sessão e não consulta senha, serviço ou limite', async () => {
        const { event, res } = createEvent({
            user: null,
            body: { currentPassword: 'atual', confirmation: 'EXCLUIR' }
        });

        const result = await deleteHandler(event);

        expect(res.statusCode).toBe(401);
        expect(res.headers['cache-control']).toBe('private, no-store');
        expect(result).toEqual({ message: 'Não autenticado.' });
        expect(rateLimitMocks.consumeAccountDelete).not.toHaveBeenCalled();
        expect(accountMocks.verifyCurrentPassword).not.toHaveBeenCalled();
        expect(privacyMocks.deleteAccount).not.toHaveBeenCalled();
    });

    it('responde 429 com retry-after ao esgotar o limite por usuário', async () => {
        rateLimitMocks.consumeAccountDelete.mockReturnValue({ allowed: false, retryAfterSeconds: 300 });
        const { event, res } = createEvent({
            body: { currentPassword: 'atual', confirmation: 'EXCLUIR' }
        });

        const result = await deleteHandler(event);

        expect(res.statusCode).toBe(429);
        expect(res.headers['cache-control']).toBe('private, no-store');
        expect(res.headers['retry-after']).toBe('300');
        expect(result).toEqual({ message: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' });
        expect(rateLimitMocks.consumeAccountDelete).toHaveBeenCalledWith(42);
        expect(accountMocks.verifyCurrentPassword).not.toHaveBeenCalled();
        expect(privacyMocks.deleteAccount).not.toHaveBeenCalled();
    });

    it('responde 400 para confirmação inválida, senha vazia ou corpo ilegível sem excluir', async () => {
        const invalidConfirmation = createEvent({
            body: { currentPassword: 'atual', confirmation: 'excluir' }
        });
        const emptyPassword = createEvent({
            body: { currentPassword: '', confirmation: 'EXCLUIR' }
        });
        const brokenBody = createEvent({ bodyThrows: true });
        const expected = { message: 'Digite EXCLUIR para confirmar e informe sua senha atual.' };

        for (const request of [invalidConfirmation, emptyPassword, brokenBody]) {
            const result = await deleteHandler(request.event);

            expect(request.res.statusCode).toBe(400);
            expect(request.res.headers['cache-control']).toBe('private, no-store');
            expect(result).toEqual(expected);
        }

        expect(accountMocks.verifyCurrentPassword).not.toHaveBeenCalled();
        expect(privacyMocks.deleteAccount).not.toHaveBeenCalled();
    });

    it('responde 400 e não exclui quando a senha atual é inválida', async () => {
        accountMocks.verifyCurrentPassword.mockRejectedValue(new InvalidCurrentPasswordError());
        const { event, res } = createEvent({
            body: { currentPassword: 'senha-errada', confirmation: 'EXCLUIR' }
        });

        const result = await deleteHandler(event);

        expect(res.statusCode).toBe(400);
        expect(res.headers['cache-control']).toBe('private, no-store');
        expect(result).toEqual({ message: 'Senha atual incorreta.' });
        expect(accountMocks.verifyCurrentPassword).toHaveBeenCalledWith(42, 'senha-errada');
        expect(privacyMocks.deleteAccount).not.toHaveBeenCalled();
        expect(sessionCookieMocks.clearSessionCookie).not.toHaveBeenCalled();
        expect(realtimeMocks.disconnectUserSessions).not.toHaveBeenCalled();
        expect(logMocks.warn).toHaveBeenCalledWith(
            'Senha atual incorreta na exclusão de conta',
            expect.objectContaining({
                event: 'privacy.delete_denied',
                error_code: 'invalid_current_password',
                user_id: 42
            })
        );
        expect(JSON.stringify(logMocks.warn.mock.calls)).not.toContain('senha-errada');
    });

    it('responde 404 quando a conta não existe', async () => {
        privacyMocks.deleteAccount.mockRejectedValue(new AccountNotFoundError());
        const { event, res } = createEvent({
            body: { currentPassword: 'atual', confirmation: 'EXCLUIR' }
        });

        const result = await deleteHandler(event);

        expect(res.statusCode).toBe(404);
        expect(res.headers['cache-control']).toBe('private, no-store');
        expect(result).toEqual({ message: 'Conta não encontrada.' });
        expect(sessionCookieMocks.clearSessionCookie).not.toHaveBeenCalled();
        expect(realtimeMocks.disconnectUserSessions).not.toHaveBeenCalled();
    });

    it('exclui a conta, limpa o cookie e desconecta as sessões', async () => {
        const { event, res } = createEvent({
            body: { currentPassword: 'senha-atual', confirmation: 'EXCLUIR' }
        });

        const result = await deleteHandler(event);

        expect(res.statusCode).toBe(200);
        expect(res.headers['cache-control']).toBe('private, no-store');
        expect(result).toEqual({ message: 'Conta excluída.' });
        expect(accountMocks.verifyCurrentPassword).toHaveBeenCalledWith(42, 'senha-atual');
        expect(privacyMocks.deleteAccount).toHaveBeenCalledWith(42);
        expect(accountMocks.verifyCurrentPassword.mock.invocationCallOrder[0]).toBeLessThan(
            privacyMocks.deleteAccount.mock.invocationCallOrder[0]
        );
        expect(sessionCookieMocks.clearSessionCookie).toHaveBeenCalledWith(event);
        expect(realtimeMocks.disconnectUserSessions).toHaveBeenCalledWith(42);
        expect(logMocks.info).toHaveBeenCalledWith(
            'Conta excluída',
            expect.objectContaining({ event: 'privacy.account_deleted', user_id: 42 })
        );
        expect(JSON.stringify(logMocks.info.mock.calls)).not.toContain('senha-atual');
    });

    it('mantém o sucesso quando limpar cookie e desconectar sessões falham', async () => {
        sessionCookieMocks.clearSessionCookie.mockImplementation(() => {
            throw new Error('cookie falhou');
        });
        realtimeMocks.disconnectUserSessions.mockRejectedValue(new Error('socket falhou'));
        const { event, res } = createEvent({
            body: { currentPassword: 'atual', confirmation: 'EXCLUIR' }
        });

        const result = await deleteHandler(event);

        expect(res.statusCode).toBe(200);
        expect(res.headers['cache-control']).toBe('private, no-store');
        expect(result).toEqual({ message: 'Conta excluída.' });
        expect(privacyMocks.deleteAccount).toHaveBeenCalledWith(42);
        expect(sessionCookieMocks.clearSessionCookie).toHaveBeenCalledWith(event);
        expect(realtimeMocks.disconnectUserSessions).toHaveBeenCalledWith(42);
        expect(logMocks.warn).toHaveBeenCalledWith(
            'Falha ao limpar cookie de sessão após exclusão',
            expect.objectContaining({ event: 'privacy.session_cookie_clear_failed', user_id: 42 })
        );
        expect(logMocks.warn).toHaveBeenCalledWith(
            'Falha ao desconectar sessões após exclusão',
            expect.objectContaining({ event: 'privacy.sessions_disconnect_failed', user_id: 42 })
        );
        expect(logMocks.info).toHaveBeenCalledWith(
            'Conta excluída',
            expect.objectContaining({ event: 'privacy.account_deleted', user_id: 42 })
        );
    });

    it('responde 503 genérico quando a exclusão falha inesperadamente', async () => {
        privacyMocks.deleteAccount.mockRejectedValue(new Error('banco SQL segredo'));
        const { event, res } = createEvent({
            body: { currentPassword: 'atual', confirmation: 'EXCLUIR' }
        });

        const result = await deleteHandler(event);

        expect(res.statusCode).toBe(503);
        expect(res.headers['cache-control']).toBe('private, no-store');
        expect(result).toEqual({
            message: 'Não foi possível excluir a conta. Tente novamente em instantes.'
        });
        expect(JSON.stringify(result)).not.toContain('banco SQL segredo');
        expect(sessionCookieMocks.clearSessionCookie).not.toHaveBeenCalled();
        expect(realtimeMocks.disconnectUserSessions).not.toHaveBeenCalled();
        expect(logMocks.error).toHaveBeenCalledWith(
            'Falha ao excluir a conta',
            expect.objectContaining({ event: 'privacy.delete_failed', user_id: 42 })
        );
    });
});
