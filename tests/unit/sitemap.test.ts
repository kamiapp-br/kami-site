import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { tutorialsPtBr } from '../../shared/content/tutorials/pt-br';

let sitemapHandler: (event: unknown) => string;
let sitemapsAliasHandler: (event: unknown) => string;
let sitemapIndexAliasHandler: (event: unknown) => string;
let headers: Record<string, string>;

beforeAll(async () => {
    headers = {};
    vi.stubGlobal('defineEventHandler', (handler: unknown) => handler);
    vi.stubGlobal('useRuntimeConfig', () => ({ public: { siteUrl: 'https://kamiapp.com.br/' } }));
    vi.stubGlobal('setHeader', (event: unknown, name: string, value: string) => {
        headers[name] = value;
    });

    const module = await import('../../server/routes/sitemap.xml');
    const sitemapsAlias = await import('../../server/routes/sitemaps.xml');
    const sitemapIndexAlias = await import('../../server/routes/sitemap_index.xml');
    sitemapHandler = module.default as unknown as (event: unknown) => string;
    sitemapsAliasHandler = sitemapsAlias.default as unknown as (event: unknown) => string;
    sitemapIndexAliasHandler = sitemapIndexAlias.default as unknown as (event: unknown) => string;
});

afterAll(() => {
    vi.unstubAllGlobals();
});

describe('sitemap.xml', () => {
    it('inclui o índice e os tutoriais publicados com URLs absolutas', () => {
        const text = sitemapHandler({});

        expect(headers['content-type']).toBe('application/xml; charset=utf-8');
        expect(headers['cache-control']).toBe('public, max-age=3600');
        expect(text).toContain('<loc>https://kamiapp.com.br/tutoriais</loc>');
        expect(text).toContain('<loc>https://kamiapp.com.br/termos</loc>');

        for (const tutorial of tutorialsPtBr) {
            expect(text).toContain(`<loc>https://kamiapp.com.br/tutoriais/${tutorial.slug}</loc>`);
        }
    });

    it('expõe o mesmo XML e cabeçalhos nos aliases sitemaps.xml e sitemap_index.xml', () => {
        const canonical = sitemapHandler({});

        for (const aliasHandler of [sitemapsAliasHandler, sitemapIndexAliasHandler]) {
            delete headers['content-type'];
            delete headers['cache-control'];

            expect(aliasHandler({})).toBe(canonical);
            expect(headers['content-type']).toBe('application/xml; charset=utf-8');
            expect(headers['cache-control']).toBe('public, max-age=3600');
        }
    });
});
