# Kami - site

Site público do Kami: landing, estatísticas, ficha de amostra, documentos legais,
cadastro, painel do jogador, editor de fichas, sistema de macros e tutoriais. O projeto está com
**D2, D2.1, D2.2, D2.3, D2.4, D3 (com D3.1–D3.4), D4 (com D4.1–D4.2) e D6** concluídas, a D5
(tempo real e sincronização) implementada e o sistema de macros do site no working tree.

**Versão de desenvolvimento:** `6.5.0` (último release no repositório: `6.4.0`).

- Nuxt 4 com SSR e Vue 3 em Options API;
- TypeScript estrito e Prettier;
- PostgreSQL compartilhado com o bot, via `pg` + `sql-template-strings`;
- Zod para validar o ambiente e as entradas;
- CSS puro com o chassi do `kami-design-system`;
- Vitest para unidade e Playwright para fumaça;
- deploy em duas VPS com PM2, Nginx e Cloudflare.

O guia de normas de arquitetura e código está em [docs/padroes-de-projeto.md](docs/padroes-de-projeto.md).
O estado das entregas (D0–D5), próximos passos e pendências fica em [docs/roadmap.md](docs/roadmap.md).

## O que existe hoje

- Landing em `/` com narrativa de produto, estatísticas reais, seção de macros (`/#macros`), ficha de amostra e roadmap.
- Estatísticas com cache de 60s, fallback e estado de indisponibilidade.
- Ficha de amostra em HTML com cabeçalho, descrição, texto, número, imagem, lista, barra, status, tabela e seção Macro demonstrativa executável (`Magias`).
- Roadmap de recursos na landing com as próximas atualizações (Campanhas), sem números; macros já saiu do roadmap e ganhou seção própria com exemplo visual, CTAs e link na navegação.
- Jurídico em `/termos`, `/privacidade`, `/terms` e `/privacy`.
- Tutoriais em `/tutoriais` e `/tutoriais/:slug`: estão na topbar pública em duas faixas (linha superior com marca + ações, faixa inferior com a navegação completa - `INÍCIO`, `RECURSOS`, `MACROS`, `FICHA`, `COMO FUNCIONA`, `PERGUNTAS`, `TUTORIAIS` - e destaque da rota ativa, inclusive nos artigos; `INÍCIO` também volta ao topo da home), além do rodapé e de um link contextual em `/macros`; com conteúdo hardcoded tipado em `shared/content/tutorials/` (um `.tutorial.ts` por artigo em `pt-br/`), 15 artigos iniciais cobrindo conta, fichas, macros, guia de código JSON, Discord e suporte, busca local por título, tags e conteúdo completo com destaque do termo e contagem por campo, índice lateral de 220px no artigo, navegação anterior/próximo e exemplo executável com TESTAR real (Web Worker) no artigo de condição. Todas as páginas de tutorial são indexáveis (`index, follow` no meta e no `X-Robots-Tag`) e entram automaticamente no `sitemap.xml` pelo catálogo. No mobile (≤560px), a topbar compacta mantém os sete links numa faixa rolável com `TUTORIAIS` fixo e alvos de 44px; o editor de botão de macro ocupa 100% da viewport em qualquer largura. A topbar autenticada é idêntica no site e no painel: `ADICIONAR O KAMI`, `SUPORTE`, `REPORTAR PROBLEMA`, `PAINEL` e `SAIR` (rótulos curtos em ≤720px; em ≤560px `ADICIONAR`, `PAINEL` e `SAIR` ficam na topbar e `SUPORTE`/`REPORTAR PROBLEMA` no rodapé).
- Cadastro em `/cadastrar` com username, e-mail, senha, aceite dos termos e login automático.
- Login em `/entrar`, saída em `/sair` e sessão opaca em `site_sessions`, com cookie `kami_sessao` HttpOnly e proteção CSRF por origem.
- Recuperação de senha em `/esqueci-senha` e `/redefinir-senha` com e-mail transacional via Resend: token de uso único (24 h, só o hash em `action_tokens`, enviado no fragmento `#token=`), limites de 2 pedidos/dia por e-mail e 100/dia e 3.000/mês para e-mails (tabela genérica `rate_limits`, dia/mês UTC), bloqueio compartilhado em rate-limit do Resend e encaminhamento ao suporte no Discord quando o limite é atingido.
- Painel em `/painel` com conta, contagens reais e últimas fichas atualizadas.
- Acessos rápidos no painel, últimas fichas clicáveis com `ABRIR`, fichas em cards com busca/filtros e linhas ao vivo clicáveis.
- `/fichas` editável: criar, renomear, duplicar e excluir, com badges de pública, ao vivo e legada.
- Limite de 30 fichas por conta gratuita, contando também legadas e ao vivo; contas com `users.is_premium = true` não têm limite. A UI mostra a cota e bloqueia criação/duplicação no limite.
- `/:userId/ficha/:sheetName` com seções, cabeçalho, descrição, texto, número, imagem, lista, barra, status, tabela, seção Macro e layout por spans, salvamento explícito, Ctrl+S, aviso de saída e modo leitura; a mesma URL abre a ficha pública para quem não é o dono.
- Tempo real entre abas no editor e na ficha pública com Socket.IO e adapter Postgres (D5), incluindo a sala `macro-{id}` para o dono: edições de macro pela ficha ou pela página do macro sincronizam as duas páginas (eventos mínimos + refetch canônico).
- Fichas `legacy` normalizam na leitura e gravam o formato novo no primeiro save.
- Concorrência por `last_use`: duas abas não sobrescrevem uma à outra; o conflito oferece recarregar.
- `/ao-vivo` para as fichas vinculadas ao Discord (`irt_sheets`), editáveis no site; o bot ativo sincroniza as mensagens e recupera edições perdidas a cada 30s.
- `/macros` editável: lista com busca/filtros e cota, criar, renomear, duplicar, excluir com confirmação de referências (`409 macro_in_use`), compartilhar por link com senha opcional e clonar; limite de `MACRO_LIMIT_FREE = 100` documentos Macro na conta gratuita (premium ilimitado) e documento limitado a `MACRO_BODY_MAX_BYTES = 512_000` bytes.
- `/macro/:userId/:macroName`: página pública/editor do documento Macro; o dono roda no layout do painel (mesma topbar autenticada do site, com `PAINEL` e `SAIR`, e abas do painel da ficha, com `MACROS` ativo) e o visitante no layout público. Dono edita botões em modo Fórmula, Blocos ou Código JSON (abas), visitante com acesso vê o código dos botões e executa o macro avulso localmente no navegador (Web Worker, dry-run, timeout e cancelamento), sem websocket.
- Seção Macro (`type: 6`/atributo `type: 7`) nas fichas: referencia um documento Macro próprio; o dono adiciona/edita/move/duplica/exclui botões na própria seção (`ADICIONAR BOTÃO`/`EDITAR` + ícones de ação) com o contexto do rascunho da ficha (ações de atributo e `TESTAR` usam as seções/atributos atuais), salva direto no macro via PATCH com versão e abre a página do macro em `ABRIR MACRO`; no mobile os botões de texto ficam na primeira linha e os ícones de ação na segunda. O bloco `SE/SENÃO` nasce com a comparação padrão `resultado >= 0` (a variável `resultado` começa em 0 quando não foi definida) e `REPETIR ENQUANTO` nasce com condição falsa. Execução em dry-run no Web Worker do navegador, aplicando no rascunho do editor e salvando direto no modo leitura (`?ver=1`); o visitante de ficha pública só assiste em tempo real (`macro.execution.started/step/finished`) e os valores mudam apenas com o SALVAR do dono. Clone de ficha pública clona os macros em transação, com aviso e checagem de cota de fichas e macros.
- `/configuracoes` com username, troca de senha, vínculo/merge da conta do Discord, download do relatório de dados e exclusão da conta (LGPD) mediante senha e confirmação.
- Excluir uma ficha IRT remove os vínculos `irt_sheets` automaticamente; não é preciso desativar as mensagens no Discord antes.
- Ficha pública na mesma URL do editor, com `noindex`, senha opcional e cookie de acesso; `/ficha/:userId/:sheetName` e `/fichas/:id` redirecionam para a URL canônica.
- Vínculo de conta do Discord: o site gera um código, o bot valida com `/vincular <código>` e o site confirma o merge; fichas, IRT, configurações e flags da conta do bot passam para a conta do site, que fica como única sobrevivente.
- Ficha pública também atualiza em tempo real sem login; a sala pública é separada, valida `is_public`, aceita senha pelo cookie da ficha e é encerrada ao despublicar.
- Redirects antigos, `/comandos` com `410`, `robots.txt` e `sitemap.xml`.
- Notificações toast globais para sucesso, aviso e erro, com ação, tempo configurável, fila e acessibilidade.
- Open Graph com imagens em `public/og/` (home, índice e artigos de tutoriais e macro público) e preview de link dos tutoriais e macros públicos com título, descrição, imagem e Twitter card.

## Requisitos

| Item       | Versão                               |
| ---------- | ------------------------------------ |
| Node.js    | 24.12 ou superior                    |
| npm        | 11 ou superior                       |
| PostgreSQL | 18 (cluster compartilhado com o bot) |

## Como rodar

```powershell
Copy-Item .env.example .env
npm install
npm run dev
```

Abra `http://localhost:3000`. O servidor de desenvolvimento escuta em
`0.0.0.0:3000`, então também pode ser acessado por outro dispositivo da rede ou
por um túnel. Use isso apenas em uma rede confiável.

Sem um Postgres acessível, `/api/ready` responde `503` e a landing mostra as
estatísticas como indisponíveis; `/api/health` continua respondendo `200`.

### Variáveis de ambiente

| Variável                     | Escopo   | Uso                                                                                                                          |
| ---------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `NUXT_PUBLIC_SITE_URL`       | público  | URL canônica do jurídico, base de `robots.txt`/`sitemap.xml` e dos links de recuperação de senha                             |
| `NUXT_PUBLIC_ENVIRONMENT`    | público  | rótulo do ambiente na interface; `production` é o que habilita o envio de e-mails                                            |
| `NUXT_PUBLIC_DISCORD_INVITE` | público  | convite do servidor                                                                                                          |
| `NUXT_PUBLIC_BOT_INVITE`     | público  | convite de instalação do bot                                                                                                 |
| `DATABASE_URL`               | servidor | conexão com o Postgres (role `kami_app`)                                                                                     |
| `SESSION_SECRET`             | servidor | 32+ bytes; reservado para cookies assinados (D4)                                                                             |
| `SYNC_CODE_SECRET`           | servidor | 32+ bytes; HMAC dos códigos de vínculo (D5)                                                                                  |
| `BOT_SYNC_TOKEN`             | servidor | 32+ bytes; autentica o bot nas salas de serviço (D5)                                                                         |
| `RESEND_API_KEY`             | servidor | chave `re_...` do Resend; opcional, definida junto com `EMAIL_FROM`; envio só ativo com `NUXT_PUBLIC_ENVIRONMENT=production` |
| `EMAIL_FROM`                 | servidor | remetente verificado no Resend (ex.: `Kami <nao-responder@kamiapp.com.br>`)                                                  |
| `EMAIL_DAILY_LIMIT`          | servidor | teto global de e-mails por dia calendário UTC (padrão `100`)                                                                 |
| `EMAIL_MONTHLY_LIMIT`        | servidor | teto global de e-mails por mês calendário UTC (padrão `3000`)                                                                |
| `ABUSE_GUARD_ENABLED`        | servidor | `true`/`false`; desliga o abuse guard apenas fora de produção (padrão `true`; o E2E local usa `false`)                       |
| `LOG_LEVEL`                  | servidor | `debug`, `info`, `warn` ou `error`                                                                                           |
| `INSTANCE_NAME`              | servidor | nome lógico da instância (logs e Socket.IO; padrão hostname)                                                                 |
| `LOGGER_URL`                 | servidor | URL do kami-logger; opcional, junto com `LOGGER_TOKEN`                                                                       |
| `LOGGER_TOKEN`               | servidor | token `klp_...` de ingestão do kami-logger                                                                                   |
| `LOG_HTTP_PAYLOADS`          | servidor | `true`/`false`; captura temporária de bodies HTTP                                                                            |
| `LOG_WS_PAYLOADS`            | servidor | `true`/`false`; captura temporária de dados de WebSocket                                                                     |
| `LOG_PAYLOAD_MAX_BYTES`      | servidor | teto por body/dado de log (padrão `16384`)                                                                                   |
| `DB_POOL_MAX`                | servidor | máximo de clientes no pool                                                                                                   |
| `DB_CONNECTION_TIMEOUT_MS`   | servidor | timeout para obter um cliente                                                                                                |
| `DB_STATEMENT_TIMEOUT_MS`    | servidor | timeout de cada consulta                                                                                                     |

Nunca leia `process.env` fora de `server/utils/config.ts` e nunca versione o
`.env` real. A ordem de leitura é `KAMI_ENV_FILE`, `.env` da raiz e
`/etc/kami/kami-site.env`, carregando só o primeiro que existir. Em produção o
arquivo fica fora do repositório.

## Scripts

| Comando                     | O que faz                                  |
| --------------------------- | ------------------------------------------ |
| `npm run dev`               | servidor de desenvolvimento                |
| `npm run build`             | build de produção em `.output`             |
| `npm run preview`           | pré-visualização do build                  |
| `npm start`                 | sobe o build (carrega `.env` se existir)   |
| `npm run typecheck`         | `nuxt typecheck` + `vue-tsc`               |
| `npm run typecheck:fast`    | checagem rápida de `.ts` com `tsgo` (TS7)  |
| `npm run test`              | testes unitários (Vitest)                  |
| `npm run test:watch`        | Vitest em modo watch                       |
| `npm run test:e2e`          | fumaça com Playwright                      |
| `npm run db:validate`       | valida o schema Prisma                     |
| `npm run db:status`         | compara o histórico com o banco            |
| `npm run db:diff`           | mostra o SQL pendente entre banco e schema |
| `npm run db:migrate`        | aplica as migrations pendentes             |
| `npm run db:migrate:create` | cria uma migration em desenvolvimento      |
| `npm run format`            | Prettier em todo o projeto                 |
| `npm run format:check`      | verifica a formatação                      |
| `npm run check`             | formato + schema + tipos + testes + build  |

O E2E sobe o servidor de desenvolvimento e precisa de um navegador do Playwright:

```powershell
npx playwright install chromium
npm run test:e2e
```

Os testes de login bem-sucedido usam uma conta de teste local. Defina
`E2E_AUTH_EMAIL` e `E2E_AUTH_PASSWORD` antes de rodar; sem elas, esses testes são
ignorados. O teste de cadastro bem-sucedido só roda com `E2E_REGISTER=1` e cria
uma conta descartável com username e e-mail únicos. Nunca use uma conta real de produção.

A suíte unitária e a E2E foram ampliadas junto com o sistema de macros (documentos,
interpretador, schema, clone e tempo real) e com os tutoriais (conteúdo, busca/destaque,
índice, artigo com índice lateral e exemplo executável); rode `npm run test` e
`npm run test:e2e` para o estado atual. O rate limit de login é em memória por processo;
várias execuções seguidas do E2E no mesmo servidor podem responder `429`. Reinicie o servidor
para zerar o contador.

## Estrutura

```txt
app/                 aplicação Nuxt (app.vue, layout, páginas e componentes)
server/              Nitro (api, middleware, plugins, utils e tipos)
shared/              contratos e funções puras usadas nos dois lados
prisma/              schema e migrations do banco compartilhado
public/              fontes, marca, imagens e arquivos estáticos
scripts/             utilitários de desenvolvimento, como o gerador do OG
tests/               unit (Vitest) e e2e (Playwright)
deploy/              configuração de Nginx
docs/                documentação de deploy
```

A camada de dados segue o guia do projeto: `api` orquestra, `services` valida e
`utils` concentram pool e config. O `server/logs/` concentra o logger: uma linha
JSON no stdout e, quando `LOGGER_URL`/`LOGGER_TOKEN` existem, uma cópia
assíncrona para o kami-logger. A captura de bodies HTTP e dados de WebSocket é
temporária e controlada por `LOG_HTTP_PAYLOADS`/`LOG_WS_PAYLOADS`. O runtime usa
`pg` + `sql-template-strings`; o schema e as migrations ficam em `prisma/`.

## Banco e migrations

O site é dono do schema e das migrations a partir da D2. O Prisma entra apenas
como ferramenta de schema; o Prisma Client não é usado no runtime.

| Variável                     | Uso                                                   |
| ---------------------------- | ----------------------------------------------------- |
| `DATABASE_URL`               | runtime, role `kami_app`, sem DDL                     |
| `MIGRATION_DATABASE_URL`     | CLI do Prisma, role com DDL, só no passo de migration |
| `PRISMA_SHADOW_DATABASE_URL` | banco de sombra local para criar migrations           |

```powershell
npm run db:validate
npm run db:status
npm run db:diff
npm run db:migrate
```

O histórico existente foi copiado do bot preservando nomes e checksums. Antes da
primeira migration nova, `db:diff` deve sair vazio. Se houver drift, reconcilie
antes de criar qualquer migration. O guia completo está em [prisma/README.md](prisma/README.md).

A migration `20261222190000_site_macros` dropa a tabela legada `macros` (sem backup, decisão
do dono), cria `site_macros` e concede DML à role de runtime e `USAGE, SELECT` na sequence
`site_macros_id_seq`, que é uma tabela exclusiva do site. O bot (`Kami-Bot-HTTP`) não executa
macros: ao renderizar uma seção Macro (`type: 6`) deve exibir o aviso informativo “Seção de
macros disponível apenas no site” sem quebrar o restante da ficha; remover o model `macros`
do espelho na próxima atualização do bot e coordenar antes de enviar fichas com seção Macro
via IRT.

## Rotas principais

| Rota                                       | Comportamento                                                                    |
| ------------------------------------------ | -------------------------------------------------------------------------------- |
| `/`                                        | Landing                                                                          |
| `/termos`, `/privacidade`                  | Jurídico PT-BR                                                                   |
| `/terms`, `/privacy`                       | Jurídico EN                                                                      |
| `/cadastrar`                               | Cadastro com username, e-mail e senha                                            |
| `/entrar`                                  | Login com e-mail e senha                                                         |
| `/esqueci-senha`                           | Solicitação de recuperação de senha                                              |
| `/redefinir-senha`                         | Nova senha via link com token no fragmento                                       |
| `/painel`                                  | Visão geral autenticada com `noindex`                                            |
| `/fichas`                                  | Lista editável de fichas                                                         |
| `/:userId/ficha/:sheetName`                | Editor/leitura do dono e ficha pública (inclui seção Macro)                      |
| `/fichas/:id`                              | `302` para `/:userId/ficha/:sheetName`                                           |
| `/ao-vivo`                                 | Fichas vinculadas ao Discord (IRT)                                               |
| `/macros`                                  | Lista e editor de documentos Macro (privada)                                     |
| `/macro/:userId/:macroName`                | Página do Macro: editor do dono no layout do painel; visitante no layout público |
| `/configuracoes`                           | Conta, username e senha                                                          |
| `/sair`                                    | Confirmação de logout                                                            |
| `/login`, `/logout`, `/dashboard`, `/sync` | `302` para `/entrar`, `/sair` e `/painel`                                        |
| `/ficha/:userId/:sheetName`                | `302` para a URL canônica da ficha                                               |
| `/comandos`                                | `410 Gone`                                                                       |
| `/convite`, `/suporte`                     | `302` para o Discord                                                             |
| `/tutoriais`                               | Índice de tutoriais com busca local (título, tags e conteúdo)                    |
| `/tutoriais/:slug`                         | Artigo do tutorial com índice lateral e exemplo executável                       |

## Imagens e marca

- Hero: `public/exemplos/exemplo-discord.webp`, captura real do Kami no Discord.
- Ficha de amostra: `public/placeholders/placeholder.webp`, placeholder de marca.
- Open Graph: `public/og/kami-site.png` (home, 1200x630), `public/og/tutoriais.png`
  (índice de tutoriais), `public/og/tutoriais/<slug>.png` (um card por tutorial) e
  `public/og/macro.png` (macro público), todos em PNG por compatibilidade com os
  previews do Discord e de outras redes.
- Os cards OG são gerados por `python scripts/gerar-og.py`; ele lê `slug`, `title`,
  `summary` e `readingMinutes` de `shared/content/tutorials/pt-br/*.tutorial.ts` e usa
  as fontes e a marca que já estão em `public/`. Rode-o de novo ao criar ou alterar um
  tutorial.
- `design/source/` fica fora do Git e do build; não há arte gerada por IA sendo
  servida pelo site.

## Deploy

O passo a passo de banco, segredos, PM2, Nginx, Cloudflare, atualização e rollback
está em [docs/deploy.md](docs/deploy.md). O processo do PM2 está em
`ecosystem.config.cjs` e o Nginx de exemplo em `deploy/nginx/kami-site.conf`.

Antes de publicar, rode `npm run check` e os E2E no build de produção. A revisão
jurídica humana e os dados do responsável ainda são pendências de publicação.

## Licença

CC BY-NC-ND 4.0 - o mesmo regime do bot do Kami.
