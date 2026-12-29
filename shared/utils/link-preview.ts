export const TUTORIALS_OG_IMAGE = '/og/tutoriais.png';
export const MACRO_OG_IMAGE = '/og/macro.png';
export const TUTORIALS_INDEX_DESCRIPTION = 'Guias para usar o Kami: conta, fichas, macros, Discord e suporte.';
export const OG_IMAGE_TYPE = 'image/png';
export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;

export type LinkPreviewMetaTag = { property: string; content: string } | { name: string; content: string };

export interface LinkPreview {
    title: string;
    canonical: string;
    meta: LinkPreviewMetaTag[];
}

export interface LinkPreviewInput {
    siteUrl: string;
    path: string;
    type: 'website' | 'article';
    title: string;
    ogTitle: string;
    description: string;
    imagePath: string;
    imageAlt: string;
    imageType?: string;
    imageWidth?: number;
    imageHeight?: number;
    twitterCard?: 'summary' | 'summary_large_image';
    locale?: string;
}

function normalizedSiteUrl(siteUrl: string): string {
    return siteUrl.replace(/\/+$/, '');
}

function absoluteUrl(siteUrl: string, value: string): string {
    if (/^https?:\/\//i.test(value)) {
        return value;
    }

    const path = value.startsWith('/') ? value : `/${value}`;

    return `${normalizedSiteUrl(siteUrl)}${path}`;
}

/**
 * URL canônica de uma página de macro. O `id` só entra como desambiguador de
 * nomes duplicados, como em `shared/utils/sheet-url.ts`.
 */
export function macroPath(userId: number, macroName: string, preferredId?: number | null): string {
    const path = `/macro/${userId}/${encodeURIComponent(macroName)}`;

    if (typeof preferredId !== 'number' || !Number.isInteger(preferredId) || preferredId <= 0) {
        return path;
    }

    return `${path}?id=${preferredId}`;
}

export function tutorialOgImagePath(slug: string): string {
    return `/og/tutoriais/${encodeURIComponent(slug)}.png`;
}

/**
 * Monta o bloco Open Graph + Twitter card no mesmo formato da home e da ficha
 * pública. A página adiciona `robots` e `description` próprios quando precisar.
 */
export function buildLinkPreview(input: LinkPreviewInput): LinkPreview {
    const canonical = absoluteUrl(input.siteUrl, input.path);
    const image = absoluteUrl(input.siteUrl, input.imagePath);
    const meta: LinkPreviewMetaTag[] = [
        { property: 'og:type', content: input.type },
        { property: 'og:site_name', content: 'Kami' },
        { property: 'og:title', content: input.ogTitle },
        { property: 'og:description', content: input.description },
        { property: 'og:url', content: canonical },
        { property: 'og:image', content: image },
        { property: 'og:image:alt', content: input.imageAlt },
        { property: 'og:locale', content: input.locale ?? 'pt_BR' }
    ];

    if (input.imageType) {
        meta.push({ property: 'og:image:type', content: input.imageType });
    }

    if (input.imageWidth) {
        meta.push({ property: 'og:image:width', content: String(input.imageWidth) });
    }

    if (input.imageHeight) {
        meta.push({ property: 'og:image:height', content: String(input.imageHeight) });
    }

    meta.push(
        { name: 'twitter:card', content: input.twitterCard ?? 'summary_large_image' },
        { name: 'twitter:title', content: input.ogTitle },
        { name: 'twitter:description', content: input.description },
        { name: 'twitter:image', content: image }
    );

    return { title: input.title, canonical, meta };
}

export interface TutorialPreviewInput {
    siteUrl: string;
    slug: string;
    title: string;
    summary: string;
}

export function tutorialPreview(input: TutorialPreviewInput): LinkPreview {
    const title = `${input.title} - Tutoriais - Kami`;

    return buildLinkPreview({
        siteUrl: input.siteUrl,
        path: `/tutoriais/${encodeURIComponent(input.slug)}`,
        type: 'article',
        title,
        ogTitle: title,
        description: input.summary,
        imagePath: tutorialOgImagePath(input.slug),
        imageAlt: `Tutorial "${input.title}" - Kami`,
        imageType: OG_IMAGE_TYPE,
        imageWidth: OG_IMAGE_WIDTH,
        imageHeight: OG_IMAGE_HEIGHT,
        twitterCard: 'summary_large_image'
    });
}

export function tutorialsIndexPreview(siteUrl: string): LinkPreview {
    const title = 'Tutoriais - Kami';

    return buildLinkPreview({
        siteUrl,
        path: '/tutoriais',
        type: 'website',
        title,
        ogTitle: title,
        description: TUTORIALS_INDEX_DESCRIPTION,
        imagePath: TUTORIALS_OG_IMAGE,
        imageAlt: 'Tutoriais do Kami - guias práticos para usar o Kami',
        imageType: OG_IMAGE_TYPE,
        imageWidth: OG_IMAGE_WIDTH,
        imageHeight: OG_IMAGE_HEIGHT,
        twitterCard: 'summary_large_image'
    });
}

export interface MacroPreviewInput {
    siteUrl: string;
    userId: number;
    name: string;
    creatorName?: string | null;
    preferredId?: number | null;
}

export function macroPreview(input: MacroPreviewInput): LinkPreview {
    const creator = input.creatorName?.trim();
    const description = creator
        ? `Criado por: ${creator}. Macro compartilhado no Kami.`
        : 'Macro compartilhado no Kami.';
    const title = `${input.name} - Kami`;

    return buildLinkPreview({
        siteUrl: input.siteUrl,
        path: macroPath(input.userId, input.name, input.preferredId),
        type: 'website',
        title,
        ogTitle: `Macro "${input.name}" - Kami`,
        description,
        imagePath: MACRO_OG_IMAGE,
        imageAlt: 'Kami - macros de dados para RPG',
        imageType: OG_IMAGE_TYPE,
        imageWidth: OG_IMAGE_WIDTH,
        imageHeight: OG_IMAGE_HEIGHT,
        twitterCard: 'summary_large_image'
    });
}
