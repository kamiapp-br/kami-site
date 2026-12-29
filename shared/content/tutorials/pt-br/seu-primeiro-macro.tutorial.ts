import type { Tutorial } from '../types';

export const tutorialSeuPrimeiroMacro: Tutorial = {
    slug: 'seu-primeiro-macro',
    title: 'Seu primeiro macro',
    summary: 'Crie um macro avulso, monte seu primeiro botão e gerencie seus documentos em /macros.',
    tags: ['MACRO', 'INÍCIO'],
    readingMinutes: 5,
    sections: [
        {
            title: 'Crie o macro',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Entre em `/macros` e use o painel **NOVO MACRO**: dê um nome ao macro (de 1 a 64 caracteres, sem `/`, `\\`, `?` ou `#`) e toque em **CRIAR MACRO**. O documento abre em `/macro/:userId/:macroName`, onde ficam os botões e o compartilhamento.'
                },
                {
                    type: 'paragraph',
                    text: 'Contas gratuitas podem guardar até **100 macros**; contas premium não têm limite. Cada documento criado, duplicado ou clonado ocupa uma vaga da cota.'
                },
                {
                    type: 'callout',
                    label: 'IMPORTANTE',
                    code: 'COTA',
                    text: 'O macro é um documento só de botões. Ele pode ser executado sozinho em /macro/:userId/:macroName ou referenciado dentro de uma ficha.'
                }
            ]
        },
        {
            title: 'Monte o primeiro botão',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Na página do macro, no painel **BOTÕES**, toque em **ADICIONAR BOTÃO**. Dê um nome ao botão (até 48 caracteres) em **NOME DO BOTÃO** e escolha como montar nas abas:'
                },
                {
                    type: 'list',
                    items: [
                        '**FÓRMULA**: uma expressão de dados única, como `2d6+4`, `1d20` ou `3d6>2`. É o jeito mais rápido para uma rolagem simples.',
                        '**VISUAL**: a receita numerada com blocos, variáveis, condições SE/SENÃO, repetições e ações na ficha. Veja os tutoriais **Condição e resultado** e **Código JSON do botão**.',
                        '**CÓDIGO JSON**: o mesmo botão em JSON, para copiar, colar ou editar com precisão.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Comece com uma fórmula simples: digite `2d6+4` no campo **FÓRMULA** e toque em **SALVAR BOTÃO**. O botão aparece na lista com o resumo da fórmula.'
                },
                {
                    type: 'callout',
                    label: 'DICA',
                    code: 'FÓRMULA',
                    text: 'A pré-visualização na lista mostra o que o botão faz. Se a fórmula estiver inválida, a mensagem de erro aparece antes de salvar.'
                },
                {
                    type: 'paragraph',
                    text: 'Depois de salvar, cada botão da lista oferece **EXECUTAR**, **EDITAR**, **CÓDIGO** e **COPIAR**, além dos ícones para mover para cima/baixo, duplicar e excluir. No celular, **EXECUTAR** e **EDITAR** ficam no cartão e as demais ações abrem no menu de três pontos. Um documento aceita até 50 botões.'
                }
            ]
        },
        {
            title: 'Entenda a fórmula',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'A fórmula usa a mesma notação de dados do comando `/roll` do bot:'
                },
                {
                    type: 'list',
                    items: [
                        '**Dados**: `NdX`, como `2d6` ou `1d20`. Quando a quantidade é omitida, vale 1 (`d20` é `1d20`). Cada termo aceita de 1 a 1000 dados e de 1 a 1000 faces.',
                        '**Modificadores**: `v` é vantagem (fica com o maior dado) e `d` é desvantagem (fica com o menor). Exemplos: `2d20v`, `2d20d`.',
                        '**Contagem de sucessos**: `>N` conta resultados maiores que N e `<N` conta resultados menores que N. Exemplo: `3d6>2`.',
                        '**Operadores**: `+`, `-`, `*` e `/`, com multiplicação e divisão antes de soma e subtração. Exemplos: `2d6+4` ou `1d20/2`. Não há parênteses; use apenas números, dados e os operadores aceitos.',
                        '**Limites**: até 200 caracteres e no máximo 2000 dados somando todos os termos da fórmula.'
                    ]
                },
                {
                    type: 'callout',
                    label: 'IMPORTANTE',
                    code: 'MODO FÓRMULA',
                    text: 'O modo FÓRMULA guarda uma única instrução: rolar a fórmula e usar o total como resultado. Para combinar a rolagem com condições, variáveis ou alterações na ficha, monte o botão na aba VISUAL ou em CÓDIGO JSON (sem o campo formula). Ao converter um botão com blocos para FÓRMULA, o editor avisa que os blocos atuais serão descartados ao salvar.'
                }
            ]
        },
        {
            title: 'Execute e veja o resultado',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Toque em **EXECUTAR** na linha do botão. A execução roda em segundo plano no seu navegador: o botão vira **CANCELAR EXECUÇÃO** com um indicador girando e o modal só abre quando termina, já com o resultado e os passos.'
                },
                {
                    type: 'steps',
                    items: [
                        'Toque em **EXECUTAR** e aguarde o modal abrir. Se quiser interromper, toque em **CANCELAR EXECUÇÃO**.',
                        'Confira o **RESULTADO**, as **MENSAGENS** e os **PASSOS** da execução.',
                        'Se quiser rodar de novo, use **EXECUTAR NOVAMENTE**; para fechar, use **FECHAR**.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'A execução avulsa não altera nenhuma ficha: o aviso do modal diz **Execução local avulsa: não altera nenhuma ficha.** As execuções do dono ficam guardadas no histórico local do navegador (até 50 por macro). Para ver o histórico, abra a seção Macro da ficha que usa o macro e toque em **HISTÓRICO** no cabeçalho da seção; na página avulsa do macro não há botão de histórico.'
                },
                {
                    type: 'callout',
                    label: 'IMPORTANTE',
                    code: 'LOCAL',
                    text: 'O histórico é só seu e vive neste navegador. Limpar os dados do site apaga o histórico de execuções.'
                }
            ]
        },
        {
            title: 'Gerencie seus macros em /macros',
            blocks: [
                {
                    type: 'list',
                    items: [
                        '**BUSCAR MACRO** procura pelo nome; os filtros **TODOS**, **PÚBLICOS** e **PRIVADOS** mostram a contagem de cada grupo.',
                        'Cada card mostra `MACRO #id`, nome, selo **PÚBLICO** ou **PRIVADO**, quantidade de botões e data de atualização, com os botões **ABRIR**, **DUPLICAR** e **EXCLUIR**.',
                        '**DUPLICAR** cria uma cópia privada independente e consome uma vaga da cota de macros.',
                        'Para renomear, abra o macro e clique no ícone de engrenagem ao lado do título, digite o novo nome e toque em **SALVAR** (ou **CANCELAR**).'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Excluir um macro em uso mostra a lista de fichas e seções que o referenciam e exige marcar a confirmação **Entendo que as seções acima ficarão sem este macro.** antes de **CONFIRMAR EXCLUSÃO**. Se confirmar, essas seções passam a mostrar que o macro não existe mais; o restante da ficha continua funcionando.'
                },
                {
                    type: 'callout',
                    label: 'LIMITES',
                    code: 'EDIÇÃO',
                    text: 'Cada botão aceita até 400 blocos (incluindo aninhados) e 16 níveis de aninhamento. Cada execução tem limite de 5 segundos, 10.000 passos e 1.000 iterações por repetição. O rodapé do editor de botão mostra esses limites.'
                }
            ]
        },
        {
            title: 'Erros comuns',
            blocks: [
                {
                    type: 'list',
                    items: [
                        'Nome de macro vazio ou com `/`, `\\`, `?` ou `#`: o campo recusa esses caracteres. Use um nome curto e descritivo.',
                        'Cota cheia: cada clone e cada duplicata contam como documento novo. Exclua um macro sem uso ou use uma conta premium para abrir vaga.',
                        'Fórmula inválida: confira os dados e operadores. Exemplos válidos: `2d6+3`, `1d20`, `3d6>2`.',
                        'A execução avisou tempo limite ou passos demais: simplifique repetições; o limite é de 5 segundos e 10.000 passos por execução.'
                    ]
                }
            ]
        }
    ]
};
