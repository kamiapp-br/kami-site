import type { Tutorial } from '../types';

export const tutorialSuaConta: Tutorial = {
    slug: 'sua-conta',
    title: 'Sua conta no Kami',
    summary: 'Crie sua conta, entre, saia, recupere a senha e entenda o painel.',
    tags: ['CONTA', 'ACESSO'],
    readingMinutes: 5,
    sections: [
        {
            title: 'Crie sua conta',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Abra `/cadastrar` (o botão **CRIAR CONTA** aparece na topbar quando você não está logado) e preencha o formulário **CADASTRO**:'
                },
                {
                    type: 'list',
                    items: [
                        '**NOME DE USUÁRIO**: de 3 a 32 caracteres, usando apenas letras, números e underline (`_`).',
                        '**E-MAIL**: o endereço que você vai usar para entrar e recuperar a senha.',
                        '**SENHA** e **CONFIRME A SENHA**: mínimo de 8 caracteres e no máximo 72 bytes.',
                        'Aceite os **TERMOS** e a **POLÍTICA DE PRIVACIDADE** antes de continuar.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Toque em **CRIAR CONTA**. A conta é criada e você entra direto no painel (`/painel`). Se o e-mail já estiver cadastrado, a tela pede para entrar com ele.'
                },
                {
                    type: 'callout',
                    label: 'IMPORTANTE',
                    code: 'SESSÃO',
                    text: 'A sessão fica salva neste navegador por até 30 dias e é renovada enquanto você usa o site. Use **SAIR** na topbar quando quiser encerrar a sessão deste navegador.'
                }
            ]
        },
        {
            title: 'Entre e saia',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Em `/entrar`, informe **E-MAIL** e **SENHA** e toque em **ENTRAR**. A página também tem os atalhos **ESQUECI MINHA SENHA** e **AINDA NÃO TEM CONTA? CRIAR CONTA**.'
                },
                {
                    type: 'paragraph',
                    text: 'Depois de entrar, a topbar mostra **ADICIONAR O KAMI**, **SUPORTE**, **REPORTAR PROBLEMA**, **PAINEL** e **SAIR**. **PAINEL** leva à área do jogador; **SAIR** abre `/sair` e pede confirmação em **SAIR DA CONTA** antes de encerrar a sessão.'
                },
                {
                    type: 'steps',
                    items: [
                        'Para entrar: abra `/entrar`, preencha e-mail e senha e toque em **ENTRAR**.',
                        'Para trocar de conta: toque em **SAIR**, confirme em **SAIR DA CONTA** e entre de novo.',
                        'Para trocar o nome de usuário ou a senha: entre em **CONFIGURAÇÕES** pelo painel ou pela topbar.'
                    ]
                }
            ]
        },
        {
            title: 'Recupere a senha',
            blocks: [
                {
                    type: 'steps',
                    items: [
                        'Em `/entrar`, toque em **ESQUECI MINHA SENHA**.',
                        'Informe o **E-MAIL** da conta e toque em **ENVIAR INSTRUÇÕES**.',
                        'Abra o e-mail e siga o link recebido. Se não encontrar, confira spam e lixo eletrônico.',
                        'Na página **REDEFINA SUA SENHA.**, crie a nova senha (mínimo de 8 caracteres e máximo de 72 bytes), confirme e toque em **REDEFINIR SENHA**.',
                        'Depois de aparecer **SENHA REDEFINIDA.**, entre com a nova senha.'
                    ]
                },
                {
                    type: 'callout',
                    label: 'IMPORTANTE',
                    code: 'LINK',
                    text: 'Por segurança, a confirmação é sempre a mesma, exista ou não uma conta com o e-mail informado. O link de redefinição é pessoal, vale por 24 horas e é de uso único: ao abrir, o token é retirado do endereço (recarregar a página perde o link) e é consumido ao concluir a troca. Ao concluir, as sessões abertas são encerradas e você precisa entrar de novo.'
                },
                {
                    type: 'paragraph',
                    text: 'Cada e-mail pode pedir até 2 links por dia. Se o limite for atingido, a tela mostra uma opção para falar com o suporte no Discord (`FALAR NO SUPORTE`).'
                }
            ]
        },
        {
            title: 'Conheça o painel',
            blocks: [
                {
                    type: 'paragraph',
                    text: '`/painel` é a sua central de comando:'
                },
                {
                    type: 'list',
                    items: [
                        '**NOVA FICHA** leva a `/fichas?nova=1` com o campo de nome já focado; **VER TODAS AS FICHAS** abre `/fichas`.',
                        'Os quatro acessos rápidos (**FICHAS**, **PÚBLICAS**, **AO VIVO** e **MACROS**) mostram a contagem real da sua conta e levam direto à página ou ao filtro correspondente.',
                        '**CONTINUAR DE ONDE PAROU** lista as fichas mais recentes com **ABRIR →** em cada linha e o atalho **VER TODAS**.',
                        'O painel **CONTA** mostra seu nome, e-mail, o estado do Discord (**DISCORD VINCULADO** ou **SEM VÍNCULO DISCORD**), **MEMBRO DESDE** e **LIMITE DE FICHAS** (30 no plano gratuito ou ILIMITADO no premium), além de **CONFIGURAÇÕES** e **SAIR DA CONTA**.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'O selo **TEMPO REAL** indica a conexão com o servidor: pode aparecer como **CONECTANDO...**, **TEMPO REAL**, **RECONECTANDO...** ou **SEM TEMPO REAL** (com o botão **RECARREGAR**). Quando está conectado, o painel e as listas se atualizam sozinhos quando suas fichas mudam em outra aba ou pelo bot.'
                },
                {
                    type: 'callout',
                    label: 'DICA',
                    code: 'ATUALIZAÇÃO',
                    text: 'Se a sessão expirar, as páginas privadas mostram **SESSÃO EXPIRADA** com o botão **ENTRAR** — basta fazer login novamente.'
                }
            ]
        },
        {
            title: 'Erros comuns',
            blocks: [
                {
                    type: 'list',
                    items: [
                        '“Este e-mail já está cadastrado”: use **ENTRAR** com esse e-mail ou recupere a senha em `/esqueci-senha`.',
                        '“E-mail ou senha inválidos”: a mensagem é genérica para não revelar se o e-mail existe. Confira a digitação, a caixa das letras e tente de novo ou redefina a senha.',
                        '“Muitas tentativas”: aguarde alguns minutos antes de tentar entrar ou pedir outro link.',
                        'O link de redefinição não funciona: ele expira em 24 horas, só funciona uma vez e não deve ser recarregado. Peça um novo em **ESQUECI MINHA SENHA**.'
                    ]
                }
            ]
        }
    ]
};
