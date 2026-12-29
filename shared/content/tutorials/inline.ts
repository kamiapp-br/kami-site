export interface TutorialInlineToken {
    type: 'text' | 'strong' | 'code';
    text: string;
}

const INLINE_PATTERN = /\*\*([\s\S]+?)\*\*|`([^`]+)`/g;

/**
 * Converte a marcação inline simples do conteúdo (`**forte**` e `` `código` ``)
 * em tokens tipados. Marcadores sem par continuam como texto literal.
 */
export function parseTutorialInline(value: string): TutorialInlineToken[] {
    const tokens: TutorialInlineToken[] = [];
    let cursor = 0;

    for (const match of value.matchAll(INLINE_PATTERN)) {
        const index = match.index ?? 0;

        if (index > cursor) {
            tokens.push({ type: 'text', text: value.slice(cursor, index) });
        }

        if (match[1] !== undefined) {
            tokens.push({ type: 'strong', text: match[1] });
        } else if (match[2] !== undefined) {
            tokens.push({ type: 'code', text: match[2] });
        }

        cursor = index + match[0].length;
    }

    if (cursor < value.length) {
        tokens.push({ type: 'text', text: value.slice(cursor) });
    }

    if (!tokens.length) {
        tokens.push({ type: 'text', text: value });
    }

    return tokens;
}

/** Texto plano de uma string com marcação inline (para busca e trechos). */
export function plainTutorialInline(value: string): string {
    return parseTutorialInline(value)
        .map(token => token.text)
        .join('');
}
