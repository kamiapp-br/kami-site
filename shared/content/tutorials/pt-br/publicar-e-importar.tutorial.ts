import type { Tutorial } from '../types';

export const tutorialPublicarEImportar: Tutorial = {
    slug: 'publicar-e-importar',
    title: 'Publicar e importar',
    summary: 'Publique seu macro por link e importe-o como referência ou clone.',
    tags: ['MACRO', 'COMPARTILHAMENTO'],
    readingMinutes: 5,
    sections: [
        {
            title: 'Publique por link',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Na página do seu macro (`/macro/:userId/:macroName`), abra o painel **COMPARTILHAMENTO** (no celular, toque no chip **PRIVADO/PÚBLICO** para abrir o sheet), marque **PÚBLICO (acesso por link)** e, se quiser, defina uma **SENHA (OPCIONAL)** de 8 a 64 caracteres. Toque em **SALVAR**. O selo do macro passa a mostrar **PÚBLICO** e o aviso confirma **COMPARTILHAMENTO ATUALIZADO.**'
                },
                {
                    type: 'paragraph',
                    text: 'Com o macro público, o botão **COPIAR LINK** (no topo da página) copia o endereço `/macro/:userId/:macroName`. Quem receber o link pode abrir o macro, ver o código dos botões e tocar em **EXECUTAR** para rodar os botões avulsos localmente no navegador, sem login e sem websocket. Os botões **CÓDIGO** e **COPIAR** (no menu de três pontos do botão no celular) mostram e copiam o JSON de cada botão.'
                },
                {
                    type: 'callout',
                    label: 'IMPORTANTE',
                    code: 'LINK',
                    text: 'O link público não é indexado por buscadores nem entra no sitemap. A senha reduz o acesso, mas quem tem o link e a senha ainda vê o documento. Não guarde dados pessoais em macros.'
                },
                {
                    type: 'paragraph',
                    text: 'Se a página pedir senha, o visitante vê **SENHA DO MACRO** e o botão **LIBERAR MACRO**; o acesso fica liberado por uma hora naquele navegador. Para manter a senha atual ao alterar outras opções, deixe **SENHA (OPCIONAL)** vazio. Para trocar a senha, digite a nova e salve.'
                }
            ]
        },
        {
            title: 'Clone um macro público',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Na página pública de um macro aparece o botão **CLONAR MACRO**. Ele exige uma conta autenticada: sem login, o site leva para `/entrar` e volta depois. O modal **CLONAR MACRO** pede o nome da cópia (1 a 64 caracteres, sem `/`, `\\`, `?` ou `#`), mostra a linha de cota de macros e só cria a cópia se o nome não estiver em uso na sua conta.'
                },
                {
                    type: 'paragraph',
                    text: 'Ao confirmar em **CLONAR**, é criada uma cópia privada e independente do macro original na sua conta. Ela conta uma vaga na cota de macros (100 no plano gratuito; premium ilimitado) e não recebe alterações futuras do original.'
                }
            ]
        },
        {
            title: 'Importe para uma seção da ficha',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'No editor da ficha, selecione uma seção do tipo **MACRO** e toque em **ESCOLHER MACRO** (ou **TROCAR MACRO**). O modal **IMPORTAR MACRO** oferece três caminhos:'
                },
                {
                    type: 'list',
                    items: [
                        '**CRIAR NOVO MACRO**: um documento vazio na sua conta, com nome sugerido `Ficha - Seção`, pronto para a seção. O botão é **CRIAR E IMPORTAR**.',
                        '**USAR UM DOS MEUS**: busque um macro seu e decida entre **REFERENCIAR (PADRÃO)**, que usa o mesmo documento e propaga edições (botão **IMPORTAR**), ou **CLONAR**, que cria uma cópia independente contando na cota (botão **CLONAR E IMPORTAR**).',
                        '**IMPORTAR POR LINK**: cole a URL completa ou o caminho `/macro/:userId/:macroName` e toque em **RESOLVER**; se o macro tiver senha, informe-a em **ACESSAR**. Para macro seu, você pode referenciar ou clonar; para macro de outra pessoa, só é possível importar como cópia.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Ao todo, contas gratuitas têm até **100 macros**. Clones de ficha pública também clonam os macros referenciados em transação, com checagem de cota antes de criar a ficha.'
                },
                {
                    type: 'callout',
                    label: 'ATENÇÃO',
                    code: 'CÓPIA',
                    text: 'Ao clonar um macro de terceiro, o Kami não se responsabiliza por perda de informações: o documento é uma cópia privada e não acompanha alterações do original. O modal avisa e exige confirmação antes de criar a cópia.'
                }
            ]
        },
        {
            title: 'Clone uma ficha pública com macros',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Na ficha pública (`/:userId/ficha/:sheetName`), o botão **CLONAR FICHA** também exige login. O modal **CLONAR FICHA PÚBLICA** mostra a cota de fichas e de macros. Se a ficha tiver seções Macro, ele avisa quantos macros serão clonados (com nomes `Ficha - Seção`), pede a confirmação de ciência e verifica as duas cotas antes de criar qualquer coisa.'
                },
                {
                    type: 'paragraph',
                    text: 'A cópia é privada, sem senha e independente da ficha original. O bot do Discord não executa macros nem renderiza a seção Macro: ele apenas avisa que a seção está disponível no site, mantendo o restante da ficha funcionando.'
                }
            ]
        },
        {
            title: 'Excluir sem quebrar fichas',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Excluir um macro que ainda é usado em fichas pede confirmação: a página consulta as referências e o modal mostra as fichas e seções afetadas antes de continuar. Marque a confirmação e toque em **CONFIRMAR EXCLUSÃO**. Se confirmar, as seções passam a avisar que o macro não existe mais.'
                },
                {
                    type: 'callout',
                    label: 'DICA',
                    code: 'HISTÓRICO',
                    text: 'As execuções do dono ficam no histórico local do navegador, separado por macro, com até 50 execuções, e não são salvas no banco. O botão **HISTÓRICO** aparece no cabeçalho da seção Macro dentro da ficha; **LIMPAR** apaga as entradas daquele macro.'
                }
            ]
        },
        {
            title: 'Erros comuns',
            blocks: [
                {
                    type: 'list',
                    items: [
                        'Macro público pede senha: quem abriu precisa digitar a senha definida em **COMPARTILHAMENTO**. Deixar o campo vazio mantém a senha atual; digite uma nova para trocar.',
                        '“Você só pode importar como cópia”: o macro é de outra pessoa; confirme o aviso para clonar.',
                        'Cota cheia ao clonar: clones contam na cota de 100 macros. Exclua um macro ou use uma conta premium.',
                        'O botão **CLONAR MACRO** leva ao login: o clone exige uma conta autenticada.',
                        'O histórico está vazio: ele é local deste navegador e só registra execuções feitas nele; o botão **HISTÓRICO** fica na seção Macro da ficha.'
                    ]
                }
            ]
        }
    ]
};
