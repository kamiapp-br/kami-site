import type { Tutorial } from '../types';

const exemploFichaJson = `{
  "id": "exemplo-ficha",
  "name": "Ataque completo",
  "blocks": [
    {
      "t": "set_var",
      "name": "dano",
      "value": { "t": "roll", "formula": "1d8+2" }
    },
    {
      "t": "subtract_number",
      "target": { "section": "Info", "attribute": "Força" },
      "value": { "t": "var", "name": "dano" }
    },
    {
      "t": "subtract_bar",
      "target": { "section": "Vida", "attribute": "Vida" },
      "value": { "t": "var", "name": "dano" }
    },
    {
      "t": "add_item",
      "target": { "section": "Inventário", "attribute": "Itens" },
      "name": { "t": "text", "v": "Poção" },
      "quantity": { "t": "num", "v": 1 }
    },
    {
      "t": "set_status",
      "target": { "section": "Condição", "attribute": "Status" },
      "item": { "t": "text", "v": "Ferido" },
      "active": { "t": "bool", "v": true }
    },
    { "t": "result", "value": { "t": "var", "name": "dano" } }
  ]
}`;

export const tutorialAcoesDeAtributoNoMacro: Tutorial = {
    slug: 'acoes-de-atributo-no-macro',
    title: 'Ações de atributo no macro',
    summary: 'Leia e altere texto, número, imagem, barra, lista, status e tabela da ficha com um macro.',
    tags: ['MACRO', 'FICHA', 'ABA VISUAL'],
    readingMinutes: 6,
    sections: [
        {
            title: 'Como funciona',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Um documento Macro é independente de qualquer ficha: o mesmo macro pode ser referenciado por várias fichas. Por isso, as ações que leem ou alteram atributos só funcionam quando o macro é executado dentro de uma seção Macro de uma ficha (`/:userId/ficha/:sheetName`).'
                },
                {
                    type: 'list',
                    items: [
                        'Na página avulsa do macro (`/macro/:userId/:macroName`), o editor não conhece os atributos de uma ficha. Na paleta da aba **VISUAL**, as ações de atributo aparecem desabilitadas com **Disponível apenas em macro dentro de uma ficha.**',
                        'Para montar essas ações visualmente, abra a ficha, selecione a seção Macro no modo **EDITAR** e toque em **ADICIONAR BOTÃO** (ou **EDITAR** em um botão existente). Nesse editor, as ações de atributo ficam disponíveis com as seções e atributos do rascunho atual da ficha, inclusive alterações ainda não salvas.',
                        'Na aba **CÓDIGO JSON** (veja o tutorial **Código JSON do botão**), o bloco também declara a seção e o atributo pelo nome dentro de `target`.',
                        'O botão **TESTAR** do editor de blocos usa o rascunho atual da ficha quando o editor foi aberto pela seção Macro; na página avulsa do macro ele roda sem ficha. Para executar de verdade e aplicar mudanças, use **EXECUTAR** na seção Macro da ficha (veja o tutorial **Macro na ficha**).'
                    ]
                },
                {
                    type: 'callout',
                    label: 'IMPORTANTE',
                    code: 'DRY-RUN',
                    text: 'A execução sempre acontece no seu navegador sobre uma cópia da ficha. Se qualquer instrução falhar, nenhuma alteração é aplicada. As mudanças aparecem em **ALTERAÇÕES PENDENTES** e só entram na ficha quando você toca em **APLICAR** (rascunho do editor) ou **SALVAR FICHA** (modo leitura).'
                }
            ]
        },
        {
            title: 'Alvos: seção e atributo',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Cada ação de atributo recebe um alvo no formato `target: { section, attribute }`. Os nomes precisam ser exatamente iguais aos da ficha (inclusive maiúsculas/minúsculas e acentos). Um bloco de leitura (`attr`) também pode escolher a propriedade em `prop`:'
                },
                {
                    type: 'list',
                    items: [
                        '**TEXTO** e **IMAGEM**: `value`.',
                        '**NÚMERO**: `value`.',
                        '**LISTA**: `value` ou `count` (quantidade de itens).',
                        '**BARRA**: `value` (valor atual), `actual`, `min` ou `max`.',
                        '**STATUS**: `value` ou `count` (quantidade de status ativos).',
                        '**TABELA**: `value` ou `count` (quantidade de linhas).',
                        'Um atributo de macro não pode ser lido por macros.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'O nome da seção tem de 2 a 20 caracteres e o do atributo de 1 a 32. Se o alvo não existir ou tiver outro tipo, a execução mostra um erro como `Seção não encontrada: "Info".`, `Atributo não encontrado: "Info › Força".` ou `"Info › Força" é do tipo NÚMERO; este bloco espera TEXTO.`.'
                }
            ]
        },
        {
            title: 'Ações disponíveis',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Estas são as instruções que leem ou alteram a ficha (o campo `t` é o usado no JSON):'
                },
                {
                    type: 'list',
                    items: [
                        '**Texto** (`set_text`): escreve em um atributo TEXTO. Não pode esvaziar seções comuns; em **DESCRIÇÃO** e **CABEÇALHO** o texto vazio é aceito. Limite de 1024 caracteres (4096 na descrição).',
                        '**Número** (`set_number`, `add_number`, `subtract_number`): define, soma ou subtrai um inteiro em um atributo NÚMERO (até 32 caracteres, dentro do inteiro seguro).',
                        '**Imagem** (`set_image`): define uma URL `http(s)` terminada em `.png`, `.jpg`, `.jpeg`, `.gif`, `.svg` ou `.webp`.',
                        '**Barra** (`set_bar`, `add_bar`, `subtract_bar`): define ou ajusta o valor atual da barra, sempre limitado entre mínimo e máximo.',
                        '**Lista** (`add_item`, `remove_item`, `set_item_quantity`, `set_list`): adiciona item (com quantidade opcional; se o item já existir, soma a quantidade), remove um item pelo nome, define a quantidade de um item existente ou substitui a lista inteira por uma lista de nomes (cada item fica com quantidade 1).',
                        '**Status** (`toggle_status`, `set_status`): alterna o status ou define ativo/inativo pelo id ou pelo nome do item.',
                        '**Tabela** (`set_table_cell`, `set_table`): altera uma célula (linha começa em 1; coluna pode ser o nome ou o número da coluna) ou substitui todas as linhas da tabela.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Alguns limites aplicados por ação: listas aceitam até 100 itens, nomes de item de 1 a 32 caracteres e quantidades inteiras positivas; tabelas têm 2 a 8 colunas, até 100 linhas e células de até 128 caracteres; status precisam de um nome ou id existente na seção.'
                }
            ]
        },
        {
            title: 'Exemplo de JSON para a ficha',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Considere uma ficha com: seção **Info** com o atributo **Força** (NÚMERO); seção **Vida** com o atributo **Vida** (BARRA); seção **Inventário** com o atributo **Itens** (LISTA); e seção **Condição** do tipo STATUS com o status **Ferido**. Este botão rola o dano, desconta de Força e da barra de Vida, adiciona uma Poção, ativa Ferido e devolve o dano como resultado:'
                },
                {
                    type: 'code',
                    label: 'BOTÃO EM JSON',
                    language: 'json',
                    code: exemploFichaJson
                },
                {
                    type: 'paragraph',
                    text: 'Para usar: abra a ficha, selecione a seção Macro no modo **EDITAR** e toque em **ADICIONAR BOTÃO** (ou **EDITAR** em um botão existente). Vá à aba **CÓDIGO JSON**, cole o conteúdo acima, toque em **INTERPRETAR / APLICAR CÓDIGO** e depois em **SALVAR BOTÃO**. Salvar o botão grava direto no macro; a seção e o rascunho da ficha continuam dependendo de **SALVAR** na ficha. Para executar, use **EXECUTAR** na seção Macro e, ao final, **APLICAR** (no editor) e **SALVAR**.'
                },
                {
                    type: 'callout',
                    label: 'DICA',
                    code: 'SEM FICHA',
                    text: 'A execução avulsa desse botão pela página do macro falha porque não existe ficha: ao tentar alterar um atributo, o erro diz `"Definir número" exige uma ficha; disponível apenas em seções Macro dentro de fichas.`. O **TESTAR** aberto pela seção Macro da ficha já usa o rascunho atual e consegue testar essas ações.'
                }
            ]
        },
        {
            title: 'Conferir as mudanças',
            blocks: [
                {
                    type: 'steps',
                    items: [
                        'Abra a ficha e selecione a seção Macro no modo **EDITAR**.',
                        'Toque em **EXECUTAR** no botão. Enquanto executa, o botão vira **CANCELAR EXECUÇÃO**.',
                        'Confira **RESULTADO**, **MENSAGENS**, **ALTERAÇÕES PENDENTES** (seção › atributo e valor antigo → novo) e **PASSOS**.',
                        'Toque em **APLICAR** para levar as alterações ao rascunho do editor ou em **DESCARTAR** para ignorá-las. No modo leitura (`?ver=1`), o botão é **SALVAR FICHA** e grava direto.',
                        'No editor, toque em **SALVAR** para gravar a ficha. O aviso **MACRO APLICADO AO RASCUNHO.** confirma o passo anterior.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Se houver erro de validação na ficha (por exemplo, o valor atual da barra fora do intervalo ou o atributo não existir mais), o modal mostra a mensagem e nenhuma alteração é aplicada.'
                }
            ]
        },
        {
            title: 'Erros comuns',
            blocks: [
                {
                    type: 'list',
                    items: [
                        '“... exige uma ficha; disponível apenas em seções Macro dentro de fichas.”: você executou fora de uma ficha (na página avulsa do macro ou em TESTAR fora da ficha). Abra o botão pela seção Macro da ficha para testar com o rascunho ou execute na própria seção.',
                        '“Seção não encontrada” ou “Atributo não encontrado”: confira o nome exato da seção e do atributo na ficha.',
                        '“é do tipo X; este bloco espera Y”: o atributo existe, mas tem outro tipo. Use uma ação compatível ou crie o atributo com o tipo certo.',
                        '“Item não encontrado em ...”: ao remover ou definir quantidade, o item precisa existir na lista com o nome exato.',
                        '“A tabela ... tem N colunas; cada linha precisa ter esse tamanho”: em `set_table`, cada linha do JSON precisa ter uma célula por coluna da tabela.'
                    ]
                }
            ]
        }
    ]
};
