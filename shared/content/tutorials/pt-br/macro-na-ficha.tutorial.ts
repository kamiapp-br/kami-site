import type { Tutorial } from '../types';

export const tutorialMacroNaFicha: Tutorial = {
    slug: 'macro-na-ficha',
    title: 'Macro na ficha',
    summary: 'Conecte um macro a uma seção da ficha e execute no editor, na leitura ou na ficha pública.',
    tags: ['MACRO', 'FICHA'],
    readingMinutes: 5,
    sections: [
        {
            title: 'Adicione o macro à ficha',
            blocks: [
                {
                    type: 'steps',
                    items: [
                        'Abra a ficha em `/:userId/ficha/:sheetName` e selecione uma seção no modo **EDITAR**.',
                        'Troque o campo **TIPO** para **MACRO** (se a seção já tiver atributos, a ficha pede confirmação antes de substituí-los) e toque em **ESCOLHER MACRO**.',
                        'No modal **IMPORTAR MACRO**, escolha um dos três caminhos: **CRIAR NOVO MACRO**, **USAR UM DOS MEUS** ou **IMPORTAR POR LINK**.',
                        'Depois de escolher, a seção mostra **ADICIONAR BOTÃO**, **TROCAR MACRO**, **ABRIR MACRO** e a lista de botões do macro com **EXECUTAR**, **EDITAR**, **CÓDIGO** e **COPIAR**.',
                        'Use **ADICIONAR BOTÃO** ou **EDITAR** na própria seção para montar os botões com as seções e atributos desta ficha, inclusive alterações ainda não salvas no rascunho. Os ícones ao lado de cada botão permitem mover para cima/baixo, duplicar e excluir (com confirmação).',
                        'Toque em **SALVAR** na ficha para gravar a seção. Enquanto não salvar, a referência fica só no rascunho; salvar um botão grava direto no macro e vale para todas as fichas que o usam.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'No cabeçalho da seção Macro aparece o botão **HISTÓRICO**, que abre as últimas execuções guardadas neste navegador (até 50 por macro), com botão, data, resultado, quebra da rolagem, mensagens e passos. O histórico é local e não é sincronizado com outros dispositivos; **LIMPAR** apaga as entradas e **FECHAR** fecha o modal.'
                },
                {
                    type: 'callout',
                    label: 'IMPORTANTE',
                    code: 'DICA',
                    text: 'Uma seção faz referência ao macro: mudanças no documento Macro aparecem na ficha que o referencia. Editar um botão pela ficha salva direto no macro (vale para todas as fichas que o usam); o **SALVAR** da ficha grava a seção e o rascunho. Nome, compartilhamento e exclusão do macro ficam em **ABRIR MACRO**. Para uma cópia independente, importe-o como clone.'
                }
            ]
        },
        {
            title: 'Criar, referenciar ou clonar',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'O modal **IMPORTAR MACRO** oferece três modos:'
                },
                {
                    type: 'list',
                    items: [
                        '**CRIAR NOVO MACRO**: cria um documento vazio na sua conta (nome sugerido `Nome da ficha - Nome da seção`) e o associa à seção. Conta uma vaga na cota de macros; o botão é **CRIAR E IMPORTAR**. Depois use **ADICIONAR BOTÃO** na própria seção para criar o primeiro botão.',
                        '**USAR UM DOS MEUS**: busque e escolha um macro seu. **REFERENCIAR (PADRÃO)** usa o mesmo documento e propaga edições; **CLONAR** cria uma cópia independente em `/macros`, conta na cota e pede um **NOME DA CÓPIA**.',
                        '**IMPORTAR POR LINK**: cole a URL completa ou o caminho `/macro/:userId/:macroName` e toque em **RESOLVER**. Se o macro tiver senha, digite-a em **ACESSAR**. Se o link for de um macro seu, você pode **REFERENCIAR** ou **CLONAR**; se for de outra pessoa, só é possível importar como cópia.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Para macro de outra pessoa, o modal mostra **VOCÊ SÓ PODE IMPORTAR COMO CÓPIA**, avisa que será criado um documento privado na sua conta e exige marcar a confirmação antes de **CLONAR E IMPORTAR**. O nome da cópia não pode conter `/`, `\\`, `?` ou `#`.'
                },
                {
                    type: 'callout',
                    label: 'COTA',
                    code: 'LIMITES',
                    text: 'Contas gratuitas têm até 100 documentos Macro; contas premium não têm limite. Referenciar não ocupa vaga nova; clonar e criar sempre ocupam.'
                }
            ]
        },
        {
            title: 'Execute no editor ou em leitura',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'A execução sempre acontece no seu navegador, em um Web Worker com limite de 5 segundos, 10.000 passos e botão de cancelar. O que muda é onde o resultado fica:'
                },
                {
                    type: 'list',
                    items: [
                        '**Editor** (`/userId/ficha/:sheetName`): o modal mostra **ALTERAÇÕES PENDENTES** e o aviso **Aplicar muda somente o rascunho da ficha. Use SALVAR na ficha para gravar.**. Use **APLICAR** para colocar o resultado no rascunho, **DESCARTAR** para ignorar ou **EXECUTAR NOVAMENTE** para rodar de novo. Depois de **APLICAR**, o aviso **MACRO APLICADO AO RASCUNHO.** aparece e é preciso tocar em **SALVAR** na ficha.',
                        '**Leitura** (`?ver=1`): o aviso diz **Aplicar salva direto na ficha, sem passar pelo rascunho.** e o botão principal é **SALVAR FICHA**.',
                        '**Visitante de ficha pública**: não executa macros — os botões ficam desabilitados com **SOMENTE O DONO PODE EXECUTAR.** O visitante só assiste ao vivo quando o dono executa no modo leitura; os valores na tela mudam quando o dono salva a ficha.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Enquanto roda, o botão da lista vira **CANCELAR EXECUÇÃO** com um indicador girando. Se a execução não alterar nenhum valor da ficha, o modal avisa **Esta execução não altera a ficha.** e oferece **EXECUTAR NOVAMENTE** (quando não é visitante) e **FECHAR**. Em erro, tempo limite ou cancelamento, o modal mostra a mensagem e mantém a ficha como estava.'
                },
                {
                    type: 'callout',
                    label: 'DICA',
                    code: 'MODO',
                    text: 'No editor, a ficha fica em rascunho até você tocar em SALVAR. Feche o modal com DESCARTAR se quiser manter a ficha como estava antes do teste.'
                }
            ]
        },
        {
            title: 'Erros comuns',
            blocks: [
                {
                    type: 'list',
                    items: [
                        'Executou no editor e fechou sem **SALVAR**: o resultado foi para o rascunho e não ficou gravado.',
                        'Macro de terceiro não aparece para executar: importe-o como clone antes; o botão **CLONAR MACRO** fica na página pública do macro.',
                        'A seção mostra **MACRO NÃO EXISTE MAIS**: o documento original foi excluído. No editor use **ESCOLHER OUTRO** ou **REMOVER SEÇÃO**; na leitura, a ficha continua abrindo, mas os botões daquela seção ficam indisponíveis.',
                        'O macro não aparece na ficha pública: confirme se a ficha foi salva e se **FICHA PÚBLICA** está ligada em **CONFIGURAÇÕES**.'
                    ]
                }
            ]
        }
    ]
};
