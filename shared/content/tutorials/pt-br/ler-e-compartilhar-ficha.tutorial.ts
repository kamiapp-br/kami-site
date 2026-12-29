import type { Tutorial } from '../types';

export const tutorialLerECompartilharFicha: Tutorial = {
    slug: 'ler-e-compartilhar-ficha',
    title: 'Leitura, ficha pública e clone',
    summary: 'Visualize a ficha, edite no modo leitura, compartilhe por link e clone fichas públicas.',
    tags: ['FICHA', 'COMPARTILHAMENTO'],
    readingMinutes: 5,
    sections: [
        {
            title: 'Entre no modo leitura',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'No editor da ficha, toque em **VISUALIZAR** (ou use **Ctrl+Shift+V**). A URL recebe `?ver=1` e a ficha abre em **MODO LEITURA**, sem o painel de edição, com os botões **EDITAR** e **FICHAS** no topo.'
                },
                {
                    type: 'paragraph',
                    text: 'No modo leitura, os controles interativos da ficha continuam funcionando diretamente no documento:'
                },
                {
                    type: 'list',
                    items: [
                        '**Barras**: botões − e + alteram o valor pelo passo configurado em **AJUSTES DA BARRA**.',
                        '**Listas**: toque em **EDITAR** para trocar o nome dos itens, alterar a quantidade com − e +, adicionar um item ou remover/mover itens; **CONCLUIR** fecha a edição.',
                        '**Descrição**: botão **EDITAR** abre o texto para alteração; **CONCLUIR** volta à leitura.',
                        '**Status**: clique no card para ativar ou desativar.',
                        '**Imagens**: clique na imagem para abrir ampliada; use Esc ou o botão de fechar.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Cada alteração no modo leitura é salva automaticamente cerca de 700 ms depois: o topo mostra **SALVANDO...** e depois **SALVO AUTOMATICAMENTE.** (o aviso some em 3 segundos). Para sair, toque em **EDITAR** ou pressione Esc; alterações pendentes são gravadas antes de voltar ao editor.'
                },
                {
                    type: 'callout',
                    label: 'DICA',
                    code: 'ATALHOS',
                    text: '**Ctrl+Shift+V** alterna entre edição e leitura; **Esc** sai da leitura. Os atalhos são ignorados enquanto você está digitando em um campo de texto.'
                }
            ]
        },
        {
            title: 'Compartilhe uma ficha pública',
            blocks: [
                {
                    type: 'steps',
                    items: [
                        'No editor, toque em **CONFIGURAÇÕES**.',
                        'Na seção **COMPARTILHAMENTO** de **CONFIGURAÇÕES DA FICHA**, marque **FICHA PÚBLICA**.',
                        'Opcionalmente, defina uma **SENHA (OPCIONAL)** de 4 a 64 caracteres. Para trocar a senha de uma ficha que já tem uma, digite a nova; para remover a atual, marque **REMOVER SENHA ATUAL**.',
                        'Toque em **SALVAR COMPARTILHAMENTO**. O aviso confirma **FICHA PÚBLICA ATUALIZADA.**, **SENHA REMOVIDA.** ou **FICHA PRIVADA.**',
                        'Com a ficha pública, toque em **COPIAR LINK** para copiar o endereço `/:userId/ficha/:sheetName` e envie para quem quiser compartilhar.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'A mesma URL serve ao dono e ao visitante: o dono autenticado continua vendo o editor; quem não é dono vê a versão pública, sem login. O link público não entra em buscadores (`noindex`), não aparece no sitemap e o conteúdo do editor não fica exposto a quem não tem acesso.'
                },
                {
                    type: 'callout',
                    label: 'IMPORTANTE',
                    code: 'SENHA',
                    text: 'Se a ficha tiver senha, o visitante vê a tela **FICHA PROTEGIDA** e precisa digitar a senha em **ABRIR FICHA**. O acesso fica liberado por uma hora naquele navegador. Quem abriu sem autorização recebe páginas de erro genéricas, sem revelar o conteúdo da ficha.'
                }
            ]
        },
        {
            title: 'Como o visitante vê',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'A página pública mostra **FICHA PÚBLICA**, o nome da ficha, o selo **TEMPO REAL**, o selo **AO VIVO** quando a ficha está vinculada ao Discord e o botão **CLONAR FICHA**. O conteúdo é somente leitura, inclusive quando há seções Macro (o visitante não executa macros; só assiste quando o dono executa).'
                },
                {
                    type: 'paragraph',
                    text: 'Se você alterar e salvar a ficha, quem estiver com a página pública aberta recebe a atualização automaticamente. No rodapé da página pública aparecem **FICHA COMPARTILHADA NO KAMI** e o botão **CONHECER O KAMI**.'
                }
            ]
        },
        {
            title: 'Clone uma ficha pública',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Quem está vendo uma ficha pública pode tocar em **CLONAR FICHA** para obter uma cópia na própria conta. É preciso estar logado: sem sessão, o site redireciona para `/entrar` e volta para a ficha depois do login.'
                },
                {
                    type: 'steps',
                    items: [
                        'Toque em **CLONAR FICHA** no topo da ficha pública.',
                        'No modal **CLONAR FICHA PÚBLICA**, ajuste **NOME DA CÓPIA** (1 a 32 caracteres, sem aspas simples, cifrão ou porcentagem). O nome padrão é o nome original com sufixo `(cópia)`.',
                        'Confira a linha de cota de **FICHAS** e de **MACROS**. Se a ficha tem seções Macro, o modal avisa quantos macros serão clonados e pede a confirmação marcando a caixa de ciência.',
                        'Toque em **CLONAR FICHA**. O aviso **FICHA CLONADA.** aparece e o editor da nova ficha abre.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'A cópia é privada, sem senha, editável e independente do original. Os macros referenciados pela ficha pública são clonados como documentos privados na sua conta (com nomes `Ficha - Seção`) e contam na sua cota de macros. A clonagem verifica a cota de fichas e de macros antes; se faltar espaço, nada é criado.'
                },
                {
                    type: 'callout',
                    label: 'ATENÇÃO',
                    code: 'COTA',
                    text: 'Clonar uma ficha pública com macros pode consumir mais de uma vaga: uma de ficha e uma de documento Macro para cada seção Macro. Exclua fichas ou macros sem uso antes de tentar novamente.'
                }
            ]
        },
        {
            title: 'Tempo real e conexão',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'O chip **TEMPO REAL** aparece no painel, na lista de fichas e na ficha pública. Ele mostra **CONECTANDO...**, **TEMPO REAL**, **RECONECTANDO...** ou **SEM TEMPO REAL** (com o botão **RECARREGAR**). Com a conexão ativa, lista, editor e ficha pública se atualizam sozinhos quando outra aba, outra pessoa com acesso ou o bot altera a ficha.'
                }
            ]
        },
        {
            title: 'Erros comuns',
            blocks: [
                {
                    type: 'list',
                    items: [
                        'O link público não abre: confira se **FICHA PÚBLICA** está marcado e salvo; fichas privadas respondem como não encontradas para visitantes.',
                        'A ficha pede senha: informe a senha definida em **COMPARTILHAMENTO**. Se ela foi trocada, acessos antigos expiram e a nova senha precisa ser digitada.',
                        '**CLONAR FICHA** leva para o login: o clone exige uma conta autenticada.',
                        '“Você atingiu o limite de fichas” ou “de macros”: libere espaço excluindo fichas/macros ou use uma conta premium.',
                        'O visitante não vê mudanças: confirme se você tocou em **SALVAR** no editor; o modo leitura salva automaticamente, mas o editor precisa do salvamento manual.'
                    ]
                }
            ]
        }
    ]
};
