import { plainTutorialInline } from './inline';
import type { Tutorial, TutorialBlock } from './types';

export type TutorialMatchField = 'title' | 'tag' | 'content';

export interface TutorialSearchItem {
    tutorial: Tutorial;
    matchField: TutorialMatchField;
    /** Resumo do tutorial (título/tag) ou trecho do conteúdo onde o termo apareceu. */
    snippet: string;
}

export interface TutorialSearchCounts {
    total: number;
    title: number;
    tag: number;
    content: number;
}

export interface TutorialSearchResult {
    items: TutorialSearchItem[];
    counts: TutorialSearchCounts;
}

const ACCENT_MAP: Record<string, string> = {
    á: 'a',
    à: 'a',
    â: 'a',
    ã: 'a',
    ä: 'a',
    é: 'e',
    è: 'e',
    ê: 'e',
    ë: 'e',
    í: 'i',
    ì: 'i',
    î: 'i',
    ï: 'i',
    ó: 'o',
    ò: 'o',
    ô: 'o',
    õ: 'o',
    ö: 'o',
    ú: 'u',
    ù: 'u',
    û: 'u',
    ü: 'u',
    ç: 'c',
    ñ: 'n'
};

const FIELD_PRIORITY: Record<TutorialMatchField, number> = {
    title: 0,
    tag: 1,
    content: 2
};

const SNIPPET_MAX_LENGTH = 180;

/**
 * Normaliza preservando o comprimento (1 caractere → 1 caractere), para que o
 * índice encontrado na busca sirva direto para destacar o texto original.
 */
export function foldTutorialText(value: string): string {
    return value.toLowerCase().replace(/[áàâãäéèêëíìîïóòôõöúùûüçñ]/g, char => ACCENT_MAP[char] ?? char);
}

export function normalizeTutorialQuery(value: string): string {
    return foldTutorialText(value).replace(/\s+/g, ' ').trim();
}

interface CollapsedText {
    /** Texto dobrado (sem acento/caixa) com sequências de espaços colapsadas em um espaço. */
    collapsed: string;
    /** Para cada índice do texto colapsado, o índice correspondente no texto original. */
    starts: number[];
}

/**
 * Colapsa sequências de espaços mantendo um mapa de índices para o texto
 * original (o fold preserva 1:1; aqui um espaço colapsado continua apontando
 * para o início da sequência original).
 */
function collapseWithMap(text: string): CollapsedText {
    const folded = foldTutorialText(text);
    let collapsed = '';
    const starts: number[] = [];
    let inWhitespace = false;

    for (let index = 0; index < folded.length; index += 1) {
        const char = folded[index] as string;

        if (/\s/.test(char)) {
            if (!inWhitespace) {
                collapsed += ' ';
                starts.push(index);
                inWhitespace = true;
            }
        } else {
            collapsed += char;
            starts.push(index);
            inWhitespace = false;
        }
    }

    return { collapsed, starts };
}

function originalEnd(starts: number[], textLength: number, collapsedIndex: number): number {
    return collapsedIndex < starts.length ? (starts[collapsedIndex] as number) : textLength;
}

export function splitTutorialHighlight(text: string, query: string): Array<{ text: string; match: boolean }> {
    const needle = foldTutorialText(query).replace(/\s+/g, ' ').trim();

    if (!needle || !text) {
        return [{ text, match: false }];
    }

    const { collapsed, starts } = collapseWithMap(text);
    const parts: Array<{ text: string; match: boolean }> = [];
    let cursor = 0;

    while (cursor < collapsed.length) {
        const index = collapsed.indexOf(needle, cursor);

        if (index === -1) {
            const start = originalEnd(starts, text.length, cursor);
            parts.push({ text: text.slice(start), match: false });
            break;
        }

        if (index > cursor) {
            const start = originalEnd(starts, text.length, cursor);
            const end = starts[index] as number;
            parts.push({ text: text.slice(start, end), match: false });
        }

        const matchStart = starts[index] as number;
        const matchEnd = originalEnd(starts, text.length, index + needle.length);
        parts.push({ text: text.slice(matchStart, matchEnd), match: true });
        cursor = index + needle.length;
    }

    return parts.length ? parts : [{ text, match: false }];
}

function plain(value: string): string {
    return plainTutorialInline(value);
}

function blockTexts(block: TutorialBlock): string[] {
    if (block.type === 'paragraph') {
        return [plain(block.text)];
    }

    if (block.type === 'steps' || block.type === 'list') {
        return block.items.map(plain);
    }

    if (block.type === 'callout') {
        return [plain(block.label), plain(block.text)];
    }

    if (block.type === 'code') {
        return block.label ? [plain(block.label), block.code] : [block.code];
    }

    const { example } = block;

    return [
        example.label,
        example.code,
        example.buttonName,
        example.summaryTitle,
        example.summary,
        example.recipe.variableName,
        example.recipe.formula,
        example.recipe.conditionTitle,
        example.recipe.compareLabel,
        example.recipe.thenMessage,
        example.recipe.elseMessage,
        example.recipe.resultPrefix,
        example.recipe.resultVariable
    ].map(plain);
}

export function tutorialContentTexts(tutorial: Tutorial): string[] {
    const texts: string[] = [];

    for (const section of tutorial.sections) {
        texts.push(plain(section.title));

        for (const block of section.blocks) {
            texts.push(...blockTexts(block));
        }
    }

    return texts;
}

function makeSnippet(text: string, needle: string): string {
    const { collapsed, starts } = collapseWithMap(text);
    const index = collapsed.indexOf(needle);

    if (text.length <= SNIPPET_MAX_LENGTH || index < 0) {
        return text.length > SNIPPET_MAX_LENGTH && index < 0 ? `${text.slice(0, SNIPPET_MAX_LENGTH).trim()}…` : text;
    }

    const matchStart = starts[index] as number;
    const matchEnd = originalEnd(starts, text.length, index + needle.length);
    const start = Math.max(0, matchStart - 48);
    const end = Math.min(text.length, matchEnd + 110);
    const prefix = start > 0 ? '…' : '';
    const suffix = end < text.length ? '…' : '';

    return `${prefix}${text.slice(start, end).trim()}${suffix}`;
}

function emptyCounts(): TutorialSearchCounts {
    return { total: 0, title: 0, tag: 0, content: 0 };
}

/**
 * Busca local por título, tags e conteúdo completo. Um resultado por tutorial,
 * ordenado por prioridade do campo (título → tag → conteúdo) e depois pela
 * ordem de leitura. Query vazia devolve resultado vazio.
 */
export function searchTutorials(tutorials: readonly Tutorial[], query: string): TutorialSearchResult {
    const needle = normalizeTutorialQuery(query);

    if (!needle) {
        return { items: [], counts: emptyCounts() };
    }

    const found: Array<{ item: TutorialSearchItem; priority: number; order: number }> = [];

    tutorials.forEach((tutorial, order) => {
        const titleFold = foldTutorialText(tutorial.title).replace(/\s+/g, ' ');
        const tagsFold = foldTutorialText(tutorial.tags.join(' ')).replace(/\s+/g, ' ');
        let matchField: TutorialMatchField | null = null;
        let snippet = tutorial.summary;

        if (titleFold.includes(needle)) {
            matchField = 'title';
        } else if (tagsFold.includes(needle)) {
            matchField = 'tag';
        } else {
            const contentMatch = tutorialContentTexts(tutorial).find(text =>
                foldTutorialText(text).replace(/\s+/g, ' ').includes(needle)
            );

            if (contentMatch) {
                matchField = 'content';
                snippet = makeSnippet(contentMatch, needle);
            }
        }

        if (matchField) {
            found.push({
                item: { tutorial, matchField, snippet },
                priority: FIELD_PRIORITY[matchField],
                order
            });
        }
    });

    found.sort((left, right) => left.priority - right.priority || left.order - right.order);

    const counts = emptyCounts();

    for (const entry of found) {
        counts.total += 1;
        counts[entry.item.matchField] += 1;
    }

    return { items: found.map(entry => entry.item), counts };
}
