import type { Tutorial } from '../types';

export const tutorialSuasFichas: Tutorial = {
    slug: 'suas-fichas',
    title: 'Crie e organize suas fichas',
    summary: 'Crie, busque, filtre, renomeie, duplique e exclua fichas em /fichas.',
    tags: ['FICHA', 'PAINEL'],
    readingMinutes: 4,
    sections: [
        {
            title: 'Crie uma ficha',
            blocks: [
                {
                    type: 'steps',
                    items: [
                        'Abra `/fichas` (ou toque em **NOVA FICHA** no painel, que leva a `/fichas?nova=1` com o campo já focado).',
                        'No painel **NOVA FICHA**, digite o nome em **NOME DA FICHA**: de 1 a 32 caracteres, sem aspas simples, cifrão ou porcentagem.',
                        'Toque em **CRIAR FICHA**. A ficha é criada e o editor abre em `/:userId/ficha/:sheetName` com o aviso **FICHA CRIADA.**'
                    ]
                },
                {
                    type: 'callout',
                    label: 'IMPORTANTE',
                    code: 'COTA',
                    text: 'Contas gratuitas podem ter até 30 fichas, contando as privadas, as públicas, as ao vivo e as legadas. Contas premium não têm limite. Criar uma cópia com **DUPLICAR** também ocupa uma vaga.'
                }
            ]
        },
        {
            title: 'Encontre suas fichas',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'No painel **MINHAS FICHAS** de `/fichas`, cada ficha aparece em um card com o código `FICHA #id`, o nome, a data de atualização e os selos de estado:'
                },
                {
                    type: 'list',
                    items: [
                        '**AO VIVO**: a ficha está vinculada a uma mensagem do Discord.',
                        '**PÚBLICA**: a ficha está compartilhada por link.',
                        '**LEGADA**: a ficha está no formato antigo e será convertida ao salvar.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Use **BUSCAR FICHA** para procurar pelo nome e os filtros **TODAS**, **PÚBLICAS**, **AO VIVO** e **LEGADAS** para separar a lista. O filtro escolhido aparece na URL (`?filtro=publicas`, `?filtro=vivas` ou `?filtro=legadas`), então o link pode ser guardado. Se a busca ou o filtro não retornarem nada, o botão **LIMPAR FILTROS** restaura a lista completa.'
                },
                {
                    type: 'paragraph',
                    text: 'A lista se atualiza sozinha: se outra aba ou o bot criar, alterar ou excluir uma ficha, o card aparece ou muda sem você recarregar a página.'
                }
            ]
        },
        {
            title: 'Abra, renomeie, duplique e exclua',
            blocks: [
                {
                    type: 'list',
                    items: [
                        '**ABRIR**: entra no editor da ficha (`/:userId/ficha/:sheetName`).',
                        '**RENOMEAR**: abre um campo com o nome atual; edite e toque em **SALVAR** (ou **CANCELAR**). O nome segue as mesmas regras: 1 a 32 caracteres, sem aspas simples, cifrão ou porcentagem.',
                        '**DUPLICAR**: cria uma cópia privada, sem senha e sem vínculo ao Discord. Se a ficha tiver seções Macro, ela continua referenciando os mesmos documentos Macro do dono. O aviso de sucesso é **CÓPIA CRIADA.**',
                        '**EXCLUIR**: pede confirmação com a pergunta **EXCLUIR “NOME”? ESSA AÇÃO NÃO PODE SER DESFEITA.**; confirme em **CONFIRMAR EXCLUSÃO** ou desista em **CANCELAR**.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Excluir uma ficha que está ao vivo também remove o vínculo com o Discord automaticamente. Clique no card não abre a ficha: use o botão **ABRIR**.'
                },
                {
                    type: 'callout',
                    label: 'DICA',
                    code: 'DISCORD',
                    text: 'Fichas marcadas com **AO VIVO** aparecem em `/ao-vivo` e sincronizam as mensagens pelo bot. Veja o tutorial **Fichas ao vivo no Discord** para entender o que é sincronizado.'
                }
            ]
        },
        {
            title: 'Erros comuns',
            blocks: [
                {
                    type: 'list',
                    items: [
                        '“O nome da ficha não pode conter aspas simples, cifrão ou porcentagem”: remova esses caracteres do nome.',
                        '“Você atingiu o limite de 30 fichas”: exclua uma ficha ou use **DUPLICAR** só depois de liberar espaço; contas premium não têm limite.',
                        'A ficha sumiu da lista: confira se há um filtro ativo (**PÚBLICAS**, **AO VIVO** ou **LEGADAS**) ou limpe o texto de **BUSCAR FICHA**.',
                        'Ao salvar, aparece conflito porque a ficha mudou em outra aba ou dispositivo: recarregue a ficha e refaça a alteração.'
                    ]
                }
            ]
        }
    ]
};
