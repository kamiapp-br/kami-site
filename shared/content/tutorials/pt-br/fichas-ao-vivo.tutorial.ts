import type { Tutorial } from '../types';

export const tutorialFichasAoVivo: Tutorial = {
    slug: 'fichas-ao-vivo',
    title: 'Fichas ao vivo no Discord',
    summary: 'Veja as fichas vinculadas ao Discord, abra-as no editor e entenda como o bot sincroniza as mensagens.',
    tags: ['FICHA', 'DISCORD', 'AO VIVO'],
    readingMinutes: 4,
    sections: [
        {
            title: 'O que é uma ficha ao vivo',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Uma ficha **AO VIVO** é uma ficha que está vinculada a uma mensagem do Discord pelo bot do Kami. O vínculo é criado pelo próprio bot quando ele envia a ficha no Discord — o site não cria o vínculo manualmente.'
                },
                {
                    type: 'paragraph',
                    text: 'No site, você acompanha esses vínculos em `/ao-vivo`, pelo acesso rápido **AO VIVO** do painel ou pela navegação do painel. Só aparecem os vínculos da sua conta.'
                }
            ]
        },
        {
            title: 'Abra e edite uma ficha ao vivo',
            blocks: [
                {
                    type: 'steps',
                    items: [
                        'Entre em `/ao-vivo` (ou toque no acesso rápido **AO VIVO** em `/painel`). A página mostra o painel **VÍNCULOS COM O DISCORD**, código **IRT**.',
                        'Cada card traz `FICHA #id`, o nome, o selo **AO VIVO**, **CANAL**, **MENSAGEM** e **ÚLTIMO USO EM**.',
                        'Toque em **ABRIR** para ir ao editor daquela ficha. A ficha funciona como qualquer outra: edite e toque em **SALVAR**.',
                        'O bot sincroniza a mensagem do Discord automaticamente sempre que a ficha é salva.'
                    ]
                },
                {
                    type: 'paragraph',
                    text: 'Se a mensagem do Discord não puder ser encontrada, o bot faz uma reconciliação periódica (a cada 30 segundos) e atualiza as mensagens que perderam o aviso. Depois de 5 falhas consecutivas de sincronização, o vínculo morto é removido e a ficha deixa de aparecer em `/ao-vivo`. Excluir uma ficha também remove o vínculo automaticamente; duplicar uma ficha cria uma cópia privada, sem senha e sem vínculo ao Discord.'
                },
                {
                    type: 'callout',
                    label: 'DICA',
                    code: 'SALVAR',
                    text: 'A edição é feita no site. O bot só sincroniza a mensagem; ele não aceita alterar a ficha por comandos do Discord. Sempre toque em **SALVAR** no editor para que a alteração chegue ao Discord.'
                }
            ]
        },
        {
            title: 'O que o bot faz e não faz',
            blocks: [
                {
                    type: 'list',
                    items: [
                        '**Faz**: mantém as mensagens do Discord sincronizadas com a ficha salva, incluindo quando você edita pelo site.',
                        '**Não faz**: não executa macros. Ao receber uma ficha com seção Macro, o bot não renderiza os botões do macro; a execução e a edição de macros acontecem no site.',
                        '**Não faz**: não cria o vínculo de ficha ao vivo pelo site. Se você quer uma ficha no Discord, envie-a pelo bot.'
                    ]
                },
                {
                    type: 'callout',
                    label: 'IMPORTANTE',
                    code: 'SEÇÃO MACRO',
                    text: 'Fichas com seção Macro continuam válidas no site. O bot mostra que a seção de macros está disponível apenas no site, sem quebrar o restante da ficha. Se precisar coordenar o envio de fichas com macros pelo Discord, fale com o suporte.'
                }
            ]
        },
        {
            title: 'Sinais na ficha e no painel',
            blocks: [
                {
                    type: 'list',
                    items: [
                        'O selo **AO VIVO** aparece no card de `/fichas`, no editor, na lista recente de `/painel` e na página pública da ficha (quando ela também é pública).',
                        'O chip **TEMPO REAL** (em `/painel`, `/fichas` e na ficha pública) indica a conexão para atualizações automáticas: **CONECTANDO...**, **TEMPO REAL**, **RECONECTANDO...** ou **SEM TEMPO REAL** (com **RECARREGAR**).',
                        'Em `/fichas`, o filtro **AO VIVO** lista só as fichas vinculadas; em `/ao-vivo` a lista é dedicada a esses vínculos.'
                    ]
                }
            ]
        },
        {
            title: 'Erros comuns',
            blocks: [
                {
                    type: 'list',
                    items: [
                        '**NENHUMA FICHA AO VIVO**: nenhuma ficha sua foi enviada pelo bot ainda, ou os vínculos foram removidos. Use o bot no Discord para enviar uma ficha.',
                        'A ficha não aparece mais em `/ao-vivo`: o vínculo pode ter sido removido pelo bot após falhas consecutivas, ou a ficha foi excluída. Confira em `/fichas`.',
                        'Alterei no site e o Discord não mudou: confirme se a ficha foi salva (**FICHA SALVA.**) e se o bot está ativo; a reconciliação pode levar até 30 segundos.',
                        'O macro não executou pelo Discord: isso é esperado — macros só executam no site, na própria ficha ou na seção Macro.'
                    ]
                }
            ]
        }
    ]
};
