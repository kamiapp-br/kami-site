import { PassThrough, Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h3Mocks = vi.hoisted(() => ({
    getHeader: vi.fn(),
    readRawBody: vi.fn()
}));

vi.mock('h3', () => ({
    getHeader: h3Mocks.getHeader,
    readRawBody: h3Mocks.readRawBody
}));

import { readLimitedJsonBody, RequestBodyTooLargeError } from '../../server/utils/request-body';

function fakeEvent(req?: unknown): unknown {
    return { node: req ? { req } : undefined };
}

describe('readLimitedJsonBody', () => {
    beforeEach(() => {
        h3Mocks.getHeader.mockReset();
        h3Mocks.readRawBody.mockReset();
    });

    it('rejeita Content-Length acima do teto sem ler o stream', async () => {
        let readCalled = false;
        const req = new Readable({
            read() {
                readCalled = true;
            }
        });
        h3Mocks.getHeader.mockReturnValue('100');

        await expect(readLimitedJsonBody(fakeEvent(req) as never, 10)).rejects.toBeInstanceOf(RequestBodyTooLargeError);
        expect(readCalled).toBe(false);
        expect(h3Mocks.readRawBody).not.toHaveBeenCalled();
    });

    it('interrompe o stream ao ultrapassar o teto sem esperar o fim', async () => {
        h3Mocks.getHeader.mockReturnValue(undefined);
        const stream = new PassThrough();
        const promise = readLimitedJsonBody(fakeEvent(stream) as never, 5);

        stream.write('{"a":1}');

        await expect(promise).rejects.toBeInstanceOf(RequestBodyTooLargeError);
        stream.destroy();
    });

    it('lê JSON válido em streaming e devolve null para corpo vazio ou inválido', async () => {
        h3Mocks.getHeader.mockReturnValue(undefined);

        await expect(
            readLimitedJsonBody(fakeEvent(Readable.from([Buffer.from('{"ok":true}')])) as never, 100)
        ).resolves.toEqual({ ok: true });
        await expect(readLimitedJsonBody(fakeEvent(Readable.from([])) as never, 100)).resolves.toBeNull();
        await expect(
            readLimitedJsonBody(fakeEvent(Readable.from([Buffer.from('{quebrado')])) as never, 100)
        ).resolves.toBeNull();
    });

    it('mantém fallback para evento sem stream Node ou corpo já em cache', async () => {
        h3Mocks.getHeader.mockReturnValue(undefined);
        h3Mocks.readRawBody.mockResolvedValueOnce(Buffer.from('{"fallback":true}'));

        await expect(readLimitedJsonBody(fakeEvent(undefined) as never, 100)).resolves.toEqual({ fallback: true });

        const req = new Readable({ read() {} }) as unknown as Record<PropertyKey, unknown>;
        req[Symbol.for('h3RawBody')] = Promise.resolve(Buffer.alloc(0));
        h3Mocks.readRawBody.mockResolvedValueOnce(Buffer.from('{"cached":true}'));

        await expect(readLimitedJsonBody(fakeEvent(req) as never, 100)).resolves.toEqual({ cached: true });
    });
});
