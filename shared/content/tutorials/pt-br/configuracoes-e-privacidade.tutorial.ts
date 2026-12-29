import type { Tutorial } from '../types';

export const tutorialConfiguracoesEPrivacidade: Tutorial = {
    slug: 'configuracoes-e-privacidade',
    title: 'Configurações, dados e exclusão',
    summary: 'Atualize perfil e senha, baixe uma cópia dos seus dados e exclua sua conta com segurança.',
    tags: ['CONTA', 'PRIVACIDADE'],
    readingMinutes: 4,
    sections: [
        {
            title: 'Abra as configurações',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'Entre em `/configuracoes` pelo botão **CONFIGURAÇÕES** do painel **CONTA** em `/painel` ou pela navegação do painel. A página reúne os painéis **PERFIL**, **SENHA**, **DISCORD**, **MEUS DADOS** e **EXCLUSÃO DE CONTA**.'
                },
                {
                    type: 'paragraph',
                    text: 'O e-mail cadastrado é somente leitura nesta página; o restante do perfil e as preferências ficam neste painel.'
                }
            ]
        },
        {
            title: 'Atualize perfil e senha',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'No painel **PERFIL** você vê **E-MAIL**, **MEMBRO DESDE**, **DISCORD** (vinculado ou não) e **PLANO** (`GRATUITO · 30 FICHAS` ou `PREMIUM · SEM LIMITE`). O campo **NOME DE USUÁRIO** aceita de 3 a 32 caracteres, com letras, números e `_`; toque em **SALVAR PERFIL** para gravar.'
                },
                {
                    type: 'steps',
                    items: [
                        'No painel **SENHA**, informe a **SENHA ATUAL**, a **NOVA SENHA** (mínimo de 8 caracteres) e **CONFIRME A NOVA SENHA**.',
                        'Toque em **ALTERAR SENHA**. O aviso **Senha alterada.** confirma.',
                        'As outras sessões e abas conectadas são encerradas; a sessão atual permanece ativa.'
                    ]
                },
                {
                    type: 'callout',
                    label: 'IMPORTANTE',
                    code: 'SESSÕES',
                    text: 'Se você não reconhece uma sessão ativa, troque a senha: as outras sessões e abas conectadas serão encerradas.'
                }
            ]
        },
        {
            title: 'Vincule o Discord',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'O painel **DISCORD** mostra se a conta está vinculada e oferece **GERAR CÓDIGO DE VÍNCULO** quando ainda não está. O passo a passo completo está no tutorial **Vincule sua conta ao Discord**.'
                }
            ]
        },
        {
            title: 'Baixe seus dados',
            blocks: [
                {
                    type: 'paragraph',
                    text: 'No painel **MEUS DADOS** (código **PRIVACIDADE**), toque em **BAIXAR MEUS DADOS** depois de informar a **SENHA ATUAL**. O site gera um arquivo `kami-dados-<usuario>-<data>.json` com os dados da sua conta: perfil, fichas, macros, vínculos, metadados de sessões, configurações e registros de atividade.'
                },
                {
                    type: 'list',
                    items: [
                        'Não entram no relatório: senhas, hashes de sessão e tokens, e senhas de fichas.',
                        'Para proteção, há limite de pedidos de exportação (muitas tentativas seguidas mostram uma mensagem para aguardar).',
                        'Logs técnicos de acesso no serviço de logs remoto podem permanecer por até 90 dias.'
                    ]
                }
            ]
        },
        {
            title: 'Exclua sua conta',
            blocks: [
                {
                    type: 'callout',
                    label: 'ATENÇÃO',
                    code: 'IRREVERSÍVEL',
                    text: 'A exclusão da conta é permanente e não pode ser desfeita. Todas as fichas, macros e vínculos da conta são removidos.'
                },
                {
                    type: 'steps',
                    items: [
                        'No painel **EXCLUSÃO DE CONTA**, informe a **SENHA ATUAL**.',
                        'Digite `EXCLUIR` no campo **DIGITE EXCLUIR PARA CONFIRMAR**.',
                        'Toque em **EXCLUIR MINHA CONTA**. A conta é apagada imediatamente e não há como desfazer.',
                        'A tela **CONTA EXCLUÍDA** aparece com o botão **IR PARA O INÍCIO**.'
                    ]
                },
                {
                    type: 'list',
                    items: [
                        'São apagados: conta, fichas, macros, configurações, vínculos, sessões, códigos e registros no banco do Kami.',
                        'Logs técnicos de acesso podem permanecer no serviço de logs remoto por até 90 dias.',
                        'Mensagens já enviadas no Discord e backups seguem as políticas próprias desses serviços. Consulte a **POLÍTICA DE PRIVACIDADE** para mais detalhes.'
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
                        '“Use apenas letras, números e underline no nome de usuário”: ajuste o nome para letras sem acento, números e `_`, com 3 a 32 caracteres.',
                        '“Informe a senha atual” ou senha incorreta: a senha atual é obrigatória para trocar a senha, exportar dados e excluir a conta.',
                        'A exclusão não confirma: o campo de confirmação precisa conter exatamente `EXCLUIR` em maiúsculas (a mensagem é **Digite EXCLUIR para confirmar.**).',
                        '“Muitas tentativas”: aguarde alguns minutos antes de repetir a exportação ou exclusão.'
                    ]
                }
            ]
        }
    ]
};
