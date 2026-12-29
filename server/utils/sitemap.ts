import type { H3Event } from 'h3';
import { tutorialsPtBr } from '../../shared/content/tutorials/pt-br';

const lastModified = '2026-12-23';

function escapeXml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function resolveSiteUrl(value: unknown): string {
    const raw = String(value || 'https://kamiapp.com.br').replace(/\/+$/, '');

    try {
        const parsed = new URL(raw);

        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
            return 'https://kamiapp.com.br';
        }

        return parsed.toString().replace(/\/+$/, '');
    } catch {
        return 'https://kamiapp.com.br';
    }
}

/**
 * Monta o XML do sitemap público. É reutilizado pelos aliases
 * `/sitemaps.xml` e `/sitemap_index.xml`, que alguns crawlers procuram
 * antes de `/sitemap.xml`.
 */
export function buildSitemapXml(event: H3Event): string {
    const config = useRuntimeConfig(event);
    const siteUrl = resolveSiteUrl(config.public.siteUrl);

    const routes = [
        { path: '/', priority: '1.0', frequency: 'weekly' },
        { path: '/tutoriais', priority: '0.7', frequency: 'weekly' },
        ...tutorialsPtBr.map(tutorial => ({
            path: `/tutoriais/${tutorial.slug}`,
            priority: '0.6',
            frequency: 'monthly'
        })),
        { path: '/termos', priority: '0.4', frequency: 'yearly' },
        { path: '/privacidade', priority: '0.4', frequency: 'yearly' },
        { path: '/terms', priority: '0.3', frequency: 'yearly' },
        { path: '/privacy', priority: '0.3', frequency: 'yearly' }
    ];

    const urls = routes
        .map(
            route => `    <url>
        <loc>${escapeXml(`${siteUrl}${route.path}`)}</loc>
        <lastmod>${lastModified}</lastmod>
        <changefreq>${route.frequency}</changefreq>
        <priority>${route.priority}</priority>
    </url>`
        )
        .join('\n');

    setHeader(event, 'content-type', 'application/xml; charset=utf-8');
    setHeader(event, 'cache-control', 'public, max-age=3600');

    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}
