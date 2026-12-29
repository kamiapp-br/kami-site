import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

let robotsHandler: (event: unknown) => string;

beforeAll(async () => {
    vi.stubGlobal('defineEventHandler', (handler: unknown) => handler);
    vi.stubGlobal('useRuntimeConfig', () => ({ public: { siteUrl: 'https://kamiapp.com.br/' } }));
    vi.stubGlobal('setHeader', () => undefined);

    const module = await import('../../server/routes/robots.txt');
    robotsHandler = module.default as unknown as (event: unknown) => string;
});

afterAll(() => {
    vi.unstubAllGlobals();
});

describe('robots.txt', () => {
    it('bloqueia /macros e /macro/ e mantém o sitemap', () => {
        const text = robotsHandler({});

        expect(text).toContain('Disallow: /macros');
        expect(text).toContain('Disallow: /macro/');
        expect(text).toContain('Sitemap: https://kamiapp.com.br/sitemap.xml');
    });
});
