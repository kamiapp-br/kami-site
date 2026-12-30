import type { MacroButton } from '../../../types/macro';
import type { Tutorial } from '../types';

const exemploAtaque: MacroButton = {
    id: 'exemplo-ataque',
    name: 'Ataque',
    blocks: [
        { t: 'set_var', name: 'rolagem', value: { t: 'roll', formula: '1d20' } },
        {
            t: 'if',
            cond: {
                t: 'compare',
                op: '>',
                l: { t: 'var', name: 'rolagem' },
                r: { t: 'num', v: 10 }
            },
            then: [{ t: 'say', value: { t: 'text', v: 'Dano crítico!' } }],
            else: [{ t: 'say', value: { t: 'text', v: 'Dano leve.' } }]
        },
        { t: 'result', value: { t: 'var', name: 'rolagem' } }
    ]
};

export const tutorialCondicaoEResultado: Tutorial = {
    slug: 'condicao-e-resultado',
    title: 'Condição e resultado',
    summary: 'Use SE e SENÃO para controlar o resultado.',
    tags: ['MACRO', 'LÓGICA', 'ABA VISUAL'],
    readingMinutes: 5,
    sections: [
        {
            title: 'O que você vai montar',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Um botão chamado **Ataque** que rola `1d20`, guarda o valor numa variável e decide a mensagem pela faixa. Tudo na aba **VISUAL**, sem tocar em JSON.'
                },
                {
                    type: 'callout',
                    label: 'IMPORTANTE',
                    code: 'DICA',
                    text: 'TESTAR usa o rascunho atual da ficha quando o editor foi aberto pela seção Macro da ficha; na página avulsa do macro, roda sem ficha, só com os valores digitados no editor. Nada é gravado até você tocar em SALVAR BOTÃO e, se estiver dentro de uma ficha, em SALVAR na ficha. Ao adicionar **Se / senão**, a condição já nasce como comparação (`resultado >= 0`).'
                }
            ]
        },
        {
            title: 'Passo a passo',
            blocks: [
                {
                    type: 'steps',
                    items: [
                        'Crie ou abra um macro em `/macros`, edite um botão e abra a aba **VISUAL**. Adicione **Definir variável**, dê o nome `rolagem` e escolha o valor **Rolar dados** com `1d20`.',
                        'Toque em **ESCOLHER O QUE ACONTECE** (no celular, **ADICIONAR BLOCO**) e adicione **Se / senão** (grupo **Decisão**). Monte a condição `rolagem > 10` e adicione **Mostrar mensagem** nos ramos **SE** e **SENÃO** (no celular, toque em **SE** ou **SENÃO** para abrir o ramo).',
                        'Adicione **Resultado** com o valor da variável `rolagem`, toque em **TESTAR** e confira o resumo no painel **O BOTÃO VAI FAZER**.',
                        'Toque em **SALVAR BOTÃO** para salvar o botão. Ao editar pela ficha, isso grava direto no macro; a seção e o rascunho da ficha ainda dependem de **SALVAR** na ficha.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Na aba VISUAL, cada instrução aparece como um bloco numerado. A barra do bloco permite mover para cima/baixo, duplicar e excluir; as setas e a alça também reordenam os blocos. O cabeçalho da pilha mostra a contagem de instruções e as variáveis usadas.'
                }
            ]
        },
        {
            title: 'Valores simples e avançados',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Ao preencher um valor, você pode usar os tipos simples direto no bloco ou abrir o editor completo pelo seletor de tipo:'
                },
                {
                    type: 'list',
                    items: [
                        '**Simples**: **Número**, **Texto**, **Verdadeiro/falso**, **Variável**, **Rolar dados** e **Ler atributo** (este último só funciona dentro de uma ficha).',
                        '**Avançados**: **Conta** (`+`, `-`, `*`, `/`, `%`), **Comparação** (`==`, `!=`, `>`, `>=`, `<`, `<=`), **E / ou**, **Operação unária** (`não`, `sinal trocado`, `valor absoluto`, `arredondar`, `arredondar para baixo`, `arredondar para cima`), **Mínimo / máximo**, **Juntar textos** (com separador e várias partes) e **Converter** (para número, texto ou verdadeiro/falso).',
                        'O botão **AVANÇADO** abre o editor completo do valor e vira **FECHAR** quando aberto; quando o valor já é um tipo composto, o botão aparece como **EDITAR**.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Variáveis precisam começar com uma letra e usar apenas letras, números e `_`, com até 32 caracteres. Use **Definir variável** antes de ler a variável em outra instrução; caso contrário a execução acusa “Variável não definida”. A exceção é `resultado`, que começa em 0 quando não foi definida e é a variável usada pelo `SE/SENÃO` padrão.'
                }
            ]
        },
        {
            title: 'Repetições e aninhamento',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'No grupo **Decisão** e no grupo **Repetição** da lista de ações existem os blocos de controle:'
                },
                {
                    type: 'list',
                    items: [
                        '**Se / senão**: executa os blocos do ramo **SE** quando a condição é verdadeira e os do ramo **SENÃO** quando ela é falsa. O botão **SENÃO** adiciona o segundo ramo.',
                        '**Repetir vezes**: executa o corpo um número fixo de vezes.',
                        '**Repetir enquanto**: executa o corpo enquanto a condição for verdadeira.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Cada botão aceita até 400 blocos no total (incluindo os aninhados) e 16 níveis de aninhamento. Para limitar execuções longas, cada repetição tem teto de 1.000 iterações, a execução tem limite de 10.000 passos e 5 segundos.'
                }
            ]
        },
        {
            title: 'Exemplo na prática',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'A receita numerada do mesmo botão, com o resumo que o painel O BOTÃO VAI FAZER mostra depois de testar.'
                },
                {
                    type: 'example',
                    example: {
                        label: 'EXEMPLO NA PRÁTICA',
                        code: 'FICHA / MACRO',
                        buttonName: 'Ataque',
                        summaryTitle: 'O BOTÃO VAI FAZER',
                        summary:
                            'Rolar 1d20 e guardar em rolagem. Se rolar mais que 10, mostrar “Dano crítico!”; senão, “Dano leve.”. Resultado: rolagem.',
                        recipe: {
                            variableName: 'rolagem',
                            formula: '1d20',
                            conditionTitle: 'Se',
                            compareLabel: 'maior que',
                            threshold: 10,
                            thenMessage: '“Dano crítico!”',
                            elseMessage: '“Dano leve.”',
                            resultPrefix: 'Resultado do botão =',
                            resultVariable: 'rolagem'
                        },
                        button: exemploAtaque
                    }
                }
            ]
        },
        {
            title: 'Erros comuns',
            blocks: [
                {
                    type: 'list',
                    items: [
                        'A condição nunca dá verdadeiro ou nunca dá falso? Confira o nome da variável nos dois lados e o tipo **Comparação**.',
                        '“Variável não definida”: adicione a instrução **Definir variável** antes de usar a variável.',
                        'Esqueceu o **Resultado** no fim? O botão executa, mas não mostra um resultado final; se houver uma rolagem, o resultado cai para o total da última rolagem.',
                        'Testou e não achou que salvou? **TESTAR** é um rascunho: falta **SALVAR BOTÃO** na aba do editor e, se estiver na ficha, **SALVAR** na ficha (salvar o botão grava no macro; salvar a ficha grava a seção/rascunho).',
                        'A ação de atributo não funcionou no **TESTAR**: você testou pela página avulsa do macro, que roda sem ficha. Abra o botão pela seção Macro da ficha para testar com o rascunho atual ou execute na própria seção para usar atributos reais.'
                    ]
                }
            ]
        }
    ]
};
