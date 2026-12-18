import type { H3Event } from 'h3';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { assertSameOrigin, isSameOriginValues } from '../../server/utils/request-origin';

interface OriginEventState {
    origin?: string | null;
    referer?: string | null;
    host?: string;
    forwardedHost?: string;
    protocol?: string | null;
}

type OriginEvent = H3Event & { __origin: OriginEventState };

function createOriginEvent(state: OriginEventState): H3Event {
    return { __origin: state } as unknown as H3Event;
}

function captureOriginError(event: H3Event): unknown {
    try {
        assertSameOrigin(event);
    } catch (error) {
        return error;
    }

    throw new Error('assertSameOrigin não lançou erro');
}

beforeAll(() => {
    vi.stubGlobal('getRequestHeader', (event: unknown, name: string) => {
        const state = (event as OriginEvent).__origin;
        const header = name.toLowerCase();

        if (header === 'origin') {
            return state.origin ?? undefined;
        }

        if (header === 'referer') {
            return state.referer ?? undefined;
        }

        return undefined;
    });
    vi.stubGlobal('getRequestHost', (event: unknown, options?: { xForwardedHost?: boolean }) => {
        const state = (event as OriginEvent).__origin;
        return options?.xForwardedHost ? (state.forwardedHost ?? state.host) : state.host;
    });
    vi.stubGlobal('getRequestProtocol', (event: unknown) => {
        return (event as OriginEvent).__origin.protocol;
    });
    vi.stubGlobal('createError', (input: { statusCode?: number; message?: string }) => {
        return Object.assign(new Error(input.message ?? 'Erro'), { statusCode: input.statusCode });
    });
});

afterAll(() => {
    vi.unstubAllGlobals();
});

describe('verificação de origem', () => {
    it('aceita Origin com o mesmo host e protocolo', () => {
        expect(
            isSameOriginValues({
                origin: 'https://kamiapp.com.br',
                referer: null,
                host: 'kamiapp.com.br',
                protocol: 'https'
            })
        ).toBe(true);
    });

    it('aceita host com porta', () => {
        expect(
            isSameOriginValues({
                origin: 'http://localhost:3000',
                referer: null,
                host: 'localhost:3000',
                protocol: 'http'
            })
        ).toBe(true);
    });

    it('usa o Referer quando o Origin não vem', () => {
        expect(
            isSameOriginValues({
                origin: null,
                referer: 'https://kamiapp.com.br/entrar',
                host: 'kamiapp.com.br',
                protocol: 'https'
            })
        ).toBe(true);
    });

    it('recusa outro host', () => {
        expect(
            isSameOriginValues({
                origin: 'https://malicioso.example',
                referer: null,
                host: 'kamiapp.com.br',
                protocol: 'https'
            })
        ).toBe(false);
    });

    it('recusa outro protocolo', () => {
        expect(
            isSameOriginValues({
                origin: 'http://kamiapp.com.br',
                referer: null,
                host: 'kamiapp.com.br',
                protocol: 'https'
            })
        ).toBe(false);
    });

    it('recusa quando não há Origin nem Referer', () => {
        expect(
            isSameOriginValues({
                origin: null,
                referer: null,
                host: 'kamiapp.com.br',
                protocol: 'https'
            })
        ).toBe(false);
    });

    it('recusa URL malformada', () => {
        expect(
            isSameOriginValues({
                origin: 'nao-e-uma-url',
                referer: null,
                host: 'kamiapp.com.br',
                protocol: 'https'
            })
        ).toBe(false);
    });
});

describe('assertSameOrigin', () => {
    it('aceita Origin válido e Referer válido na ausência de Origin', () => {
        const withOrigin = createOriginEvent({
            origin: 'https://kamiapp.com.br',
            referer: null,
            host: 'kamiapp.com.br',
            protocol: 'https'
        });
        const withReferer = createOriginEvent({
            origin: null,
            referer: 'https://kamiapp.com.br/painel',
            host: 'kamiapp.com.br',
            protocol: 'https'
        });

        expect(() => assertSameOrigin(withOrigin)).not.toThrow();
        expect(() => assertSameOrigin(withReferer)).not.toThrow();
    });

    it('ignora X-Forwarded-Host e recusa quando o host real diverge do Origin', () => {
        const event = createOriginEvent({
            origin: 'https://malicioso.example',
            referer: null,
            host: 'kamiapp.com.br',
            forwardedHost: 'malicioso.example',
            protocol: 'https'
        });

        expect(captureOriginError(event)).toMatchObject({
            statusCode: 403,
            message: 'Requisição recusada.'
        });
    });

    it('recusa protocolo vazio ou ausente', () => {
        const emptyProtocol = createOriginEvent({
            origin: 'https://kamiapp.com.br',
            referer: null,
            host: 'kamiapp.com.br',
            protocol: ''
        });
        const missingProtocol = createOriginEvent({
            origin: 'https://kamiapp.com.br',
            referer: null,
            host: 'kamiapp.com.br',
            protocol: null
        });

        expect(captureOriginError(emptyProtocol)).toMatchObject({
            statusCode: 403,
            message: 'Requisição recusada.'
        });
        expect(captureOriginError(missingProtocol)).toMatchObject({
            statusCode: 403,
            message: 'Requisição recusada.'
        });
    });

    it('lança erro 403 para Origin inválido', () => {
        const event = createOriginEvent({
            origin: 'https://malicioso.example',
            referer: null,
            host: 'kamiapp.com.br',
            protocol: 'https'
        });

        expect(captureOriginError(event)).toMatchObject({
            statusCode: 403,
            message: 'Requisição recusada.'
        });
    });
});
