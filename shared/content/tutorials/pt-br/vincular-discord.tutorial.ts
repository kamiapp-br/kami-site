import type { Tutorial } from '../types';

export const tutorialVincularDiscord: Tutorial = {
    slug: 'vincular-discord',
    title: 'Vincule sua conta ao Discord',
    summary: 'Gere um código, confirme no bot com /vincular e una suas fichas do Discord à conta do site.',
    tags: ['CONTA', 'DISCORD'],
    readingMinutes: 5,
    sections: [
        {
            title: 'Antes de começar',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'O vínculo junta a sua conta do site (`/painel`) com a conta que o bot do Kami já usa no Discord. Assim, as fichas e os macros dos dois lados ficam na mesma conta. Você precisa estar logado no site e ter acesso ao bot no servidor do Kami.'
                },
                {
                    type: 'callout',
                    label: 'IMPORTANTE',
                    code: 'CONTA',
                    text: 'Este vínculo é para uma conta do site já criada (e-mail e senha). Se sua conta foi criada pelo Discord e ainda não tem senha, o primeiro acesso pelo site ainda não está disponível — a tela de entrar avisa isso.'
                }
            ]
        },
        {
            title: 'Gere o código no site',
            blocks: [
                {
                    type: 'steps',
                    items: [
                        'Abra `/configuracoes` (pelo painel ou pela navegação do painel) e encontre o painel **DISCORD**, código **D5**.',
                        'Toque em **GERAR CÓDIGO DE VÍNCULO**. O site mostra **SEU CÓDIGO**, o comando sugerido **NO DISCORD: `/vincular XXXX-XXXX`** e o horário em que o código expira.',
                        'Use **COPIAR COMANDO** para copiar o comando e o código juntos.',
                        'Abra o Discord no servidor do Kami e execute `/vincular XXXX-XXXX` (o código tem 8 caracteres, exibidos em dois grupos de 4).'
                    ]
                },
                {
                    type: 'list',
                    items: [
                        'O código vale por 10 minutos e é de uso único.',
                        'Cada conta pode gerar até 3 códigos a cada 10 minutos.',
                        'Gerar um novo código cancela o anterior. **CANCELAR** também descarta o código ativo.',
                        'Se você recarregar a página, o código não é exibido de novo: a tela pede para gerar um novo para ver o comando.'
                    ]
                }
            ]
        },
        {
            title: 'Confirme no Discord e finalize no site',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Depois que o bot recebe o comando, a página de configurações detecta a confirmação sozinha e mostra **DISCORD DETECTADO**, com o nome da conta do Discord que reivindicou o código. Confira o resumo antes de confirmar:'
                },
                {
                    type: 'list',
                    items: [
                        '**CONTA DO SITE**: o nome de usuário da sua conta atual.',
                        '**CONTA DO BOT**: **ENCONTRADA** ou **NÃO ENCONTRADA**.',
                        '**FICHAS DO SITE**, **FICHAS DO BOT** e **FICHAS AO VIVO**: quantidades que serão somadas.',
                        '**TOTAL DE FICHAS**: o total combinado comparado com o limite (30 no plano gratuito) ou **ILIMITADO**.'
                    ]
                },
                {
                    type: 'steps',
                    items: [
                        'Confira os números e toque em **CONFIRMAR VÍNCULO**.',
                        'O aviso **CONTA VINCULADA AO DISCORD.** confirma o término.',
                        'O painel **DISCORD** passa a mostrar que a conta está vinculada ao Discord e que o desvínculo ainda não está disponível.'
                    ]
                },
                {
                    type: 'callout',
                    label: 'ATENÇÃO',
                    code: 'SEM DESVÍNCULO',
                    text: 'Não existe botão para desvincular a conta no site. Se precisar trocar de conta do Discord, fale com o suporte no servidor.'
                }
            ]
        },
        {
            title: 'O que é transferido no vínculo',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Quando a conta do bot é encontrada, o site a absorve na sua conta atual e mantém a conta do site como a única conta:'
                },
                {
                    type: 'list',
                    items: [
                        'Fichas (inclusive as vinculadas ao Discord, as **AO VIVO**).',
                        'Macros do site que estejam associados à conta.',
                        'Configurações de idioma e preferências (se a conta do site ainda não tiver).',
                        'Registros de bloqueio de usuários, histórico de anúncios vistos e registros de atividade.',
                        'Dados da conta do bot, como avatar quando faltar no site, e os indicadores de premium/beta são herdados (premium/beta ficam ativos se qualquer uma das duas contas tiver).',
                        'A data de criação mais antiga e o último uso mais recente são mantidos para a conta final.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Depois da confirmação, a conta do bot é removida e o Discord fica ligado à sua conta do site. Se não existir conta do bot para esse Discord, o vínculo só associa o Discord à sua conta do site.'
                }
            ]
        },
        {
            title: 'Erros comuns',
            blocks: [
                {
                    type: 'list',
                    items: [
                        '“Renomeie uma das fichas abaixo no site ou no bot e gere um novo código antes de vincular as contas.”: existem fichas com o mesmo nome nas duas contas. Renomeie uma delas e gere outro código.',
                        '“Essa conta do bot também é uma conta do site. Peça ajuda no servidor de suporte para fazer o merge manualmente.”: o vínculo automático não apaga contas que já têm e-mail/senha; o suporte faz a união manualmente.',
                        '“A conta ficará com N fichas, acima do limite de 30...” : o vínculo pode continuar e você mantém todas as fichas, mas não poderá criar novas até ficar abaixo do limite (ou usar premium).',
                        '“Código inválido ou expirado”: o código passou de 10 minutos, já foi usado ou foi substituído por outro. Gere um novo código no site.',
                        '“Muitos códigos gerados”: aguarde alguns minutos antes de gerar outro.'
                    ]
                }
            ]
        }
    ]
};
