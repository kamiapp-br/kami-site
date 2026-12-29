import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { tutorialsPtBr } from '../../shared/content/tutorials/pt-br';
import type { LinkPreviewMetaTag } from '../../shared/utils/link-preview';
import {
    buildLinkPreview,
    MACRO_OG_IMAGE,
    macroPath,
    macroPreview,
    TUTORIALS_OG_IMAGE,
    tutorialOgImagePath,
    tutorialsIndexPreview,
    tutorialPreview
} from '../../shared/utils/link-preview';

const PUBLIC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../public');

function readPngSize(publicPath: string): { width: number; height: number } {
    const buffer = readFileSync(resolve(PUBLIC_DIR, `.${decodeURIComponent(publicPath)}`));

    expect(buffer.subarray(0, 8).toString('hex'), publicPath).toBe('89504e470d0a1a0a');

    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function metaRecord(meta: LinkPreviewMetaTag[]): Record<string, string> {
    const record: Record<string, string> = {};

    for (const tag of meta) {
        const key = 'property' in tag ? tag.property : tag.name;
        record[key] = tag.content;
    }

    return record;
}

describe('preview de link dos tutoriais', () => {
    it('monta o mesmo formato Open Graph e Twitter da ficha pública para um tutorial', () => {
        const preview = tutorialPreview({
            siteUrl: 'https://kamiapp.com.br/',
            slug: 'seu-primeiro-macro',
            title: 'Seu primeiro macro',
            summary: 'Crie um macro avulso e monte seu primeiro botão.'
        });
        const meta = metaRecord(preview.meta);

        expect(preview.title).toBe('Seu primeiro macro - Tutoriais - Kami');
        expect(preview.canonical).toBe('https://kamiapp.com.br/tutoriais/seu-primeiro-macro');
        expect(meta).toEqual({
            'og:type': 'article',
            'og:site_name': 'Kami',
            'og:title': 'Seu primeiro macro - Tutoriais - Kami',
            'og:description': 'Crie um macro avulso e monte seu primeiro botão.',
            'og:url': 'https://kamiapp.com.br/tutoriais/seu-primeiro-macro',
            'og:image': 'https://kamiapp.com.br/og/tutoriais/seu-primeiro-macro.png',
            'og:image:alt': 'Tutorial "Seu primeiro macro" - Kami',
            'og:image:type': 'image/png',
            'og:image:width': '1200',
            'og:image:height': '630',
            'og:locale': 'pt_BR',
            'twitter:card': 'summary_large_image',
            'twitter:title': 'Seu primeiro macro - Tutoriais - Kami',
            'twitter:description': 'Crie um macro avulso e monte seu primeiro botão.',
            'twitter:image': 'https://kamiapp.com.br/og/tutoriais/seu-primeiro-macro.png'
        });
    });

    it('codifica o slug no canonical e no caminho da imagem', () => {
        const preview = tutorialPreview({
            siteUrl: 'http://127.0.0.1:3101',
            slug: 'código json',
            title: 'Código JSON',
            summary: 'Resumo.'
        });
        const meta = metaRecord(preview.meta);

        expect(preview.canonical).toBe('http://127.0.0.1:3101/tutoriais/c%C3%B3digo%20json');
        expect(meta['og:image']).toBe('http://127.0.0.1:3101/og/tutoriais/c%C3%B3digo%20json.png');
        expect(tutorialOgImagePath('a/b')).toBe('/og/tutoriais/a%2Fb.png');
    });

    it('monta o preview do índice de tutoriais com a imagem própria', () => {
        const preview = tutorialsIndexPreview('https://kamiapp.com.br///');
        const meta = metaRecord(preview.meta);

        expect(preview.title).toBe('Tutoriais - Kami');
        expect(preview.canonical).toBe('https://kamiapp.com.br/tutoriais');
        expect(meta['og:type']).toBe('website');
        expect(meta['og:image']).toBe('https://kamiapp.com.br/og/tutoriais.png');
        expect(meta['og:image:width']).toBe('1200');
        expect(meta['og:image:height']).toBe('630');
        expect(meta['twitter:card']).toBe('summary_large_image');
        expect(meta['twitter:image']).toBe('https://kamiapp.com.br/og/tutoriais.png');
    });
});

describe('preview de link do macro público', () => {
    it('expõe nome, criador, imagem padrão e URL canônica com desambiguador', () => {
        const preview = macroPreview({
            siteUrl: 'https://kamiapp.com.br/',
            userId: 42,
            name: 'Golpe Pesado',
            creatorName: 'Lyra',
            preferredId: 7
        });
        const meta = metaRecord(preview.meta);

        expect(preview.title).toBe('Golpe Pesado - Kami');
        expect(preview.canonical).toBe('https://kamiapp.com.br/macro/42/Golpe%20Pesado?id=7');
        expect(meta).toEqual({
            'og:type': 'website',
            'og:site_name': 'Kami',
            'og:title': 'Macro "Golpe Pesado" - Kami',
            'og:description': 'Criado por: Lyra. Macro compartilhado no Kami.',
            'og:url': 'https://kamiapp.com.br/macro/42/Golpe%20Pesado?id=7',
            'og:image': `https://kamiapp.com.br${MACRO_OG_IMAGE}`,
            'og:image:alt': 'Kami - macros de dados para RPG',
            'og:image:type': 'image/png',
            'og:image:width': '1200',
            'og:image:height': '630',
            'og:locale': 'pt_BR',
            'twitter:card': 'summary_large_image',
            'twitter:title': 'Macro "Golpe Pesado" - Kami',
            'twitter:description': 'Criado por: Lyra. Macro compartilhado no Kami.',
            'twitter:image': `https://kamiapp.com.br${MACRO_OG_IMAGE}`
        });
    });

    it('usa descrição genérica quando não há criador e omite o id inválido', () => {
        const semCriador = macroPreview({
            siteUrl: 'https://kamiapp.com.br',
            userId: 42,
            name: 'Sem Criador',
            creatorName: '   ',
            preferredId: 0
        });
        const semCampo = macroPreview({
            siteUrl: 'https://kamiapp.com.br',
            userId: 42,
            name: 'Sem Criador'
        });

        expect(metaRecord(semCriador.meta)['og:description']).toBe('Macro compartilhado no Kami.');
        expect(semCriador.canonical).toBe('https://kamiapp.com.br/macro/42/Sem%20Criador');
        expect(metaRecord(semCampo.meta)['og:description']).toBe('Macro compartilhado no Kami.');
        expect(semCampo.canonical).toBe('https://kamiapp.com.br/macro/42/Sem%20Criador');
    });

    it('monta o caminho do macro codificando o nome e ignorando id inválido', () => {
        expect(macroPath(1, 'A/B?C#D')).toBe('/macro/1/A%2FB%3FC%23D');
        expect(macroPath(1, 'Nome', 15)).toBe('/macro/1/Nome?id=15');
        expect(macroPath(1, 'Nome', -3)).toBe('/macro/1/Nome');
        expect(macroPath(1, 'Nome', 2.5)).toBe('/macro/1/Nome');
    });
});

describe('cards Open Graph estáticos', () => {
    it('existe um PNG 1200x630 para o índice, o macro e cada tutorial do catálogo', () => {
        const paths = [
            TUTORIALS_OG_IMAGE,
            MACRO_OG_IMAGE,
            ...tutorialsPtBr.map(tutorial => tutorialOgImagePath(tutorial.slug))
        ];

        for (const path of paths) {
            expect(existsSync(resolve(PUBLIC_DIR, `.${decodeURIComponent(path)}`)), path).toBe(true);
            expect(readPngSize(path), path).toEqual({ width: 1200, height: 630 });
        }
    });
});

describe('bloco base do preview de link', () => {
    it('aceita imagem absoluta e normaliza caminho sem barra inicial', () => {
        const preview = buildLinkPreview({
            siteUrl: 'https://kamiapp.com.br/',
            path: 'exemplo',
            type: 'website',
            title: 'Exemplo - Kami',
            ogTitle: 'Exemplo - Kami',
            description: 'Descrição.',
            imagePath: '/og/kami-site.png',
            imageAlt: 'Kami'
        });
        const meta = metaRecord(preview.meta);

        expect(preview.canonical).toBe('https://kamiapp.com.br/exemplo');
        expect(meta['og:image']).toBe('https://kamiapp.com.br/og/kami-site.png');
        expect(meta['twitter:card']).toBe('summary_large_image');

        const absoluta = buildLinkPreview({
            siteUrl: 'https://kamiapp.com.br',
            path: '/exemplo',
            type: 'website',
            title: 'Exemplo - Kami',
            ogTitle: 'Exemplo - Kami',
            description: 'Descrição.',
            imagePath: 'https://cdn.example.com/capa.webp',
            imageAlt: 'Capa',
            twitterCard: 'summary'
        });

        expect(metaRecord(absoluta.meta)['og:image']).toBe('https://cdn.example.com/capa.webp');
        expect(metaRecord(absoluta.meta)['twitter:card']).toBe('summary');
    });
});
