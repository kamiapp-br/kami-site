# Roadmap e pendências - kami-site

> Documento vivo para estado das entregas, próximos passos e riscos abertos. Arquitetura e
> padrões ficam em [padroes-de-projeto.md](padroes-de-projeto.md); operação e deploy em
> [deploy.md](deploy.md); visão do produto no [README](../README.md).
>
> Este documento substitui o antigo `PLANEJAMENTO.md` (construção do zero, D0–D5, encerrado em
> 06/11/2026). O histórico completo de construção e das decisões antigas continua disponível no
> histórico do Git; aqui ficam apenas o estado atual e o que continua vivo.

## Estado das entregas

Último release no repositório: **v6.4.0 - Recuperação de senha**; a versão em desenvolvimento
é a **6.5.0** (working tree do sistema de macros e dos tutoriais).

| Entrega | Tema                                  | Versão                 | Estado                                                                             |
| ------- | ------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------- |
| D0      | Fundação técnica e deploy             | `0.1.0`                | Concluída (histórico)                                                              |
| D1      | Landing, estatísticas e jurídico      | `6.0.0`                | Concluída                                                                          |
| D2      | Login e sessão                        | `6.2.0`                | Concluída                                                                          |
| D2.1    | Cadastro simples                      | `6.2.0`                | Concluída                                                                          |
| D2.2    | Painel e conta                        | `6.2.0`                | Concluída                                                                          |
| D2.3    | Painel e acessos rápidos              | `6.2.0`                | Concluída                                                                          |
| D2.4    | Recuperação de senha por e-mail       | `6.4.0`                | Concluída                                                                          |
| D3      | Editor de fichas                      | `6.2.0`                | Concluída                                                                          |
| D3.1    | Editor multimodo e estrutura da ficha | `6.2.0`                | Concluída                                                                          |
| D3.2    | Status, galeria e tabela              | `6.2.0`                | Concluída                                                                          |
| D3.3    | Mobile do editor, ícones e navegação  | `6.2.0`                | Concluída                                                                          |
| D3.4    | Notificações toast globais            | `6.2.0`                | Concluída                                                                          |
| D4      | Fichas públicas                       | `6.2.0`                | Concluída                                                                          |
| D4.1    | Modo leitura do dono                  | `6.2.0`                | Concluída                                                                          |
| D4.2    | Limite de fichas e premium            | `6.2.0`                | Concluída                                                                          |
| D5      | Tempo real, sincronização e hardening | `6.2.0+`               | Implementada; restam itens de hardening abaixo                                     |
| D6      | Tutoriais                             | `6.5.0` (working tree) | Implementada no working tree (hardcoded, busca local e artigo com índice lateral)  |
| Macros  | Sistema de macros do site             | `6.5.0` (working tree) | Revisada (review final, segurança, mobile e E2E verdes); aguarda commit e promoção |

Depois da D5 entraram: logger com `raw_path` (6.2.4), deploy automático, mudança de username
(6.3.0), recuperação de senha (6.4.0) e o abuse guard anti-scanner com bloqueio persistente de
IP reincidente (working tree, sem migration). No working tree da versão em desenvolvimento
(base 6.5.0) entrou o sistema de macros do site: documentos Macro em `/macros` e
`/macro/:userId/:macroName`, seção `type: 6`/atributo `type: 7` nas fichas, editor
Fórmula/Blocos/Código JSON em abas (variante A), dry-run em Web Worker com timeout e
cancelamento, tempo real de execução para visitante de ficha pública, clone de ficha pública
com clonagem transacional dos macros e cota, compartilhamento por link com senha opcional,
exclusão com referências, limites (`MACRO_LIMIT_FREE = 100`, documento ≤ 512 KB), drop da
tabela legada `macros` e ajustes de privacidade, merge e painel para `site_macros`. A página
do dono em `/macro/:userId/:macroName` roda no mesmo shell do painel da ficha (topbar autenticada
com `PAINEL` e `SAIR`, abas com `MACROS` ativo); o visitante mantém o layout público. A topbar
autenticada é a mesma no layout público e no painel: `ADICIONAR O KAMI`, `SUPORTE`,
`REPORTAR PROBLEMA`, `PAINEL` e `SAIR`, com rótulos curtos em ≤720px e compactação em
`marca + ADICIONAR + PAINEL + SAIR` em ≤560px, quando `SUPORTE`/`REPORTAR PROBLEMA` vão ao rodapé.

Também no working tree da 6.5.0 entraram os tutoriais (D6): `/tutoriais` e `/tutoriais/:slug`
com conteúdo hardcoded tipado em `shared/content/tutorials/` (15 artigos), busca local por
título, tags e conteúdo completo com destaque do termo, índice lateral de 220px no artigo,
exemplo executável com TESTAR real no artigo de condição, inclusão das rotas no sitemap
(os antigos redirects de `/tutoriais` foram removidos) e o link `TUTORIAIS` na topbar
pública em duas faixas deliberadas (marca + ações na linha superior, navegação completa na
faixa inferior com `INÍCIO` à esquerda de `RECURSOS`, `INÍCIO` voltando ao topo da home, e
estado ativo também nos artigos), além do rodapé e de um link contextual em `/macros`.
No review mobile, a topbar compacta (≤560px) manteve os links numa faixa rolável com
`TUTORIAIS` fixo e ações de 44px (com `SUPORTE`/`REPORTAR PROBLEMA` no rodapé), o editor de
botão passou a página full-screen ≤720px e os alvos de retorno/confirmação subiram para 44px;
os demais modais de macro foram mantidos como diálogo/sheet por caberem sem rolagem. O rodapé
da execução de macro no mobile ficou com altura fixa de 92px (duas linhas de 44px, com as três
ações de ficha em duas linhas) e sem refazer o fade dos botões ao executar novamente, evitando
o flicker de redimensionamento do modal. O input do formulário de renomear macro também passou
a acompanhar a altura dos botões irmãos (36px no desktop e 40px no mobile). Na revisão mobile
seguinte, a direção aprovada pelo dono foi a B nas duas telas: `/macro` com compartilhamento em
sheet inferior aberto pelo chip de estado, `+ ADICIONAR` no topo da seção `BOTÕES`, cartões com
`EXECUTAR`/`EDITAR` e menu de três pontos para `AÇÕES DO BOTÃO`/`AÇÕES DO MACRO`; editor visual
mobile com barra local de `TESTAR`, pilha de blocos recolhidos com resumo e largura fixa de 100%
(recolhidos ou expandidos), foco exclusivo de um bloco/ramo por vez, `ADICIONAR BLOCO` e
`AÇÕES DO BLOCO` em sheet (`KamiActionSheet`). Desktop
mantém o painel de compartilhamento, todas as ações inline e os blocos expandidos; testes E2E
mobiliários cobrem sheets, foco único, ramos exclusivos e ações. O editor de botão passou a
ocupar 100% da viewport em qualquer largura e o seletor de operador do comparador compacto
ganhou aparência própria (chevron desenhado e 72px no mobile) para o operador não sumir.

Os previews de link (Discord) de tutoriais e macros públicos também foram alinhados ao formato da
ficha pública: Open Graph + Twitter card com `og:title`, `og:description`, `og:image`, `og:url`
canônico, `og:image:type/width/height/alt` e `twitter:card=summary_large_image`. Tutoriais usam
cards próprios por artigo (`public/og/tutoriais/<slug>.png`), o índice usa `public/og/tutoriais.png`
e o macro público usa `public/og/macro.png`, todos 1200×630 gerados por `python scripts/gerar-og.py`.
Macro com senha, privado ou inexistente não emite Open Graph, canonical nem dados do criador.

A landing foi atualizada com o sistema de macros: **Macros saiu do roadmap** (que ficou só com
Campanhas), a meta/hero e o FAQ mencionam macros, e entrou a seção `/#macros` com três destaques
(fórmula/blocos/JSON, uso dentro da ficha e compartilhamento), exemplo visual de macro e CTAs
para criar o macro (`/entrar?redirecionar=%2Fmacros`) e abrir o tutorial (`/tutoriais/seu-primeiro-macro`).
A navegação pública ganhou o link `MACROS` entre `RECURSOS` e `FICHA` (sete links ao todo).
Na seção de recursos, entrou o card `MACROS` e o card `FICHAS` ganhou a badge `MACRO` entre
os tipos de seção; o grid ficou em 2×2 no desktop, com `FICHAS`/`MACROS` na primeira linha e
`DADOS NO DISCORD`/`FICHA AO VIVO` na segunda (uma coluna abaixo de 900px). A ficha de amostra
(`Lyra Voss`) ganhou a seção Macro `Magias` (`Bola de fogo`, `Acerto` e `Metade do dano`), com
execução local em modal (`standalone`) no navegador e `MACRO` no rodapé da amostra.

O tempo real ganhou a sala `macro-{id}` para o dono autenticado: a página da ficha entra nas
salas dos macros referenciados no rascunho e a página do macro entra na sala do próprio macro; o
serviço emite `macro.updated`/`macro.deleted` mínimos (sem conteúdo/senha) após `PATCH` de
documento/nome, `PATCH` de publicação e `DELETE`, com posse validada por consulta leve, rate
limit por usuário e cancelamento seguro de assinatura pendente. Cada página refaz o GET
canônico, mantendo rascunhos de ficha/compartilhamento/nome e o editor de botão protegidos
(adiando refresh durante edição/salvamento e enfileirando eventos durante um refetch). Visitantes
públicos não entram na sala do dono.

No editor de fichas, a seção Macro ganhou **ADICIONAR BOTÃO**, **EDITAR** por botão e os ícones
de mover para cima/baixo, duplicar e excluir com confirmação (além de `ABRIR MACRO`, antes
`ABRIR DOCUMENTO`), com aviso do fluxo. O editor de botão aberto pela ficha
recebe o contexto do rascunho atual (`hasSheet`, seções/atributos para a aba VISUAL e `TESTAR`),
busca o macro por GET para pegar a versão, salva por PATCH direto no macro e, em conflito
`macro_conflict`, refaz o GET e mantém o modal/rascunho para nova tentativa. Na página avulsa do
macro o editor continua sem ficha. O bloco `SE/SENÃO` agora nasce com comparação padrão
(`resultado >= 0`, com `resultado` valendo 0 quando não definida) em vez de booleano fixo, e
`REPETIR ENQUANTO` nasce com condição falsa; tutoriais, README e testes foram atualizados. No
mobile, a seção Macro separa os botões de texto na primeira linha e os ícones de ação na segunda,
e os modais de importar/código/execução/clonagem interceptam o botão voltar do Android sem sair
do editor.

A revisão no emulador Android 15 (Pixel 7, Chrome 124) validou o layout em viewport real de
412×783 px, sem overflow horizontal, com alvos de 44 px, teclado virtual e paisagem. O
`<meta name="viewport">` passou a usar `interactive-widget=resizes-content` para o editor
encolher junto com o teclado e manter o rodapé visível; em altura ≤560 px o editor usa o layout
móvel rolável (corrigindo o corte do rodapé em paisagem) e editar um botão existente não foca
mais o campo de nome automaticamente (sem abrir o teclado ao entrar no editor).

## Próximos passos

1. **Hardening final da D5/D4:** revisão final e commit do que estiver pendente no working tree;
   validar entrega do tempo real (duas abas, ficha pública, despublicação, sessão expirada,
   painel e CSP) e confirmar que o failover não perde sessão nem escrita.
2. **Failover e restore:** ensaio manual entre as duas VPS e restore de backup; hoje não há
   teste de carga em produção (dev e produção têm arquiteturas diferentes).
3. **Operação do abuse guard:** confirmar que a origem continua fechada atrás do Cloudflare
   Tunnel (`CF-Connecting-IP` confiável) e revisar o `deploy/nginx/kami-site.conf`, que ainda
   mantém `listen 443` no repositório sem sobrescrever esse cabeçalho.
4. **Revisão jurídica:** texto de conta/cookies e dados do responsável antes de considerar os
   documentos legais publicados.
5. **D6 - Tutoriais:** revisar os textos dos 15 artigos publicados no working tree e commitar
   junto do sistema de macros; novos tutoriais entram como
   `shared/content/tutorials/pt-br/<slug>.tutorial.ts` importados em `pt-br/index.ts`, com slug
   estável e já aparecem no índice, na busca e no sitemap. O catálogo tem 15 artigos (conta e
   acesso, fichas e editor, macros e guia de CÓDIGO JSON, vínculo com Discord, fichas ao vivo,
   configurações/LGPD e suporte).
6. **Macros:** commitar o sistema de macros do working tree (base 6.5.0, revisão e E2E já
   concluídas); acompanhar a nota do bot (`Kami-Bot-HTTP`) e coordenar antes de enviar fichas com
   seção Macro via IRT.
7. **Site antigo e DNS:** mapear redirects que ainda faltem, desligar o site antigo após
   validação e confirmar ownership de DNS/Cloudflare e health check do failover.

## Riscos e pendências

| Risco/pendência                                 | Impacto                                    | Encaminhamento                                                                                     |
| ----------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| D5/D4 sem revisão final e commit                | Pode haver regressão não promovida         | Fechar revisão e commit antes do próximo release                                                   |
| Failover/restore não ensaiado em produção       | Risco na troca de VPS                      | Ensaio manual documentado em `docs/deploy.md`                                                      |
| Origem potencialmente alcançável fora do Tunnel | Cabeçalhos de IP forjáveis                 | Garantir firewall/túnel e Nginx sem `listen 443` público; `CF-Connecting-IP` só de proxy confiável |
| `session.ts` roda antes de `threat-guard.ts`    | IP bloqueado em rota privada recebe `302`  | Aceito na v1; considerar mover a checagem de blocklist antes do redirect de sessão                 |
| Hash de IP em `rate_limits` é SHA-256 sem HMAC  | Pseudonimização reversível por dicionário  | Aceito na v1; usar HMAC com segredo estável se virar requisito de privacidade                      |
| Socket.IO fora do abuse guard HTTP              | Handshake/eventos não sofrem o blocklist   | Avaliar rate limit de `public-sheet.subscribe` e blocklist no handshake em etapa própria           |
| Contas antigas do bot sem e-mail/senha          | Login não cobre todos os usuários          | Fluxo de primeiro acesso por código do Discord (revisar abrangência atual)                         |
| Cadastro sem verificação de e-mail              | E-mail não comprovado; reserva de endereço | Verificação em etapa futura; rate limit, suporte e revisão jurídica                                |
| Revisão jurídica e dados do responsável         | Bloqueia publicação dos documentos legais  | Revisão humana antes de considerar publicados                                                      |
| Nomes duplicados históricos em `sheets`         | Sem `UNIQUE` em `(user_id, sheet_name)`    | Site valida antes de criar/renomear; avaliar deduplicação e índice único                           |
| Bot sem render da seção Macro (`type: 6`)       | Fichas com Macro via IRT podem quebrar     | Coordenação com `Kami-Bot-HTTP`: aviso informativo por seção, sem falhar o restante da ficha       |
| Ownership de DNS/Cloudflare e health check      | Bloqueia failover automático               | Confirmar conta, zonas, registros e `/api/ready`                                                   |
| Site antigo ainda no ar                         | URLs e SEO                                 | Mapear redirects e desligar após validação                                                         |
| Segredo legado do antigo `site.env`             | Segurança                                  | Garantir que foi rotacionado e que nunca volte ao repositório                                      |
| Avisos do `npm audit` em Nuxt/Nitro             | Build, não runtime                         | Reavaliar com `npm audit`; não rebaixar o framework                                                |

## Nota para o bot (Kami-Bot-HTTP)

- O bot não executa macros. Ao renderizar uma ficha com seção tipo `6` (Macro), exibir o aviso
  informativo “Seção de macros disponível apenas no site” por seção, sem renderizar botões e sem
  quebrar o restante da ficha.
- Remover o model/uso `macros` do espelho do bot quando for atualizado; o site usa `site_macros`
  (exclusiva do site), e a tabela legada `macros` foi dropada pela migration `site_macros`.
- Coordenar a atualização do bot antes de enviar/atualizar fichas com seção Macro via IRT no
  Discord; até lá, validar o comportamento do renderer atual com tipo `6` desconhecido.

## Decisões consolidadas (continuam válidas)

- Nuxt 4 SSR, Vue 3 em Options API e TypeScript estrito; dados reais ou estado de
  indisponibilidade, nunca números fabricados.
- PostgreSQL compartilhado com o bot via `pg` + `sql-template-strings`; Prisma CLI 7 só para
  schema e migrations; runtime com role só de DML, sem DDL (`kami_prod` em produção; `kami_app` em dev).
- `rate_limits` e `action_tokens` são tabelas genéricas, sem prefixo `site_`.
- Sessão opaca em cookie `HttpOnly`/`SameSite=Lax`, CSRF por origem e bcrypt para senhas novas
  (hash legado em texto puro só para leitura).
- URL única de ficha `/:userId/ficha/:sheetName`; ficha pública sempre `noindex` e fora do
  sitemap; ficha privada/inexistente responde `404`, senha responde `401` com cookie HMAC.
- Tempo real com Socket.IO + adapter Postgres, sem Redis; eventos mínimos e reconciliação do
  IRT a cada 30 s no bot ativo. A execução de macros em ficha pública usa os eventos
  `macro.execution.started/step/finished`, publicados apenas pelo dono da ficha e validados no
  servidor.
- O sistema de macros do site é exclusivo do site: documentos em `site_macros`, seção
  `type: 6`/atributo `type: 7` nas fichas, execução sempre no navegador (Web Worker) e tabela
  legada `macros` removida.
- Tutoriais (D6) são conteúdo hardcoded em `shared/content/tutorials/` (um `.tutorial.ts` por artigo
  em `pt-br/`), sem tabela no banco;
  `/tutoriais` faz busca local (título, tags e conteúdo) e `/tutoriais/:slug` usa artigo
  editorial com índice lateral e exemplo executável real. Todas as páginas de tutorial são
  indexáveis (`robots: index, follow` + `X-Robots-Tag: index, follow`) e entram no sitemap
  automaticamente pelo catálogo. A terminologia do site usa “macro” no masculino.
- Deploy em duas VPS com PM2 fork, Nginx e Cloudflare; migrations aplicadas uma vez por release
  com role de migration.
- Abuse guard anti-scanner: 3 níveis configuráveis em `server/utils/abuse-limits.ts` (scanner
  10/10 min, 404 comum 30/5 min com ≥20 caminhos distintos, genérico 180/min), classificação
  ciente de método HTTP (GET/HEAD em endpoints POST-only como 404 comum), isenção fail-closed
  para crawler verificado por feed oficial/FCrDNS (mantendo o genérico), bloqueio temporário de
  10 min, strikes persistentes 3/7 dias → 24 h/7 d/30 d, logs de bloqueio com IP + hash e
  sincronização entre instâncias por `serverSideEmit` + refresh de 5 min. As falhas de conexão
  do `casper` no refresh são esperadas pelo reset diário do homelab (04:30 GMT-3).
