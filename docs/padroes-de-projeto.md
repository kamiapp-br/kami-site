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
│                          privacidade, terms, privacy, fichas/index,
│                          [userId]/ficha/[sheetName], ao-vivo, macros,
│                          configuracoes
├── components/Kami/       Button, Chip, EmptyState, Footer, LegalDocument,
│                          Loading, Panel, PublicSheetView, Questions,
│                          SampleSheet, Section, SheetView, Stat, TablePreview,
│                          Tag, ToastHost, Topbar
├── assets/css/            kami.css, site.css
├── utils/                 dialog.ts, notify.ts
└── types/

server/
├── api/                   estatisticas, health, ready, painel, fichas (index,
│                          [id], [id]/duplicar, [id]/publicacao,
│                          por-nome/[sheetName]), ficha/[userId]/
│                          [sheetName], ficha/[userId]/[sheetName]/acesso,
│                          ao-vivo, macros, conta, conta/senha, auth/login,
│                          auth/logout, auth/register, auth/session,
│                          auth/forgot-password, auth/reset-password,
│                          auth/reset-password/validate
├── routes/                comandos, convite, suporte, robots.txt, sitemap.xml,
│                          login, logout, dashboard, sync, fichas/[id],
│                          ficha/[userId]/[sheetName],
│                          macro/[userId]/[macroName], tutoriais/index,
│                          tutoriais/[slug]
├── schemas/               auth.ts, account.ts, sheet.ts
├── middleware/            observability, security, session
├── plugins/               initialization, lifecycle
├── services/              statistics.service, auth.service, registration.service,
│                          session.service, panel.service, account.service,
│                          sheet.service, public-sheet.service, sheet-errors,
│                          password-reset.service, password-reset-email,
│                          rate-limit.service
├── utils/                 config, database, logger, rate-limit, email, auth-context,
│                          request-metadata, request-origin, session-cookie,
│                          sheet-access
└── types/

prisma/                    schema.prisma e migrations/
prisma.config.ts           URL de migration, fora do runtime

shared/
├── content/landing/       pt-br.ts
├── content/legal/         pt-br.ts, en-us.ts, types.ts
├── types/                 auth.ts, panel.ts, sheet.ts, statistics.ts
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

| Código | Uso                                                                           |
| ------ | ----------------------------------------------------------------------------- |
| `200`  | leitura concluída                                                             |
| `201`  | criação (quando houver fluxo de escrita)                                      |
| `302`  | redirect de compatibilidade (`/tutoriais`, `/macros`, `/convite`, `/suporte`) |
| `400`  | entrada inválida                                                              |
| `401`  | sem sessão                                                                    |
| `403`  | sessão sem permissão                                                          |
| `404`  | recurso ou rota inexistente                                                   |
| `409`  | conflito ou duplicidade                                                       |
| `410`  | conteúdo removido permanentemente (`/comandos`)                               |
| `500`  | falha inesperada, com mensagem genérica                                       |
| `503`  | dependência indisponível (`/api/ready`, estatísticas)                         |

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
- Leitura pública só acessa o que é público: `users`, `sheets` e `logs` com `action_type` `COMMAND` ou `COMPONENT`. Não exponha `servers_config`, `macros` ou dados de sessão.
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
- O bot mantém um espelho do schema apenas para gerar o Prisma Client até ser atualizado para consumir este schema. As migrations do bot estão congeladas; mudanças em `users`, `sheets` ou `macros` são coordenadas com o bot, enquanto tabelas novas exclusivas do site (`site_*`) podem evoluir aqui.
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
- Os bodies HTTP e os dados de WebSocket são capturados temporariamente por `LOG_HTTP_PAYLOADS`/`LOG_WS_PAYLOADS`, com teto de `LOG_PAYLOAD_MAX_BYTES`. Rotas que carregam segredo (`/api/auth/login`, `/api/auth/register`, `/api/auth/forgot-password`, `/api/auth/reset-password`, `/api/auth/reset-password/validate`, `/api/conta/senha`, `/api/conta/dados`, `/api/conta/excluir`, `/api/conta/discord/codigo`, `/api/internal/discord/claim`, `/api/suporte/reportar`) ficam fora da captura. Remova a captura depois do período de estabilização.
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
- Painel (D2.2): `/painel`, `/fichas`, `/ao-vivo`, `/macros` e `/configuracoes` são privados, com `noindex` e dados derivados da sessão. Na D2.2, `sheets`, `irt_sheets` e `macros` eram somente leitura; a D3 liberou a edição de `sheets` e manteve `irt_sheets` e `macros` somente leitura. `irt_sheets` é escrita exclusiva do bot e o tempo real fica para a D5. A troca de senha exige a senha atual, revoga as outras sessões e desconecta os sockets correspondentes; a sessão atual continua.
- Painel e acessos rápidos (D2.3): `/painel` virou um centro de comando com `NOVA FICHA` (`/fichas?nova=1`, com foco no campo), quatro tiles clicáveis (Fichas, Públicas, Ao vivo, Macros), “Continuar de onde parou” com linhas inteiras clicáveis e `ABRIR →`, e conta em painel secundário. Na D5, o painel assina a sala `user-{id}` e refaz `/api/painel` com debounce a cada evento de ficha ou vínculo; foco/visibilidade também disparam a atualização para capturar mudanças do bot (IRT) ou de outra aba. `/fichas` aceita `?filtro=publicas|vivas|legadas`, tem busca por nome e filtros com contagem; cada ficha é um card com código `FICHA #id`, nome, data, badges e ações no rodapé. `/ao-vivo` usa a mesma grade de cards: código `FICHA #id`, nome, selo `AO VIVO`, canal, mensagem, último uso e ação `ABRIR`. `/configuracoes` alinha os painéis PERFIL/SENHA em altura, com ações no rodapé e uma coluna abaixo de 900px; a página também oferece baixar o relatório de dados e excluir a conta mediante senha e confirmação `EXCLUIR`. No mobile o painel empilha em uma coluna e os tiles ficam em duas; sem rolagem horizontal em 360 px.
- Topbar (D5): `KamiTopbar` concentra `SUPORTE`, `ADICIONAR O KAMI` (link de convite do bot), `REPORTAR PROBLEMA` apenas para usuário autenticado e o CTA de saída em vermelho no painel. O reporte abre um modal acessível (`KamiReportProblem`) com foco preso e envia `POST /api/suporte/reportar`; o endpoint valida sessão e origem, limita a 3 reportes por 10 minutos e publica um embed no webhook `DISCORD_LOG_WEBHOOK_URL`, mencionando o ID de `OWNER_DISCORD_ID`. O payload leva usuário, página e texto, sem senha ou e-mail; sem webhook válido responde `503`.
- Limite de fichas (D4.2): a conta gratuita tem até `SHEET_LIMIT_FREE` (30) fichas, contando normais, legadas e vinculadas ao Discord. `createSheet` e `duplicateSheet` validam a cota no servidor e respondem `403` com `sheet_limit_reached`; `users.is_premium = true` remove o limite. `GET /api/fichas/limite` expõe `used`, `limit`, `remaining`, `isPremium` e `canCreate`. `/fichas` mostra a cota e desabilita criação/duplicação no limite; painel e configurações mostram o plano. Usuários acima do limite não perdem fichas e voltam a criar quando excluírem o suficiente.
- Tempo real (D5): Socket.IO no mesmo processo HTTP, `websocket` experimental do Nitro e `@socket.io/postgres-adapter`, sem Redis. Usuário autentica pelo cookie de sessão e tem a origem do handshake validada; serviços usam `BOT_SYNC_TOKEN` no header e só entram em `service:sheets`/`service:users`. Salas de ficha exigem posse. Visitantes anônimos podem entrar apenas em `public-sheet-{id}`, após validar origem, rate limit por IP, `is_public` e, quando houver senha, o cookie `kami_ficha_<id>`; o cookie inclui a impressão digital da senha atual, então trocá-la invalida acessos antigos. O limite é de 10 assinaturas públicas por conexão. Eventos `sheet.created`, `sheet.updated`, `sheet.deleted`, `sheet.unpublished` e `sheet.access_changed` levam apenas IDs/versão/nome e são emitidos para as salas aplicáveis; o cliente rebusca o estado canônico. O socket é notificação, não fonte de verdade: o bot ativo usa `irt_sheets.last_synced_at` e reconciliação periódica de 30s para atualizar mensagens IRT que perderam o evento. Se o Discord responder `10008 Unknown Message`, o bot incrementa `irt_sheets.sync_failures`; um envio bem-sucedido zera o contador e, após 5 falhas consecutivas, o vínculo morto é removido do banco. A assinatura pública é mantida entre atualizações e só é refeita no reconnect ou em `sheet.access_changed`, evitando corrida com a saída da sala ao despublicar. Eventos públicos são emitidos também localmente (`server.local`) antes do `socketsLeave`, porque o adapter Postgres entrega o broadcast assíncrono; renomear a ficha pública troca a URL via `history.replaceState`, sem remontar a página. O estado da conexão é centralizado em `app/utils/realtime.ts` (`connecting`, `connected`, `reconnecting`, `offline`) e exibido pelo `KamiRealtimeChip` em `/painel`, `/fichas` e na ficha pública; conectado usa o tom ok, reconectando usa warn, offline usa danger, com faixas listradas laterais e ação `RECARREGAR` no offline.
- Vínculo de conta (D5): o site gera um código de 8 caracteres (HMAC em `site_sync_codes`, TTL de 10 min, uso único), o usuário executa `/vincular <código>` no bot e o bot chama `POST /api/internal/discord/claim` com `BOT_SYNC_TOKEN`. O bot só registra a reivindicação; o site mostra o resumo e confirma o merge em uma transação que move `sheets`, `irt_sheets`, `blocked_users`, `logs`, `users_config` e `announcements_seen`, herda `discord_id`, avatar, `is_premium` e `is_beta`, grava `site_account_merges` e apaga a conta bot-only. Nomes de ficha duplicados bloqueiam o merge até serem renomeados; conta do bot com e-mail/senha vai para o suporte.
- Editor (D3): `/fichas` cria, renomeia, duplica e exclui; `/:userId/ficha/:sheetName` edita seções e os tipos de atributo 0–6 (seções 0–5) com salvamento explícito. `/fichas/:id` redireciona para a URL canônica. O JSON segue o mesmo contrato do bot (`sections`); status (`type: 5`) e tabela (`type: 6`) são extensões desta etapa e exigem atualização do bot. Limites reais: ficha 32, seção 2–20, atributo 32, texto 1024, número 32, barra com inteiros e `min <= max`, `actual` no intervalo, `step >= 1` e `step <= max`. `last_use` é a versão otimista: conflito responde `409` e a UI oferece recarregar. Ficha com IRT é editável; o site emite `sheet.updated` e o bot sincroniza as mensagens. Excluir uma ficha IRT remove os vínculos `irt_sheets` na mesma transação. `legacy` normaliza na leitura e grava o formato novo no primeiro save. Duplicar cria cópia privada, sem senha e sem IRT. Nenhum HTML do usuário é renderizado com `v-html`. Mutações de ficha têm rate limit de 300/min por usuário, além da cota de 30 fichas.
- A prévia reutiliza `KamiSheetView` nos modos `documento` e `secoes`; o toggle é local, em `localStorage` (`kami:ficha:modo`), e nunca altera a ficha nem gera `last_use`.
- Layout do editor (D3): a partir de `901px` as seções ficam em sidebar com a contagem de atributos e só a seção ativa é editada; abaixo disso a sidebar some e entra um `<select>` de seções. Cada atributo é uma linha densa com alça de arraste, tipo, nome, valor e ações (`⧉`, `↑`, `↓`, `×`); listas aparecem resumidas como “N ITENS + EDITAR” e expandem inline. O arraste é HTML5 e sempre tem botões equivalentes acessíveis. A prévia abre em modal centralizado (`1180px`, largura do documento) só quando o botão é clicado, com backdrop e fechamento por `Esc`; não há coluna fixa nem drawer. O header do editor fica sticky a partir de `1500px`. As rotas de editor usam a largura total da janela com o gutter do site (`site-painel-conteudo--editor`, `site-topbar--editor`, `site-painel-nav__interno--editor`).
- Linhas do editor: caixas fechadas com fundo alternado (`--site-editor-linha`/`--site-editor-linha-alt`, delta de ~3x para ser perceptível); a borda da caixa mistura `--kami-line` e `--kami-line-strong` e as bordas internas ficam em `--kami-line`, para dar hierarquia sem aumentar o ruído. Mantenha contraste AA no texto sobre as duas variantes. Cada linha reserva uma faixa de rótulo no topo (`TIPO`, `NOME`, `VALOR` ou `ATUAL`/`MÍN.`/`MÁX.` na barra) e usa controles de 34px; as ações ficam na mesma faixa dos controles, com um rótulo vazio para alinhar.
- Editor multimodo (D3.1): `EDITAR`, `POSICIONAMENTO` e `ESTRUTURA` compartilham o mesmo rascunho e um único salvamento, e a troca de modo não grava nada. `POSICIONAMENTO` move atributos dentro e entre seções; `ESTRUTURA` é um canvas WYSIWYG do modo documento com grade de 12 colunas, onde cada seção ocupa `span` de `1` a `12` (largura livre) e as seções da mesma faixa esticam para a mesma altura, com a grade de atributos esticando para preencher o espaço restante (`flex: 1` + `grid-auto-rows: 1fr`). `sheets.sheet_layout` (`JSONB` nullable, sem teto próprio: o corpo da requisição já limita 512 KB) guarda `span` e `rows` por seção, colunas internas (1–12), linhas internas (1–32, ausente = automático), o modo `dense` e a posição de cada atributo dentro dessas colunas e linhas (`attributes: { nome: { span, rows } }`), chaveado por nome; o número antigo (`attributes: { nome: span }`) é lido como `{ span, rows: 1 }`, `full` do formato antigo é lido como largura cheia e nenhum dos dois é mais gravado. `normalizeSheetLayout` poda órfãos, limita `span` de seção a 1–12, `rows` a 1–32, o span de atributo a 1–colunas e a altura a 1–`rows`, converte o par igual ao padrão (span padrão e altura 1) em ausência e devolve `null` quando não há layout. O componente monta `grid-template-rows: repeat(rows, minmax(56px, auto))` quando `rows` existe (56 px vem de `SHEET_LAYOUT_ROW_HEIGHT`) e aplica `grid-row: span var(--attr-rows)` por atributo; `dense` liga `grid-auto-flow: dense`. Sem `rows`, a grade continua com altura automática como antes. O bot ignora a coluna. Mover atributo entre seções renumera `position`; renomear seção ou atributo não perde o layout porque o rascunho é alinhado por índice e serializado por nome só no salvamento. A prévia, a ficha pública (D4) e a ao vivo (D5) usam o mesmo `KamiSheetView` com o layout salvo; no modo `secoes` e abaixo de `900px` toda seção ocupa a linha inteira. No documento, o tipo do atributo não aparece em cada item (só o tipo da seção): números usam `--kami-font-display` com tamanho calculado em runtime para preencher a célula (limitado pela largura, pela altura e pelo número de dígitos, recalculado por `ResizeObserver` e a cada mudança de layout) e barras mostram `atual / máximo` sem o passo, sem repetir mín./máx. abaixo (ficam só em `aria-valuemin`/`aria-valuemax`) e aceitam cor opcional (`color: "#rrggbb"` no próprio valor da barra, ausente = accent; o preenchimento usa `--bar-color`). No EDITAR a linha da barra mostra só ATUAL, MÍN. e MÁX.; PASSO e COR ficam no modal `AJUSTES DA BARRA` (ícone `⚙`), que traz prévia do preenchimento e aplica direto no rascunho. O modal também permite cor de fundo do trilho (`background`), estilo `solid`/`segmented` (um segmento por ponto do máximo, até 60; acima disso a barra volta a ser lisa) e alerta `flashBelow` (padrão 25%) com `blink` ligado por padrão; `blink: false` desliga e a animação `kami-pulse` respeita `prefers-reduced-motion`. O trilho fica em `KamiBarTrack`, compartilhado pelo editor e pela ficha. Barras recebem `−`/`+` (um passo por clique, preso a `min`/`max`) e listas recebem `−`/`+` na quantidade (mínimo 1), adicionar/remover item e mover com `↑`/`↓` ou arraste, com cada item em caixa fechada e fundo alternado. Para não poluir a ficha, os controles da lista só aparecem no modo de edição do atributo — botão `EDITAR`/`CONCLUIR` no cabeçalho, exclusivo do tipo lista — que também transforma o nome do item em input. Tudo isso quando `KamiSheetView` está com `adjustable`, que emite `adjust-bar`, `adjust-quantity`, `add-list-item`, `remove-list-item`, `move-list-item` e `update-list-name`; a ficha pública e a ao vivo não passam a prop e continuam somente leitura. O cabeçalho da seção no `KamiSheetView` alinha largura (`8/12`), o toggle `EDITAR`/`CONCLUIR` e o tipo na mesma linha: os três usam 22px de altura e mono de 10px, e as caixas de largura e toggle têm `min-width: 56px`; o override de tipografia do painel não se aplica ao tipo. Largura e tipo só aparecem com `editable` (canvas da `ESTRUTURA`); na prévia, na ficha pública e na ao vivo ficam ocultos, restando apenas o toggle da descrição.
- Inspetor da `ESTRUTURA`: grupos (`LARGURA DA SEÇÃO`, `GRADE DA SEÇÃO`, `ATRIBUTOS`, `ORDEM DAS SEÇÕES`) com título em `--kami-accent`, nomes de atributo em 13px, dicas em 12px e coluna de 340px a partir de `1200px`, com rolagem interna. A lista de atributos sempre exibe largura e altura em campos numéricos (`1..colunas` e `1..rows`, com clamp no `change`); com `rows` em AUTO só o campo de altura fica desabilitado (com `title` explicando), e o de largura continua funcionando.
- Modal de `CONFIGURAÇÕES` da ficha (`/:userId/ficha/:sheetName`): substitui o botão destrutivo do header e concentra as ações administrativas: `COMPARTILHAMENTO` (ficha pública, senha opcional e copiar link) e `EXCLUIR FICHA` com confirmação dupla. Abre com foco no dialog e fecha por `Esc`, backdrop ou `FECHAR`. A exclusão de ficha IRT remove os vínculos `irt_sheets` antes de apagar a ficha.
- Seção de descrição (D3.1, `type: 1`): um único texto multilinha, sem grade de atributos. Por baixo ela guarda no máximo um atributo de texto (`name` oculto), aceita vazio e até 4096 caracteres (`SHEET_DESCRIPTION_MAX_LENGTH`), enquanto o texto de seção padrão continua obrigatório e limitado a 1024 (`SHEET_TEXT_MAX_LENGTH`); os dois limites vivem em `shared/constants/sheet.ts` e são aplicados no Zod por tipo de seção e na validação do rascunho. No editor o modo `EDITAR` mostra um `textarea` sempre editável com contador e sem `+ ATRIBUTO`, o inspetor esconde colunas/larguras de atributo e o posicionamento exibe uma nota em vez da lista. No render compartilhado (`KamiSheetView`) com `adjustable` — canvas `ESTRUTURA` e prévia — o cabeçalho da seção ganha o mesmo atalho `EDITAR`/`CONCLUIR` dos atributos de lista, que troca o parágrafo pelo `textarea` e emite `update-description` para o rascunho, sem exigir trocar para o modo de edição. Seções legadas com mais de um atributo continuam renderizando como grade até o usuário clicar em `CONVERTER EM TEXTO`, que junta `Nome: valor` com linha em branco e falha se o resultado passar de 4096 — nada é convertido automaticamente. No `textarea` da descrição, `Enter` e `Alt+Enter` sempre inserem quebra de linha: o atalho de teclado da seção só reage quando a própria seção está focada, nunca a partir do campo. O renderer emite o parágrafo quando há exatamente um atributo de texto e `DESCRIÇÃO VAZIA.` quando não há nenhum.
- Seção de cabeçalho (`type: 2`): título e subtítulo fixos no topo, imagem opcional à direita e grade de atributos livres abaixo. Os papéis ficam em `sheet_layout.header` (`title`, `subtitle`, `image`, `imageWidth`, `titleSize`) apontando para atributos comuns de texto/imagem, então o JSON que o bot lê não muda. `imageWidth` é 1–12 (padrão 4) e o título nunca quebra: o componente reduz a fonte a partir de `titleSize` (32–96, padrão 56) até 18px e usa elipse se ainda não couber. Sem imagem (valor vazio), a coluna direita some e a grade ocupa a largura toda; abaixo de 900px empilha. O editor cria `Título`, `Subtítulo` e `Imagem` ao escolher o tipo e mantém os demais atributos como grade livre; não há conversão de seções antigas.
- Status, galeria e tabela (D3.2): uma seção de status (`type: 3`) guarda um único atributo `type: 5` com `{ items: [{ id, name, color, blink, active, icon }] }` — até 32 cards grandes que preenchem a seção, nome 1–32, cor `#rrggbb`, `id` estável de até 16 caracteres e `active` salvo na ficha. `icon` é uma URL de imagem opcional (vazia usa um anel genérico na cor do status); a imagem ou o anel crescem dentro do card e ficam coloridos/acesos quando o status está ativo. No render cada card vira toggle apenas com `adjustable` (editor/prévia) e emite `toggle-status`, enquanto a ficha ao vivo mostra só o estado. A galeria (`type: 4`) usa as imagens comuns (`type: 2`) e ocupa de 1 a 6 colunas (`SHEET_GALLERY_COLUMNS_MAX`), com `span` por imagem em `sheet_layout` (padrão 1) para respeitar proporções diferentes; a imagem mantém a proporção natural, abre lightbox com teclado (`Esc`, `←`, `→`) e botões físicos de anterior/próxima/fechar, e a seção não usa `rows`/`dense`. Qualquer outro atributo de imagem (inclusive a imagem do cabeçalho) abre o mesmo lightbox com um único item, sem carrossel, e o botão de fechar fica alinhado ao canto superior direito da imagem. A tabela (`type: 5`) guarda um único atributo `type: 6` com `{ columns: string[], rows: string[][] }` — 2–8 colunas, até 100 linhas, coluna 1–32 e célula até 128 caracteres, só texto nesta etapa. Essas seções não usam a grade de atributos; ao escolher status/tabela o editor cria o bloco especial e remove os demais atributos mediante confirmação, e ao sair do tipo remove o bloco depois de confirmar. A validação do Zod, a normalização e a validação do rascunho aplicam os mesmos limites, incluindo a URL do ícone. No `POSICIONAMENTO`, seções que não recebem atributos (descrição, status e tabela) mostram uma nota explicando o bloco único e ficam bloqueadas: o card não aceita drop e a seção não aparece como destino no seletor `→ SEÇÃO`. A galeria só aparece como destino para atributos de imagem, tanto no seletor quanto no arraste.
- Mobile, ícones e navegação (D3.3): `KamiIcon` centraliza SVGs 24x24 com `currentColor` e `aria-hidden`, substituindo os ASCII do editor e do `KamiSheetView`; ações destrutivas usam lixeira e fechar usa `x`. Em até `900px` o editor usa uma barra inferior fixa (SALVAR, descartar, prévia e configurações) e esconde as ações duplicadas do topo; o conteúdo recebe `padding-bottom` com `safe-area`. O `POSICIONAMENTO` vira duas faixas por atributo (nome/tipo e ações/seletor), sem `draggable` no toque. A navbar do painel usa ícone + label em pills no desktop e cinco abas curtas no mobile, desaparecendo dentro do editor. Os diálogos usam `app/utils/dialog.ts`: contador de locks para o scroll do documento, foco preso no Tab/Shift+Tab e retorno do foco ao gatilho; vale para CONFIGURAÇÕES, AJUSTES DA BARRA, PRÉVIA e lightbox. A galeria só aparece como destino para atributos de imagem, tanto no seletor quanto no arraste.
- Modo leitura do dono (D4.1): `/:userId/ficha/:sheetName?ver=1` renderiza o `KamiSheetView` no modo documento com o rascunho atual, sem o header do editor, sidebar, inspetor ou barra de ações; os atalhos do componente (`adjustable`) ficam ligados e editam a ficha direto na leitura (barra com passo, lista com editar/quantidade/adicionar/remover/mover, descrição com editar e status com alternar), com salvamento automático em debounce de 700 ms e flush ao sair da leitura. O cabeçalho enxuto tem `EDITAR`/`FICHAS`, aviso de alterações não salvas e estado `SALVANDO...`/`SALVO AUTOMATICAMENTE.`; o sucesso some após 3s e erros vão para o toast. `Ctrl+Shift+V` alterna leitura/edição (ignorado enquanto o foco está em campo de texto) e `Esc` sai; a antiga prévia em modal foi removida. A rolagem é restaurada ao voltar.
- Fichas públicas (D4): `/:userId/ficha/:sheetName` é a URL única do editor e da visão pública; o dono autenticado vê o editor/leitura e os demais veem a ficha sem login quando `sheets.is_public` está ligado. `/ficha/:userId/:sheetName` e `/fichas/:id` respondem `302` para a URL canônica; `/fichas/:id` inclui `?id=` para preservar duplicados históricos. Ficha privada ou inexistente responde `404` sem revelar a diferença. Senha opcional em `sheets.sheet_password` é aceita em bcrypt (novo, custo 12) ou texto puro legado (somente leitura; rehash pendente de autorização do bot). `GET /api/ficha/:userId/:sheetName` responde `401` com `sheet_password_required` enquanto não houver o cookie `kami_ficha_<sheetId>`, assinado por HMAC com `SESSION_SECRET`, `HttpOnly`, `SameSite=Lax`, `path=/` e TTL de 1 hora; `POST /api/ficha/:userId/:sheetName/acesso` valida a senha com rate limit de 10 tentativas por 15 minutos por IP e ficha. O dono publica, troca/remove a senha e copia a URL da aba por `PATCH /api/fichas/:id/publicacao` (`version`, `isPublic`, `password?`; omitir mantém, `null` remove). Nomes duplicados históricos usam `?id=` para desempatar; a listagem e a criação usam o mesmo construtor `shared/utils/sheet-url.ts`, e renomear no editor atualiza a barra de endereço. A página pública reutiliza `KamiSheetView` em modo documento, sem controles, com `noindex, nofollow`, `X-Robots-Tag` e `Cache-Control: private, no-store`; o layout é escolhido no próprio componente (painel para o dono, padrão para o público). Fichas públicas ficam fora do sitemap. Para o preview de link, a visão pública expõe `og:title` com o nome da ficha, `og:description` com o criador, `og:image` com a primeira imagem http(s) da ficha (ou a logo 256 como fallback), `og:url` canônico e `twitter:card=summary`; ficha com senha sem cookie não recebe os dados da ficha nos metadados.
- Nunca confie em id de usuário, papel ou empresa enviados pelo cliente; derive da sessão no servidor.
- Rotas privadas recebem `noindex` e `Disallow` no `robots.txt`.
- Recuperação de senha: `/esqueci-senha` e `/redefinir-senha` (`noindex`, `private, no-store`) com `POST /api/auth/forgot-password`, `POST /api/auth/reset-password/validate` e `POST /api/auth/reset-password`, sempre genéricos para não revelar a existência da conta. O link leva o token no fragmento `#token=` (nunca em query string); token de 32 bytes guardado só como SHA-256 em `action_tokens` (`kind = password_reset`, TTL de 24 h, uso único, consumo atômico na mesma transação da troca de senha, que invalida os demais tokens do usuário e apaga `site_sessions`; sockets são desconectados e o cookie de sessão é limpo). Tabelas genéricas `rate_limits` e `action_tokens`, sem prefixo `site_`, compartilháveis com o bot: `emails:daily` (100/dia UTC), `emails:monthly` (3.000/mês UTC), `password_reset:email:<sha256>` (2/dia UTC, inclusive para e-mail inexistente/sem senha bcrypt para evitar enumeração), com UPSERT atômico e `blocked_until` compartilhado quando o Resend responde 429 (`daily_quota_exceeded`, `monthly_quota_exceeded` ou `rate_limit_exceeded`). O envio é inline via Resend com timeout e sem outbox/retry; falhas e quotas vão para o logger e o snapshot de quota fica em `rate_limits.metadata`. Ao atingir o limite, a UI encaminha ao suporte no Discord. O envio só é habilitado com `NUXT_PUBLIC_ENVIRONMENT=production` e `NUXT_PUBLIC_SITE_URL` `https://`; sem `RESEND_API_KEY`/`EMAIL_FROM` ou fora de produção, o site sobe normal e `forgot-password` responde `503`, e o restante do fluxo continua válido para tokens já emitidos.
- Guard anti-scanner: limiares únicos em `server/utils/abuse-limits.ts` com três níveis separados e sem sobreposição — agressivo (scanner: 10/10 min, com `404` direto e log suprimido), moderado (404 comum fora da assinatura: 30/5 min) e genérico (180/min, incluindo os 404 comuns, sem gerar strike). `server/middleware/threat-guard.ts` bloqueia `429` por 10 min ao estourar o limite de scanner ou o de 404 comum, mantém bloqueios temporários em memória por processo (IP canônico, IPv6 agrupado em `/64`). Requisição de usuário autenticado ignora bloqueios persistentes/temporários, scanner e contagem de 404, caindo apenas no limitador genérico de 180/min compartilhado por IP. Bloqueios persistentes ficam em `rate_limits` com id `abuse:ip:<sha256>` (strikes de 3 em 7 dias escalam para 24 h, 7 dias e 30 dias, sem migration) e cache em memória sincronizado entre instâncias por `serverSideEmit` do Socket.IO (`abuse.blocklist.changed`, sem expor a clientes) mais refresh a cada 5 min; a limpeza horária remove linhas inativas com mais de 90 dias. O IP vem de `CF-Connecting-IP`/headers do proxy, confiável só com a origem fechada (Nginx na frente/Cloudflare Tunnel), e os logs de auditoria usam apenas o hash do IP.
- Privacidade e LGPD: `/configuracoes` oferece baixar o relatório de dados e excluir a conta mediante senha atual e confirmação `EXCLUIR`. `POST /api/conta/dados` (same-origin, sessão, rate limit 5/hora, `privacy.data_exported`) devolve JSON com perfil, fichas, vínculos IRT, macros, configuração, anúncios vistos, moderação, sessões (sem `token_hash`), códigos (sem `code_hash`), merges e logs; nunca inclui `password`, `sheet_password`, hashes de sessão/tokens. `POST /api/conta/excluir` (same-origin, sessão, senha, rate limit 5/15 min) executa transação com `SELECT ... FOR UPDATE` e apaga `irt_sheets`, `sheets`, `macros`, `users_config`, `blocked_users`, `announcements_seen`, `site_sessions`, `site_sync_codes`, `action_tokens`, `site_account_merges`, `logs`, bucket de e-mail em `rate_limits` e `users`; não apaga `abuse:ip:%`/contadores globais; limpa o cookie de sessão e desconecta sockets. Logs técnicos remotos permanecem por até 90 dias. Toda tabela nova com `user_id`/FK para `users` precisa entrar na exclusão de conta em `privacy.service.ts` e na lista de grants da migration correspondente para a role de runtime efetiva (`kami_app`/`kami_prod`).
- `kami_app` tem o mínimo de privilégios; `DELETE` em `users` só entra com o fluxo acordado com o bot.

### 3.6 Receita: novo endpoint público

1. Declare o contrato em `shared/types/` (ou reutilize o existente).
2. Crie/estenda o serviço com validação, query parametrizada, cache e fallback.
3. Crie `server/api/<name>.get.ts` com status, `cache-control` e tipo de retorno.
4. Cubra o serviço em `tests/unit/` e o contrato em `tests/e2e/` quando a rota for pública.
5. Se a rota for indexável, inclua no `sitemap.xml` e teste `robots.txt`/sitemap.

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

- Um arquivo por locale: landing em `shared/content/landing/`, jurídico em `shared/content/legal/`.
- A landing hoje tem só `pt-br.ts`; um locale novo entra como `en-us.ts` com o mesmo contrato, sem condicional de idioma espalhada no template.
- O tipo do conteúdo fica junto (`types.ts` no jurídico) e todas as traduções têm a mesma forma.
- Chaves em inglês; valores no idioma do locale. Não traduza string dentro do componente.
- PT-BR atende `/termos` e `/privacidade`; EN-US atende `/terms` e `/privacy`. Cada página declara `lang` no `<html>` e o link alternativo declara o `lang` do outro idioma.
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
- Área privada recebe `robots: noindex, nofollow`; página pública usa `index, follow`, exceto a ficha compartilhada por link, que é sempre `noindex, nofollow`.
- `robots.txt` e `sitemap.xml` são handlers em `server/routes/`; toda rota pública indexável entra no sitemap.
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

- Arquivos em `tests/e2e/*.spec.ts`; o `playwright.config.ts` sobe o dev server em `127.0.0.1:3000` e usa `PLAYWRIGHT_BASE_URL` quando definido.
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

- SemVer `MAJOR.MINOR.PATCH` em `package.json`. A produção está em `6.0.0`; a versão
  de desenvolvimento é `6.2.0`.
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
- [ ] Rotas do painel protegidas, `noindex`, dados derivados da sessão; macros somente leitura; senha exige a atual.
- [ ] Painel com acessos rápidos clicáveis, últimas fichas com `ABRIR`, `VER TODAS` e filtros de fichas por públicas/ao vivo/legadas.
- [ ] Editor de fichas: tipos 0–6 e seções 0–5, legacy, concorrência por `last_use` (`409`), IRT sincronizado por `last_synced_at` e prévia local.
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
