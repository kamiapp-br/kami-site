# Padrões de projeto - kami-site

> Guia único de arquitetura, código e entrega do kami-site. Substitui os guias separados de backend e frontend que existiam na raiz.
> Vale para código novo e para refatorações. Em conflito com documentação antiga, vale este arquivo.
> Contratos públicos - rotas, URLs, campos já publicados da API e classes do design system - não mudam por causa deste guia.

## 1. Stack e estrutura

| Camada    | Escolha                                                                  |
| --------- | ------------------------------------------------------------------------ |
| Aplicação | Nuxt 4 com SSR, Vue 3 em Options API e TypeScript estrito                |
| Runtime   | Node.js 24.12 ou superior                                                |
| Dados     | PostgreSQL 18 compartilhado com o bot, via `pg` + `sql-template-strings` |
| Schema    | Prisma CLI 7 para schema e migrations; sem Prisma Client no runtime      |
| Validação | Zod para ambiente e entradas                                             |
| Estilo    | CSS puro: `kami.css` (design system) + `site.css` (site)                 |
| Testes    | Vitest para unidade e Playwright para E2E                                |
| Deploy    | PM2 em modo fork, Nginx e Cloudflare                                     |

### Estrutura atual

```txt
app/
├── app.vue, error.vue
├── layouts/               default.vue, painel.vue
├── pages/                 index, entrar, cadastrar, esqueci-senha,
│                          redefinir-senha, painel, sair, termos,
│                          privacidade, terms, privacy, tutoriais/index,
│                          tutoriais/[slug], fichas/index,
│                          [userId]/ficha/[sheetName], ao-vivo, macros,
│                          macro/[userId]/[macroName].vue, configuracoes
├── components/Kami/       Button, Chip, EmptyState, Footer, LegalDocument,
│                          Loading, MacroBlocksEditor, MacroButtonEditorModal,
│                          MacroCloneModal, MacroCodeModal, MacroExecutionModal,
│                          MacroImportModal, MacroSectionView, MacroValueEditor,
│                          Panel, PublicSheetView, Questions, SampleSheet,
│                          Section, SheetView, Stat, TablePreview, Tag, ToastHost,
│                          Topbar, TutorialArticle, TutorialExample,
│                          TutorialHighlight, TutorialText
├── assets/css/            kami.css, site.css
├── utils/                 dialog.ts, macro-execution.ts, notify.ts
├── workers/               macro-executor.worker.ts
└── types/

server/
├── api/                   estatisticas, health, ready, painel, fichas (index,
│                          [id], [id]/duplicar, [id]/publicacao,
│                          por-nome/[sheetName]), ficha/[userId]/
│                          [sheetName], ficha/[userId]/[sheetName]/acesso,
│                          ficha/[userId]/[sheetName]/clonar, macros (index,
│                          limite, [id], [id]/uso, [id]/duplicar,
│                          [id]/publicacao, [id]/clonar), macro/[userId]/
│                          [macroName], macro/[userId]/[macroName]/acesso,
│                          ao-vivo, conta, conta/senha, auth/login,
│                          auth/logout, auth/register, auth/session,
│                          auth/forgot-password, auth/reset-password,
│                          auth/reset-password/validate
├── routes/                comandos, convite, suporte, robots.txt, sitemap.xml,
│                          login, logout, dashboard, sync, fichas/[id],
│                          ficha/[userId]/[sheetName]
├── schemas/               auth.ts, account.ts, sheet.ts, macro.ts,
│                          macro-execution.ts
├── middleware/            observability, security, session
├── plugins/               initialization, lifecycle, realtime
├── services/              statistics.service, auth.service, registration.service,
│                          session.service, panel.service, account.service,
│                          sheet.service, public-sheet.service, sheet-errors,
│                          sheet-clone.service, macro.service, macro-errors,
│                          public-macro.service, password-reset.service,
│                          password-reset-email, rate-limit.service
├── utils/                 config, database, logger, rate-limit, email, auth-context,
│                          request-metadata, request-origin, session-cookie,
│                          sheet-access, macro-access, macro-write-limit
└── types/

prisma/                    schema.prisma e migrations/
prisma.config.ts           URL de migration, fora do runtime

shared/
├── constants/             macro.ts (e as demais constantes)
├── content/landing/       pt-br.ts
├── content/legal/         pt-br.ts, en-us.ts, types.ts
├── content/tutorials/     pt-br/ (index.ts + *.tutorial.ts), types.ts, inline.ts, search.ts
├── macros/                dice.ts, program.ts, interpreter.ts
├── types/                 auth.ts, macro.ts, panel.ts, sheet.ts, statistics.ts
└── utils/                 formatting.ts, http-error.ts, sheet-url.ts

public/                    fontes, marca, og e exemplos
tests/                     unit (Vitest) e e2e (Playwright)
deploy/                    nginx/kami-site.conf
docs/                     deploy.md, padroes-de-projeto.md, roadmap.md
ecosystem.config.cjs
nuxt.config.ts
```

### Camadas

```txt
server/api/*.get.ts        HTTP: status, headers e contrato
        ↓
server/services/*.ts       regra, cache e SQL de leitura
        ↓
server/utils/database.ts   Pool único e consultas
server/utils/config.ts     ambiente validado uma vez
server/logs/index.ts      logger: stdout JSON + kami-logger, contexto mascarado
```

- **`server/api/`** orquestra a requisição. Não executa SQL e não contém regra de negócio.
- **`server/routes/`** cobre o que não é API: redirects de compatibilidade, `410`, `robots.txt` e `sitemap.xml`.
- **`server/services/`** valida entradas com Zod quando existem, aplica regra, mantém cache e executa SQL de leitura. Retorna objeto tipado, nunca resposta HTTP.
- **`server/utils/`** é infraestrutura: configuração, pool, logger. Não conhece regra de negócio.
- **`server/middleware/` e `server/plugins/`** tratam segurança, observabilidade, boot e shutdown.
- **`prisma/`** guarda o schema e as migrations. Não é camada de runtime: a aplicação continua acessando o banco por `server/utils/database.ts`.
- **`shared/`** guarda tipos, funções puras e conteúdo usados nos dois lados. Nunca importe `server/` em `app/`.

Não existe camada de controllers neste projeto. O SQL de leitura fica no serviço que o usa. Se um fluxo de escrita crescer, extraia as queries para `server/services/<resource>/queries.ts`; não crie uma camada de controller vazia.

## 2. Nomenclatura e estilo

| Elemento                                            | Convenção                                          | Exemplo                                   |
| --------------------------------------------------- | -------------------------------------------------- | ----------------------------------------- |
| Arquivos e pastas internos                          | kebab-case em inglês                               | `statistics.service.ts`, `formatting.ts`  |
| Páginas do Nuxt                                     | nome da rota pública, em PT-BR                     | `termos.vue`, `privacidade.vue`           |
| Rotas do Nitro                                      | nome da URL pública, em PT-BR                      | `estatisticas.get.ts`, `comandos.get.ts`  |
| Componentes Vue                                     | PascalCase em inglês, prefixo `Kami`; `name` igual | `Stat.vue` → `KamiStat`                   |
| Props, data, computed, methods, funções e variáveis | camelCase em inglês                                | `displayValue`, `loadStatistics`          |
| Booleanos                                           | prefixo `is`, `has`, `can` ou `should`             | `isLoading`, `canSubmit`                  |
| Tipos, interfaces e enums                           | PascalCase em inglês                               | `StatisticsResult`, `StatState`           |
| Constantes de configuração e limites                | SCREAMING_SNAKE_CASE em inglês                     | `REFRESH_INTERVAL_MS`                     |
| Chaves de objetos de conteúdo                       | inglês                                             | `title`, `summary`, `sections`            |
| Colunas do banco                                    | `snake_case` como o bot define                     | `action_type`, `last_use`                 |
| Rotas e URLs públicas                               | PT-BR, congeladas                                  | `/termos`, `/api/estatisticas`            |
| Classes CSS                                         | como estão no design system e no site              | `.kami-stat__value`, `.site-faixa__valor` |

Exceções e limites:

- `/terms` e `/privacy` são as versões EN-US de `/termos` e `/privacidade`. Não renomeie nenhuma das quatro.
- `app/components/Kami/` mantém o prefixo do design system; os arquivos são PascalCase e o `name` recebe o prefixo `Kami`.
- Campos de API usam inglês, como no contrato atual de `/api/estatisticas` (`available`, `data`, `updatedAt`, `expired`, `source`). Mudou o contrato? Atualize frontend, testes e consumidores no mesmo PR.
- Comentários, documentação e textos de interface ficam em PT-BR; conteúdo EN-US fica em inglês no arquivo do locale.
- **Transição:** a árvore acima mostra os arquivos atuais. O padrão em inglês vale para código novo e para o arquivo que já estiver sendo refatorado. Não faça rename em massa; não renomeie rotas, classes CSS nem colunas do banco. Em um rename, atualize imports, testes e contrato no mesmo PR.
- Constantes de configuração e limites usam SCREAMING_SNAKE_CASE; queries e objetos internos podem seguir camelCase (`statisticsQuery`, `unavailableResponse`).

### Estilo obrigatório

- Prettier de `.prettierrc.json`: 4 espaços, aspas simples, ponto e vírgula, 120 colunas, sem vírgula final, `arrowParens: avoid`, um atributo por linha no template e `endOfLine: auto`.
- Todo `if`, `else`, `for` e `while` usa chaves, mesmo com uma linha.
- `return` explícito em handlers, computed e funções que devolvem valor.
- Use `import type` para tipos e evite `any`; prefira `unknown` com narrowing ou Zod.
- Comentários explicam o contrato, o fluxo ou o motivo. Não comentam o histórico da alteração nem código desativado.
- Sem `console.log` em `app/`; no servidor, use o logger (o `console` só aparece dentro de `logger.ts`).
- Nunca leia `process.env` fora de `server/utils/config.ts` no código da aplicação.
- Nunca escreva SQL fora de `server/utils/database.ts` e do serviço que executa a consulta. A exceção são as migrations versionadas em `prisma/migrations/`, que não rodam no runtime.
- Nunca coloque segredo, token, senha ou URL de conexão completa em log, resposta ou conteúdo.
- Imports usam os aliases do Nuxt: `~~/shared` para a raiz compartilhada e `~/` para `app/`.

## 3. Servidor

### 3.1 API e rotas

O handler é fino: recebe, define cabeçalhos/status e devolve o contrato. A decisão de disponibilidade, cache e fallback fica no serviço.

```ts
import type { H3Event } from 'h3';
import type { StatisticsResponse } from '~~/shared/types/statistics';
import { getStatistics } from '../services/statistics.service';

export default defineEventHandler(async (event: H3Event): Promise<StatisticsResponse> => {
    const result = await getStatistics();

    setHeader(event, 'cache-control', 'no-store');

    if (!result.available) {
        setHeader(event, 'retry-after', 30);
        setResponseStatus(event, 503);
    }

    return {
        available: result.available,
        data: result.data,
        updatedAt: result.updatedAt,
        expired: result.expired,
        source: result.source
    };
});
```

Regras:

- Tipar `event` como `H3Event` quando o handler o recebe; tipar o retorno com o contrato de `shared/types`.
- Usar `setHeader`/`setResponseStatus` antes do `return` e nunca devolver `res` ou objeto de resposta do Node.
- Erros esperados viram status explícito. Erro inesperado sobe para o Nitro, que responde `500`; `server/middleware/observability.ts` registra a linha. Não engula erro com `catch` vazio.
- `createError({ statusCode, statusMessage, message })` para `404` e `410`; `sendRedirect(event, destination, 302)` para compatibilidade.
- Não coloque regra de negócio, SQL ou leitura de `process.env` no handler.
- Mudou o contrato? Atualize o tipo em `shared/`, o handler, o componente e os testes no mesmo PR.

Status usados:

| Código | Uso                                                            |
| ------ | -------------------------------------------------------------- |
| `200`  | leitura concluída                                              |
| `201`  | criação (quando houver fluxo de escrita)                       |
| `302`  | redirect de compatibilidade (`/convite`, `/suporte`, `/login`) |
| `400`  | entrada inválida                                               |
| `401`  | sem sessão                                                     |
| `403`  | sessão sem permissão                                           |
| `404`  | recurso ou rota inexistente                                    |
| `409`  | conflito ou duplicidade                                        |
| `410`  | conteúdo removido permanentemente (`/comandos`)                |
| `500`  | falha inesperada, com mensagem genérica                        |
| `503`  | dependência indisponível (`/api/ready`, estatísticas)          |

Cache e cabeçalhos:

- `/api/**` responde `cache-control: no-store` pela regra do `nuxt.config.ts`.
- Estatísticas também enviam `retry-after: 30` quando indisponíveis.
- `robots.txt` e `sitemap.xml` usam `public, max-age=3600`.
- Fontes usam `public, max-age=31536000, immutable`; arquivos de marca, `public, max-age=604800`.
- Rotas privadas (D2 em diante) recebem `noindex`; áreas públicas indexáveis entram no sitemap.

### 3.2 Serviço, SQL e cache

O serviço de estatísticas é o modelo: consulta fixa, cache de 60 s, cache expirado de 15 min, espera de 10 s após falha e injeção de dependências para teste.

```ts
import type { QueryResultRow } from 'pg';
import SQL from 'sql-template-strings';
import type { StatisticsData, StatisticsSource } from '~~/shared/types/statistics';
import { queryOne } from '../utils/database';
import { logger } from '../logs';

export const REFRESH_INTERVAL_MS = 60_000;
export const STALE_LIMIT_MS = 15 * 60_000;
export const RETRY_COOLDOWN_MS = 10_000;
export const LEGACY_INTERACTIONS = 803_410 + 120_647;

export interface StatisticsRow extends QueryResultRow {
    users: string | number;
    active_users: string | number;
    sheets: string | number;
    commands: string | number;
    components: string | number;
}

export interface StatisticsResult {
    available: boolean;
    data: StatisticsData | null;
    updatedAt: string | null;
    expired: boolean;
    source: StatisticsSource;
}

export interface StatisticsCache {
    data: StatisticsData | null;
    updatedAt: number | null;
    failedAt: number | null;
}

export interface StatisticsDependencies {
    query: () => Promise<StatisticsRow | null>;
    now: () => number;
    cache: StatisticsCache;
    warn: (message: string, context?: unknown) => void;
}

// Consulta fixa: não recebe entrada do usuário e não concatena SQL.
const statisticsQuery = SQL`
    SELECT
        (SELECT COUNT(id) FROM users) AS users,
        (SELECT COUNT(id) FROM users WHERE last_use >= NOW() - INTERVAL '30 days') AS active_users,
        (SELECT COUNT(id) FROM sheets) AS sheets,
        (SELECT COUNT(*) FROM logs WHERE action_type = 'COMMAND') AS commands,
        (SELECT COUNT(*) FROM logs WHERE action_type = 'COMPONENT') AS components
`;

const unavailableResponse: StatisticsResult = {
    available: false,
    data: null,
    updatedAt: null,
    expired: false,
    source: 'unavailable'
};

function requireCount(value: string | number, field: string): number {
    const count = Number(value);

    if (!Number.isFinite(count) || count < 0) {
        throw new Error(`Contagem inválida em ${field}`);
    }

    return Math.trunc(count);
}

function normalize(row: StatisticsRow): StatisticsData {
    return {
        users: requireCount(row.users, 'users'),
        activeUsers: requireCount(row.active_users, 'active_users'),
        sheets: requireCount(row.sheets, 'sheets'),
        // O total inclui os contadores do bot antigo, somados desde o início.
        interactions:
            requireCount(row.commands, 'commands') + requireCount(row.components, 'components') + LEGACY_INTERACTIONS
    };
}

function createEmptyCache(): StatisticsCache {
    return {
        data: null,
        updatedAt: null,
        failedAt: null
    };
}

function buildResponse(
    data: StatisticsData,
    updatedAt: number,
    expired: boolean,
    source: StatisticsSource
): StatisticsResult {
    return {
        available: true,
        data,
        updatedAt: new Date(updatedAt).toISOString(),
        expired,
        source
    };
}

export function createStatisticsService(dependencies: Partial<StatisticsDependencies> = {}) {
    const query = dependencies.query ?? (() => queryOne<StatisticsRow>(statisticsQuery));
    const now = dependencies.now ?? (() => Date.now());
    const cache = dependencies.cache ?? createEmptyCache();
    const warn = dependencies.warn ?? ((message: string, context?: unknown) => logger.warn(message, context));

    function cachedResponse(instant: number): StatisticsResult {
        if (!cache.data || cache.updatedAt === null) {
            return unavailableResponse;
        }

        const age = instant - cache.updatedAt;

        if (age > STALE_LIMIT_MS) {
            return unavailableResponse;
        }

        return buildResponse(cache.data, cache.updatedAt, true, 'stale-cache');
    }

    async function get(): Promise<StatisticsResult> {
        const instant = now();

        if (cache.data && cache.updatedAt !== null) {
            const age = instant - cache.updatedAt;

            if (age >= 0 && age < REFRESH_INTERVAL_MS) {
                return buildResponse(cache.data, cache.updatedAt, false, 'cache');
            }
        }

        if (cache.failedAt !== null && instant - cache.failedAt < RETRY_COOLDOWN_MS) {
            return cachedResponse(instant);
        }

        try {
            const row = await query();

            if (!row) {
                throw new Error('Statistics query returned no rows');
            }

            const data = normalize(row);
            cache.data = data;
            cache.updatedAt = instant;
            cache.failedAt = null;

            return buildResponse(data, instant, false, 'query');
        } catch (error) {
            cache.failedAt = instant;
            warn('Falha ao consultar estatísticas da landing', { error });
            return cachedResponse(instant);
        }
    }

    return { get };
}
```

Consultas com entrada do usuário usam interpolação do `sql-template-strings`, nunca concatenação:

```ts
const sheetsByOwner = (userId: number, limit: number) => SQL`
    SELECT id, name, updated_at
    FROM sheets
    WHERE user_id = ${userId}
    ORDER BY updated_at DESC
    LIMIT ${limit}
`;
```

Regras:

- `sql-template-strings` gera `$1`, `$2` e escapa os valores. Não use `+`, template string crua, `query(texto + valor)` nem nome de tabela/coluna vindo do cliente.
- `COUNT` chega como string do `pg`. Valide com `Number.isFinite`, rejeite negativo e truncue em `requireCount`. Contagem inválida é falha, nunca zero.
- Cache: 60 s fresco; até 15 min devolve o último valor com `expired: true` e `source: 'stale-cache'`; depois disso, `available: false` e `source: 'unavailable'`. Nunca invente zero para “manter a tela bonita”.
- Falha de banco não derruba a landing: registre o aviso, respeite a espera de 10 s e devolva o fallback.
- Em produção o cache fica em `globalThis` para sobreviver ao hot reload; exporte `clearStatisticsCache()` para testes.
- Leitura pública só acessa o que é público: `users`, `sheets` e `logs` com `action_type` `COMMAND` ou `COMPONENT`. Não exponha `servers_config`, `site_macros` (fora dos endpoints públicos de macro) ou dados de sessão.
- Listagens com `LIMIT` limitam o valor entre 1 e 100 no serviço, mesmo que o handler já valide.
- Escritas que tocam mais de uma tabela usam `withTransaction` (`BEGIN`, `COMMIT`, `ROLLBACK`, `release`).
- O runtime do site nunca executa DDL. O schema Prisma e as migrations vivem em `prisma/` neste repositório; são aplicados por um passo de deploy com `MIGRATION_DATABASE_URL`, uma role com DDL que a aplicação não usa. A role de runtime (em produção `kami_prod`; em dev/local `kami_app`) só tem DML, sem superusuário.
- Se `COUNT` em `logs` ficar caro, o índice `(action_type, timestamp)` entra em uma migration do site; o bot apenas consome o schema.

### 3.2.1 Schema e migrations

- `prisma/schema.prisma` é a fonte de verdade do banco compartilhado. O runtime não importa `@prisma/client`; continua usando `pg` + `sql-template-strings`.
- `prisma/migrations/` preserva nomes e checksums do histórico que já existe em `_prisma_migrations`. Nunca edite uma migration aplicada; correções entram em migration nova.
- Antes de criar migration, rode `npm run db:status` e `npm run db:diff`. O diff deve estar vazio; se houver drift, reconcilie antes.
- `npm run db:migrate` (`prisma migrate deploy`) roda uma vez por release, antes do `pm2 reload`, com `MIGRATION_DATABASE_URL`. Nunca no boot da aplicação nem nas duas VPS ao mesmo tempo.
- `prisma migrate dev` é só para desenvolvimento, com banco local e `PRISMA_SHADOW_DATABASE_URL`. Nunca contra produção ou o banco compartilhado.
- O bot mantém um espelho do schema apenas para gerar o Prisma Client até ser atualizado para consumir este schema. As migrations do bot estão congeladas; mudanças em `users` e `sheets` são coordenadas com o bot, enquanto tabelas novas exclusivas do site (`site_*`) evoluem aqui. A migration `20261222190000_site_macros` remove a tabela legada `macros` (drop irreversível, sem backup por decisão do dono), cria `site_macros` e concede DML às roles de runtime (`kami_app`/`kami_prod`) e `USAGE, SELECT` na sequence `site_macros_id_seq`; `site_macros` é exclusiva do site e não precisa de espelho do bot. Ao renderizar seção `type: 6`, o bot (`Kami-Bot-HTTP`) deve exibir “Seção de macros disponível apenas no site” sem quebrar o restante da ficha; coordenar antes de enviar fichas com seção Macro via IRT e remover o model `macros` do espelho na próxima atualização do bot.
- As tabelas `rate_limits` e `action_tokens` nascem sem prefixo `site_` por serem genéricas e compartilháveis com o bot no futuro; a migration concede DML a `kami_app` e `USAGE, SELECT` na sequence `action_tokens_id_seq`. Se o bot passar a usá-las, o papel e o schema espelho dele precisam do mesmo ajuste.

### 3.3 Config, banco e logs

**Config (`server/utils/config.ts`)**

- Zod valida o ambiente uma única vez e falha no boot, não na primeira requisição.
- A mensagem de erro lista apenas nomes de campos; nunca valores.
- Exporte `loadConfig(environment)` para teste, `getConfig()` com cache e `clearConfigCache()` para os testes.
- `NUXT_PUBLIC_*` chegam ao cliente por `useRuntimeConfig`; segredos ficam só no servidor.
- `.env` não é versionado; a ordem de leitura é `KAMI_ENV_FILE`, `.env` da raiz e `/etc/kami/kami-site.env`. Em produção o arquivo fica fora do repositório, com permissão `600`.

**Banco (`server/utils/database.ts`)**

- É o único arquivo que importa `pg` e cria o `Pool`.
- O pool fica em `globalThis` para sobreviver ao hot reload; em produção há uma instância por processo.
- `max`, timeouts de conexão e `statement_timeout` vêm da configuração. Use `application_name: 'kami-site'`.
- Exporte `query`, `queryOne`, `withTransaction`, `checkDatabase` e `closeDatabase`.
- O erro de cliente ocioso é logado; o `close` do Nitro chama `closeDatabase` para o PM2 encerrar em até 8 s.

**Logs (`server/logs/index.ts`)**

- O único módulo importado pela aplicação é `server/logs/index.ts`: `import { logger } from '~~/server/logs'`. Use `logger.info/warn/error/debug` para logs de texto, `logger.logHttp` no middleware, `logger.logWs`/`logger.logWsCallback` no Socket.IO e `logger.forRequest(event)` nos handlers para herdar `request_id`/rota.
- Uma linha JSON por evento no stdout, com horário, nível, serviço, mensagem e contexto. Com `LOGGER_URL` e `LOGGER_TOKEN`, a mesma informação é enviada de forma assíncrona ao kami-logger; sem eles, o site funciona só com stdout.
- Níveis `debug`, `info`, `warn` e `error`; `warn`/`error` saem por `console.error`, o resto por `console.log`. `debug` fica apenas no stdout.
- Mascare chaves sensíveis (`senha`, `password`, `token`, `secret`, `authorization`, `cookie`, `sessao`, `session`, `sync_code`, `formattedCode`, `discordId`) e a senha embutida em URL do Postgres. E-mails saem parcialmente mascarados.
- `server/middleware/observability.ts` cria ou aceita `x-request-id`, mede a duração, registra a rota normalizada/status e chama `logger.logHttp`. O payload remoto leva `route` (normalizada, ex. `/api/fichas/:id`) e `raw_path` (caminho cru sem query, ex. `/api/fichas/10`, teto de 512 caracteres); no stdout o `raw_path` só aparece quando difere da rota. Não duplique log de sucesso em cada handler. Probes automáticas (`401` de `/api/auth/session`, `200` de `/api/health`) ficam só no stdout em `debug`, fora do logger remoto.
- Logue erro com contexto (`{ error }`), não com o corpo inteiro da requisição. `error.code` é preservado para o filtro `error_code`.
- Os bodies HTTP e os dados de WebSocket são capturados temporariamente por `LOG_HTTP_PAYLOADS`/`LOG_WS_PAYLOADS`, com teto de `LOG_PAYLOAD_MAX_BYTES`. Rotas que carregam segredo (`/api/auth/login`, `/api/auth/register`, `/api/auth/forgot-password`, `/api/auth/reset-password`, `/api/auth/reset-password/validate`, `/api/conta/senha`, `/api/conta/dados`, `/api/conta/excluir`, `/api/conta/discord/codigo`, `/api/internal/discord/claim`, `/api/suporte/reportar`, `/api/macros`, `/api/macro`, `/api/ficha` e `/api/fichas`) ficam fora da captura. Remova a captura depois do período de estabilização.
- `console` só existe dentro de `server/logs/`; o restante do servidor usa o singleton.

### 3.4 Erros

- Resposta de erro não contém stack, SQL, nome de tabela, variável de ambiente ou detalhe interno.
- `400` para Zod/entrada inválida, com lista de campos quando fizer sentido; `401`/`403` para sessão/permissão (D2 em diante); `404` para ausência; `409` para conflito; `410` para conteúdo removido; `503` para dependência fora.
- `500` usa mensagem genérica em PT-BR. O detalhe fica no log, correlacionado pelo `x-request-id`.
- `createError` é o caminho para erros de rota; não monte HTML de erro.
- O `error.vue` cobre `404`, `410` e falha genérica com texto e ação de volta ao início.

### 3.5 Segurança

- Cabeçalhos globais em `server/middleware/security.ts`: `nosniff`, `X-Frame-Options: DENY`, `referrer-policy`, `permissions-policy` e `cross-origin-opener-policy`.
- HSTS só quando `x-forwarded-proto` é `https`.
- `x-powered-by` é removido no `beforeResponse`.
- CSP em produção: nonce por requisição gerado no middleware e aplicado aos scripts do HTML final por `server/plugins/security.ts`; `script-src 'self' 'nonce-...'`, `script-src-attr 'none'`, `object-src 'none'`, `frame-ancestors 'none'`, `connect-src 'self' ws: wss:` e `img-src 'self' data: https:`. `style-src 'self' 'unsafe-inline'` continua necessário para os estilos dinâmicos do Vue; em desenvolvimento a CSP fica desligada para não conflitar com o Vite/HMR. O E2E verifica zero violações nas páginas públicas.
- Sessão (D2): token opaco de 32 bytes, hash SHA-256 em `site_sessions`, TTL de 30 dias, `last_seen_at` renovado no máximo uma vez por hora e cookie `kami_sessao` `HttpOnly`/`Secure` em produção/`SameSite=Lax`. CSRF por origem, rate limit por IP e e-mail em memória por processo, com a Cloudflare na borda, e mensagem de login sempre genérica. O logout apaga a linha no banco. A troca de senha revoga as outras sessões e desconecta os sockets correspondentes; um sweep local a cada 60s derruba sockets de sessões expiradas.
- Cadastro (D2.1): username obrigatório (3 a 32 caracteres, letras/números/underline), e-mail e senha com bcryptjs, confirmação no cliente, aceite dos termos em `users.terms_accepted_at` e `users.email_verified_at` nulo. E-mail duplicado responde `409`; username pode repetir entre contas (só o formato é validado) e é desempatado por menção/ID no bot; rate limit por IP e e-mail. A recuperação de senha fica em `/esqueci-senha` e `/redefinir-senha` (detalhada abaixo); a verificação de e-mail continua fora de escopo. O vínculo/merge com o Discord fica para depois e reconcilia o username.
- Painel (D2.2): `/painel`, `/fichas`, `/ao-vivo`, `/macros` e `/configuracoes` são privados, com `noindex` e dados derivados da sessão. Na D2.2, `sheets`, `irt_sheets` e `macros` eram somente leitura; a D3 liberou a edição de `sheets` e manteve `irt_sheets` e `macros` somente leitura. O sistema de macros do site (working tree da 6.5.0) substituiu a antiga tabela `macros` somente leitura por `site_macros` editável em `/macros` e `/macro/:userId/:macroName`. `irt_sheets` é escrita exclusiva do bot e o tempo real fica para a D5. A troca de senha exige a senha atual, revoga as outras sessões e desconecta os sockets correspondentes; a sessão atual continua.
- Painel e acessos rápidos (D2.3): `/painel` virou um centro de comando com `NOVA FICHA` (`/fichas?nova=1`, com foco no campo), quatro tiles clicáveis (Fichas, Públicas, Ao vivo, Macros), “Continuar de onde parou” com linhas inteiras clicáveis e `ABRIR →`, e conta em painel secundário. Na D5, o painel assina a sala `user-{id}` e refaz `/api/painel` com debounce a cada evento de ficha ou vínculo; foco/visibilidade também disparam a atualização para capturar mudanças do bot (IRT) ou de outra aba. `/fichas` aceita `?filtro=publicas|vivas|legadas`, tem busca por nome e filtros com contagem; cada ficha é um card com código `FICHA #id`, nome, data, badges e ações no rodapé. `/ao-vivo` usa a mesma grade de cards: código `FICHA #id`, nome, selo `AO VIVO`, canal, mensagem, último uso e ação `ABRIR`. `/configuracoes` alinha os painéis PERFIL/SENHA em altura, com ações no rodapé e uma coluna abaixo de 900px; a página também oferece baixar o relatório de dados e excluir a conta mediante senha e confirmação `EXCLUIR`. No mobile o painel empilha em uma coluna e os tiles ficam em duas; sem rolagem horizontal em 360 px.
- Topbar (D5): `KamiTopbar` concentra `SUPORTE`, `ADICIONAR O KAMI` (link de convite do bot), `REPORTAR PROBLEMA` apenas para usuário autenticado e o CTA de saída em vermelho no painel. O reporte abre um modal acessível (`KamiReportProblem`) com foco preso e envia `POST /api/suporte/reportar`; o endpoint valida sessão e origem, limita a 3 reportes por 10 minutos e publica um embed no webhook `DISCORD_LOG_WEBHOOK_URL`, mencionando o ID de `OWNER_DISCORD_ID`. O payload leva usuário, página e texto, sem senha ou e-mail; sem webhook válido responde `503`.
- Limite de fichas (D4.2): a conta gratuita tem até `SHEET_LIMIT_FREE` (30) fichas, contando normais, legadas e vinculadas ao Discord. `createSheet` e `duplicateSheet` validam a cota no servidor e respondem `403` com `sheet_limit_reached`; `users.is_premium = true` remove o limite. `GET /api/fichas/limite` expõe `used`, `limit`, `remaining`, `isPremium` e `canCreate`. `/fichas` mostra a cota e desabilita criação/duplicação no limite; painel e configurações mostram o plano. Usuários acima do limite não perdem fichas e voltam a criar quando excluírem o suficiente.
- Tempo real (D5): Socket.IO no mesmo processo HTTP, `websocket` experimental do Nitro e `@socket.io/postgres-adapter`, sem Redis. Usuário autentica pelo cookie de sessão e tem a origem do handshake validada; serviços usam `BOT_SYNC_TOKEN` no header e só entram em `service:sheets`/`service:users`. Salas de ficha exigem posse. Visitantes anônimos podem entrar apenas em `public-sheet-{id}`, após validar origem, rate limit por IP, `is_public` e, quando houver senha, o cookie `kami_ficha_<id>`; o cookie inclui a impressão digital da senha atual, então trocá-la invalida acessos antigos. O limite é de 10 assinaturas públicas por conexão. Eventos `sheet.created`, `sheet.updated`, `sheet.deleted`, `sheet.unpublished` e `sheet.access_changed` levam apenas IDs/versão/nome e são emitidos para as salas aplicáveis; o cliente rebusca o estado canônico. Eventos `macro.execution.started`, `macro.execution.step` e `macro.execution.finished` só são aceitos de socket `kind: 'user'` dono da ficha; o servidor aplica rate limit por usuário (compartilhado entre sockets, consumido antes do parse), valida posse, payload Zod e teto de bytes e reemite para `sheet-{id}` e, quando a ficha é pública, `public-sheet-{id}`; o visitante só assiste, sem estado persistente. O socket é notificação, não fonte de verdade: o bot ativo usa `irt_sheets.last_synced_at` e reconciliação periódica de 30s para atualizar mensagens IRT que perderam o evento. Se o Discord responder `10008 Unknown Message`, o bot incrementa `irt_sheets.sync_failures`; um envio bem-sucedido zera o contador e, após 5 falhas consecutivas, o vínculo morto é removido do banco. A assinatura pública é mantida entre atualizações e só é refeita no reconnect ou em `sheet.access_changed`, evitando corrida com a saída da sala ao despublicar. Eventos públicos são emitidos também localmente (`server.local`) antes do `socketsLeave`, porque o adapter Postgres entrega o broadcast assíncrono; renomear a ficha pública troca a URL via `history.replaceState`, sem remontar a página. O estado da conexão é centralizado em `app/utils/realtime.ts` (`connecting`, `connected`, `reconnecting`, `offline`) e exibido pelo `KamiRealtimeChip` em `/painel`, `/fichas` e na ficha pública; conectado usa o tom ok, reconectando usa warn, offline usa danger, com faixas listradas laterais e ação `RECARREGAR` no offline.
- Vínculo de conta (D5): o site gera um código de 8 caracteres (HMAC em `site_sync_codes`, TTL de 10 min, uso único), o usuário executa `/vincular <código>` no bot e o bot chama `POST /api/internal/discord/claim` com `BOT_SYNC_TOKEN`. O bot só registra a reivindicação; o site mostra o resumo e confirma o merge em uma transação que move `sheets`, `irt_sheets`, `site_macros` (preservando IDs e registrando a contagem no snapshot), `blocked_users`, `logs`, `users_config` e `announcements_seen`, herda `discord_id`, avatar, `is_premium` e `is_beta`, grava `site_account_merges` e apaga a conta bot-only. Nomes de ficha duplicados bloqueiam o merge até serem renomeados; conta do bot com e-mail/senha vai para o suporte.
- Editor (D3): `/fichas` cria, renomeia, duplica e exclui; `/:userId/ficha/:sheetName` edita seções e os tipos de atributo 0–7 (seções 0–6) com salvamento explícito. `/fichas/:id` redireciona para a URL canônica. O JSON segue o mesmo contrato do bot (`sections`); status (`type: 5`), tabela (`type: 6`), galeria (`type: 4`) e a seção Macro (seção `type: 6`/atributo `type: 7`) são extensões desta etapa e exigem atualização do bot. Limites reais: ficha 32, seção 2–20, atributo 32, texto 1024, número 32, barra com inteiros e `min <= max`, `actual` no intervalo, `step >= 1` e `step <= max`. `last_use` é a versão otimista: conflito responde `409` e a UI oferece recarregar. Ficha com IRT é editável; o site emite `sheet.updated` e o bot sincroniza as mensagens. Excluir uma ficha IRT remove os vínculos `irt_sheets` na mesma transação. `legacy` normaliza na leitura e grava o formato novo no primeiro save. Duplicar cria cópia privada, sem senha e sem IRT; duplicar ficha própria mantém referências aos mesmos documentos Macro do dono, sem criar cópias nem consumir cota. Nenhum HTML do usuário é renderizado com `v-html`. Mutações de ficha têm rate limit de 300/min por usuário, além da cota de 30 fichas.
- A prévia reutiliza `KamiSheetView` nos modos `documento` e `secoes`; o toggle é local, em `localStorage` (`kami:ficha:modo`), e nunca altera a ficha nem gera `last_use`.
- Layout do editor (D3): a partir de `901px` as seções ficam em sidebar com a contagem de atributos e só a seção ativa é editada; abaixo disso a sidebar some e entra um `<select>` de seções. Cada atributo é uma linha densa com alça de arraste, tipo, nome, valor e ações (`⧉`, `↑`, `↓`, `×`); listas aparecem resumidas como “N ITENS + EDITAR” e expandem inline. O arraste é HTML5 e sempre tem botões equivalentes acessíveis. A prévia abre em modal centralizado (`1180px`, largura do documento) só quando o botão é clicado, com backdrop e fechamento por `Esc`; não há coluna fixa nem drawer. O header do editor fica sticky a partir de `1500px`. As rotas de editor usam a largura total da janela com o gutter do site (`site-painel-conteudo--editor`, `site-topbar--editor`, `site-painel-nav__interno--editor`).
- Linhas do editor: caixas fechadas com fundo alternado (`--site-editor-linha`/`--site-editor-linha-alt`, delta de ~3x para ser perceptível); a borda da caixa mistura `--kami-line` e `--kami-line-strong` e as bordas internas ficam em `--kami-line`, para dar hierarquia sem aumentar o ruído. Mantenha contraste AA no texto sobre as duas variantes. Cada linha reserva uma faixa de rótulo no topo (`TIPO`, `NOME`, `VALOR` ou `ATUAL`/`MÍN.`/`MÁX.` na barra) e usa controles de 34px; as ações ficam na mesma faixa dos controles, com um rótulo vazio para alinhar.
- Editor multimodo (D3.1): `EDITAR`, `POSICIONAMENTO` e `ESTRUTURA` compartilham o mesmo rascunho e um único salvamento, e a troca de modo não grava nada. `POSICIONAMENTO` move atributos dentro e entre seções; `ESTRUTURA` é um canvas WYSIWYG do modo documento com grade de 12 colunas, onde cada seção ocupa `span` de `1` a `12` (largura livre) e as seções da mesma faixa esticam para a mesma altura, com a grade de atributos esticando para preencher o espaço restante (`flex: 1` + `grid-auto-rows: 1fr`). `sheets.sheet_layout` (`JSONB` nullable, sem teto próprio: o corpo da requisição já limita 512 KB) guarda `span` e `rows` por seção, colunas internas (1–12), linhas internas (1–32, ausente = automático), o modo `dense` e a posição de cada atributo dentro dessas colunas e linhas (`attributes: { nome: { span, rows } }`), chaveado por nome; o número antigo (`attributes: { nome: span }`) é lido como `{ span, rows: 1 }`, `full` do formato antigo é lido como largura cheia e nenhum dos dois é mais gravado. `normalizeSheetLayout` poda órfãos, limita `span` de seção a 1–12, `rows` a 1–32, o span de atributo a 1–colunas e a altura a 1–`rows`, converte o par igual ao padrão (span padrão e altura 1) em ausência e devolve `null` quando não há layout. O componente monta `grid-template-rows: repeat(rows, minmax(56px, auto))` quando `rows` existe (56 px vem de `SHEET_LAYOUT_ROW_HEIGHT`) e aplica `grid-row: span var(--attr-rows)` por atributo; `dense` liga `grid-auto-flow: dense`. Sem `rows`, a grade continua com altura automática como antes. O bot ignora a coluna. Mover atributo entre seções renumera `position`; renomear seção ou atributo não perde o layout porque o rascunho é alinhado por índice e serializado por nome só no salvamento. A prévia, a ficha pública (D4) e a ao vivo (D5) usam o mesmo `KamiSheetView` com o layout salvo; no modo `secoes` e abaixo de `900px` toda seção ocupa a linha inteira. No documento, o tipo do atributo não aparece em cada item (só o tipo da seção): números usam `--kami-font-display` com tamanho calculado em runtime para preencher a célula (limitado pela largura, pela altura e pelo número de dígitos, recalculado por `ResizeObserver` e a cada mudança de layout) e barras mostram `atual / máximo` sem o passo, sem repetir mín./máx. abaixo (ficam só em `aria-valuemin`/`aria-valuemax`) e aceitam cor opcional (`color: "#rrggbb"` no próprio valor da barra, ausente = accent; o preenchimento usa `--bar-color`). No EDITAR a linha da barra mostra só ATUAL, MÍN. e MÁX.; PASSO e COR ficam no modal `AJUSTES DA BARRA` (ícone `⚙`), que traz prévia do preenchimento e aplica direto no rascunho. O modal também permite cor de fundo do trilho (`background`), estilo `solid`/`segmented` (um segmento por ponto do máximo, até 60; acima disso a barra volta a ser lisa) e alerta `flashBelow` (padrão 25%) com `blink` ligado por padrão; `blink: false` desliga e a animação `kami-pulse` respeita `prefers-reduced-motion`. O trilho fica em `KamiBarTrack`, compartilhado pelo editor e pela ficha. Barras recebem `−`/`+` (um passo por clique, preso a `min`/`max`) e listas recebem `−`/`+` na quantidade (mínimo 1), adicionar/remover item e mover com `↑`/`↓` ou arraste, com cada item em caixa fechada e fundo alternado. Para não poluir a ficha, os controles da lista só aparecem no modo de edição do atributo — botão `EDITAR`/`CONCLUIR` no cabeçalho, exclusivo do tipo lista — que também transforma o nome do item em input. Tudo isso quando `KamiSheetView` está com `adjustable`, que emite `adjust-bar`, `adjust-quantity`, `add-list-item`, `remove-list-item`, `move-list-item` e `update-list-name`; a ficha pública e a ao vivo não passam a prop e continuam somente leitura. O cabeçalho da seção no `KamiSheetView` alinha largura (`8/12`), o toggle `EDITAR`/`CONCLUIR` e o tipo na mesma linha: os três usam 22px de altura e mono de 10px, e as caixas de largura e toggle têm `min-width: 56px`; o override de tipografia do painel não se aplica ao tipo. Largura e tipo só aparecem com `editable` (canvas da `ESTRUTURA`); na prévia, na ficha pública e na ao vivo ficam ocultos, restando apenas o toggle da descrição.
- Inspetor da `ESTRUTURA`: grupos (`LARGURA DA SEÇÃO`, `GRADE DA SEÇÃO`, `ATRIBUTOS`, `ORDEM DAS SEÇÕES`) com título em `--kami-accent`, nomes de atributo em 13px, dicas em 12px e coluna de 340px a partir de `1200px`, com rolagem interna. A lista de atributos sempre exibe largura e altura em campos numéricos (`1..colunas` e `1..rows`, com clamp no `change`); com `rows` em AUTO só o campo de altura fica desabilitado (com `title` explicando), e o de largura continua funcionando.
- Modal de `CONFIGURAÇÕES` da ficha (`/:userId/ficha/:sheetName`): substitui o botão destrutivo do header e concentra as ações administrativas: `COMPARTILHAMENTO` (ficha pública, senha opcional e copiar link) e `EXCLUIR FICHA` com confirmação dupla. Abre com foco no dialog e fecha por `Esc`, backdrop ou `FECHAR`. A exclusão de ficha IRT remove os vínculos `irt_sheets` antes de apagar a ficha.
- Seção de descrição (D3.1, `type: 1`): um único texto multilinha, sem grade de atributos. Por baixo ela guarda no máximo um atributo de texto (`name` oculto), aceita vazio e até 4096 caracteres (`SHEET_DESCRIPTION_MAX_LENGTH`), enquanto o texto de seção padrão continua obrigatório e limitado a 1024 (`SHEET_TEXT_MAX_LENGTH`); os dois limites vivem em `shared/constants/sheet.ts` e são aplicados no Zod por tipo de seção e na validação do rascunho. No editor o modo `EDITAR` mostra um `textarea` sempre editável com contador e sem `+ ATRIBUTO`, o inspetor esconde colunas/larguras de atributo e o posicionamento exibe uma nota em vez da lista. No render compartilhado (`KamiSheetView`) com `adjustable` — canvas `ESTRUTURA` e prévia — o cabeçalho da seção ganha o mesmo atalho `EDITAR`/`CONCLUIR` dos atributos de lista, que troca o parágrafo pelo `textarea` e emite `update-description` para o rascunho, sem exigir trocar para o modo de edição. Seções legadas com mais de um atributo continuam renderizando como grade até o usuário clicar em `CONVERTER EM TEXTO`, que junta `Nome: valor` com linha em branco e falha se o resultado passar de 4096 — nada é convertido automaticamente. No `textarea` da descrição, `Enter` e `Alt+Enter` sempre inserem quebra de linha: o atalho de teclado da seção só reage quando a própria seção está focada, nunca a partir do campo. O renderer emite o parágrafo quando há exatamente um atributo de texto e `DESCRIÇÃO VAZIA.` quando não há nenhum.
- Seção de cabeçalho (`type: 2`): título e subtítulo fixos no topo, imagem opcional à direita e grade de atributos livres abaixo. Os papéis ficam em `sheet_layout.header` (`title`, `subtitle`, `image`, `imageWidth`, `titleSize`) apontando para atributos comuns de texto/imagem, então o JSON que o bot lê não muda. `imageWidth` é 1–12 (padrão 4) e o título nunca quebra: o componente reduz a fonte a partir de `titleSize` (32–96, padrão 56) até 18px e usa elipse se ainda não couber. Sem imagem (valor vazio), a coluna direita some e a grade ocupa a largura toda; abaixo de 900px empilha. O editor cria `Título`, `Subtítulo` e `Imagem` ao escolher o tipo e mantém os demais atributos como grade livre; não há conversão de seções antigas.
- Status, galeria e tabela (D3.2): uma seção de status (`type: 3`) guarda um único atributo `type: 5` com `{ items: [{ id, name, color, blink, active, icon }] }` — até 32 cards grandes que preenchem a seção, nome 1–32, cor `#rrggbb`, `id` estável de até 16 caracteres e `active` salvo na ficha. `icon` é uma URL de imagem opcional (vazia usa um anel genérico na cor do status); a imagem ou o anel crescem dentro do card e ficam coloridos/acesos quando o status está ativo. No render cada card vira toggle apenas com `adjustable` (editor/prévia) e emite `toggle-status`, enquanto a ficha ao vivo mostra só o estado. A galeria (`type: 4`) usa as imagens comuns (`type: 2`) e ocupa de 1 a 6 colunas (`SHEET_GALLERY_COLUMNS_MAX`), com `span` por imagem em `sheet_layout` (padrão 1) para respeitar proporções diferentes; a imagem mantém a proporção natural, abre lightbox com teclado (`Esc`, `←`, `→`) e botões físicos de anterior/próxima/fechar, e a seção não usa `rows`/`dense`. Qualquer outro atributo de imagem (inclusive a imagem do cabeçalho) abre o mesmo lightbox com um único item, sem carrossel, e o botão de fechar fica alinhado ao canto superior direito da imagem. A tabela (`type: 5`) guarda um único atributo `type: 6` com `{ columns: string[], rows: string[][] }` — 2–8 colunas, até 100 linhas, coluna 1–32 e célula até 128 caracteres, só texto nesta etapa. Essas seções não usam a grade de atributos; ao escolher status/tabela o editor cria o bloco especial e remove os demais atributos mediante confirmação, e ao sair do tipo remove o bloco depois de confirmar. A validação do Zod, a normalização e a validação do rascunho aplicam os mesmos limites, incluindo a URL do ícone. No `POSICIONAMENTO`, seções que não recebem atributos (descrição, status, tabela e macro) mostram uma nota explicando o bloco único e ficam bloqueadas: o card não aceita drop e a seção não aparece como destino no seletor `→ SEÇÃO`. A galeria só aparece como destino para atributos de imagem, tanto no seletor quanto no arraste.
- Mobile, ícones e navegação (D3.3): `KamiIcon` centraliza SVGs 24x24 com `currentColor` e `aria-hidden`, substituindo os ASCII do editor e do `KamiSheetView`; ações destrutivas usam lixeira e fechar usa `x`. Em até `900px` o editor usa uma barra inferior fixa (SALVAR, descartar, prévia e configurações) e esconde as ações duplicadas do topo; o conteúdo recebe `padding-bottom` com `safe-area`. O `POSICIONAMENTO` vira duas faixas por atributo (nome/tipo e ações/seletor), sem `draggable` no toque. A navbar do painel usa ícone + label em pills no desktop e cinco abas curtas no mobile, desaparecendo dentro do editor. Os diálogos usam `app/utils/dialog.ts`: contador de locks para o scroll do documento, foco preso no Tab/Shift+Tab e retorno do foco ao gatilho; vale para CONFIGURAÇÕES, AJUSTES DA BARRA, PRÉVIA e lightbox. A galeria só aparece como destino para atributos de imagem, tanto no seletor quanto no arraste.
- Modo leitura do dono (D4.1): `/:userId/ficha/:sheetName?ver=1` renderiza o `KamiSheetView` no modo documento com o rascunho atual, sem o header do editor, sidebar, inspetor ou barra de ações; os atalhos do componente (`adjustable`) ficam ligados e editam a ficha direto na leitura (barra com passo, lista com editar/quantidade/adicionar/remover/mover, descrição com editar e status com alternar), com salvamento automático em debounce de 700 ms e flush ao sair da leitura. O cabeçalho enxuto tem `EDITAR`/`FICHAS`, aviso de alterações não salvas e estado `SALVANDO...`/`SALVO AUTOMATICAMENTE.`; o sucesso some após 3s e erros vão para o toast. `Ctrl+Shift+V` alterna leitura/edição (ignorado enquanto o foco está em campo de texto) e `Esc` sai; a antiga prévia em modal foi removida. A rolagem é restaurada ao voltar.
- Fichas públicas (D4): `/:userId/ficha/:sheetName` é a URL única do editor e da visão pública; o dono autenticado vê o editor/leitura e os demais veem a ficha sem login quando `sheets.is_public` está ligado. `/ficha/:userId/:sheetName` e `/fichas/:id` respondem `302` para a URL canônica; `/fichas/:id` inclui `?id=` para preservar duplicados históricos. Ficha privada ou inexistente responde `404` sem revelar a diferença. Senha opcional em `sheets.sheet_password` é aceita em bcrypt (novo, custo 12) ou texto puro legado (somente leitura; rehash pendente de autorização do bot). `GET /api/ficha/:userId/:sheetName` responde `401` com `sheet_password_required` enquanto não houver o cookie `kami_ficha_<sheetId>`, assinado por HMAC com `SESSION_SECRET`, `HttpOnly`, `SameSite=Lax`, `path=/` e TTL de 1 hora; `POST /api/ficha/:userId/:sheetName/acesso` valida a senha com rate limit de 10 tentativas por 15 minutos por IP e ficha. O dono publica, troca/remove a senha e copia a URL da aba por `PATCH /api/fichas/:id/publicacao` (`version`, `isPublic`, `password?`; omitir mantém, `null` remove). Nomes duplicados históricos usam `?id=` para desempatar; a listagem e a criação usam o mesmo construtor `shared/utils/sheet-url.ts`, e renomear no editor atualiza a barra de endereço. A página pública reutiliza `KamiSheetView` em modo documento, sem controles, com `noindex, nofollow`, `X-Robots-Tag` e `Cache-Control: private, no-store`; o layout é escolhido no próprio componente (painel para o dono, padrão para o público). Fichas públicas ficam fora do sitemap. Para o preview de link, a visão pública expõe `og:title` com o nome da ficha, `og:description` com o criador, `og:image` com a primeira imagem http(s) da ficha (ou a logo 256 como fallback), `og:url` canônico e `twitter:card=summary`; ficha com senha sem cookie não recebe os dados da ficha nos metadados. Fichas com seção Macro só entregam ao visitante documentos de macros públicos e acessíveis (sem senha ou com cookie `kami_macro_<id>` válido via `hasMacroAccess`); o hash de senha é lido só internamente para a checagem e nunca serializado. Macro privado ou com senha sem cookie vira seção protegida/indisponível na ficha pública (placeholder “Este macro é privado ou tem senha e não está disponível nesta ficha pública.”), sem botões nem código; o dono vê sempre os documentos nas rotas autenticadas e o modal de CONFIGURAÇÕES avisa quais macros não serão exibidos nem clonados ao publicar. A execução é somente do dono; o visitante assiste em tempo real e o clone da ficha pública só copia macros públicos e acessíveis (transação com aviso, cota sobre os clones efetivos, contagem de omitidos e `missing` no clone).
- Nunca confie em id de usuário, papel ou empresa enviados pelo cliente; derive da sessão no servidor.
- Rotas privadas recebem `noindex` e `Disallow` no `robots.txt`.
- Recuperação de senha: `/esqueci-senha` e `/redefinir-senha` (`noindex`, `private, no-store`) com `POST /api/auth/forgot-password`, `POST /api/auth/reset-password/validate` e `POST /api/auth/reset-password`, sempre genéricos para não revelar a existência da conta. O link leva o token no fragmento `#token=` (nunca em query string); token de 32 bytes guardado só como SHA-256 em `action_tokens` (`kind = password_reset`, TTL de 24 h, uso único, consumo atômico na mesma transação da troca de senha, que invalida os demais tokens do usuário e apaga `site_sessions`; sockets são desconectados e o cookie de sessão é limpo). Tabelas genéricas `rate_limits` e `action_tokens`, sem prefixo `site_`, compartilháveis com o bot: `emails:daily` (100/dia UTC), `emails:monthly` (3.000/mês UTC), `password_reset:email:<sha256>` (2/dia UTC, inclusive para e-mail inexistente/sem senha bcrypt para evitar enumeração), com UPSERT atômico e `blocked_until` compartilhado quando o Resend responde 429 (`daily_quota_exceeded`, `monthly_quota_exceeded` ou `rate_limit_exceeded`). O envio é inline via Resend com timeout e sem outbox/retry; falhas e quotas vão para o logger e o snapshot de quota fica em `rate_limits.metadata`. Ao atingir o limite, a UI encaminha ao suporte no Discord. O envio só é habilitado com `NUXT_PUBLIC_ENVIRONMENT=production` e `NUXT_PUBLIC_SITE_URL` `https://`; sem `RESEND_API_KEY`/`EMAIL_FROM` ou fora de produção, o site sobe normal e `forgot-password` responde `503`, e o restante do fluxo continua válido para tokens já emitidos.
- Guard anti-scanner: limiares únicos em `server/utils/abuse-limits.ts` com três níveis separados e sem sobreposição — agressivo (scanner: 10/10 min, com `404` direto e log suprimido; assinatura por caminhos exatos/probes conhecidos), moderado (404 comum fora da assinatura: 30/5 min **e** pelo menos 20 caminhos 404 distintos, para pegar varredura de paths sem bloquear URL errada repetida) e genérico (180/min, incluindo os 404 comuns, sem gerar strike). `server/middleware/threat-guard.ts` passa o método HTTP ao guard: GET/HEAD em endpoints POST-only reais (`login`, `logout`, `register`, `forgot-password`, `reset-password`, `reportar` e mutações de `conta`) conta como 404 comum, nunca como scanner duro; GET legítimos como `/api/auth/session`, `/api/conta` e `/api/conta/discord` ficam livres. O bloqueio é `429` por 10 min ao estourar o limite de scanner ou o de 404 comum, com bloqueios temporários em memória por processo (IP canônico, IPv6 agrupado em `/64`). Requisição de usuário autenticado ignora bloqueios persistentes/temporários, scanner e contagem de 404, caindo apenas no limitador genérico de 180/min compartilhado por IP. Crawler verificado (`server/services/verified-crawler.service.ts`) por feed oficial de IPs cacheado (Google/Bing/Apple) ou FCrDNS validado, sempre com UA coerente, é isento de scanner/404/bloqueios, mas continua sujeito ao limitador genérico; falha de feed/DNS não isenta. `User-Agent` é só telemetria (`ua_class` limitada em `request-metadata.ts`), nunca critério de isenção. Bloqueios persistentes ficam em `rate_limits` com id `abuse:ip:<sha256>` (strikes de 3 em 7 dias escalam para 24 h, 7 dias e 30 dias, sem migration) e cache em memória sincronizado entre instâncias por `serverSideEmit` do Socket.IO (`abuse.blocklist.changed`, sem expor a clientes) mais refresh a cada 5 min; a limpeza horária remove linhas inativas com mais de 90 dias. O IP vem de `CF-Connecting-IP`/headers do proxy, confiável só com a origem fechada (Nginx na frente/Cloudflare Tunnel). O abuse guard pode ser desligado em runtime com `ABUSE_GUARD_ENABLED=false`, rejeitado quando `NODE_ENV=production`; o E2E local usa esse bypass para rodar toda a suíte a partir de `127.0.0.1`. Os logs de bloqueio temporário e persistente incluem o IP e o `ip_hash`; requisições suprimidas continuam só no stdout local em debug, com amostra remota limitada em `abuse.guard.suppressed_sample` (sem UA cru).
- Privacidade e LGPD: `/configuracoes` oferece baixar o relatório de dados e excluir a conta mediante senha atual e confirmação `EXCLUIR`. `POST /api/conta/dados` (same-origin, sessão, rate limit 5/hora, `privacy.data_exported`) devolve JSON com perfil, fichas, vínculos IRT, macros (`site_macros`, sem `password_hash`), configuração, anúncios vistos, moderação, sessões (sem `token_hash`), códigos (sem `code_hash`), merges e logs; nunca inclui `password`, `sheet_password`, hashes de sessão/tokens. `POST /api/conta/excluir` (same-origin, sessão, senha, rate limit 5/15 min) executa transação com `SELECT ... FOR UPDATE` e apaga `irt_sheets`, `sheets`, `site_macros`, `users_config`, `blocked_users`, `announcements_seen`, `site_sessions`, `site_sync_codes`, `action_tokens`, `site_account_merges`, `logs`, bucket de e-mail em `rate_limits` e `users`; não apaga `abuse:ip:%`/contadores globais; limpa o cookie de sessão e desconecta sockets. Logs técnicos remotos permanecem por até 90 dias. Toda tabela nova com `user_id`/FK para `users` precisa entrar na exclusão de conta em `privacy.service.ts` e na lista de grants da migration correspondente para a role de runtime efetiva (`kami_app`/`kami_prod`).
- `kami_app` tem o mínimo de privilégios; `DELETE` em `users` só entra com o fluxo acordado com o bot.

### 3.6 Receita: novo endpoint público

1. Declare o contrato em `shared/types/` (ou reutilize o existente).
2. Crie/estenda o serviço com validação, query parametrizada, cache e fallback.
3. Crie `server/api/<name>.get.ts` com status, `cache-control` e tipo de retorno.
4. Cubra o serviço em `tests/unit/` e o contrato em `tests/e2e/` quando a rota for pública.
5. Se a rota for indexável, inclua no `sitemap.xml` e teste `robots.txt`/sitemap.

### 3.7 Contrato do sistema de macros

- **Documento x seção:** o documento Macro é a única unidade de autoria, fica em
  `site_macros` (exclusiva do site) e é listado/editado em `/macros` e
  `/macro/:userId/:macroName`. Como na ficha, a página do macro escolhe o layout pelo
  `isOwner`: o dono autenticado roda no layout `painel` (topbar autenticada com `PAINEL` e
  `SAIR`, abas do painel com `MACROS` ativo e `main.site-painel-conteudo`, sem padding duplicado graças a
  `.site-macro-pagina--painel`) e o visitante no layout `default` (topbar pública). A ficha não guarda o programa: a seção `type: 6` (Macro)
  referencia um documento inteiro do próprio dono por um único atributo `type: 7` com
  `{ macroId }`; uma seção = um documento. Referência só é aceita para documento próprio
  (editar pela ficha propaga para os demais usos). Documento inexistente não invalida o save
  da ficha: o `macroId` permanece e a UI mostra “macro não existe mais”.
- **Edição de botões pela ficha:** no painel da seção Macro do editor da ficha, o dono pode
  adicionar e editar botões sem sair da ficha (`ADICIONAR BOTÃO`/`EDITAR` em `KamiMacroSectionView`
  com `editable`, incluindo os ícones de mover para cima/baixo, duplicar e excluir com
  confirmação, que também salvam direto no macro via PATCH com versão). O
  `KamiMacroButtonEditorModal` abre com `hasSheet`, usando as seções e
  atributos do rascunho atual da ficha (inclusive alterações não salvas, excluindo a própria
  seção Macro e atributos tipo 7) e o `TESTAR` do editor de blocos executa sobre esse mesmo
  rascunho; na página avulsa do macro o editor continua sem ficha (`TESTAR` sem ficha e ações de
  atributo desabilitadas). Ao abrir, o editor busca `GET /api/macros/:id` para documento e
  `version` atuais; salvar o botão faz `PATCH /api/macros/:id` e grava direto no macro (vale
  para todas as fichas que o usam), atualizando o binding local, enquanto o `SALVAR` da ficha
  continua gravando a seção/referência e o rascunho. Conflito `macro_conflict` mantém o modal e
  o rascunho da ficha, refaz o GET, reaplica pelo `id` do botão e pede nova tentativa (não
  recarrega a ficha nem recria botão excluído em outra janela). Nome, compartilhamento e
  exclusão do macro ficam na página do macro, alcançada por `ABRIR MACRO`. O bloco `SE/SENÃO`
  nasce com condição de comparação (`resultado >= 0`; a variável `resultado` vale 0 quando ainda
  não foi definida, em vez de falhar por variável não definida), não com booleano fixo. O bloco
  `REPETIR ENQUANTO` nasce com condição falsa.
- **Tempo real de macros:** o dono autenticado assina a sala `macro-{id}` via
  `macro.subscribe`/`macro.unsubscribe` (o servidor valida a posse com `macroService.hasMacro`,
  uma consulta leve sem carregar/parsear o documento, aplica rate limit por usuário
  compartilhado entre sockets, recusa em `macro_not_found`/`invalid_macro`/`rate_limited`, limita
  a 100 assinaturas ativas ou pendentes por socket e nunca aceita socket público nessa sala;
  assinaturas pendentes canceladas no unsubscribe não deixam o socket na sala). O serviço
  `macro.service.ts` emite `macro.updated`/`macro.deleted` após `PATCH /api/macros/[id]`,
  `PATCH .../publicacao` e `DELETE /api/macros/[id]`, com `id`, `resourceId`, `userId`,
  `version` e `name` (sem documento/senha; a exclusão leva o nome para o contrato do evento). A
  página do dono em `/macro/:userId/:macroName` entra na sala do seu macro e refaz
  `GET /api/macros/:id` ao receber evento; o refresh é adiado (e reexecutado depois) enquanto o
  editor de botão, o sheet de compartilhamento, a renomeação ou um salvamento estiver em
  andamento, evitando sobrescrever rascunho local com versão nova; renomeação atualiza a URL e
  exclusão vira `MACRO NÃO ENCONTRADO` fechando overlays e liberando locks/focos. A página da
  ficha do dono entra nas salas dos macros referenciados no rascunho, atualiza
  `macroBindings` pelo `GET` canônico sem tocar no rascunho da ficha (conflito do editor de
  botão continua tratado pelo 409), enfileira novos eventos recebidos durante um refetch,
  marca `missing` em `macro.deleted` e sincroniza assinaturas ao trocar/importar/remover
  macros (bindings órfãos são podados) e ao reconectar. Visitantes de ficha/macro público não
  entram na sala do dono.
- **Banco:** `site_macros` tem `id`, `user_id` (FK `users`), `macro_name`, `document` JSONB,
  `is_public`, `password_hash` (bcrypt custo 12), `last_use` (versão otimista, como
  `sheets.last_use`) e `created_at`, com unicidade `(user_id, macro_name)` e índice por
  `user_id`. A migration `20261222190000_site_macros` dropa a tabela legada `macros` (sem
  backup, decisão do dono), cria `site_macros` e concede DML/sequence à role de runtime
  (`kami_app`/`kami_prod`). Exportação/exclusão LGPD, merge do Discord e painel usam
  `site_macros`. Referências vivem no JSON das fichas e execuções não têm histórico em banco.
- **Limites (`shared/constants/macro.ts`):** `MACRO_LIMIT_FREE = 100` documentos no plano
  gratuito (premium ilimitado), `MACRO_BODY_MAX_BYTES = 512_000`, nome 1–64 (sem
  `/ \ ? #` nem controle), botão 1–48, até 50 botões, 400 blocos por botão, 16 níveis de
  aninhamento, 64 variáveis, fórmula até 200, texto 4096, senha 8–64 na criação/alteração
  (senhas legadas curtas seguem verificáveis no acesso),
  `MACRO_EXECUTION_TIMEOUT_MS = 5000`, `MACRO_EXECUTION_MAX_STEPS = 10_000`,
  `MACRO_LOOP_MAX_ITERATIONS = 1000`, `MACRO_TRACE_MAX = 500`,
  `MACRO_REALTIME_EVENTS_PER_SECOND = 30`, `MACRO_REALTIME_TRACE_CHUNK_MAX = 60`,
  `MACRO_REALTIME_SOCKET_MAX_BYTES = 1 MiB` e `MACRO_REALTIME_FINISHED_MAX_BYTES` derivado do
  buffer do socket (1 MiB menos a folga do envelope). O schema de término
  (`server/schemas/macro-execution.ts`) deriva os limites das constantes do interpretador/dados:
  até 100 termos, faces até 100000 (número puro), até o máximo de mudanças dedupadas da ficha,
  `before`/`after` até o maior valor formatado legítimo (lista completa) e teto de bytes acima.
- **API e serviços:** `/api/macros/**` (index GET/POST, `limite`, `[id]` GET/PATCH/DELETE,
  `[id]/uso`, `[id]/duplicar`, `[id]/publicacao`, `[id]/clonar`),
  `/api/macro/[userId]/[macroName]` GET (+ `/acesso` POST) e
  `POST /api/ficha/[userId]/[sheetName]/clonar`. Serviços: `macro.service.ts` (CRUD, cota,
  versão, compartilhamento, clone, uso), `public-macro.service.ts`, `macro-errors.ts`,
  `sheet-clone.service.ts` (clone transacional de ficha pública), `schemas/macro.ts`,
  `schemas/macro-execution.ts`, `utils/macro-access.ts` (cookie HMAC
  `kami_macro_<id>`, TTL de 1 h) e `utils/macro-write-limit.ts`.
- **Execução:** sempre no navegador, em Web Worker (`app/workers/macro-executor.worker.ts`)
  via `app/utils/macro-execution.ts`; `Worker.terminate()` garante timeout e cancelamento.
  O interpretador (`shared/macros/interpreter.ts`) é puro, atômico sobre cópia da ficha e
  nunca roda no servidor; blocos que dependem de ficha falham em documento avulso. Dry-run
  sempre: no editor o modal aplica no rascunho (o SALVAR da ficha persiste) e no modo leitura
  do dono (`?ver=1`) salva direto. O visitante de ficha pública só assiste à execução via
  websocket (`macro.execution.started/step/finished`, sem estado persistente) quando o macro é
  público e acessível (sem senha); macro privado ou com senha nunca é reemitido para a sala
  pública, e o visitante só vê valores novos depois do SALVAR do dono. Macro público avulso executa localmente, sem websocket, e o
  código do botão é visível/copiável por qualquer pessoa com acesso.
- **Clone e exclusão:** clonar sempre cria documento novo privado em `/macros`, sem senha, e
  conta cota (nome padrão `Ficha - Seção`, com sufixo em colisão). Clone de ficha pública só
  copia macros públicos e acessíveis (sem senha ou com cookie `kami_macro_<id>` válido,
  passado pelo endpoint via `hasMacroAccess`); macros privados, com senha sem cookie ou
  ausentes viram referência `missing` no clone, não consomem cota e são contados em
  `omittedMacros` na resposta; o modal de clonagem distingue copiados e protegidos, e a
  publicação da ficha avisa no modal de CONFIGURAÇÕES. A transação mantém lock
  (`SELECT ... FOR UPDATE` no usuário), valida cotas de fichas e de macros sobre os clones
  efetivos; se faltar cota, nada é criado. Excluir documento referenciado sem confirmação
  responde `409 macro_in_use` com a lista de fichas; a exclusão revalida referências dentro
  da transação após o lock da linha, e o PATCH da ficha trava os macros referenciados com
  `FOR KEY SHARE` na mesma transação antes do UPDATE para serializar a corrida. Após confirmar,
  as seções passam a mostrar “macro não existe mais”. Remover seção/ficha não apaga documentos.
- **Compartilhamento e segurança:** macro pública por link, sem busca/listagem pública, com
  senha opcional (mínimo de 8 na criação/alteração; legadas curtas seguem aceitas no acesso)
  e cookie de acesso; `401 macro_password_required` sem cookie. O preview do macro público
  expõe `og:title` com o nome, `og:description` com o criador, `og:image` `/og/macro.png`,
  `og:url` canônico e `twitter:card=summary_large_image`; sem detalhe carregado (senha,
  privado, inexistente ou dono) não há Open Graph nem canonical. A política vale em qualquer
  rota: ficha pública e clone só expõem macro público e acessível, com comunicação explícita
  ao usuário. `/macros` é privada (sessão, `noindex`, `Disallow: /macros` no `robots.txt`);
  `/macro/**` é pública/editor com `X-Robots-Tag: noindex, nofollow`,
  `Cache-Control: private, no-store`, `Disallow: /macro/` no `robots.txt` e fora do sitemap.
  Escrita de macro tem rate limit de 300/min por usuário; senha pública, 10 tentativas/15 min
  por IP+macro em memória e teto global persistido de 100/15 min por macro em `rate_limits`.
  Em `set_image`, URL com query/hash é recusada e expressão que depende de `attr` é rejeitada
  (resíduo: proveniência via variável derivada de `attr` não é rastreada). Eventos de execução
  são validados com Zod (limites derivados do interpretador, teto de bytes compatível com o
  buffer do socket e rate limit por usuário compartilhado entre sockets), só o dono autenticado
  da ficha publica; o servidor mantém registro efêmero em memória por `executionId` (teto de
  2.000 entradas e de 20 execuções ativas por usuário por processo, somando todos os sockets
  daquela instância — com as duas VPS, até 40 efetivas para um mesmo usuário; no `disconnect`
  do socket as execuções iniciadas por ele são descartadas; o `started` revalida que a
  execução continua ativa após a checagem assíncrona da ficha; com o teto global cheio de
  ativas,
  um novo `started` é recusado em vez de expulsar execuções alheias e só entradas finalizadas
  são desalojadas; `step`/`finished` sem
  `started` prévio ou `finished` repetido = `invalid_payload`) e reemite para `sheet-{id}` e,
  só quando ficha pública **e** macro público sem senha, `public-sheet-{id}`; logs de domínio (`macro.*`) levam apenas
  IDs/contagens/status, sem conteúdo das instruções. A origem do socket confia no header
  `host` direto (não em `x-forwarded-host`, limpo no Nginx).
- **Mobile:** o editor de botão (`MacroButtonEditorModal`, criar/editar, abas FÓRMULA/VISUAL/CÓDIGO JSON) ocupa 100% da viewport (`100vw × 100dvh`, `site-macro-modal--editor`) em qualquer largura, como página no mesmo componente/diálogo; abaixo de 720px usa corpo único rolável (`.site-macro-editor__corpo` com `overscroll-behavior: contain`), topo e rodapé fixos com `env(safe-area-inset-bottom)` e ações de 44px, enquanto acima de 720px mantém o layout de duas colunas no painel visual com a área de conteúdo rolando e o rodapé fixo. No editor visual mobile, a barra local mostra contagem/variáveis e `TESTAR`; cada bloco é uma linha de resumo recolhida (título + valores atuais) com largura fixa de 100% da coluna, recolhido ou expandido, e só um bloco abre por vez (`site-macro-bloco--aberta`), com ramos `SE`/`SENÃO` também exclusivos (`site-macro-receita__faixa--aberta`); o menu de três pontos de cada bloco abre `AÇÕES DO BLOCO` em `KamiActionSheet` (mover, duplicar, excluir), `+ ADICIONAR BLOCO` abre a paleta de ações, os limites ficam em uma linha e o rodapé fixo mantém `CANCELAR`/`SALVAR BOTÃO`. A alça de arraste aparece só acima de 720px (no mobile, reordenar é pelo menu); ao abrir a paleta, um bloco ou um ramo, o corpo rola até o conteúdo; o feedback de `TESTAR` fica em caixa própria rolável de até 190px e o card `O BOTÃO VAI FAZER` (mesmo resumo do desktop, sem segundo `TESTAR`) fecha a pilha abaixo de `ADICIONAR BLOCO`. O seletor de operador do comparador compacto usa aparência própria (`appearance: none` e chevron desenhado) e 72px no mobile para o operador ficar sempre visível. O `<meta name="viewport">` inclui `interactive-widget=resizes-content`: com o teclado virtual aberto o layout viewport encolhe junto com o `visualViewport`, então `100dvh` e o rodapé do editor continuam visíveis acima do teclado. Em altura ≤560px (celular em paisagem, mesmo com largura >720px) o editor usa o mesmo layout de página única com corpo rolável e rodapé fixo; ao editar um botão existente o foco inicial fica no diálogo (sem abrir o teclado automaticamente), e só o botão novo foca o campo de nome. Acima de 720px o editor visual mantém os blocos expandidos, os quatro ícones de ação por bloco e o painel lateral `O BOTÃO VAI FAZER`/`TESTAR`; no desktop, `ESCOLHER O QUE ACONTECE` continua visível no lugar de `ADICIONAR BLOCO`. Na página do dono em `/macro`, ≤720px o painel de compartilhamento vira sheet inferior aberto pelo chip `PRIVADO`/`PÚBLICO` (estado salvo/pendente, toggle, senha, `CANCELAR`/`SALVAR`), o cabeçalho mantém `COPIAR LINK` e o menu de três pontos abre `AÇÕES DO MACRO` com `EXCLUIR MACRO`, a seção `BOTÕES` ganha `+ ADICIONAR` no topo e cada cartão mantém `EXECUTAR`/`EDITAR` visíveis com as demais ações (`CÓDIGO JSON`, `COPIAR CÓDIGO`, mover, duplicar, excluir) em `AÇÕES DO BOTÃO`; acima de 720px a página mantém o painel de compartilhamento e todas as ações inline. `KamiActionSheet` (`site-macro-folha`) teleporta para o body, usa o fundo `.site-macro-fundo`, bloqueia o scroll, prende o foco e fecha por `Esc`/backdrop com `utils/dialog.ts`. Os demais modais de macro e exclusão continuam como diálogo/sheet no mobile (importador até `92dvh`), com ações e confirmações de 44px; o retorno `FICHAS` do editor de ficha e o `VOLTAR` dos tutoriais têm alvo mínimo de 44px. Na execução de macro, o rodapé de ações tem altura fixa de 92px (duas linhas de 44px) em até 560px: com três ações da ficha, `EXECUTAR NOVAMENTE` ocupa a primeira linha e `DESCARTAR`/primária dividem a segunda; o visitante, que só vê `FECHAR`, mantém uma linha. Os botões do rodapé não refazem o fade a cada reexecução, então `EXECUTAR NOVAMENTE` não redimensiona nem pisca o modal; acima de 560px as ações seguem em uma linha de 44px. Não há rotas novas para os modais: nos overlays com estado/perda (`KamiActionSheet`, editor de botão, importador, código JSON, execução, clonagem, modal de reporte e sheet de compartilhamento do macro dono) o botão voltar do Android fecha só o overlay por armadilha compartilhada `pushState`/`popstate` (`app/utils/history-trap.ts`): a entrada preserva o `history.state` do router e recebe `__kamiTrapId`; `release()` só chama `history.back()` quando a entrada atual ainda é a do trap (navegação SPA que desmonta o overlay não é desfeita); `onBack` pode devolver `false` para recusar o fechamento e rearmar a entrada (usado durante envio/execução em andamento); overlays aninhados são LIFO e liberar um overlay que não é o topo apenas o remove da pilha (invariante: não fechar por baixo). Na seção Macro do editor de ficha em até 720 px, os botões de texto (`EXECUTAR`/`EDITAR`/`CÓDIGO`/`COPIAR`) ocupam a primeira linha e os ícones de mover/duplicar/excluir a segunda, com alvos de 44 px também nas confirmações e nas ações `ADICIONAR BOTÃO`/`TROCAR MACRO`/`ABRIR MACRO`. Os links de ajuda de tutorial dentro do editor de botão e do modal de reporte abrem em nova aba (`target="_blank"` + `rel="noopener noreferrer"`, com aviso para leitor de tela) para preservar o rascunho; modais de confirmação simples ficam fora e o botão voltar segue saindo da página neles.
- **Ícones:** controles e indicadores visuais do editor de macro usam `KamiIcon` (SVG 24x24 com `currentColor`), como o `+` dos botões de adicionar item/célula/linha/senão/ação/parte, os chevrons entre seção/atributo, as setas da dica de reordenação e o `→` de resultado; nada de glifos ASCII/Unicode (`+`, `›`, `→`, `↑`, `↓`) como ícone de botão. O seletor de itens da ficha (`+ ITEM` no `KamiSheetView`) segue o mesmo padrão.
- **Bot (`Kami-Bot-HTTP`):** não executa macros. Ao renderizar seção `type: 6`, deve exibir o
  aviso informativo “Seção de macros disponível apenas no site” sem quebrar o restante da
  ficha; remover o model/uso `macros` do espelho na próxima atualização e coordenar antes de
  enviar fichas com seção Macro via IRT.

## 4. Frontend

### 4.1 Estrutura do componente

- Sempre Options API. Proibido `<script setup>`, `ref()` e `reactive()` em `.vue`.
- Componentes puros usam `defineComponent`; páginas e componentes com `asyncData`/`head` usam `defineNuxtComponent`.
- `setup()` existe apenas para composables do Nuxt (`useHead`, `useRuntimeConfig`); estado continua em `data`.
- `asyncData` é tipado pela augmentation em `app/types/nuxt-async-data.d.ts`; mantenha esse arquivo.
- Ordem do arquivo: `<script lang="ts">` → `<template>`. Sem `<style>`: o CSS do site fica em `app/assets/css/site.css` e as classes de componente vêm de `kami.css`.
- Imports: `#app`/`vue` → `~~/shared` → `~/` → locais.
- Ordem dentro do `export default`:
    1. `name`
    2. `components`
    3. `emits`
    4. `props`
    5. `setup` (só Nuxt)
    6. `asyncData`
    7. `data`
    8. `head`
    9. `computed`
    10. `methods`
    11. lifecycle (`created`, `mounted`, `beforeUnmount`)
    12. `watch`
- Constantes de domínio ficam fora do `export default`, no topo do `<script>`.
- `inheritAttrs: false` + `v-bind="$attrs"` quando o componente controla o elemento raiz.
- `v-for` sempre com `:key` estável (id, slug, código), nunca o índice.
- Antes de criar componente, verifique `app/components/Kami/` (Button, Loading, EmptyState, Tag, Chip, Panel, Section, Stat e outros).

### 4.2 Props, estado, computed, methods e watch

```vue
<script lang="ts">
import { defineComponent, type PropType } from 'vue';
import { formatNumber } from '~~/shared/utils/formatting';

type StatState = 'ok' | 'warn' | 'danger' | 'dim';

export default defineComponent({
    name: 'KamiStat',
    props: {
        code: {
            type: String,
            required: true
        },
        label: {
            type: String,
            required: true
        },
        value: {
            type: [String, Number] as PropType<string | number | null | undefined>,
            default: null
        },
        unit: {
            type: String,
            default: ''
        },
        sub: {
            type: String,
            default: ''
        },
        status: {
            type: String as PropType<StatState>,
            default: 'ok'
        }
    },
    computed: {
        displayValue(): string {
            return this.formatValue(this.value);
        },
        valueClass(): string {
            return `site-estatistica__valor--${this.status}`;
        }
    },
    methods: {
        formatValue(value: string | number | null | undefined): string {
            if (value === null || value === undefined || value === '') {
                return '-';
            }

            return typeof value === 'number' ? formatNumber(value) : String(value);
        }
    }
});
</script>

<template>
    <article class="kami-stat site-estatistica">
        <span class="kami-stat__code">{{ code }}</span>
        <p class="kami-stat__label">{{ label }}</p>
        <p :class="['kami-stat__value', 'site-estatistica__valor', valueClass]">
            {{ displayValue
            }}<span
                v-if="unit"
                class="kami-stat__unit"
                >{{ unit }}</span
            >
        </p>
        <p
            v-if="sub"
            class="kami-stat__sub"
        >
            {{ sub }}
        </p>
        <div
            v-if="$slots.footer"
            class="kami-stat__foot"
        >
            <slot name="footer"></slot>
        </div>
    </article>
</template>
```

Regras:

- **Props:** tipadas, `required` quando não há padrão razoável, `PropType` para união/array/objeto, default-factory para objeto/array. Nunca mute prop.
- **`data()`:** sempre função; retorna estado novo. Flags de UI (`isLoading`, `isSubmitting`), erro (`errorMessage: ''`) e formulário dedicado. Não guarde valor derivado.
- **`computed`:** puro, síncrono, tipado; nada de efeito colateral. Se depende de prop/estado, é computed, não `data`.
- **`methods`:** verbo no infinitivo (`loadStatistics`, `handleSubmit`, `resetForm`). Fluxo assíncrono usa `try/catch/finally` e desliga a flag no `finally`. Erro de tela vira string; não use `console`.
- **`watch`:** só para efeito colateral (resetar formulário ao abrir, reagir à rota, limpar timer). `deep` apenas quando necessário; `immediate` explícito.
- **Eventos:** declare em `emits`; no template use kebab-case (`@select-stat`); payload tipado. `v-model` usa `modelValue` + `update:modelValue`.
- **Lifecycle:** remova listeners, timers e observers em `beforeUnmount`.
- Evite `v-html`. Se for inevitável, o conteúdo precisa ser controlado e sanitizado.
- Link externo usa `KamiButton` com `external`; se usar `<a target="_blank">` cru, inclua `rel="noopener noreferrer"` e o aviso `(abre em nova aba)` para leitor de tela.

### 4.3 Conteúdo e locales

- Um arquivo por locale: landing em `shared/content/landing/`, jurídico em `shared/content/legal/`; tutoriais em `shared/content/tutorials/pt-br/` com um `.tutorial.ts` por artigo e `index.ts` agregando na ordem de leitura (novo locale segue o mesmo desenho em `<locale>/`).
- A landing hoje tem só `pt-br.ts`; um locale novo entra como `en-us.ts` com o mesmo contrato, sem condicional de idioma espalhada no template.
- O tipo do conteúdo fica junto (`types.ts` no jurídico e nos tutoriais) e todas as traduções têm a mesma forma.
- Chaves em inglês; valores no idioma do locale. Não traduza string dentro do componente.
- PT-BR atende `/termos` e `/privacidade`; EN-US atende `/terms` e `/privacy`. Cada página declara `lang` no `<html>` e o link alternativo declara o `lang` do outro idioma.
- Tutoriais são conteúdo hardcoded tipado (`shared/content/tutorials/pt-br/`), sem tabela no banco: um `.tutorial.ts` por artigo, agregado por `pt-br/index.ts` na ordem de leitura (`slug`, `title`, `summary`, `tags`, `readingMinutes`, `sections`). Blocos conhecidos: `paragraph`, `steps`, `list`, `callout`, `code` (bloco de código com `label`/`language` opcionais, renderizado em `<pre>` focável) e `example`. Texto inline aceita apenas `**forte**` e `` `código` `` via `parseTutorialInline`, renderizado sem `v-html`. Todo tutorial sobre macros leva a tag `MACRO` e todo tutorial sobre fichas leva `FICHA`, além das tags específicas.
- A busca de `/tutoriais` é local e pura (`searchTutorials` em `shared/content/tutorials/search.ts`): ignora acentos e caixa, olha título, tags e conteúdo completo, devolve um resultado por artigo (prioridade título → tag → conteúdo), trecho destacável e contagem por campo. O artigo usa índice lateral de 220px e exemplo executável real (`runMacroExecution` em Web Worker, sem registrar histórico) no bloco `example`. Links contextuais para os artigos usam `KamiTutorialLink` (`.site-tutorial-link`, mesmo estilo sublinhado de `/macros`): heróis de `/painel`, `/fichas`, `/ao-vivo`, `/configuracoes` (incl. painel Discord), cadastro, página do macro, abas VISUAL e CÓDIGO JSON do editor de botão, modal de importar macro, configurações e estrutura da ficha, ficha pública, páginas do macro (dono e visitante) e modal de reportar problema — um link relevante por superfície, sem competir com as ações primárias. Todas as páginas de tutorial são indexáveis (`meta robots` e `X-Robots-Tag: index, follow`) e entram automaticamente no `sitemap.xml` pelo catálogo; `/sitemaps.xml` e `/sitemap_index.xml` são aliases do mesmo XML.
- Textos de tutoriais e mensagens ao usuário usam “macro” no masculino (“o macro”, “este macro”, “um macro”).
- A topbar do site tem dois modos deliberados. **Autenticado:** o layout público e o layout do painel exibem exatamente as mesmas ações de conta, nesta ordem: `ADICIONAR O KAMI`, `SUPORTE`, `REPORTAR PROBLEMA`, `PAINEL` (primário, `/painel`) e `SAIR` (perigo, `/sair`), com a mesma altura de botão (36px; 44px no mobile). No layout público (`links` preenchidos) a topbar mantém também a faixa inferior com a navegação completa (`INÍCIO`, `RECURSOS`, `MACROS`, `FICHA`, `COMO FUNCIONA`, `PERGUNTAS`, `TUTORIAIS`), com destaque de rota ativa também em `/tutoriais/:slug`; `INÍCIO` aponta para `/`, fica ativo na home e, clicado já na home, rola ao topo e limpa a âncora sem recarregar. O layout do painel (`links=[]`) não tem essa faixa (a navegação privada fica no `site-painel-nav` abaixo), mas compartilha as mesmas ações e alturas. **Visitante:** a topbar pública mantém `ADICIONAR O KAMI`, `SUPORTE` e `ENTRAR` na linha superior, mais a mesma navegação pública na faixa inferior. Abaixo de 960px o subtítulo some; em até 720px `ADICIONAR O KAMI`/`REPORTAR PROBLEMA` passam aos rótulos curtos (`ADICIONAR`/`REPORTAR`) para caber as cinco ações; em até 560px a topbar autenticada compacta em `marca + ADICIONAR + PAINEL + SAIR` (na pública, a navegação de sete links fica na segunda linha, rolável, com alvos de 44px e `TUTORIAIS` fixo à direita; sombra/peek indicam a rolagem e não há menu escondido) e `SUPORTE`/`REPORTAR PROBLEMA` saem da topbar e vão para o rodapé nos dois layouts (`.site-rodape__reportar`, com slot `report` no `KamiFooter`). A topbar de visitante continua com `marca + ADICIONAR + ENTRAR` na primeira linha.
- Consistência de controles nas páginas do site: todos os chips de status (`.kami-chip`, inclusive listas do painel, cards de fichas/macros, editor de ficha, modais de importação e landing) acompanham a altura e a tipografia dos botões pequenos (36px no desktop, 40px no mobile; 44px quando o grupo usa botões de 44px, como os selos da ficha pública); o `ABRIR →` das listas do painel usa a mesma altura/tipografia. Botões pequenos de navegação/linha ficam com 36px no desktop (40px no painel mobile; 44px em alvos móveis); ações primárias de página (`TESTAR`, `CLONAR MACRO`, `SALVAR`) têm 40px; ações de rodapé de modais (`CANCELAR`, `FECHAR`, `CONFIRMAR EXCLUSÃO`, `SALVAR BOTÃO`) têm 44px; campos de busca/filtro da lista têm a mesma altura dos botões de filtro; o input do formulário de renomear macro acompanha a altura dos botões `SALVAR`/`CANCELAR` (36px no desktop e 40px no mobile); a toolbar do editor de ficha usa linha de 36px para modo, inputs e ícones. A topbar de visitante também usa 36px nos botões pequenos.
- Texto editorial não fica no template. Rótulos curtos de interface podem ficar inline quando não são reutilizáveis.
- O aviso de revisão jurídica pendente (`legalReviewPending` em `shared/content/legal/types.ts`) é visível até a revisão humana; não remova sem validação editorial.
- Números e datas usam `Intl` em `shared/utils/formatting.ts`, com fuso `America/Sao_Paulo` e fallback `-`/`--:--:--`.

```ts
// shared/content/legal/pt-br.ts
export const termsPtBr: LegalDocument = {
    title: 'Termos de Uso',
    summary: 'As regras para usar o Kami no Discord e no site.',
    updatedAt: '28/10/2026',
    language: 'PT-BR',
    languageRoute: '/terms',
    languageLabel: 'READ IN ENGLISH',
    sections: [
        {
            title: '1. Sobre estes termos',
            paragraphs: ['Ao usar o Kami no Discord ou neste site, você concorda com estes termos.']
        }
    ]
};

// shared/content/legal/en-us.ts
export const termsEnUs: LegalDocument = {
    title: 'Terms of Use',
    summary: 'The rules for using Kami on Discord and on this website.',
    updatedAt: '2026-10-28',
    language: 'EN-US',
    languageRoute: '/termos',
    languageLabel: 'LER EM PORTUGUÊS',
    sections: [
        {
            title: '1. About these terms',
            paragraphs: ['By using Kami on Discord or on this website, you agree to these terms.']
        }
    ]
};
```

Funções puras de apresentação ficam em `shared/utils/formatting.ts`, sem estado e sem acesso ao DOM:

```ts
const defaultTimeZone = 'America/Sao_Paulo';

export function formatNumber(value: number): string {
    return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(value);
}

export function formatDateTime(value: Date | string | number, timeZone = defaultTimeZone): string {
    const date = value instanceof Date ? value : new Date(value);

    if (Number.isNaN(date.getTime())) {
        return '-';
    }

    return new Intl.DateTimeFormat('pt-BR', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone
    }).format(date);
}
```

Teste com datas ISO fixas e valide o fallback (`-`, `--:--:--`), não o fuso da máquina.

### 4.4 CSS e design system

- `app/assets/css/kami.css` é cópia do kami-design-system. **Nunca edite esse arquivo.** Atualizações vêm do design system e entram como substituição completa, com revisão do diff.
- `app/assets/css/site.css` é a camada do site: fontes WOFF2, tokens `--site-*` e layout da landing, erro e jurídico.
- Use token antes de valor literal: `var(--kami-accent)`, `var(--kami-text-muted)`, `var(--kami-line)`, `var(--kami-space-4)`, `var(--kami-font-display)`, `var(--site-max)`, `var(--site-gutter)`, `var(--site-font-prosa)`.
- Não renomeie classes existentes. Componente do design system usa `.kami-*`; composição do site usa `.site-*`. Classes novas seguem o bloco existente: `bloco__elemento--estado`.
- Não crie `<style>` em `.vue`. Layout novo vai para `site.css`; estilo de componente do design system vem de `kami.css`.
- Breakpoints existentes: `1500px`, `1080px`, `901px`, `900px`, `860px`, `720px`, `560px`, `480px`. Use-os em vez de inventar valores; teste 360 px e 1024 px. `1500px` (coluna de prévia) e `901px` (sidebar de seções) são específicos do editor.
- `@media (prefers-reduced-motion: reduce)` no fim do arquivo/bloco desliga transições e animações.
- Foco visível é obrigatório: use `:focus-visible` com `var(--kami-shadow-focus)`; não remova outline sem substituto.
- Fontes ficam em `public/fonts` com as licenças; o preload de Oswald SemiBold e Fira Code Regular está no `nuxt.config.ts`. Não adicione fonte sem o arquivo de licença.

### 4.5 Acessibilidade

- O primeiro elemento focável é o skip link `.site-pular`, apontando para `#content`; `<main id="content" tabindex="-1">` recebe o foco.
- Use landmarks: `header`, `nav` com `aria-label`, `main` e `footer`. Uma única `h1` por página e hierarquia de títulos sem pular níveis.
- Seções recebem nome acessível (`aria-labelledby` ou `aria-label`), como a faixa de estatísticas.
- Contraste mínimo AA com os tokens do design system; não use cor literal para texto.
- Toda imagem tem `alt` significativo, ou `alt=""` quando decorativa. Informe `width`/`height` para evitar salto de layout.
- Links externos abrem em nova aba com aviso textual para leitor de tela.
- Formulários têm `label` associado, erro ligado por `aria-describedby`, `aria-invalid` e aviso com `role="alert"` quando necessário.
- Modais (quando existirem) prendem o foco, fecham com Escape e devolvem o foco ao gatilho.
- Alvos de toque confortáveis (mínimo 44×44 px quando possível) e sem dependência de hover.
- Nada de `div` clicável: use `button`, `a` ou o componente com semântica correta.
- Respeite `prefers-reduced-motion` e não inicie animação automática.
- O E2E cobre Tab + Enter no skip link, `lang` correto, títulos e ausência de rolagem horizontal em 360 px.

### 4.6 SEO e head

- Toda página pública define `title`, `description`, canonical absoluto, Open Graph e Twitter card.
- Canonical e `og:url` usam a origem real da requisição (`useRequestURL().origin`), com barras finais removidas; a home termina em `/`. Assim o preview funciona em dev, túnel e produção, sem emitir `localhost` para o Discord.
- `htmlAttrs.lang` segue o locale da página: `pt-BR` ou `en-US`.
- OG image padrão: `/og/kami-site.png`, 1200×630, com `og:image:alt` e `og:image:type`.
- Preview de tutoriais e macros públicos usa os construtores de `shared/utils/link-preview.ts` (`tutorialPreview`, `tutorialsIndexPreview`, `macroPreview`) no mesmo formato Open Graph + Twitter card da home/ficha pública, com `useRequestURL().origin` para canonical e `og:url`:
    - Tutoriais: `og:type=article`, `og:title`/`<title>` `<título> - Tutoriais - Kami`, `og:description` = resumo, `og:image` = card próprio do artigo em `/og/tutoriais/<slug>.png` (índice em `/og/tutoriais.png`), `og:image:type=image/png`, `og:image:width=1200`, `og:image:height=630`, `og:image:alt`, `og:locale=pt_BR` e `twitter:card=summary_large_image` com `twitter:title/description/image`.
    - Macro público: componente renderless `KamiMacroPreviewMeta` dentro do ramo do visitante (só com `detail` carregado) define `og:type=website`, `og:title` `Macro "<nome>" - Kami`, `og:description` `Criado por: <usuário>. Macro compartilhado no Kami.` (sem criador: `Macro compartilhado no Kami.`), `og:image=/og/macro.png`, `og:url` canônico `/macro/:userId/:macroName` (com `?id=` quando há desambiguador) e `twitter:card=summary_large_image`. Macro com senha sem cookie, privado/inexistente ou a visão do dono não recebe Open Graph, canonical nem dados do criador/documento.
    - Os cards (home, índice e artigos de tutoriais, macro) são PNGs estáticos 1200×630 gerados por `python scripts/gerar-og.py`; ao criar/alterar o título/resumo de um tutorial ou o texto do card, rode o script novamente.
- Área privada recebe `robots: noindex, nofollow`; página pública usa `index, follow`, exceto a ficha compartilhada por link, que é sempre `noindex, nofollow`.
- `robots.txt`, `sitemap.xml` (e aliases `sitemaps.xml`/`sitemap_index.xml`) são handlers em `server/routes/`; toda rota pública indexável entra no sitemap.
- Conteúdo removido responde `410`; URL antiga que ainda tem destino responde `302` e é coberta por teste.
- Não exponha versão, telemetria, rota de health ou dados de deploy na página pública.

```ts
setup() {
    const siteUrl = useRequestURL().origin.replace(/\/+$/, '');
    const url = `${siteUrl}/`;

    useHead({
        title: landing.meta.title,
        link: [{ rel: 'canonical', href: url }],
        meta: [
            { name: 'description', content: landing.meta.description },
            { property: 'og:type', content: 'website' },
            { property: 'og:site_name', content: 'Kami' },
            { property: 'og:title', content: landing.meta.ogTitle },
            { property: 'og:description', content: landing.meta.ogDescription },
            { property: 'og:url', content: url },
            { property: 'og:image', content: `${siteUrl}/og/kami-site.png` },
            { property: 'og:image:type', content: 'image/png' },
            { property: 'og:image:width', content: '1200' },
            { property: 'og:image:height', content: '630' },
            { property: 'og:image:alt', content: 'Kami - fichas e dados para RPG' },
            { property: 'og:locale', content: 'pt_BR' },
            { name: 'twitter:card', content: 'summary_large_image' },
            { name: 'twitter:title', content: landing.meta.ogTitle },
            { name: 'twitter:description', content: landing.meta.ogDescription },
            { name: 'twitter:image', content: `${siteUrl}/og/kami-site.png` }
        ]
    });
}
```

Para o jurídico, o título segue `Documento - Kami`, o `lang` vem do documento e o link alternativo aponta para a rota do outro idioma.

### 4.7 Estados e páginas

- **Estatísticas:** quando o serviço está indisponível, mostre `-` e a nota de indisponibilidade; nunca `0`. Quando o valor é de cache expirado, sinalize a última leitura válida.
- **Carregamento:** use `KamiLoading` com `role="status"`; não troque a tela inteira por um spinner quando o conteúdo anterior ainda serve.
- **Vazio:** use `KamiEmptyState` com título, descrição e ação.
- **Erro:** `app/error.vue` cobre `404`, `410` e `500`, com texto específico e ação de volta.
- `asyncData` devolve as mesmas chaves dos defaults de `data()` para não haver mismatch de hidratação. Endpoint tolerante usa `ignoreResponseError: true` e `.catch(() => null)`.
- Não mostre mensagem interna, status HTTP cru ou detalhe de banco para o visitante.

### 4.8 Receita: nova página

1. Crie `app/pages/<rota>.vue` com o nome da URL pública (PT-BR).
2. Coloque o texto em `shared/content/` no locale correto; não espalhe copy no template.
3. Use `defineNuxtComponent`, `useHead` no `setup()` e `data()` com defaults.
4. Monte a página com landmarks, uma `h1` e seções nomeadas; reutilize `Kami*` antes de criar componente.
5. Adicione teste E2E de rota, título e `lang`; inclua no sitemap se for indexável.

### 4.9 Notificações (toast)

- O host global é `KamiToastHost`, montado uma única vez em `app.vue` dentro de `<ClientOnly>`; ele usa `Teleport` para `body` e aparece sobre os dois layouts.
- Use `import { notify } from '~/utils/notify'` em páginas ou componentes. A store é um singleton reativo, sem Pinia e sem chamadas de rede.
- API: `notify.success/info/warning/error(message, options?)`, `notify.critical(message, options?)`, `notify.show({...})`, `notify.dismiss(id)`, `notify.dismissAll()`, `notify.pause(id)` e `notify.resume(id)`.
- Opções: `title`, `message`, `items?: string[]`, `duration`, `action?: { label, onClick, keepOpen? }`, `dismissible` e `dedupeKey`.
- Duração padrão: sucesso 4s, info 5s, aviso 8s, erro 12s. Texto acima de 120/240 caracteres soma 3s/6s; uma ação soma 5s. `duration: 0` mantém até fechar. `notify.critical` usa erro persistente para falhas que exigem ciência do usuário. Use `dedupeKey` para não empilhar o mesmo aviso (ex.: `sheet-save`, `sheet-sharing`).
- A ação executa `onClick` e fecha o toast por padrão; `keepOpen: true` mantém aberto. Erros da ação vão para o console, nunca para outro toast em loop.
- O host mostra no máximo 4 toasts e enfileira o restante; pausa o tempo no hover/foco, exibe barra de progresso e tem botão de fechar com `aria-label`. Erros usam `role="alert"`; os demais usam `role="status"`. O host não rouba foco. Sem `title`, usa o rótulo do tipo (`SUCESSO`, `INFORMAÇÃO`, `ATENÇÃO`, `ERRO`).
- Posição: topo-direita no desktop e topo-centro no mobile (safe-area). A animação respeita `prefers-reduced-motion`.
- Visual: faixa lateral listrada (preto + tom) ecoando o `KamiBanner`, ícone em quadrado com borda/fundo suave, card escuro com gradiente leve e ação em botão compacto com borda/fundo do tom. Sucesso usa `--kami-ok` (azul da marca); verde (`--kami-live`) fica reservado para “AO VIVO”. Info usa `--kami-accent-300`, aviso `--kami-warn` e erro `--kami-danger`.
- **Quando usar:** confirmações transitórias (salvo, criado, excluído, copiado, compartilhamento atualizado) e erros operacionais/validação do editor, incluindo conflito `409`; conflito usa `notify.critical` e pode ter ação de recarregar.
- **Quando não usar:** validação de campo dos formulários de login, cadastro e conta e erro de senha da ficha pública continuam inline. O auto-save do modo leitura usa o status `SALVO AUTOMATICAMENTE.` no cabeçalho, sem toast a cada alteração; o status some após 3s.
- Não chame `notify` durante SSR: a store é `client: false` no servidor e ignora a notificação. Testes de unidade usam `createToastStore({ client: true, maxVisible })` com timers falsos; E2E cobre sucesso, erro, fechar e ação.

## 5. Testes

Unidade cobre contrato e lógica pura; E2E cobre rota, SEO, acessibilidade e estado de indisponibilidade. Não há teste de integração com banco hoje; quando houver, use um banco `kami_test` e role dedicada, nunca produção.

### 5.1 Unidade (Vitest)

- Arquivos em `tests/unit/*.test.ts`, ambiente `node`, sem rede e sem banco.
- Serviços recebem dependências por parâmetro: query falsa, relógio falso e logger falso.
- Teste caminho feliz e falha: cache fresco, cache expirado, contagem inválida, espera após erro.
- A fábrica recebe `query`, `now`, `cache` e `warn`; o teste controla os quatro.
- Nome do arquivo em inglês; títulos de teste em PT-BR por padrão (`describe` pode repetir o nome do módulo).
- Não persiga percentual de cobertura; cubra contrato e regressão.

```ts
import { describe, expect, it, vi } from 'vitest';
import {
    REFRESH_INTERVAL_MS,
    createStatisticsService,
    type StatisticsRow
} from '../../server/services/statistics.service';

function createRow(overrides: Partial<StatisticsRow> = {}): StatisticsRow {
    return {
        users: '120',
        active_users: '74',
        sheets: '348',
        commands: '1520',
        components: '240',
        ...overrides
    };
}

function createClock(start = 1_000_000) {
    let instant = start;

    return {
        now: () => instant,
        advance: (milliseconds: number) => {
            instant += milliseconds;
        }
    };
}

describe('serviço de estatísticas', () => {
    it('serve o cache fresco sem consultar o banco de novo', async () => {
        const query = vi.fn().mockResolvedValue(createRow());
        const clock = createClock();
        const service = createStatisticsService({ query, now: clock.now });

        await service.get();
        clock.advance(REFRESH_INTERVAL_MS - 1);
        const result = await service.get();

        expect(result.available).toBe(true);
        expect(result.source).toBe('cache');
        expect(query).toHaveBeenCalledTimes(1);
    });
});
```

### 5.2 E2E (Playwright)

- Arquivos em `tests/e2e/*.spec.ts`; o `playwright.config.ts` sobe o dev server em `127.0.0.1:3000` com `ABUSE_GUARD_ENABLED=false` (só fora de produção) e usa `PLAYWRIGHT_BASE_URL` quando definido. Ao apontar para um servidor já iniciado, ele também precisa subir com `ABUSE_GUARD_ENABLED=false` para a suíte inteira rodar de uma vez sem estourar o limite genérico do abuse guard.
- Prefira seletores por role, label e texto. Classe CSS só como gancho estável quando não há semântica (`site-faixa__valor`).
- Teste tolerante a banco ausente: `/api/estatisticas` e `/api/ready` aceitam `200` ou `503`; nunca dependa de números reais.
- Cubra skip link, `lang`, títulos, 360 px sem rolagem horizontal, 404/410, redirects, `robots.txt` e `sitemap.xml` ao mexer em rota/SEO.
- Teste que a landing não mostra zero falso nem vaza versão/telemetria.
-   - Os testes de fichas autenticados usam `tests/e2e/sheets.setup.ts` para fazer o login uma única vez e salvar `tests/e2e/.auth/sheets.json` (ignorado no Git); o projeto `e2e` depende do projeto `setup` e herda esse `storageState`. Isso evita estourar o limite de 5 logins por e-mail do rate limiter. O projeto `cleanup` apaga as fichas criadas pela suíte ao final, para a próxima execução começar abaixo do limite de 30.

```ts
import { expect, test } from '@playwright/test';

test('a faixa de estatísticas não mostra zero falso', async ({ page }) => {
    await page.goto('/');

    const values = page.locator('.site-faixa__valor');

    await expect(values).toHaveCount(4);

    for (const value of await values.allTextContents()) {
        expect(value.trim()).toMatch(/^(\d{1,3}(\.\d{3})*|-)$/);
    }
});

test('a API de estatísticas respeita o contrato de indisponibilidade', async ({ request }) => {
    const response = await request.get('/api/estatisticas');

    expect([200, 503]).toContain(response.status());

    if (response.status() === 503) {
        expect(response.headers()['retry-after']).toBe('30');
    }
});
```

### 5.3 O que rodar

| Comando                  | Quando                                                    |
| ------------------------ | --------------------------------------------------------- |
| `npm run test`           | sempre que mexer em serviço, utilitário, config ou logger |
| `npm run test:e2e`       | rota, SEO, acessibilidade ou estado de indisponibilidade  |
| `npm run typecheck`      | antes de abrir PR                                         |
| `npm run typecheck:fast` | checagem rápida de `.ts` com TS7 nativo; não cobre SFCs   |
| `npm run check`          | fechamento: formato + tipos + unidade + build             |

A validação local roda `format:check`, `db:validate`, `typecheck`, `test` e `build`; o E2E é um job separado. O workflow de CI ainda não está versionado. O E2E exige `npx playwright install chromium` na máquina local. O `typecheck` completo usa `vue-tsc` com TypeScript 6.0.3, a última versão compatível; o TypeScript 7 nativo (`tsgo`, via `@typescript/native-preview`) fica em `typecheck:fast` até o `vue-tsc` suportar o compilador nativo.

## 6. Versionamento e commits

- SemVer `MAJOR.MINOR.PATCH` em `package.json`. A produção está em `6.0.0`; o último
  release no repositório é `6.4.0` e a versão de desenvolvimento é `6.5.0` (working tree do
  sistema de macros).
- Enquanto o site estiver em desenvolvimento, não há bump de versão por entrega. D2,
  D2.1, D2.2 e D3 são commits dentro da `6.2.0`; a tag `v6.2.0` e o bump de release
  entram na promoção para produção, com a D3 já concluída.
- Commits de desenvolvimento usam descrição (`D2.2 - Painel e conta`, `D3 - Editor de
fichas`). O commit de release usa `v6.2.0 - ...`.
- Trabalhe em branch; nunca commite direto na `main`. Fluxo: `feature_branch → dev → beta → main`. Feature branch é para mudança grande ou trabalho paralelo; patch pode ir direto na `dev`.
- Tag `vX.Y.Z` só depois de CI/E2E verdes, no release. Build, `.output`, `.nuxt`, `test-results`, `playwright-report`, logs e `.env` não entram no Git.
- Mudou contrato, operação ou escopo? Atualize `docs/roadmap.md`, este guia, `README.md` ou `docs/deploy.md` no mesmo PR.
- Deploy segue `docs/deploy.md`: uma VPS por vez, `npm ci`, `npm run build`, `pm2 reload`, conferir `/api/ready`; rollback pela tag anterior.

## 7. Checklist de PR/entrega

**Código e contrato**

- [ ] `npm run check` verde; `npm run test:e2e` quando a mudança afeta UI, rota, SEO ou disponibilidade.
- [ ] Identificadores novos em inglês; conteúdo, comentários e mensagens ao usuário em PT-BR (ou no locale da página).
- [ ] Options API, sem `<script setup>`, `ref()` ou `reactive()` em `.vue`.
- [ ] Ordem do componente e ordem de imports conforme a seção 4.1.
- [ ] Props tipadas, `emits` declarados, sem mutação de prop, `:key` estável.
- [ ] Nenhum `any` novo, nenhum `console.log`, nenhum segredo em código/log.
- [ ] Nenhuma edição em `app/assets/css/kami.css`; classes e tokens existentes preservados.
- [ ] Rotas públicas, URLs, campos publicados da API e colunas do banco preservados (ou migração coordenada com redirect/teste).

**Servidor**

- [ ] Handler sem SQL nem regra de negócio; status e `cache-control` explícitos.
- [ ] SQL parametrizado com `sql-template-strings`; nenhuma concatenação ou identificador vindo do cliente.
- [ ] Serviço com cache/fallback quando a dependência pode falhar; estatística nunca vira zero falso.
- [ ] Erro interno não vaza; log com contexto mascarado e `x-request-id`.
- [ ] Role `kami_app` sem DDL; migrations aplicadas com `MIGRATION_DATABASE_URL`, schema validado e `db:diff` vazio.
- [ ] Rotas do painel protegidas, `noindex`, dados derivados da sessão; `/macros` privada e editável em `site_macros`; senha exige a atual.
- [ ] Macros: seção tipo `6`/atributo tipo `7`, execução só no Web Worker do navegador, referência só para documento próprio, clone privado conta cota, `409 macro_in_use` com referências, eventos `macro.execution.*` validados e só o dono publica.
- [ ] Painel com acessos rápidos clicáveis, últimas fichas com `ABRIR`, `VER TODAS` e filtros de fichas por públicas/ao vivo/legadas.
- [ ] Editor de fichas: tipos 0–7 e seções 0–6 (incluindo seção Macro), legacy, concorrência por `last_use` (`409`), IRT sincronizado por `last_synced_at` e prévia local.
- [ ] Ficha IRT é editável, excluível e limpa os vínculos `irt_sheets`; duplicar cria cópia privada, sem senha e sem vínculo.
- [ ] Editor multimodo: conteúdo, posicionamento e estrutura no mesmo rascunho; layout em `sheet_layout` sem tocar no JSON do bot.
- [ ] Limite de fichas: 30 para conta gratuita, premium ilimitado, criação/duplicação validadas e cota exposta na UI.
- [ ] Tempo real: usuário, ficha, ficha pública e serviço separados; origem/posse/senha validadas, eventos mínimos e adapter Postgres; socket não substitui a reconciliação durável.
- [ ] Vínculo Discord: código HMAC de uso único, claim autenticado por token de serviço, merge transacional com auditoria, duplicidade de fichas bloqueada e conta bot-only apagada.
- [ ] Ficha IRT pode ser editada; a exclusão remove os vínculos `irt_sheets` automaticamente.
- [ ] Ficha usa a URL canônica `/:userId/ficha/:sheetName` para editor e público, com `/fichas/:id` e `/ficha/:userId/:sheetName` em `302`; responde `404` para privada/inexistente, `401` com senha e cookie por ficha, aplica rate limit e fica fora de buscadores/sitemap.
- [ ] Teste unitário do serviço/utilitário e E2E do contrato público.

**Frontend, acessibilidade e SEO**

- [ ] Conteúdo no arquivo do locale certo; PT/EN não misturados.
- [ ] Skip link, landmarks, uma `h1`, foco visível, `lang` correto e alvos de toque.
- [ ] Imagens com `alt` adequado; link externo com aviso de nova aba.
- [ ] `prefers-reduced-motion` respeitado; 360 px e 1024 px conferidos.
- [ ] `title`, `description`, canonical, OG/Twitter e `robots` definidos; página pública no sitemap (exceto ficha compartilhada, sempre `noindex`); privada com `noindex`.
- [ ] Estados de carregamento, vazio, erro e indisponibilidade conferidos.
- [ ] Feedback transitório usa o toast global (`notify`) com `role`/`aria-label`; validação de formulário e conflito continuam inline.

**Entrega**

- [ ] Versão SemVer atualizada e commit `vX.Y.Z - Descrição`.
- [ ] PR fora da `main`, com escopo único e descrição do que mudou.
- [ ] Documentação afetada atualizada; nenhum arquivo gerado ou segredo incluído.
