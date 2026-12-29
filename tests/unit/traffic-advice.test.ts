import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

let handler: (event: unknown) => string;
let headers: Record<string, string>;

beforeAll(async () => {
    headers = {};
    vi.stubGlobal('defineEventHandler', (fn: unknown) => fn);
    vi.stubGlobal('setHeader', (event: unknown, name: string, value: string) => {
        headers[name] = value;
    });

    const module = await import('../../server/routes/.well-known/traffic-advice.get');
    handler = module.default as unknown as (event: unknown) => string;
});

afterAll(() => {
    vi.unstubAllGlobals();
});

describe('/.well-known/traffic-advice', () => {
    it('responde 200 com JSON cacheável', () => {
        expect(handler({})).toBe('[]');
        expect(headers['content-type']).toBe('application/json; charset=utf-8');
        expect(headers['cache-control']).toBe('public, max-age=86400');
    });
});
