# Deploy - Kami Site

> Duas VPS idênticas atrás da Cloudflare. Cada uma roda Nginx, PM2 e o build do
> Nuxt; o Postgres é compartilhado com o bot e acessado por um HAProxy local.
> A aplicação não guarda estado: qualquer instância atende qualquer requisição.

## 1. Topologia

```txt
Cloudflare (DNS + proxy + health check)
        │
        ├── VPS A ── Nginx :443 ── PM2 fork ── Nuxt :3000 ── HAProxy 127.0.0.1:5432 ── Postgres
        │
        └── VPS B ── Nginx :443 ── PM2 fork ── Nuxt :3000 ── HAProxy 127.0.0.1:5432 ── Postgres
```

- O site escuta em `127.0.0.1:3000`; nunca exponha essa porta.
- O Postgres é acessado pela role `kami_app`, via HAProxy local, database `kami_prod`.
- Sessões, fichas e filas vivem no banco. Não há cache de disco obrigatório.
- O Socket.IO da D5 usará o adapter Postgres, sem Redis.

## 2. Pré-requisitos da VPS

| Item    | Versão/observação                         |
| ------- | ----------------------------------------- |
| Node.js | 24 LTS ou superior (mesmo runtime do bot) |
| npm     | 11 ou superior                            |
| PM2     | global, para o processo do site           |
| Nginx   | 1.24 ou superior                          |
| HAProxy | local, entregue pelo cluster do Postgres  |
| Git     | somente para o deploy por checkout        |

```bash
sudo apt update
sudo apt install -y nginx git curl
sudo npm install -g pm2
node --version
```

Crie o usuário e os diretórios:

```bash
sudo useradd --system --create-home --shell /usr/sbin/nologin kami
sudo mkdir -p /srv/kami-site /etc/kami /var/log/kami-site
sudo chown -R kami:kami /srv/kami-site /var/log/kami-site
```

## 3. Banco de dados

O **site** é dono do schema Prisma e das migrations a partir da D2. O histórico
fica em `prisma/migrations/` e foi copiado do bot preservando nomes e checksums,
para que a tabela `_prisma_migrations` existente reconheça o histórico.

O runtime continua com uma role só de DML, sem DDL. Em produção as roles atuais
são **`kami_prod`** (runtime) e **`kami_prod_migration`** (migração); os exemplos
abaixo usam `kami_app`/`kami_migrator` como nomes genéricos de desenvolvimento.
As migrations usam a role com DDL configurada em `MIGRATION_DATABASE_URL` e usada
apenas no passo de deploy. A aplicação nunca recebe essa URL.

Antes da primeira migration nova, valide o baseline:

```bash
npm run db:validate
npm run db:status
npm run db:diff
```

O `db:diff` deve sair vazio. Se houver drift, reconcilie antes de criar
qualquer migration. Depois:

```bash
npm run db:migrate
```

Rode a migration uma vez por release, antes de recarregar as duas VPS. Não
coloque `prisma migrate` no boot da aplicação. Quando a release também atualizar
o bot, aplique a migration antes de subir a instância ativa: o tratamento de
`10008 Unknown Message` usa a coluna `irt_sheets.sync_failures`.

A migration `20261222190000_site_macros` cria `site_macros` (exclusiva do site), concede
DML às roles de runtime (`kami_app`/`kami_prod`) e `USAGE, SELECT` na sequence
`site_macros_id_seq`, e **dropa a tabela legada `macros` de forma irreversível,
sem backup lógico pelo site (decisão do dono)**. Confirme o snapshot/backup do cluster antes
de aplicá-la. O bot (`Kami-Bot-HTTP`) não executa macros: antes de enviar/atualizar fichas com
seção Macro (`type: 6`) via IRT, coordene para que o renderer do bot exiba o aviso “Seção de
macros disponível apenas no site” sem quebrar o restante da ficha; na próxima atualização do
bot, remover o model `macros` do espelho.

Exemplo de preparação das roles (rodar como administrador do cluster, uma vez):

```sql
CREATE ROLE kami_app LOGIN PASSWORD 'troque-esta-senha';
GRANT CONNECT ON DATABASE kami_prod TO kami_app;
GRANT USAGE ON SCHEMA public TO kami_app;

CREATE ROLE kami_migrator LOGIN PASSWORD 'troque-esta-senha';
GRANT CONNECT ON DATABASE kami_prod TO kami_migrator;
GRANT USAGE, CREATE ON SCHEMA public TO kami_migrator;

-- DML do runtime; inclua as tabelas novas depois que a migration criá-las.
GRANT SELECT, INSERT, UPDATE, DELETE ON
    users,
    sheets,
    irt_sheets,
    site_macros,
    users_config,
    blocked_users,
    announcements_seen,
    logs,
    servers_config,
    site_sessions,
    socket_io_attachments,
    site_sync_codes,
    site_account_merges,
    rate_limits,
    action_tokens
TO kami_app;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO kami_app;
```

A role de migration precisa ser dona do schema e das tabelas, ou membro da role
que as possui. O caminho mais simples é reaproveitar a role que o bot já usava
para migrar, guardada em `MIGRATION_DATABASE_URL`. Se criar uma role nova,
transfira a ownership das tabelas existentes antes do primeiro `db:migrate`.

Regras:

- nunca use superusuário no site;
- a role de runtime (em produção `kami_prod`; em dev/local `kami_app`) não recebe DDL; a role de migração não é usada pelo runtime;
- `DELETE` em `users` fica restrito ao fluxo de mesclagem e à exclusão de conta do próprio usuário em `/configuracoes` (mediante senha e confirmação); confirme na migration de grants que a role de runtime efetiva (`kami_prod`/`kami_app`) tem DML nas tabelas apagadas pela exclusão;
- toda tabela nova entra em `prisma/migrations/` e recebe GRANT para a role de runtime efetiva (o bloco `DO` das migrations novas deve cobrir `kami_app` e `kami_prod` quando existirem);
- mudanças em tabelas compartilhadas (`users`, `sheets` e demais tabelas do bot) são
  coordenadas com o bot; a tabela legada `macros` foi removida pela migration
  `20261222190000_site_macros` e `site_macros` é exclusiva do site (entra nos grants de runtime
  e na sequence `site_macros_id_seq` da própria migration);
- o bot mantém o schema como espelho (com o model `macros` a ser removido no próximo ajuste) e
  não roda mais migrations;
- o site conecta em `127.0.0.1:5432` (HAProxy) e não conhece a topologia do cluster.

## 4. Segredos

O PM2 carrega o ambiente nesta ordem: `KAMI_ENV_FILE`, quando definido; o `.env`
na raiz do repositório; e, por último, `/etc/kami/kami-site.env`. Só o primeiro
arquivo encontrado é carregado. Um `KAMI_ENV_FILE` que não existe interrompe o
`pm2 start`/`pm2 reload` em vez de cair no `.env` por engano.

Em produção, o arquivo recomendado fica fora do repositório, em
`/etc/kami/kami-site.env`, com dono do usuário de deploy e permissão `600`. Ele
não vai para o Git e sobrevive a `git clean` ou a um deploy que recria o
diretório.

```bash
sudo install -m 600 -o kami -g kami /dev/null /etc/kami/kami-site.env
sudo -u kami nano /etc/kami/kami-site.env
```

O arquivo deve ser UTF-8 sem BOM: o carregador do Node não remove a marcação
no início do arquivo e a primeira variável do arquivo é ignorada. No
PowerShell 7, grave com `utf8NoBOM`.

Conteúdo mínimo:

```dotenv
NUXT_PUBLIC_SITE_URL=https://kamiapp.com.br
NUXT_PUBLIC_ENVIRONMENT=production
NUXT_PUBLIC_DISCORD_INVITE=https://discord.gg/9rqCkFB
NUXT_PUBLIC_BOT_INVITE=https://discord.com/oauth2/authorize?client_id=716053210179043409

PORT=3000
HOST=127.0.0.1
DATABASE_URL=postgresql://kami_app:senha@127.0.0.1:5432/kami_prod
SESSION_SECRET=32-bytes-aleatorios-exclusivos-do-site
SYNC_CODE_SECRET=32-bytes-aleatorios-para-hmac-dos-codigos
BOT_SYNC_TOKEN=32-bytes-aleatorios-compartilhados-com-o-bot
RESEND_API_KEY=re_troque-pela-chave-de-envio-do-kami
EMAIL_FROM="Kami <nao-responder@kamiapp.com.br>"
EMAIL_DAILY_LIMIT=100
EMAIL_MONTHLY_LIMIT=3000
DISCORD_LOG_WEBHOOK_URL=https://discord.com/api/webhooks/000000000000000000/troque-este-token
OWNER_DISCORD_ID=000000000000000000
LOG_LEVEL=info
INSTANCE_NAME=kami-site-a
LOGGER_URL=https://logger.kamiapp.com.br
LOGGER_TOKEN=klp_token-de-ingestao-da-vps
ABUSE_GUARD_ENABLED=true
LOG_HTTP_PAYLOADS=true
LOG_WS_PAYLOADS=true
LOG_PAYLOAD_MAX_BYTES=16384
DB_POOL_MAX=10
DB_CONNECTION_TIMEOUT_MS=5000
DB_STATEMENT_TIMEOUT_MS=5000
```

Não deixe o `.env` de desenvolvimento em `/srv/kami-site`: ele tem precedência
sobre `/etc/kami/kami-site.env` e o formato passa na validação do boot, então o
processo subiria com o banco e o segredo errados, sem aviso. Se preferir manter o
arquivo dentro do repositório, confira `chmod 600`, dono `kami` e os valores de
produção. `PORT` e `HOST` vêm do próprio arquivo, carregado pelo Node via
`--env-file-if-exists` antes de a aplicação subir. O `ecosystem.config.cjs` não
define defaults para eles: se definisse `3000`/`127.0.0.1` no bloco `env`, o PM2
injetaria esses valores primeiro e o arquivo nunca prevaleceria (o Node não
sobrescreve variável já existente).

Para mudar a porta ou o bind, edite o arquivo:

```dotenv
PORT=3000
HOST=127.0.0.1
```

No Developer Portal, habilite `Guild Install` e `User Install` em **Installation → Installation Contexts** e configure os defaults: `applications.commands` para usuário e `applications.commands` + `bot` (permissões `52224`) para servidor. O link curto de `NUXT_PUBLIC_BOT_INVITE` usa esses defaults e deixa o usuário escolher o contexto; uma URL com `scope`/`permissions` explícitos vale para um único `integration_type`.

A URL de migration não fica no mesmo arquivo da aplicação. Use um arquivo
separado, como `/etc/kami/migrations.env`, com permissão `600`, lido apenas no
passo de deploy. `MIGRATION_DATABASE_URL` usa a role `kami_migrator`; o runtime
continua usando `DATABASE_URL` com `kami_app`.

A CLI do Prisma segue a mesma ordem do `ecosystem.config.cjs`: lê o arquivo
apontado por `KAMI_ENV_FILE`; sem ele, o `.env` da raiz e, por último,
`/etc/kami/kami-site.env`. Um único arquivo é carregado, e variáveis já definidas
no ambiente têm precedência sobre ele. Por isso o passo de migration aponta
`KAMI_ENV_FILE` para o arquivo de migration, sem precisar exportar as variáveis
no shell; `MIGRATION_DATABASE_URL` continua tendo prioridade sobre
`DATABASE_URL`.

Gere o `SESSION_SECRET` com `openssl rand -base64 48`. Ele fica reservado para
cookies assinados da D4; a sessão opaca da D2 não é assinada por ele. Para revogar
todas as sessões, limpe a tabela `site_sessions` em vez de trocar o segredo.

O `BOT_SYNC_TOKEN` autentica o bot nas salas de serviço do Socket.IO e no
endpoint interno `POST /api/internal/discord/claim`. Gere outro valor com
`openssl rand -base64 48` e configure o mesmo token no bot. Sem ele, o site sobe
normalmente, mas conexões de serviço e o vínculo de conta são recusados.

O `LOGGER_URL` e o `LOGGER_TOKEN` habilitam a cópia assíncrona dos logs para o
kami-logger. Crie um token `klp_...` por VPS no projeto `kami-site` (ambiente
`prod`) e guarde o valor cru apenas no arquivo `600`; ele não volta a ser
exibido. Sem as duas variáveis, o site continua subindo e grava só no stdout.
O `INSTANCE_NAME` identifica a VPS no filtro de instância (`kami-site-a`,
`kami-site-b`). A captura de bodies HTTP e dados de WebSocket é temporária:
`LOG_HTTP_PAYLOADS`/`LOG_WS_PAYLOADS` podem ser desligados sem migration, e os
logs antigos expiram pela retenção de 90 dias. Se o logger estiver fora, o site
continua respondendo; a fila é limitada e os eventos mais antigos são
descartados. Valide a ingestão em `/registros` do kami-logger.

O `SYNC_CODE_SECRET` é usado no HMAC dos códigos de vínculo de conta. Quando
ausente, o site usa o `SESSION_SECRET` como fallback; em produção, prefira um
segredo separado para poder rotacionar códigos sem afetar sessões.

O `RESEND_API_KEY` e o `EMAIL_FROM` habilitam a recuperação de senha por e-mail.
Configure os dois juntos: sem eles o site sobe normal e `POST /api/auth/forgot-password`
responde `503`; validação e reset de tokens já emitidos continuam funcionando. O envio
só é habilitado quando `NUXT_PUBLIC_ENVIRONMENT=production`; em dev, teste ou
homologação as chaves podem existir, mas o endpoint responde `503` do mesmo jeito e o
Resend não é chamado. Em produção, `NUXT_PUBLIC_SITE_URL` precisa ser uma URL
`https://` (o boot falha se faltar ou usar HTTP). O
remetente em `EMAIL_FROM` precisa usar um domínio verificado no Resend (registros
SPF/DKIM), no formato `Nome <endereco@dominio>` ou apenas o endereço; crie uma API key
com permissão de envio para esse domínio. A cota gratuita do Resend é de 100 e-mails
por dia calendário UTC e 3.000 por mês, compartilhada entre domínios, chaves, envios e
recebimentos da mesma conta; por isso o site mantém `emails:daily` (100) e
`emails:monthly` (3000) na tabela `rate_limits` (ajustáveis por `EMAIL_DAILY_LIMIT` e
`EMAIL_MONTHLY_LIMIT`) e ainda lê os headers de quota/rate-limit e trata `429`
(`daily_quota_exceeded`, `monthly_quota_exceeded`, `rate_limit_exceeded`) gravando um
bloqueio compartilhado entre as duas VPS. O envio é inline, com timeout de 5 s e sem
outbox/retry: falha do provedor fica no log e a tentativa já reservada é consumida; o
usuário pode tentar de novo dentro da cota ou é encaminhado ao suporte no Discord
quando o limite é atingido. O sweep horário limpa `rate_limits` antigos e
`action_tokens` expirados/usados há mais de 48 h. O link do e-mail carrega o token no
fragmento `#token=`, então ele não chega ao Nginx/Cloudflare nem aos logs da aplicação.
A migration `20261215160000_action_tokens_rate_limits` cria as tabelas genéricas
`rate_limits` e `action_tokens` (sem prefixo `site_`, compartilháveis com o bot) e o
bloco `DO $$` concede DML para `kami_app` e `USAGE, SELECT` na sequence
`action_tokens_id_seq`. O `NUXT_PUBLIC_SITE_URL` é a base do link enviado por e-mail;
em produção deve ser o domínio público (`https://kamiapp.com.br`).

O `DISCORD_LOG_WEBHOOK_URL` recebe os reportes de problema enviados pelo botão da
topbar e deve apontar para um webhook de um canal privado; trate a URL como
segredo. O `OWNER_DISCORD_ID` guarda o ID numérico do Discord do responsável,
usado para mencioná-lo no reporte. Sem webhook válido, o endpoint responde
`503`; sem owner ID válido, o reporte é enviado sem menção.

Se o arquivo estiver em outro caminho, exporte `KAMI_ENV_FILE` antes de subir o
PM2; o `ecosystem.config.cjs` repassa o valor ao Node via `--env-file-if-exists`
e o comando falha se o caminho não existir.

## 5. Primeira instalação

```bash
sudo -u kami git clone <repositorio> /srv/kami-site
cd /srv/kami-site
sudo -u kami npm ci
sudo -u kami npm run build
sudo -u kami pm2 start ecosystem.config.cjs
sudo -u kami pm2 save
sudo env PATH=$PATH pm2 startup systemd -u kami --hp /home/kami
```

Verifique o processo e o log:

```bash
sudo -u kami pm2 status
sudo -u kami pm2 logs kami-site --lines 50
curl -fsS http://127.0.0.1:3000/api/health
curl -fsS http://127.0.0.1:3000/api/ready
```

O `ready` só responde `200` quando o pool executa `SELECT 1`. Sem banco ele
responde `503`, e a plataforma não deve receber tráfego.

## 6. Nginx

Copie `deploy/nginx/kami-site.conf` para `/etc/nginx/sites-available/kami-site`,
ajuste os caminhos do certificado e ative:

```bash
sudo ln -s /etc/nginx/sites-available/kami-site /etc/nginx/sites-enabled/kami-site
sudo nginx -t
sudo systemctl reload nginx
```

Se o certificado ainda não existir, comente o bloco `listen 443` ou use
Let's Encrypt temporariamente. Para restringir a origem aos IPs da Cloudflare,
use `allow`/`deny` no `server` ou um firewall na borda; não exponha a porta 3000.

## 7. Cloudflare

1. Aponte `kamiapp.com.br` e `www` para as duas VPS (registros proxied).
2. Use SSL/TLS em **Full (strict)** com o certificado de origem instalado.
3. Configure o health check para `https://kamiapp.com.br/api/ready`, esperando
   `200`; o `503` tira a origem do ar.
4. O failover automático entre origens exige Load Balancing (plano pago) ou
   `cloudflared`. Se a conta não tiver o recurso, mantenha o failover manual via
   DNS e documente o procedimento.
5. Mantenha `NUXT_PUBLIC_SITE_URL` igual ao domínio público (`https://`), para
   canonical, OG e links de recuperação de senha. `NUXT_PUBLIC_ENVIRONMENT=production`
   é o que habilita o envio de e-mails transacionais.
6. Os rate limits de login, cadastro e recuperação de senha confiam no
   `CF-Connecting-IP`. Restrinja a origem aos IPs da Cloudflare (ou use Cloudflare
   Tunnel) e configure no Nginx `real_ip_header CF-Connecting-IP` com
   `set_real_ip_from` para os ranges da Cloudflare; sem isso, acesso direto à origem
   pode forjar o cabeçalho e escolher o IP usado pelo rate limit.

## 8. Atualização rolante

Antes de recarregar as VPS, aplique as migrations uma única vez por release, na
primeira VPS e com a role de migration:

```bash
cd /srv/kami-site
sudo -u kami env KAMI_ENV_FILE=/etc/kami/migrations.env npm run db:status
sudo -u kami env KAMI_ENV_FILE=/etc/kami/migrations.env npm run db:migrate
```

Não rode a migration nas duas VPS e não a coloque no boot do processo.

Depois, uma VPS por vez, sempre validando antes de devolver ao balanceamento:

```bash
cd /srv/kami-site
sudo -u kami git fetch --tags
sudo -u kami git checkout <tag>
sudo -u kami npm ci
sudo -u kami npm run build
sudo -u kami pm2 reload ecosystem.config.cjs
curl -fsS http://127.0.0.1:3000/api/ready
curl -fsS http://127.0.0.1:3000/
```

Se o `ready` falhar, não devolva a VPS ao tráfego; veja o rollback.

## 9. Rollback

```bash
cd /srv/kami-site
sudo -u kami git checkout <tag-anterior>
sudo -u kami npm ci
sudo -u kami npm run build
sudo -u kami pm2 reload ecosystem.config.cjs
```

Nunca edite `.output` à mão. Se a falha for de configuração, corrija o
`/etc/kami/kami-site.env` e reinicie com `pm2 restart kami-site --update-env`.

## 10. Verificação de fumaça

```bash
curl -fsS https://kamiapp.com.br/api/health
curl -fsS https://kamiapp.com.br/api/ready
curl -fsS https://kamiapp.com.br/ | head -n 20
curl -fsS https://kamiapp.com.br/termos > /dev/null
curl -sS -o /dev/null -w '%{http_code}\n' https://kamiapp.com.br/ficha/123/amostra
curl -fsS https://kamiapp.com.br/entrar > /dev/null
curl -fsS https://kamiapp.com.br/cadastrar > /dev/null
curl -fsS https://kamiapp.com.br/esqueci-senha > /dev/null
curl -fsS https://kamiapp.com.br/redefinir-senha > /dev/null
curl -sS -o /dev/null -w '%{http_code}\n' https://kamiapp.com.br/painel
curl -sS -o /dev/null -w '%{http_code}\n' https://kamiapp.com.br/fichas
curl -sS -o /dev/null -w '%{http_code}\n' https://kamiapp.com.br/ao-vivo
curl -sS -o /dev/null -w '%{http_code}\n' https://kamiapp.com.br/macros
curl -sS -o /dev/null -w '%{http_code}\n' https://kamiapp.com.br/configuracoes
curl -sS -o /dev/null -w '%{http_code}\n' https://kamiapp.com.br/sync
curl -sS -o /dev/null -w '%{http_code}\n' https://kamiapp.com.br/login
curl -sS -o /dev/null -w '%{http_code}\n' https://kamiapp.com.br/comandos
```

A fumaça da D1 exige `/`, jurídico, `/ficha/:userId/:sheetName` em `302` para a URL canônica,
`/comandos` em `410`, `/api/health` em `200`, `/api/ready` em `200` e a imagem
OG acessível no domínio público.

A fumaça da D2 acrescenta `/entrar` em `200`, `/painel` anônimo em `302` e
`/login` em `302`. Faça um login real com uma conta de teste e confira no
`Set-Cookie` que `kami_sessao` tem `HttpOnly`, `Secure` e `SameSite=Lax`;
depois, o logout deve devolver `204` e o `/painel` deve voltar a redirecionar.

A fumaça da D2.1 acrescenta `/cadastrar` em `200` e um cadastro real com username
e e-mail descartáveis. A conta fica ativa imediatamente, sem verificação de e-mail;
remova a conta de teste pela exclusão de conta em `/configuracoes` (senha + `EXCLUIR`)
ou, se necessário, pelo banco.

A fumaça da D2.4 acrescenta `/esqueci-senha` e `/redefinir-senha` em `200`, com
`noindex` no HTML/`X-Robots-Tag` e `cache-control: private, no-store`. Sem
`RESEND_API_KEY`/`EMAIL_FROM`, `POST /api/auth/forgot-password` com origem válida
responde `503` genérico. Com o Resend configurado, peça a recuperação para uma conta
descartável, confirme o recebimento do e-mail com link
`/redefinir-senha#token=...`, redefina a senha e entre com a nova; confirme que as
sessões antigas foram invalidadas e que o mesmo link não funciona de novo. Os limites
são 2 pedidos/dia UTC por e-mail e 100/dia e 3.000/mês globais; a terceira tentativa
no mesmo dia deve retornar `429` com `code: password_reset_daily_limit` e
encaminhamento ao suporte no Discord.

A fumaça da D2.2 acrescenta `/fichas`, `/ao-vivo`, `/macros`, `/configuracoes` e
`/sync` anônimos em `302`. Com login, essas páginas respondem `200`, com `noindex`,
e o painel mostra conta, contagens reais, fichas recentes e os vínculos IRT em modo
somente leitura.

A fumaça de macros acrescenta, com login, `/macros` em `200` com `noindex, nofollow` e
`cache-control: private, no-store`; uma página pública `/macro/<userId>/<macroName>` de um
documento publicado responde `200` (ou `401 macro_password_required` quando houver senha sem
cookie) com `X-Robots-Tag: noindex, nofollow` e `Cache-Control: private, no-store`, fora do
sitemap; `/macros` anônimo continua em `302` e `robots.txt` mantém `Disallow: /macros` e
`Disallow: /macro/`.

A fumaça da D3 acrescenta, com login, criar uma ficha descartável, abrir
`/:userId/ficha/:sheetName`, adicionar um atributo de cada tipo, salvar, recarregar e conferir os
valores. Edite a mesma ficha em duas abas e confirme o `409` na segunda; exclua no
fim. Uma ficha com IRT deve abrir somente leitura e responder `423` em PATCH/DELETE.
O release `6.2.0` fica pendente de migração no `kami_prod`, revisão jurídica e
promoção.

## 11. Observabilidade e operação

- Logs JSON em `/var/log/kami-site/out.log` e `error.log`, com `time: true`.
- Cada requisição recebe `x-request-id`; use o valor para correlacionar Nginx,
  Cloudflare e aplicação.
- Alertas mínimos: 5xx, latência acima do normal, `/api/ready` falhando e pool
  esgotado.
- O shutdown do PM2 tem 8 segundos para fechar o pool; não aumente sem revisar o
  tempo de drenagem do Nginx.
- Backup e restore são responsabilidade do cluster do Postgres; faça um ensaio
  antes do lançamento. A migration `site_macros` dropa a tabela legada `macros` sem backup
  lógico pelo site; confirme o snapshot do cluster antes do deploy.

## 12. Problemas comuns

| Sintoma                           | Causa provável                                                          | Ação                                                                                                         |
| --------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Processo reinicia em loop         | `SESSION_SECRET` ou `DATABASE_URL` inválidos                            | `pm2 logs`, validar o env                                                                                    |
| `/api/ready` 503                  | HAProxy/Postgres fora ou credencial errada                              | testar `psql` com a role `kami_app`                                                                          |
| Página sem CSS/fontes             | build incompleto ou cache antigo                                        | refazer `npm run build`, limpar cache da Cloudflare                                                          |
| 502 no Nginx                      | app não está em `127.0.0.1:3000`                                        | `pm2 status`, `ss -ltnp`                                                                                     |
| Sessões somem após deploy         | banco trocado, `site_sessions` limpa ou cookie expirado                 | conferir `DATABASE_URL`, `site_sessions` e validade do cookie                                                |
| `db:migrate` falha com permissão  | migration rodou com `kami_app` ou role sem DDL                          | usar `MIGRATION_DATABASE_URL` com `kami_migrator`                                                            |
| `db:status` mostra drift          | schema e migrations fora de sincronia                                   | reconciliar antes de criar migration; não editar migration aplicada                                          |
| Recuperação de senha responde 503 | `RESEND_API_KEY`/`EMAIL_FROM` ausentes ou inválidos                     | conferir env e boot; os dois devem estar definidos juntos                                                    |
| E-mails de recuperação não chegam | domínio não verificado, cota da conta esgotada ou `blocked_until` ativo | conferir SPF/DKIM, logs `auth.password_reset.email_failed` e `rate_limits` (`emails:daily`/`emails:monthly`) |
| 429 `email_limit_reached`         | limite global diário/mensal ou pausa por rate-limit do Resend           | aguardar reset UTC, revisar `EMAIL_DAILY_LIMIT`/`EMAIL_MONTHLY_LIMIT` e o consumo da conta compartilhada     |
