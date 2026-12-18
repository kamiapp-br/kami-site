import type { LegalDocument } from './types';

export const termsPtBr: LegalDocument = {
    title: 'Termos de Uso',
    summary: 'As regras para usar o Kami no Discord e no site.',
    updatedAt: '18/12/2026',
    language: 'PT-BR',
    languageRoute: '/terms',
    languageLabel: 'READ IN ENGLISH',
    sections: [
        {
            title: '1. Sobre estes termos',
            paragraphs: [
                'Ao usar o Kami no Discord ou neste site, você concorda com estes termos. Se não concordar com alguma regra, não use o serviço.',
                'O Kami é um projeto independente e não é afiliado ao Discord. O uso do Discord continua sujeito aos termos e às diretrizes da própria plataforma.'
            ]
        },
        {
            title: '2. Conta no site e vínculo com o Discord',
            paragraphs: [
                'O site permite criar uma conta com username, e-mail e senha, entrar, editar fichas, publicar fichas e vincular a conta à sua conta do Discord no bot. O vínculo pode unificar os dados das duas contas em uma única conta do site e remover a conta antiga do bot após a confirmação.',
                'Você é responsável por manter suas credenciais em segurança e pelas atividades realizadas na sua conta. Avise o suporte se suspeitar de acesso indevido ou se perder o acesso à conta.'
            ]
        },
        {
            title: '3. Registros de uso e logs',
            paragraphs: [
                'O Kami registra o uso do bot e do site para segurança, prevenção de abuso, moderação e diagnóstico de erros. No bot, o registro pode incluir nome, tag e ID do usuário, comando executado, argumentos, anexos, idioma, servidor ou DM de origem e horário. No site, podem ser registrados dados técnicos das requisições, como endereço IP, data e hora, método, rota e caminho solicitado, status, duração, identificador da requisição, instância, versão, usuário autenticado quando houver, eventos de tempo real e erros.',
                'Quando a captura de diagnóstico está habilitada, corpo de requisição e resposta e dados de eventos do WebSocket podem ser registrados temporariamente. Rotas que tratam segredos ficam fora dessa captura e campos sensíveis são mascarados. Os registros técnicos enviados ao logger remoto são mantidos por até 90 dias, salvo necessidade de segurança ou obrigação legal.',
                'O site pode aplicar limites automáticos de requisições e bloquear temporária ou persistentemente endereços IP com comportamento abusivo. Esses registros usam um identificador derivado do IP e são limpos periodicamente.'
            ]
        },
        {
            title: '4. Mensagens na DM',
            paragraphs: [
                'Você pode receber mensagens na DM enviadas pela equipe do Kami e por alguns comandos.',
                'Se forem detectados erros repetidos causados por um usuário, a equipe pode enviar uma mensagem para ajudar com o comando ou entender o que aconteceu. Comandos com função secreta, como dados e insanidade, podem ser enviados na DM quando essa opção estiver ativada.'
            ]
        },
        {
            title: '5. Conteúdo das fichas e fichas públicas',
            paragraphs: [
                'As informações que você adiciona nas fichas são de sua responsabilidade. As fichas devem conter apenas dados fictícios de personagens de RPG, nunca informações pessoais de pessoas reais.',
                'Ao publicar uma ficha, qualquer pessoa com o link pode visualizá-la. A senha opcional reduz o acesso, mas não garante privacidade absoluta. Fichas públicas ficam fora de buscadores e do sitemap, mas podem ser compartilhadas por link. Ao publicar ou manter conteúdo no Kami, você autoriza a hospedagem e a exibição desse conteúdo conforme necessário para operar o serviço.',
                'O uso das fichas para armazenar informações pessoais com a intenção de prejudicar alguém ou o serviço pode resultar em banimento permanente, sem direito a apelação.'
            ]
        },
        {
            title: '6. Conduta, limites e moderação',
            paragraphs: [
                'Use o Kami de acordo com os Termos de Serviço e as Diretrizes da Comunidade do Discord. Não use o serviço para atividades que violem essas regras, tentar burlar limites, interferir no funcionamento do serviço ou acessar dados de terceiros.',
                'A gravidade da violação define a duração da punição, que pode ir de algumas horas a um banimento permanente. O sistema pode limitar ou bloquear automaticamente acessos e requisições consideradas abusivas; se você acreditar que um bloqueio foi indevido, fale com o suporte.'
            ]
        },
        {
            title: '7. Exclusão de dados',
            paragraphs: [
                'Você pode baixar uma cópia dos seus dados e excluir sua conta diretamente em /configuracoes, mediante confirmação de senha. Também é possível solicitar a exclusão pelo servidor de suporte do Kami.',
                'A solicitação é analisada e executada conforme a legislação aplicável. Registros de segurança e logs técnicos podem ser mantidos pelo período necessário para cumprir obrigações legais ou proteger o serviço, como os logs técnicos mantidos por até 90 dias. Mensagens enviadas ao Discord também permanecem sujeitas às regras e à retenção da própria plataforma.'
            ]
        },
        {
            title: '8. Disponibilidade e mudanças',
            paragraphs: [
                'O Kami pode passar por manutenção, mudanças e interrupções. Não há garantia de disponibilidade ininterrupta.',
                'Estes termos podem ser atualizados para refletir mudanças no serviço ou na legislação. Mudanças relevantes serão comunicadas no servidor de suporte e na página de atualizações do Discord.'
            ]
        },
        {
            title: '9. Contato',
            paragraphs: [
                'Dúvidas sobre estes termos podem ser enviadas pelo servidor de suporte do Kami. O link fica disponível no rodapé do site e no comando de suporte do bot.'
            ]
        }
    ]
};

export const privacyPtBr: LegalDocument = {
    title: 'Política de Privacidade',
    summary: 'Quais dados o Kami trata, por quê e como pedir a exclusão.',
    updatedAt: '18/12/2026',
    language: 'PT-BR',
    languageRoute: '/privacy',
    languageLabel: 'READ IN ENGLISH',
    sections: [
        {
            title: '1. Quais dados são tratados',
            paragraphs: [
                'Dados de identificação do Discord: nome, tag ou username, ID do usuário, avatar e demais dados públicos do perfil usados pelo bot e pelo vínculo de conta.',
                'Dados de uso do bot: comandos executados, argumentos, anexos, idioma, servidor ou DM de origem, horário, erros e eventos de sincronização com o Discord.',
                'Dados das fichas: seções, atributos, imagens, listas, barras, status, tabelas, layout, visibilidade, hash da senha opcional, datas de criação, atualização e uso e vínculos com mensagens do Discord.',
                'Dados de conta do site: username, e-mail, senha armazenada como hash, data de aceite dos termos, datas de criação e verificação da conta, vínculo ao Discord e registro de mesclagem de contas.',
                'Dados de autenticação e segurança: hash do token de sessão, cookie de sessão, cookie de acesso a ficha protegida por senha, hash de tokens de redefinição de senha, contadores de limite de uso, bloqueios de abuso associados a um hash derivado do endereço IP e registros de reportes de problema.',
                'Logs técnicos do site: endereço IP, data e hora, método, rota e caminho solicitado, status, duração, identificador da requisição, instância, versão, usuário autenticado quando houver, eventos de tempo real e erros. Quando a captura de diagnóstico está habilitada, corpo de requisição e resposta e dados de eventos do WebSocket podem ser registrados temporariamente, com rotas sensíveis excluídas e campos sensíveis mascarados.',
                'Comunicações: e-mails transacionais de recuperação de senha processados pela Resend e reportes de problema enviados por webhook para um canal privado no Discord com usuário, página e texto informado.'
            ]
        },
        {
            title: '2. Para que os dados são usados',
            paragraphs: [
                'Operar o bot e o site, incluindo fichas, rolagem de dados, tempo real, sincronização da ficha ao vivo no Discord, cadastro, login, recuperação de senha, vínculo e mesclagem de contas e publicação de fichas.',
                'Manter a segurança do serviço, aplicar limites de uso, identificar abusos, investigar erros e responder solicitações de suporte e de exclusão de dados.',
                'Produzir estatísticas agregadas, sem dados pessoais, para a página pública do Kami.'
            ]
        },
        {
            title: '3. Onde os dados ficam armazenados',
            paragraphs: [
                'O bot e o site compartilham o mesmo banco PostgreSQL, incluindo contas, fichas, sessões, tokens, limites de uso, registros de sincronização e bloqueios de abuso. Os dados necessários à operação são compartilhados entre as duas aplicações.',
                'O site pode enviar logs técnicos em formato JSON para um serviço próprio de logger remoto, mantido por até 90 dias quando configurado, além do stdout da infraestrutura de hospedagem.',
                'As mensagens enviadas ao Discord também ficam armazenadas no Discord, conforme as regras da plataforma. E-mails transacionais passam pela Resend para entrega ao destinatário. A infraestrutura de hospedagem e a rede da Cloudflare processam os dados técnicos necessários para manter o site no ar.'
            ]
        },
        {
            title: '4. Cookies e armazenamento local',
            paragraphs: [
                'O site não usa cookies de publicidade, analytics ou rastreamento de terceiros.',
                'O login usa o cookie de sessão kami_sessao, HttpOnly, SameSite=Lax e Secure em produção, para manter você autenticado por até 30 dias. Esse cookie não é acessível por JavaScript e não é usado para publicidade ou rastreamento.',
                'Fichas públicas protegidas por senha usam um cookie técnico de acesso por ficha (kami_ficha_<id>), assinado, HttpOnly, SameSite=Lax e com validade de até 1 hora. Ele não armazena a senha em texto puro e é invalidado quando a senha é alterada.',
                'Preferências locais de interface podem ser guardadas no armazenamento do navegador para lembrar opções de leitura e edição; elas não são usadas para rastreamento.'
            ]
        },
        {
            title: '5. Compartilhamento',
            paragraphs: [
                'Os dados não são vendidos. O compartilhamento acontece apenas com o Discord, com provedores de infraestrutura necessários para operar o serviço (como hospedagem, Cloudflare, Resend para e-mails transacionais e o serviço próprio de logger) e com autoridades quando houver obrigação legal.',
                'Fichas públicas são acessíveis a qualquer pessoa com o link. Estatísticas públicas são agregadas e não identificam usuários.'
            ]
        },
        {
            title: '6. Retenção e exclusão',
            paragraphs: [
                'Você pode baixar uma cópia dos seus dados e excluir sua conta diretamente em /configuracoes, mediante confirmação de senha. A exclusão remove conta, fichas, macros, configurações, vínculos, sessões, códigos e registros pertinentes no banco compartilhado do Kami.',
                'Os dados são mantidos pelo tempo necessário para operar o Kami, cumprir obrigações legais e proteger o serviço. Sessões duram até 30 dias; o cookie de acesso à ficha dura até 1 hora; tokens de redefinição de senha duram até 24 horas; logs técnicos remotos são retidos por até 90 dias; registros de bloqueio de abuso inativos são removidos após 90 dias; e contadores de limite de uso são limpos periodicamente.',
                'A exclusão pelo site não remove os logs técnicos mantidos no logger remoto por até 90 dias, nem mensagens já enviadas ao Discord ou cópias de backup, que seguem as políticas e prazos desses serviços. Registros de segurança e logs técnicos também podem ser mantidos pelo período necessário para cumprir obrigações legais ou proteger o serviço.'
            ]
        },
        {
            title: '7. Seus direitos',
            paragraphs: [
                'Você pode solicitar confirmação da existência de tratamento, acesso aos dados tratados, correção de dados incorretos, anonimização, bloqueio ou eliminação de dados desnecessários ou excessivos, portabilidade quando aplicável, informação sobre compartilhamentos e revogação de consentimento, na forma da legislação aplicável.',
                'O relatório de dados disponível em /configuracoes pode ser baixado imediatamente e não inclui senhas, hashes de senhas de fichas, hashes de sessão, tokens internos nem os logs técnicos mantidos no logger remoto por até 90 dias.',
                'Solicitações de confirmação ou acesso serão respondidas imediatamente quando possível ou em até 15 dias contados do requerimento; os demais direitos serão atendidos nos prazos previstos na legislação e na regulamentação aplicável. Para os demais direitos, entre em contato pelo servidor de suporte do Kami.'
            ]
        },
        {
            title: '8. Segurança',
            paragraphs: [
                'O acesso ao banco é restrito, as conexões usam TLS quando disponível, senhas novas e alteradas são armazenadas como hash e credenciais antigas do bot seguem no formato herdado até a atualização. Tokens de sessão e de redefinição de senha são armazenados como hash, e os logs mascaram campos sensíveis.',
                'Nenhum sistema é totalmente imune a falhas. Se você identificar um problema de segurança, avise a equipe pelo suporte.'
            ]
        },
        {
            title: '9. Menores de idade',
            paragraphs: [
                'O Kami é usado dentro do Discord e segue a idade mínima exigida pela plataforma. O serviço não é direcionado a crianças.',
                'Se você acredita que dados de uma criança foram armazenados indevidamente, entre em contato pelo suporte para que a situação seja analisada.'
            ]
        },
        {
            title: '10. Mudanças nesta política',
            paragraphs: [
                'Esta política pode ser atualizada para refletir mudanças no serviço ou na legislação. A data de atualização aparece no topo desta página.',
                'Mudanças relevantes serão comunicadas no servidor de suporte.'
            ]
        },
        {
            title: '11. Contato',
            paragraphs: [
                'Dúvidas sobre privacidade podem ser enviadas pelo servidor de suporte do Kami. O link fica disponível no rodapé do site.'
            ]
        }
    ]
};
