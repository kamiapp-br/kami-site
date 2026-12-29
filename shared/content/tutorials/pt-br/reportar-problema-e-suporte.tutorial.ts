import type { Tutorial } from '../types';

export const tutorialReportarProblemaESuporte: Tutorial = {
    slug: 'reportar-problema-e-suporte',
    title: 'Reportar problema e suporte',
    summary: 'Envie um reporte pela topbar, entenda o que é enviado e encontre o suporte no Discord.',
    tags: ['SUPORTE'],
    readingMinutes: 3,
    sections: [
        {
            title: 'Onde fica cada botão',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Na topbar, quando você está logado, aparecem as ações **ADICIONAR O KAMI**, **SUPORTE**, **REPORTAR PROBLEMA**, **PAINEL** e **SAIR**:'
                },
                {
                    type: 'list',
                    items: [
                        '**ADICIONAR O KAMI**: abre o convite para adicionar o bot do Kami ao seu servidor do Discord.',
                        '**SUPORTE**: abre o convite do Discord do Kami para falar com a equipe.',
                        '**REPORTAR PROBLEMA**: abre o modal de reporte de problema (só aparece para quem está logado).',
                        '**PAINEL** e **SAIR**: levam à área do jogador e ao encerramento da sessão.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Em telas estreitas (até 560px), a topbar mantém **ADICIONAR**, **PAINEL** e **SAIR**, e **SUPORTE** e **REPORTAR PROBLEMA** aparecem no rodapé da página. O link **SUPORTE** também está entre os links do rodapé no desktop.'
                }
            ]
        },
        {
            title: 'Envie um reporte de problema',
            blocks: [
                {
                    type: 'steps',
                    items: [
                        'Toque em **REPORTAR PROBLEMA** na topbar (ou no rodapé, no celular).',
                        'Descreva o que aconteceu no campo **O QUE ACONTECE?**. O texto precisa ter de 10 a 2000 caracteres; o contador mostra o total.',
                        'Toque em **ENVIAR REPORTE**. O aviso **REPORTE ENVIADO.** confirma o envio.',
                        'Se quiser desistir, use **CANCELAR** ou feche pelo ícone de xis.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'O modal avisa: **Descreva o que aconteceu. A página atual será incluída no reporte para facilitar a análise.** O endereço da página em que você está é enviado junto com o texto. O reporte é enviado para a equipe do Kami no Discord.'
                },
                {
                    type: 'callout',
                    label: 'IMPORTANTE',
                    code: 'LIMITE',
                    text: 'O reporte exige login e tem limite de 3 envios a cada 10 minutos por conta. Ao passar do limite, a tela mostra **Muitos reportes em pouco tempo. Aguarde alguns minutos.** Se o envio estiver indisponível, tente novamente mais tarde ou use o SUPORTE no Discord.'
                }
            ]
        },
        {
            title: 'O que escrever no reporte',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Um bom reporte ajuda a equipe a reproduzir o problema. Inclua, quando fizer sentido:'
                },
                {
                    type: 'list',
                    items: [
                        'A página ou rota onde o problema aconteceu (o link não precisa ser colado: a página atual vai automaticamente).',
                        'O que você fez, passo a passo, e o que esperava que acontecesse.',
                        'O botão, macro ou ficha envolvido, com o nome exato.',
                        'A mensagem de erro exibida na tela, se houver.',
                        'O navegador e o dispositivo (computador ou celular), se o problema estiver ligado à tela ou ao toque.'
                    ]
                },
                {
                    type: 'callout',
                    label: 'ATENÇÃO',
                    code: 'PRIVACIDADE',
                    text: 'O reporte aceita texto e a página atual. Não há anexo de imagem, e você não precisa enviar senhas, tokens ou dados de outras pessoas. Para assuntos de conta, login ou vínculo com Discord, use o SUPORTE no Discord.'
                }
            ]
        },
        {
            title: 'Fale com o suporte',
            blocks: [
                {
                    type: 'list',
                    items: [
                        '**SUPORTE** na topbar (ou no rodapé) abre o convite do Discord do Kami.',
                        'Na tela de recuperação de senha, ao atingir o limite de pedidos, aparece o botão **FALAR NO SUPORTE**.',
                        'O endereço `/suporte` também redireciona para o convite do Discord.',
                        'O botão **ADICIONAR O KAMI** serve para colocar o bot no seu servidor, não para atendimento.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Use o suporte para problemas de conta, senha, vínculo com Discord, pagamento/plano ou quando o reporte não for o canal adequado. Para bugs de tela, fichas, macros e tutoriais, o **REPORTAR PROBLEMA** leva contexto técnico da página para a equipe.'
                }
            ]
        },
        {
            title: 'Erros comuns',
            blocks: [
                {
                    type: 'list',
                    items: [
                        'O botão **REPORTAR PROBLEMA** não aparece: ele só existe para usuários logados. Entre na sua conta para reportar.',
                        'O botão **ENVIAR REPORTE** fica desabilitado: o texto precisa ter pelo menos 10 caracteres.',
                        '“Muitos reportes em pouco tempo”: aguarde alguns minutos; o limite é de 3 reportes a cada 10 minutos.',
                        'O reporte não anexou uma imagem: o modal envia apenas o texto e a página atual; descreva o problema e, se precisar de mais detalhes, use o **SUPORTE** no Discord.'
                    ]
                }
            ]
        }
    ]
};
