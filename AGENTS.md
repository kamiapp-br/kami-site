# AGENTS.md - kami-site

Guia curto para agentes de código neste repositório. A fonte de verdade para arquitetura,
código, segurança e entrega é [docs/padroes-de-projeto.md](docs/padroes-de-projeto.md); o
estado das entregas e pendências fica em [docs/roadmap.md](docs/roadmap.md). Em caso de conflito,
leia e siga o guia de padrões e os documentos por ele referenciados.

## Leia primeiro

1. `docs/padroes-de-projeto.md` (normas obrigatórias de arquitetura, estilo, testes e entrega).
2. `docs/roadmap.md` (entregas, pendências e riscos abertos).
3. `README.md` (visão do produto, scripts e variáveis de ambiente).
4. `docs/deploy.md` quando mexer em ambiente, segredos, migrations ou operação.

## Stack e estrutura

- **Aplicação:** Nuxt 4 SSR, Vue 3 em Options API e TypeScript estrito; runtime Node.js >= 24.12.
- **Dados:** PostgreSQL 18 via `pg` + `sql-template-strings`; Prisma CLI 7 só para schema e
  migrations em `prisma/`, sem Prisma Client no runtime.
- **Tempo real:** Socket.IO + `@socket.io/postgres-adapter`, sem Redis.
- **UI:** CSS puro (`app/assets/css/kami.css` é o design system e não deve ser editado;
  `app/assets/css/site.css` é a camada do site).
- **Testes:** Vitest em `tests/unit/` e Playwright em `tests/e2e/`.
- **Deploy:** PM2 em modo fork, Nginx e Cloudflare (Tunnel); origem fechada atrás do proxy.

Pastas principais: `app/` (Nuxt), `server/` (`api/`, `routes/`, `services/`, `utils/`,
`middleware/`, `plugins/`, `logs/`, `schemas/`), `shared/` (contratos e funções puras usadas nos
dois lados), `prisma/`, `tests/`, `public/`, `docs/` e `deploy/`.

## Comandos

| Comando                                   | Uso                                          |
| ----------------------------------------- | -------------------------------------------- |
| `npm run dev`                             | servidor de desenvolvimento                  |
| `npm run test`                            | testes unitários (Vitest)                    |
| `npm run test:e2e`                        | E2E (Playwright; requer navegador instalado) |
| `npm run typecheck`                       | checagem completa de tipos                   |
| `npm run build`                           | build de produção em `.output`               |
| `npm run db:validate`                     | valida o schema Prisma                       |
| `npm run db:status` / `npm run db:diff`   | estado e drift das migrations                |
| `npx prettier --check <arquivos tocados>` | formatação dos arquivos alterados            |

Rode os testes e a verificação de tipos ao tocar em código; para mudança de rota, UI, SEO ou
build, valide também o build/E2E aplicável. Em Windows use PowerShell (`;` em vez de `&&`).

## Regras não negociáveis (detalhes no guia de padrões)

- Nunca leia, edite ou versione `.env`, `.env.*`, `*.pem` ou `*.key` sem permissão explícita;
  use `.env.example`/modelos. `process.env` só pode ser lido em `server/utils/config.ts`.
- **Vue:** sempre Options API (`defineComponent`/`defineNuxtComponent`); proibido
  `<script setup>`, `ref()` e `reactive()` em `.vue`. Sem `<style>` em `.vue`; CSS de página
  fica em `app/assets/css/site.css`. Não edite `app/assets/css/kami.css`.
- **SQL:** sempre parametrizado com `sql-template-strings`; SQL só em `server/services/` e
  `server/utils/database.ts`. Nunca concatene entrada em SQL. Runtime não executa DDL.
- **Migrations:** arquivos em `prisma/migrations/`; nunca edite migration já aplicada. Não rode
  `db:migrate` em produção sem pedido explícito e nunca no boot da aplicação.
- **Servidor:** handlers finos (sem regra de negócio/SQL); erros internos não vazam stack, SQL
  ou env; use `logger` (nunca `console`) e nunca grave segredos em log.
- **Middleware Nitro:** a ordem é alfabética (`localeCompare`): `observability.ts` →
  `security.ts` → `session.ts` → `threat-guard.ts`. Considere isso ao criar/renomear arquivos em
  `server/middleware/`.
- **Tabelas genéricas:** `rate_limits` e `action_tokens` não têm prefixo `site_` e podem ser
  compartilhadas com o bot; o abuse guard usa chaves `abuse:ip:<sha256>`.
- **IP e proxy:** a confiança em `CF-Connecting-IP` depende da origem fechada atrás do Cloudflare
  Tunnel/Nginx; não reabra porta 443/3000 nem forje cabeçalhos de proxy.
- **Contratos públicos:** rotas, URLs e campos publicados em `shared/`/`README.md` não mudam sem
  atualizar frontend, testes e documentação no mesmo PR.

## Testes

- Unitários (`tests/unit/`): ambiente Node, sem rede e sem banco; injete `query`/relógio/logger
  falsos. Títulos em PT-BR.
- E2E (`tests/e2e/`): Playwright sobe o servidor; autenticados dependem de
  `E2E_AUTH_EMAIL`/`E2E_AUTH_PASSWORD`. Nunca use conta real de produção.
- Teste novo deve provar o comportamento e falhar sem a correção; evite asserção genérica ou
  depender de ordem de execução.

## Git e entrega

- Trabalhe em branch; nunca commite direto na `main`. Use commits descritivos (o bump de versão
  e a tag entram só na promoção de release).
- Preserve alterações não relacionadas já presentes no working tree; não reverta nem formate
  arquivos de outra tarefa sem necessidade.
- Não versione `.output/`, `.nuxt/`, `test-results/`, relatórios, logs ou `.env`.
- Mudou contrato, operação ou escopo? Atualize `docs/roadmap.md`, `docs/padroes-de-projeto.md`,
  `README.md` ou `docs/deploy.md` conforme o caso.
- Deploy e rollback seguem `docs/deploy.md` (uma VPS por vez, `npm ci`, `npm run build`,
  `pm2 reload`, conferir `/api/ready`).
