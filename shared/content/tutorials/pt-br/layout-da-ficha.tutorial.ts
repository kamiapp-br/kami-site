import type { Tutorial } from '../types';

export const tutorialLayoutDaFicha: Tutorial = {
    slug: 'layout-da-ficha',
    title: 'Layout e visual da ficha',
    summary: 'Ajuste a grade de 12 colunas, as seções e os detalhes visuais da barra.',
    tags: ['FICHA', 'LAYOUT'],
    readingMinutes: 5,
    sections: [
        {
            title: 'Abra o modo ESTRUTURA',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'No editor da ficha (`/:userId/ficha/:sheetName`), escolha **ESTRUTURA** no seletor **MODO** ou nos botões **EDITAR / POSICIONAMENTO / ESTRUTURA**. A ficha aparece completa no modo documento, com uma grade de 12 colunas, e cada seção pode ser selecionada para mostrar seus ajustes no inspetor à direita.'
                },
                {
                    type: 'list',
                    items: [
                        'Clique numa seção no canvas ou escolha a seção no painel lateral para selecioná-la.',
                        'O botão **AJUSTES DA SEÇÃO** rola até o inspetor.',
                        'O botão **EDITAR CONTEÚDO** volta ao modo **EDITAR** na seção selecionada.',
                        'As seções que cabem na mesma linha ficam lado a lado; se não couberem, a seguinte vai para a linha de baixo.'
                    ]
                },
                {
                    type: 'callout',
                    label: 'IMPORTANTE',
                    code: 'CONTRATO',
                    text: 'O layout é um ajuste do site: ele é salvo separado dos atributos e não muda o JSON que o bot do Discord lê. No modo de exibição em seções e em telas com menos de 900px de largura, cada seção ocupa a linha inteira.'
                }
            ]
        },
        {
            title: 'Defina a largura da seção',
            blocks: [
                {
                    type: 'steps',
                    items: [
                        'Selecione a seção na **ESTRUTURA**.',
                        'Em **LARGURA DA SEÇÃO**, digite um número de 1 a 12 ou use os atalhos rápidos.',
                        'Confira no canvas: seções vizinhas com larguras que somam até 12 ficam na mesma linha.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'A largura funciona como um bloco de 12 colunas: uma seção com largura 12 ocupa a linha toda; duas seções com largura 6 ficam lado a lado; uma com 4 e outra com 8 também.'
                }
            ]
        },
        {
            title: 'Ajuste a grade do conteúdo',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Para seções **PADRÃO** e **CABEÇALHO**, o grupo **GRADE DA SEÇÃO** define como os atributos se organizam dentro da seção:'
                },
                {
                    type: 'list',
                    items: [
                        '**COLUNAS**: de 1 a 12 colunas de atributos.',
                        '**LINHAS**: **AUTO** (a altura das linhas acompanha o conteúdo) ou um número de 1 a 32 (cada linha tem 56px).',
                        '**PREENCHER ESPAÇOS VAZIOS**: tenta encaixar atributos nos espaços vazios da grade quando há buracos.',
                        'Em **ATRIBUTOS**, cada atributo tem **COL.** (de 1 até o total de colunas) e **LIN.** (de 1 até o total de linhas; fica desabilitado quando **LINHAS** está em **AUTO**).'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Na **GALERIA**, o grupo **GALERIA** define **COLUNAS** de 1 a 6; cada imagem pode ocupar de 1 até o número de colunas. No **CABEÇALHO**, o grupo **CABEÇALHO** define **LARGURA DA IMAGEM** (1 a 12) e **TAMANHO DO TÍTULO** (32 a 96). O título nunca quebra: a fonte encolhe se faltar espaço.'
                },
                {
                    type: 'callout',
                    label: 'DICA',
                    code: 'PREVIEW',
                    text: 'O canvas da ESTRUTURA já mostra o rascunho com o layout aplicado, incluindo ajustes de barra e listas. As alterações só vão para o banco quando você tocar em **SALVAR**.'
                }
            ]
        },
        {
            title: 'Reordene seções',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'No grupo **ORDEM DAS SEÇÕES** do inspetor (ou pelas setas no topo da seção no modo **EDITAR**), mova a seção selecionada para cima ou para baixo. A ordem das seções é a ordem em que elas aparecem na ficha e no modo leitura.'
                }
            ]
        },
        {
            title: 'Ajuste a barra',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'No modo **EDITAR**, ao lado de um atributo **BARRA**, toque na engrenagem **AJUSTES DA BARRA**. O modal oferece:'
                },
                {
                    type: 'list',
                    items: [
                        '**PASSO**: quanto a barra anda a cada clique nos botões − e +.',
                        '**COR**: **PREENCHIMENTO** com sugestões Vermelho, Verde, Azul e Branco, seletor de cor e botão **PADRÃO**; **FUNDO** com seletor e **PADRÃO**; uma prévia da barra é atualizada na hora.',
                        '**ESTILO**: **LISA** ou **SEGMENTADA**. Na segmentada há um segmento por ponto do máximo (até 60 segmentos); acima disso a barra volta a ser lisa.',
                        '**ALERTA**: **PISCAR QUANDO ABAIXO DE** um percentual (1 a 100, padrão 25%). O alerta é só visual e respeita a preferência de movimento reduzido do sistema.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Feche o modal com **FECHAR** e salve a ficha com **SALVAR** para gravar passo, cores, estilo e alerta.'
                }
            ]
        },
        {
            title: 'Erros comuns',
            blocks: [
                {
                    type: 'list',
                    items: [
                        'A seção não aparece lado a lado: a soma das larguras das seções vizinhas passou de 12, ou a tela está abaixo de 900px.',
                        'O campo **LIN.** do atributo está desabilitado: defina **LINHAS** diferente de **AUTO** na seção primeiro.',
                        'O título do cabeçalho está pequeno: aumente **TAMANHO DO TÍTULO** (32 a 96); se ainda faltar espaço, o título encolhe para caber.',
                        'O alerta da barra não pisca: verifique se **PISCAR QUANDO ABAIXO DE** está marcado e se o sistema não pede movimento reduzido.'
                    ]
                }
            ]
        }
    ]
};
