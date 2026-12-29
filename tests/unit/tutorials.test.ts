import { describe, expect, it } from 'vitest';
import { parseTutorialInline, plainTutorialInline } from '../../shared/content/tutorials/inline';
import { tutorialsPtBr } from '../../shared/content/tutorials/pt-br';
import {
    foldTutorialText,
    normalizeTutorialQuery,
    searchTutorials,
    splitTutorialHighlight,
    tutorialContentTexts
} from '../../shared/content/tutorials/search';
import type { Tutorial, TutorialBlock, TutorialSection } from '../../shared/content/tutorials/types';
import { executeMacro } from '../../shared/macros/interpreter';
import { macroButtonSchema } from '../../shared/macros/program';

function tutorialFixture(overrides: Partial<Tutorial> & { slug: string }): Tutorial {
    return {
        title: 'Tutorial de teste',
        summary: 'Resumo do tutorial.',
        tags: ['TESTE'],
        readingMinutes: 2,
        sections: [{ title: 'Seção', blocks: [{ type: 'paragraph', text: 'Texto de exemplo.' }] }],
        ...overrides
    };
}

function blockTypes(sections: TutorialSection[]): string[] {
    return sections.flatMap(section => section.blocks.map(block => block.type));
}

describe('marcação inline dos tutoriais', () => {
    it('converte negrito e código em tokens e preserva o texto restante', () => {
        expect(parseTutorialInline('Use **EXECUTAR** e leia `2d6+4` agora.')).toEqual([
            { type: 'text', text: 'Use ' },
            { type: 'strong', text: 'EXECUTAR' },
            { type: 'text', text: ' e leia ' },
            { type: 'code', text: '2d6+4' },
            { type: 'text', text: ' agora.' }
        ]);
    });

    it('mantém marcadores sem par como texto literal', () => {
        expect(parseTutorialInline('Um **texto sem fechar e `código solto')).toEqual([
            { type: 'text', text: 'Um **texto sem fechar e `código solto' }
        ]);
    });

    it('plainTutorialInline remove os marcadores mantendo o conteúdo', () => {
        expect(plainTutorialInline('Use **SE** com `rolagem` > 10.')).toBe('Use SE com rolagem > 10.');
    });
});

describe('busca de tutoriais', () => {
    it('devolve vazio para query em branco', () => {
        const tutorials = [tutorialFixture({ slug: 'a' })];

        expect(searchTutorials(tutorials, '   ')).toEqual({
            items: [],
            counts: { total: 0, title: 0, tag: 0, content: 0 }
        });
    });

    it('prioriza título, depois tag, depois conteúdo, preservando a ordem de leitura', () => {
        const tutorials = [
            tutorialFixture({
                slug: 'conteudo-antes',
                title: 'Outro assunto',
                tags: ['OUTRO'],
                sections: [{ title: 'Uso', blocks: [{ type: 'paragraph', text: 'Menciona ficha no corpo.' }] }]
            }),
            tutorialFixture({
                slug: 'tag',
                title: 'Assunto qualquer',
                tags: ['FICHA'],
                sections: [{ title: 'Uso', blocks: [{ type: 'paragraph', text: 'Sem a palavra.' }] }]
            }),
            tutorialFixture({
                slug: 'titulo',
                title: 'Macro na ficha',
                tags: ['OUTRO'],
                sections: [{ title: 'Uso', blocks: [{ type: 'paragraph', text: 'Sem a palavra.' }] }]
            })
        ];

        const result = searchTutorials(tutorials, 'ficha');

        expect(result.items.map(item => item.tutorial.slug)).toEqual(['titulo', 'tag', 'conteudo-antes']);
        expect(result.items.map(item => item.matchField)).toEqual(['title', 'tag', 'content']);
        expect(result.counts).toEqual({ total: 3, title: 1, tag: 1, content: 1 });
        expect(result.items[0].snippet).toBe('Resumo do tutorial.');
        expect(result.items[2].snippet).toBe('Menciona ficha no corpo.');
    });

    it('ignora acentos e caixa, inclusive em tags', () => {
        const tutorials = [
            tutorialFixture({ slug: 'logica', title: 'Condição e resultado', tags: ['LÓGICA', 'ABA VISUAL'] })
        ];

        for (const query of ['logica', 'LÓGICA', 'Logica']) {
            const result = searchTutorials(tutorials, query);

            expect(result.items).toHaveLength(1);
            expect(result.items[0].matchField).toBe('tag');
        }

        expect(foldTutorialText('Ação Útil')).toBe('acao util');
        expect(normalizeTutorialQuery('  Macro   NA  Ficha ')).toBe('macro na ficha');
    });

    it('procura no texto de parágrafos, passos, listas, callouts e exemplo', () => {
        const tutorial = tutorialFixture({
            slug: 'com-exemplo',
            title: 'Sem termo',
            tags: ['OUTRO'],
            sections: [
                {
                    title: 'Exemplo',
                    blocks: [
                        { type: 'steps', items: ['Primeiro passo com segredo.'] },
                        { type: 'callout', label: 'DICA', text: 'Outra pista.' },
                        {
                            type: 'example',
                            example: {
                                label: 'EXEMPLO',
                                code: 'FICHA / MACRO',
                                buttonName: 'Ataque',
                                summaryTitle: 'O BOTÃO VAI FAZER',
                                summary: 'Resumo do exemplo.',
                                recipe: {
                                    variableName: 'rolagem',
                                    formula: '1d20',
                                    conditionTitle: 'Se',
                                    compareLabel: 'maior que',
                                    threshold: 10,
                                    thenMessage: 'Dano crítico!',
                                    elseMessage: 'Dano leve.',
                                    resultPrefix: 'Resultado do botão =',
                                    resultVariable: 'rolagem'
                                },
                                button: {
                                    id: 'b',
                                    name: 'Ataque',
                                    blocks: [{ t: 'result', value: { t: 'num', v: 1 } }]
                                }
                            }
                        }
                    ]
                }
            ]
        });

        for (const query of ['segredo', 'pista', 'dano crítico']) {
            const result = searchTutorials([tutorial], query);

            expect(result.items, query).toHaveLength(1);
            expect(result.items[0].matchField).toBe('content');
        }

        expect(tutorialContentTexts(tutorial).join(' ')).toContain('1d20');
    });

    it('procura também em blocos de código', () => {
        const tutorial = tutorialFixture({
            slug: 'codigo',
            title: 'Sem termo',
            tags: ['OUTRO'],
            sections: [
                {
                    title: 'Código',
                    blocks: [{ type: 'code', label: 'EXEMPLO', language: 'json', code: '{"t":"roll"}' }]
                }
            ]
        });

        const result = searchTutorials([tutorial], 'roll');

        expect(result.items).toHaveLength(1);
        expect(result.items[0].matchField).toBe('content');
        expect(tutorialContentTexts(tutorial).join(' ')).toContain('{"t":"roll"}');
    });

    it('gera trecho curto com reticências quando o conteúdo é longo', () => {
        const longText = `${'Início do texto. '.repeat(10)}A palavra procurada aparece aqui${' e continua.'.repeat(10)}`;
        const tutorial = tutorialFixture({
            slug: 'longo',
            title: 'Outro título',
            tags: ['OUTRO'],
            sections: [{ title: 'Seção', blocks: [{ type: 'paragraph', text: longText }] }]
        });

        const result = searchTutorials([tutorial], 'procurada');

        expect(result.items).toHaveLength(1);
        expect(result.items[0].snippet.startsWith('…')).toBe(true);
        expect(result.items[0].snippet.endsWith('…')).toBe(true);
        expect(result.items[0].snippet).toContain('procurada');
        expect(result.items[0].snippet.length).toBeLessThan(longText.length);
    });

    it('trunca o trecho quando a consulta tem vários espaços e o conteúdo tem indentação', () => {
        const longText = `${'Bloco de código.\n    '.repeat(8)}comando   especial aqui${'\n    continua.'.repeat(8)}`;
        const tutorial = tutorialFixture({
            slug: 'longo-espacos',
            title: 'Outro título',
            tags: ['OUTRO'],
            sections: [{ title: 'Seção', blocks: [{ type: 'code', code: longText }] }]
        });

        const result = searchTutorials([tutorial], 'comando    especial');

        expect(result.items).toHaveLength(1);
        expect(result.items[0].snippet).toContain('comando   especial');
        expect(result.items[0].snippet.length).toBeLessThan(longText.length);
    });
});

describe('destaque do termo encontrado', () => {
    it('separa todas as ocorrências mantendo o texto original', () => {
        const parts = splitTutorialHighlight('Ficha pública e ficha privada', 'FICHA');

        expect(parts).toEqual([
            { text: 'Ficha', match: true },
            { text: ' pública e ', match: false },
            { text: 'ficha', match: true },
            { text: ' privada', match: false }
        ]);
    });

    it('destaca consulta com vários espaços sobre texto com indentação preservando o original', () => {
        const text = 'Use o\n    comando   especial\n    aqui.';

        expect(splitTutorialHighlight(text, 'comando especial')).toEqual([
            { text: 'Use o\n    ', match: false },
            { text: 'comando   especial', match: true },
            { text: '\n    aqui.', match: false }
        ]);
    });

    it('destaca ignorando acento e devolve o texto inteiro quando não encontra', () => {
        expect(splitTutorialHighlight('A seção de condições', 'secao')).toEqual([
            { text: 'A ', match: false },
            { text: 'seção', match: true },
            { text: ' de condições', match: false }
        ]);
        expect(splitTutorialHighlight('Texto sem termo', 'ausente')).toEqual([
            { text: 'Texto sem termo', match: false }
        ]);
        expect(splitTutorialHighlight('Texto', '  ')).toEqual([{ text: 'Texto', match: false }]);
    });
});

describe('conteúdo dos tutoriais publicados', () => {
    it('tem os tutoriais publicados na ordem de leitura com slugs estáveis', () => {
        expect(tutorialsPtBr.map(tutorial => tutorial.slug)).toEqual([
            'sua-conta',
            'suas-fichas',
            'monte-uma-ficha',
            'layout-da-ficha',
            'ler-e-compartilhar-ficha',
            'seu-primeiro-macro',
            'condicao-e-resultado',
            'macro-na-ficha',
            'acoes-de-atributo-no-macro',
            'codigo-json-do-botao',
            'publicar-e-importar',
            'vincular-discord',
            'fichas-ao-vivo',
            'configuracoes-e-privacidade',
            'reportar-problema-e-suporte'
        ]);
        expect(tutorialsPtBr).toHaveLength(15);
        expect(tutorialsPtBr[0]?.title).toBe('Sua conta no Kami');

        for (const tutorial of tutorialsPtBr) {
            expect(tutorial.title.length).toBeGreaterThan(3);
            expect(tutorial.summary.length).toBeGreaterThan(10);
            expect(tutorial.tags.length).toBeGreaterThan(0);
            expect(tutorial.readingMinutes).toBeGreaterThan(0);
            expect(tutorial.sections.length).toBeGreaterThan(0);
        }
    });

    it('marca com MACRO os tutoriais de macro e com FICHA os tutoriais de ficha', () => {
        const macroSlugs = [
            'seu-primeiro-macro',
            'condicao-e-resultado',
            'macro-na-ficha',
            'acoes-de-atributo-no-macro',
            'codigo-json-do-botao',
            'publicar-e-importar'
        ];
        const sheetSlugs = [
            'suas-fichas',
            'monte-uma-ficha',
            'layout-da-ficha',
            'ler-e-compartilhar-ficha',
            'macro-na-ficha',
            'acoes-de-atributo-no-macro',
            'fichas-ao-vivo'
        ];

        for (const slug of macroSlugs) {
            expect(tutorialsPtBr.find(tutorial => tutorial.slug === slug)?.tags, slug).toContain('MACRO');
        }

        for (const slug of sheetSlugs) {
            expect(tutorialsPtBr.find(tutorial => tutorial.slug === slug)?.tags, slug).toContain('FICHA');
        }
    });

    it('usa apenas blocos conhecidos e sempre com conteúdo', () => {
        const known = new Set(['paragraph', 'steps', 'list', 'callout', 'code', 'example']);

        for (const tutorial of tutorialsPtBr) {
            for (const section of tutorial.sections) {
                expect(section.title.trim().length).toBeGreaterThan(0);
                expect(section.blocks.length).toBeGreaterThan(0);

                for (const block of section.blocks) {
                    expect(known.has(block.type)).toBe(true);

                    if (block.type === 'steps' || block.type === 'list') {
                        expect(block.items.length).toBeGreaterThan(0);
                    }

                    if (block.type === 'code') {
                        expect(block.code.trim().length).toBeGreaterThan(0);
                    }
                }
            }
        }
    });

    it('os exemplos JSON dos tutoriais são botões Macro válidos', () => {
        const codeBlocks = tutorialsPtBr
            .flatMap(tutorial => tutorial.sections.flatMap(section => section.blocks))
            .filter(
                (block): block is Extract<TutorialBlock, { type: 'code' }> =>
                    block.type === 'code' && block.language === 'json'
            );

        expect(codeBlocks.length).toBeGreaterThanOrEqual(4);

        for (const block of codeBlocks) {
            expect(block.label, 'bloco de código sem rótulo').toBeTruthy();
            expect(macroButtonSchema.safeParse(JSON.parse(block.code)).success, block.label).toBe(true);
        }
    });

    it('o exemplo de condição é um botão Macro válido e executável', () => {
        const tutorial = tutorialsPtBr.find(item => item.slug === 'condicao-e-resultado');
        const exampleBlock = tutorial?.sections
            .flatMap(section => section.blocks)
            .find(block => block.type === 'example');

        expect(exampleBlock?.type).toBe('example');

        if (!exampleBlock || exampleBlock.type !== 'example') {
            return;
        }

        const parsed = macroButtonSchema.safeParse(exampleBlock.example.button);

        expect(parsed.success).toBe(true);
        expect(blockTypes(tutorial.sections)).toContain('example');

        const result = executeMacro({ button: exampleBlock.example.button, rng: () => 0.999 });

        expect(result.status).toBe('ok');
        expect(result.resultValue).toBe(20);

        const messages = result.trace.filter(entry => entry.kind === 'say').map(entry => entry.text);

        expect(messages).toContain('Dano crítico!');
    });

    it('mantém a terminologia no masculino nos textos publicados', () => {
        const fullText = tutorialsPtBr
            .flatMap(tutorial => [tutorial.title, tutorial.summary, ...tutorialContentTexts(tutorial)])
            .join(' ');

        expect(fullText).not.toMatch(
            /\b(?:a|as|da|das|na|nas|à|às|uma|umas|esta|estas|essa|essas|aquela|aquelas|sua|suas|minha|minhas|nossa|nossas|outra|outras|primeira|primeiras|segunda|segundas|terceira|terceiras|última|últimas|nova|novas|velha|velhas|pública|públicas|privada|privadas|criada|criadas|salva|salvas|executada|executadas|clonada|clonadas|importada|importadas|excluída|excluídas|disponível|disponíveis|indisponível|indisponíveis|toda|todas|nenhuma|nenhumas|alguma|algumas)\s+(?:macro|macros)\b/i
        );
        expect(fullText).not.toMatch(
            /\b(?:macro|macros)\s+(?:pública|públicas|privada|privadas|nova|novas|velha|velhas|criada|criadas|salva|salvas|executada|executadas|clonada|clonadas|importada|importadas|excluída|excluídas|disponível|disponíveis|indisponível|indisponíveis|boa|boas|má|más|primeira|primeiras|segunda|segundas|terceira|terceiras|última|últimas|minha|minhas|sua|suas|nossa|nossas|outra|outras|essa|essas|esta|estas|aquela|aquelas|toda|todas|nenhuma|antiga|antigas|escolhida|escolhidas|usada|usadas|sozinha|sozinhas|aplicada|aplicadas|alterada|alteradas|removida|removidas)\b/i
        );
    });
});
