import type { Tutorial } from '../types';

export const tutorialMonteUmaFicha: Tutorial = {
    slug: 'monte-uma-ficha',
    title: 'Monte uma ficha no editor',
    summary: 'Adicione seções e atributos, organize os modos do editor e salve suas alterações.',
    tags: ['FICHA', 'EDITOR'],
    readingMinutes: 6,
    sections: [
        {
            title: 'Abra a ficha e conheça o topo',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Em `/fichas`, toque em **ABRIR** no card da ficha. O editor fica em `/:userId/ficha/:sheetName`, com uma seção por bloco de conteúdo.'
                },
                {
                    type: 'list',
                    items: [
                        '**Topo**: o link **FICHAS** volta para a lista, o nome da ficha é editável, os selos mostram **AO VIVO**, **PÚBLICA** e **LEGADA · SERÁ CONVERTIDA AO SALVAR** (quando aplicável) e o horário em **SALVA EM**.',
                        '**Ações**: **VISUALIZAR** (prévia/leitura), **DESCARTAR** (aparece quando há alterações), **SALVAR** e **CONFIGURAÇÕES**.',
                        '**Mobile**: em telas pequenas as ações ficam fixas no rodapé da tela, com os mesmos comandos.',
                        '**MODO**: alterna entre **EDITAR**, **POSICIONAMENTO** e **ESTRUTURA**.'
                    ]
                },
                {
                    type: 'callout',
                    label: 'IMPORTANTE',
                    code: 'RASCUNHO',
                    text: 'Nada é gravado até você tocar em **SALVAR** (ou usar Ctrl+S). O aviso **ALTERAÇÕES NÃO SALVAS · CTRL+S PARA SALVAR** aparece no topo enquanto existem mudanças no rascunho.'
                }
            ]
        },
        {
            title: 'Escolha o modo de trabalho',
            blocks: [
                {
                    type: 'list',
                    items: [
                        '**EDITAR**: edita o conteúdo de uma seção por vez: nome, tipo, atributos, status, tabela, galeria, cabeçalho e macros.',
                        '**POSICIONAMENTO**: reordena atributos dentro da mesma seção ou move um atributo para outra seção. Use os botões de seta, o seletor **MOVER PARA…** ou arraste pelo ponteiro; em telas de toque use os botões. A busca **BUSCAR ATRIBUTO** filtra por nome do atributo ou da seção. Nada muda no formato salvo.',
                        '**ESTRUTURA**: mostra a ficha em modo documento com a grade de 12 colunas e o inspetor de layout da seção selecionada. É onde você define larguras, colunas, linhas e ordem das seções (detalhes no tutorial **Layout e visual da ficha**).'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Os três modos compartilham o mesmo rascunho: você pode alternar entre eles e salvar tudo de uma vez.'
                }
            ]
        },
        {
            title: 'Adicione e configure seções',
            blocks: [
                {
                    type: 'steps',
                    items: [
                        'No painel lateral **SEÇÕES**, toque no botão **SEÇÃO** (ou use o seletor **SEÇÃO** no topo em telas menores). Uma nova seção **PADRÃO** é criada com o nome `Nova seção N`.',
                        'No modo **EDITAR**, ajuste **NOME DA SEÇÃO** (2 a 20 caracteres) e **TIPO**.',
                        'Use **DUPLICAR**, as setas para mover a seção, ou **REMOVER** (a ficha precisa manter pelo menos uma seção).'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Tipos de seção disponíveis no campo **TIPO**:'
                },
                {
                    type: 'list',
                    items: [
                        '**PADRÃO**: seção livre com os atributos comuns (**TEXTO**, **NÚMERO**, **IMAGEM**, **LISTA** e **BARRA**).',
                        '**DESCRIÇÃO**: um único texto longo, até 4096 caracteres, sem grade de atributos.',
                        '**CABEÇALHO**: título, subtítulo e imagem opcional no topo, com atributos livres abaixo.',
                        '**STATUS**: cards de status com nome, cor, **PISCAR**, **ATIVO**/**INATIVO** e URL de ícone opcional (até 32 status).',
                        '**GALERIA**: grade de imagens de 1 a 6 colunas.',
                        '**TABELA**: 2 a 8 colunas e até 100 linhas de texto (cada célula até 128 caracteres).',
                        '**MACRO**: referência a um documento Macro do site. Use **ESCOLHER MACRO** para abrir o modal de importação e depois **ADICIONAR BOTÃO** ou **EDITAR** na própria seção; veja o tutorial **Macro na ficha**.'
                    ]
                },
                {
                    type: 'callout',
                    label: 'ATENÇÃO',
                    code: 'TIPO',
                    text: 'Trocar o tipo pode substituir ou remover atributos. Ao mudar para **MACRO**, o editor confirma antes de trocar os atributos por um bloco Macro. Para **STATUS** e **TABELA**, a seção precisa estar vazia ou já ter o bloco especial; mensagens de aviso explicam quando é preciso remover os atributos antes.'
                }
            ]
        },
        {
            title: 'Adicione e edite atributos',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'No modo **EDITAR**, selecione a seção e toque em **ATRIBUTO** para adicionar uma linha. Cada atributo tem **TIPO**, **NOME** (1 a 32 caracteres) e **VALOR**, além dos botões para duplicar, mover para cima/baixo e remover. Para **BARRA**, o botão de engrenagem abre **AJUSTES DA BARRA**.'
                },
                {
                    type: 'list',
                    items: [
                        '**TEXTO**: até 1024 caracteres no atributo comum (a seção **DESCRIÇÃO** aceita até 4096).',
                        '**NÚMERO**: um inteiro (positivo ou negativo) de até 32 caracteres.',
                        '**IMAGEM**: uma URL `http(s)` terminada em `.png`, `.jpg`, `.jpeg`, `.gif`, `.svg` ou `.webp`; o editor mostra uma prévia e a ficha abre a imagem em destaque ao clicar.',
                        '**LISTA**: itens com nome e quantidade; use **EDITAR** na linha do atributo para expandir, **ITEM** para adicionar, **REMOVER** para excluir (até 100 itens).',
                        '**BARRA**: os campos **ATUAL**, **MÍN.** e **MÁX.**; os demais ajustes ficam em **AJUSTES DA BARRA**.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Dentro do editor de atributos você também edita os campos especiais: na seção **STATUS**, cada card tem nome, cor, **PISCAR**, **ATIVO**/**INATIVO**, ícone e botões de mover/remover; na **TABELA**, as colunas, as células e os botões **LINHA** e **COLUNA**; no **CABEÇALHO**, **TÍTULO**, **SUBTÍTULO** e **IMAGEM**.'
                },
                {
                    type: 'callout',
                    label: 'DICA',
                    code: 'TIPO',
                    text: 'Trocar o **TIPO** de um atributo existente substitui o valor pelo padrão do novo tipo (por exemplo, texto vira número 0). Se quiser preservar o valor, adicione um atributo novo em vez de trocar o tipo.'
                }
            ]
        },
        {
            title: 'Salve, descarte e resolva conflitos',
            blocks: [
                {
                    type: 'steps',
                    items: [
                        'Toque em **SALVAR** (ou pressione Ctrl+S). O aviso **FICHA SALVA.** aparece no canto da tela.',
                        'Se quiser voltar ao estado salvo antes de gravar, toque em **DESCARTAR**.',
                        'Se a ficha tiver sido alterada em outra aba ou dispositivo, o servidor recusa a gravação com conflito e o aviso oferece a ação **RECARREGAR** para buscar a versão mais recente.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Fichas marcadas como **LEGADAS** são normalizadas na leitura e gravadas no formato novo no primeiro **SALVAR**. O nome da ficha pode ser trocado no próprio topo do editor e a URL acompanha o novo nome.'
                },
                {
                    type: 'callout',
                    label: 'IMPORTANTE',
                    code: 'LIMITES',
                    text: 'A ficha aceita até 50 seções, cada uma com nome de 2 a 20 caracteres e até 200 atributos. Se sair do editor com alterações não salvas, o navegador pede confirmação.'
                }
            ]
        },
        {
            title: 'Erros comuns',
            blocks: [
                {
                    type: 'list',
                    items: [
                        '“Cada seção precisa de um nome de 2 a 20 caracteres”: ajuste o nome da seção antes de salvar.',
                        '“Cada atributo precisa de um nome de 1 a 32 caracteres”: preencha o nome do atributo.',
                        '“o número deve ser um inteiro de até 32 caracteres”: use só dígitos (e sinal de menos, se negativo) no atributo **NÚMERO**.',
                        '“a barra precisa de valores inteiros”, “o mínimo da barra não pode ser maior que o máximo” ou “o valor atual deve ficar entre o mínimo e o máximo”: revise **ATUAL**, **MÍN.** e **MÁX.** na barra.',
                        '“o texto deve ter entre 1 e 1024 caracteres” em seção comum: campos de texto de seções que não são de descrição/cabeçalho precisam ter conteúdo.'
                    ]
                }
            ]
        }
    ]
};
