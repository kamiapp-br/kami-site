import type { Tutorial } from '../types';

const exemploFormulaJson = `{
  "id": "exemplo-formula",
  "name": "Golpe",
  "formula": "2d6+4",
  "blocks": [
    {
      "t": "result",
      "value": { "t": "roll", "formula": "2d6+4" }
    }
  ]
}`;

const exemploCondicaoJson = `{
  "id": "exemplo-condicao",
  "name": "Ataque",
  "blocks": [
    {
      "t": "set_var",
      "name": "rolagem",
      "value": { "t": "roll", "formula": "1d20" }
    },
    {
      "t": "if",
      "cond": {
        "t": "compare",
        "op": ">",
        "l": { "t": "var", "name": "rolagem" },
        "r": { "t": "num", "v": 10 }
      },
      "then": [
        { "t": "say", "value": { "t": "text", "v": "Dano crítico!" } }
      ],
      "else": [
        { "t": "say", "value": { "t": "text", "v": "Dano leve." } }
      ]
    },
    {
      "t": "result",
      "value": { "t": "var", "name": "rolagem" }
    }
  ]
}`;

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
    {
      "t": "result",
      "value": { "t": "var", "name": "dano" }
    }
  ]
}`;

const promptIa = `Você vai editar um botão de macro do Kami.
Devolva APENAS um JSON válido de botão, sem comentários e sem texto fora do JSON.
Formato: { "id": "...", "name": "...", "formula": "...", "blocks": [ ... ] }.
- Use "formula" apenas quando o botão tiver um único bloco result com roll da mesma fórmula.
- Tipos de valor: num, text, bool, var, roll, attr, math, compare, logic, unary, minmax, concat, convert.
- Tipos de bloco: set_var, result, say, set_text, set_number, add_number, subtract_number,
  set_image, add_item, remove_item, set_item_quantity, set_list, set_bar, add_bar,
  subtract_bar, toggle_status, set_status, set_table_cell, set_table, if, repeat, repeat_while.
- Mantenha os nomes de seção e atributo exatamente como na ficha.

Botão atual:
<cole aqui o JSON copiado do Kami>

Pedido:
<descreva o que o botão deve fazer>`;

export const tutorialCodigoJsonDoBotao: Tutorial = {
    slug: 'codigo-json-do-botao',
    title: 'Código JSON do botão',
    summary: 'Entenda o JSON de um botão de macro para editar direto ou pedir mudanças para uma IA.',
    tags: ['MACRO', 'CÓDIGO JSON'],
    readingMinutes: 11,
    sections: [
        {
            title: 'Onde fica o código JSON',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Todo botão de macro é salvo como um objeto JSON. Você pode ver e copiar esse código sem editar o botão: na página do macro, toque em **CÓDIGO** ou **COPIAR** na linha do botão (no celular, no menu de três pontos do cartão). A cópia direta avisa **CÓDIGO COPIADO.**; o botão **CÓDIGO** abre o modal **CÓDIGO · NOME DO BOTÃO** com o JSON formatado, **COPIAR CÓDIGO** e **FECHAR**.'
                },
                {
                    type: 'paragraph',
                    text: 'Para editar, abra **ADICIONAR BOTÃO** ou **EDITAR BOTÃO** e escolha a aba **CÓDIGO JSON**. Digite ou cole o JSON no campo **CÓDIGO JSON DO BOTÃO**, toque em **INTERPRETAR / APLICAR CÓDIGO** para validar e atualizar o nome, a fórmula e os blocos do rascunho e depois em **SALVAR BOTÃO** para gravar no macro.'
                },
                {
                    type: 'callout',
                    label: 'IMPORTANTE',
                    code: 'RASCUNHO',
                    text: 'Se você editar o código e trocar de aba sem interpretar, aparece o aviso **O código editado não foi aplicado. Use INTERPRETAR na aba CÓDIGO JSON para aproveitá-lo.** Se tocar em SALVAR BOTÃO com o código alterado, o editor aplica o código antes de salvar, desde que ele seja válido.'
                },
                {
                    type: 'paragraph',
                    text: 'O JSON da aba é de **um botão**, não do documento inteiro. Internamente o macro guarda `{ "version": 1, "buttons": [ ... ] }`, com até 50 botões; cada botão é um objeto como os exemplos abaixo.'
                }
            ]
        },
        {
            title: 'Estrutura de um botão',
            blocks: [
                {
                    type: 'list',
                    items: [
                        '**`id`**: identificador único do botão no documento, de 1 a 64 caracteres. Ao interpretar código no editor, o site troca o `id` pelo id do botão em edição para não criar duplicados.',
                        '**`name`**: nome exibido no botão, de 1 a 48 caracteres.',
                        '**`blocks`**: lista de instruções executadas em ordem, com no máximo 400 blocos no total (incluindo os aninhados) e 16 níveis de aninhamento.',
                        '**`formula`** (opcional): quando presente, o botão está em modo fórmula e `blocks` precisa ter exatamente um bloco `{ "t": "result", "value": { "t": "roll", "formula": "..." } }` com a mesma fórmula. Para usar vários blocos, remova `formula`.'
                    ]
                },
                {
                    type: 'code',
                    label: 'EXEMPLO MÍNIMO EM MODO FÓRMULA',
                    language: 'json',
                    code: exemploFormulaJson
                }
            ]
        },
        {
            title: 'Valores: o campo t',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Todo valor dentro de um bloco tem um campo `t` que diz o tipo. Estes são os tipos aceitos:'
                },
                {
                    type: 'list',
                    items: [
                        '`num`: `{ "t": "num", "v": 10 }` — número. O valor precisa ser finito.',
                        '`text`: `{ "t": "text", "v": "Dano crítico!" }` — texto de até 4096 caracteres.',
                        '`bool`: `{ "t": "bool", "v": true }` — verdadeiro ou falso.',
                        '`var`: `{ "t": "var", "name": "rolagem" }` — lê uma variável definida antes com `set_var`. O nome começa com letra e usa letras, números e `_`, até 32 caracteres.',
                        '`roll`: `{ "t": "roll", "formula": "2d6+4" }` — rola dados. A fórmula aceita `NdX`, `v` (vantagem), `d` (desvantagem), `>N`/`<N` (contagem de sucessos) e `+`, `-`, `*`, `/`, com até 200 caracteres e no máximo 2000 dados.',
                        '`attr`: `{ "t": "attr", "target": { "section": "Info", "attribute": "Força" }, "prop": "value" }` — lê um atributo da ficha. `prop` é opcional e aceita `value`, `actual`, `min`, `max` ou `count` conforme o tipo do atributo (veja **Ações de atributo no macro**).',
                        '`math`: `{ "t": "math", "op": "+", "l": <valor>, "r": <valor> }` — conta com `+`, `-`, `*`, `/` ou `%`. Divisão/resto por zero gera erro.',
                        '`compare`: `{ "t": "compare", "op": ">", "l": <valor>, "r": <valor> }` — comparação com `==`, `!=`, `>`, `>=`, `<` ou `<=`. Os dois lados precisam ser do mesmo tipo (exceto `==`/`!=` entre tipos diferentes, que só usam igualdade).',
                        '`logic`: `{ "t": "logic", "op": "and", "l": <valor>, "r": <valor> }` — `and` (e) ou `or` (ou), com avaliação curta.',
                        '`unary`: `{ "t": "unary", "op": "not", "v": <valor> }` — `not`, `neg`, `abs`, `round`, `floor` ou `ceil`.',
                        '`minmax`: `{ "t": "minmax", "op": "max", "l": <valor>, "r": <valor> }` — devolve o menor (`min`) ou o maior (`max`) dos dois valores.',
                        '`concat`: `{ "t": "concat", "sep": " ", "parts": [<valor>, ...] }` — junta de 1 a 32 valores com o separador (até 16 caracteres).',
                        '`convert`: `{ "t": "convert", "to": "number", "v": <valor> }` — converte para `number`, `text` ou `bool`.'
                    ]
                },
                {
                    type: 'callout',
                    label: 'DICA',
                    code: 'ERROS',
                    text: 'Tipos incompatíveis são recusados na execução: por exemplo, uma conta (`math`) espera números nos dois lados e uma comparação de ordem (`>`, `<`, etc.) espera os dois lados do mesmo tipo. Use `convert` quando precisar mudar de número para texto, de texto para número ou para verdadeiro/falso.'
                }
            ]
        },
        {
            title: 'Instruções: o campo t de blocks',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Cada item de `blocks` tem um campo `t`. Estas são todas as instruções aceitas:'
                },
                {
                    type: 'list',
                    items: [
                        '`set_var`: `{ "t": "set_var", "name": "rolagem", "value": <valor> }` — guarda um valor em uma variável (até 64 variáveis por execução).',
                        '`result`: `{ "t": "result", "value": <valor> }` — define o resultado final. Se houver vários, vale o último. Sem nenhum `result`, o resultado cai para o total da última rolagem, depois para a última mensagem e, sem nada disso, é “Concluído”.',
                        '`say`: `{ "t": "say", "value": <valor> }` — adiciona uma mensagem à seção **MENSAGENS** (não altera a ficha).',
                        '`if`: `{ "t": "if", "cond": <valor>, "then": [<blocos>], "else": [<blocos>] }` — `else` é opcional. Executa o ramo `then` quando a condição é verdadeira; senão, o `else`.',
                        '`repeat`: `{ "t": "repeat", "times": <valor>, "body": [<blocos>] }` — repete o corpo o número de vezes indicado (inteiro não negativo, até 1.000).',
                        '`repeat_while`: `{ "t": "repeat_while", "cond": <valor>, "body": [<blocos>] }` — repete enquanto a condição for verdadeira (até 1.000 iterações).'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Instruções que leem ou alteram a ficha usam `target: { "section": "...", "attribute": "..." }`:'
                },
                {
                    type: 'list',
                    items: [
                        '`set_text`: `target`, `value` — escreve em um atributo TEXTO.',
                        '`set_number`, `add_number`, `subtract_number`: `target`, `value` — definem, somam ou subtraem um inteiro em um atributo NÚMERO.',
                        '`set_image`: `target`, `value` — define a URL de imagem de um atributo IMAGEM.',
                        '`set_bar`, `add_bar`, `subtract_bar`: `target`, `value` — definem ou ajustam o valor atual de uma BARRA entre mínimo e máximo.',
                        '`add_item`: `target`, `name`, `quantity` (opcional, padrão 1) — adiciona à LISTA (soma a quantidade se o item já existir).',
                        '`remove_item`: `target`, `name` — remove o item da LISTA pelo nome.',
                        '`set_item_quantity`: `target`, `name`, `quantity` — define a quantidade de um item existente da LISTA.',
                        '`set_list`: `target`, `items: [<valor>, ...]` — substitui a LISTA por nomes (1 a 32 itens, sem repetição, cada um com quantidade 1).',
                        '`toggle_status`: `target`, `item` — alterna ativo/inativo pelo id ou nome do status.',
                        '`set_status`: `target`, `item`, `active` — define o status como ativo (`true`) ou inativo (`false`).',
                        '`set_table_cell`: `target`, `row`, `column`, `value` — altera uma célula; `row` começa em 1 e `column` pode ser o nome ou o número da coluna (1-based).',
                        '`set_table`: `target`, `rows: [[<valor>, ...], ...]` — substitui todas as linhas da TABELA; cada linha precisa ter a mesma quantidade de colunas que a tabela.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Exemplo completo com variável, condição e resultado:'
                },
                {
                    type: 'code',
                    label: 'EXEMPLO COM SE / SENÃO',
                    language: 'json',
                    code: exemploCondicaoJson
                }
            ]
        },
        {
            title: 'Regras de execução',
            blocks: [
                {
                    type: 'list',
                    items: [
                        'A execução roda no seu navegador, em um Web Worker, e é sempre um dry-run: nada muda na ficha até você tocar em **APLICAR** (rascunho do editor) ou **SALVAR FICHA** (modo leitura) e, no editor, em **SALVAR**.',
                        'É tudo ou nada: se uma instrução falhar, as alterações anteriores são descartadas e o resultado fica no estado anterior.',
                        'Limites por execução: 5 segundos, 10.000 passos, 1.000 iterações por repetição, 500 entradas no trace e 64 variáveis.',
                        'Ações que dependem da ficha exigem execução dentro de uma seção Macro da ficha. O botão **TESTAR** usa o rascunho atual quando o editor foi aberto pela seção Macro; na página avulsa do macro ele executa sem ficha. A execução na seção Macro usa os dados reais.',
                        'O documento Macro inteiro pode ter até 512.000 bytes; cada botão aceita até 400 blocos e 16 níveis de aninhamento; cada documento tem no máximo 50 botões.'
                    ]
                },
                {
                    type: 'code',
                    label: 'EXEMPLO COM AÇÕES NA FICHA',
                    language: 'json',
                    code: exemploFichaJson
                },
                {
                    type: 'paragraph',
                    text: 'Para esse exemplo funcionar, a ficha precisa das seções e tipos descritos em **Ações de atributo no macro** (Info/Força NÚMERO, Vida/Vida BARRA, Inventário/Itens LISTA e Condição/Status STATUS).'
                }
            ]
        },
        {
            title: 'Erros de validação comuns',
            blocks: [
                {
                    type: 'list',
                    items: [
                        'JSON inválido: o editor mostra **JSON inválido: confira vírgulas, aspas e chaves.** — valide o texto em um editor JSON antes de colar.',
                        'Campo faltando: o erro mostra o caminho do campo, como `name: Informe o nome do botão`, `blocks.0.target.section: Informe a seção` ou `formula: O botão em modo fórmula deve conter apenas o bloco Rolar com a mesma fórmula`.',
                        '“Variável não definida”: falta um `set_var` antes do primeiro uso da variável.',
                        '“Seção não encontrada”, “Atributo não encontrado” ou “é do tipo ...”: o alvo precisa existir na ficha e ter o tipo esperado pela instrução.',
                        '“Limite de ... excedido”: o botão passou de 400 blocos, 16 níveis, 1.000 iterações ou 5 segundos.'
                    ]
                }
            ]
        },
        {
            title: 'Usar JSON com uma IA',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Como o botão é um JSON declarativo e o Kami não executa código JavaScript, você pode copiar o JSON de um botão e pedir a uma IA para montar ou alterar botões, desde que ela devolva outro JSON válido no mesmo formato. O fluxo recomendado é:'
                },
                {
                    type: 'steps',
                    items: [
                        'Na página do macro, toque em **CÓDIGO** na linha do botão (no celular, no menu de três pontos) e depois em **COPIAR CÓDIGO** (ou use **COPIAR**).',
                        'Cole o JSON na conversa com a IA junto do que você quer mudar, pedindo que ela responda só com JSON.',
                        'No Kami, abra o botão (ou **ADICIONAR BOTÃO**) → aba **CÓDIGO JSON**, cole a resposta e toque em **INTERPRETAR / APLICAR CÓDIGO**.',
                        'Se aparecer erro de validação, corrija o texto indicado. Se passar, use **TESTAR** para conferir o resultado e **SALVAR BOTÃO** para gravar.',
                        'Se o botão altera atributos da ficha, teste dentro da seção Macro da ficha (veja **Macro na ficha**).'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Um pedido pronto para a IA:'
                },
                {
                    type: 'code',
                    label: 'PROMPT PARA A IA',
                    language: 'text',
                    code: promptIa
                },
                {
                    type: 'callout',
                    label: 'ATENÇÃO',
                    code: 'SEGURANÇA',
                    text: 'A IA só escreve texto; nada é executado no Kami até você colar o JSON, interpretar e salvar. Não inclua senhas, tokens ou dados pessoais no JSON nem no pedido. Lembre que o conteúdo do macro público fica visível para quem tem o link e a senha (se houver), e que o código usa apenas blocos declarativos — não há execução de JavaScript arbitrário.'
                }
            ]
        }
    ]
};
