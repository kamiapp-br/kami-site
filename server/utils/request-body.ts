import { getHeader, readRawBody, type H3Event } from 'h3';
import type { IncomingMessage } from 'node:http';

export const SHEET_BODY_MAX_BYTES = 512_000;

const RAW_BODY_SYMBOL = Symbol.for('h3RawBody');

export class RequestBodyTooLargeError extends Error {
    constructor() {
        super('Corpo da requisição muito grande');
        this.name = 'RequestBodyTooLargeError';
    }
}

function parseRawBody(raw: Buffer | null | undefined, maxBytes: number): unknown {
    if (!raw || raw.byteLength === 0) {
        return null;
    }

    if (raw.byteLength > maxBytes) {
        throw new RequestBodyTooLargeError();
    }

    try {
        return JSON.parse(raw.toString('utf8'));
    } catch {
        return null;
    }
}

function readLimitedStream(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        const chunks: Buffer[] = [];
        let total = 0;
        let settled = false;

        const cleanup = (): void => {
            req.off('data', onData);
            req.off('end', onEnd);
            req.off('error', onError);
        };

        const finish = (error?: Error, buffer?: Buffer): void => {
            if (settled) {
                return;
            }

            settled = true;
            cleanup();

            if (error) {
                reject(error);
                return;
            }

            resolve(buffer ?? Buffer.alloc(0));
        };

        const onData = (chunk: Buffer | string): void => {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            total += buffer.byteLength;

            if (total > maxBytes) {
                req.resume();
                finish(new RequestBodyTooLargeError());
                return;
            }

            chunks.push(buffer);
        };

        const onEnd = (): void => {
            finish(undefined, Buffer.concat(chunks));
        };

        const onError = (error: Error): void => {
            finish(error);
        };

        req.on('data', onData);
        req.on('end', onEnd);
        req.on('error', onError);
    });
}

function hasCachedRawBody(event: H3Event): boolean {
    const eventRecord = event as unknown as {
        _requestBody?: unknown;
        web?: { request?: { body?: unknown } };
    };
    const req = event.node.req as unknown as Record<PropertyKey, unknown>;

    return (
        Boolean(eventRecord._requestBody) ||
        Boolean(eventRecord.web?.request?.body) ||
        RAW_BODY_SYMBOL in req ||
        'rawBody' in req ||
        'body' in req
    );
}

/**
 * Lê o JSON com um teto de bytes antes do parse. Rejeita pelo Content-Length
 * declarado e interrompe o stream ao ultrapassar o limite; mantém o fallback
 * para eventos sem stream Node (evento falso de teste ou corpo já em cache).
 */
export async function readLimitedJsonBody(event: H3Event, maxBytes: number = SHEET_BODY_MAX_BYTES): Promise<unknown> {
    const declaredHeader = getHeader(event, 'content-length');
    const declared = typeof declaredHeader === 'string' ? Number(declaredHeader) : Number.NaN;

    if (Number.isFinite(declared) && declared > maxBytes) {
        throw new RequestBodyTooLargeError();
    }

    const req = event.node?.req;

    if (!req || hasCachedRawBody(event)) {
        const raw = await readRawBody(event, false);
        return parseRawBody(raw, maxBytes);
    }

    if (req.readableEnded) {
        return null;
    }

    const raw = await readLimitedStream(req, maxBytes);
    return parseRawBody(raw, maxBytes);
}
