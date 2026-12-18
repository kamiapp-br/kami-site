# Roadmap e pendências - kami-site

> Documento vivo para estado das entregas, próximos passos e riscos abertos. Arquitetura e
> padrões ficam em [padroes-de-projeto.md](padroes-de-projeto.md); operação e deploy em
> [deploy.md](deploy.md); visão do produto no [README](../README.md).
>
> Este documento substitui o antigo `PLANEJAMENTO.md` (construção do zero, D0–D5, encerrado em
> 06/11/2026). O histórico completo de construção e das decisões antigas continua disponível no
> histórico do Git; aqui ficam apenas o estado atual e o que continua vivo.

## Estado das entregas

Último release no repositório: **v6.4.0 - Recuperação de senha**.

| Entrega | Tema                                  | Versão   | Estado                                         |
| ------- | ------------------------------------- | -------- | ---------------------------------------------- |
| D0      | Fundação técnica e deploy             | `0.1.0`  | Concluída (histórico)                          |
| D1      | Landing, estatísticas e jurídico      | `6.0.0`  | Concluída                                      |
| D2      | Login e sessão                        | `6.2.0`  | Concluída                                      |
| D2.1    | Cadastro simples                      | `6.2.0`  | Concluída                                      |
| D2.2    | Painel e conta                        | `6.2.0`  | Concluída                                      |
| D2.3    | Painel e acessos rápidos              | `6.2.0`  | Concluída                                      |
| D2.4    | Recuperação de senha por e-mail       | `6.4.0`  | Concluída                                      |
| D3      | Editor de fichas                      | `6.2.0`  | Concluída                                      |
| D3.1    | Editor multimodo e estrutura da ficha | `6.2.0`  | Concluída                                      |
| D3.2    | Status, galeria e tabela              | `6.2.0`  | Concluída                                      |
| D3.3    | Mobile do editor, ícones e navegação  | `6.2.0`  | Concluída                                      |
| D3.4    | Notificações toast globais            | `6.2.0`  | Concluída                                      |
| D4      | Fichas públicas                       | `6.2.0`  | Concluída                                      |
| D4.1    | Modo leitura do dono                  | `6.2.0`  | Concluída                                      |
| D4.2    | Limite de fichas e premium            | `6.2.0`  | Concluída                                      |
| D5      | Tempo real, sincronização e hardening | `6.2.0+` | Implementada; restam itens de hardening abaixo |
| D6      | Tutoriais                             | —        | Fora do escopo atual (decisão futura)          |

Depois da D5 entraram: logger com `raw_path` (6.2.4), deploy automático, mudança de username
(6.3.0), recuperação de senha (6.4.0) e o abuse guard anti-scanner com bloqueio persistente de
IP reincidente (working tree, sem migration).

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
5. **D6 - Tutoriais:** `/tutoriais` segue redirecionando; decidir se os tutoriais vivem no site,
   no bot ou nos dois, com conteúdo em `shared/content/` e slugs estáveis.
6. **Macros:** manter `/macros` somente leitura até definir o editor de macros; sem uso
   confirmado, continuam como roadmap sem números.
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
| Macros sem editor definido                      | Painel só lista                            | Manter leitura e “em desenvolvimento” até definir a entrega                                        |
| Ownership de DNS/Cloudflare e health check      | Bloqueia failover automático               | Confirmar conta, zonas, registros e `/api/ready`                                                   |
| Site antigo ainda no ar                         | URLs e SEO                                 | Mapear redirects e desligar após validação                                                         |
| Segredo legado do antigo `site.env`             | Segurança                                  | Garantir que foi rotacionado e que nunca volte ao repositório                                      |
| Avisos do `npm audit` em Nuxt/Nitro             | Build, não runtime                         | Reavaliar com `npm audit`; não rebaixar o framework                                                |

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
  IRT a cada 30 s no bot ativo.
- Deploy em duas VPS com PM2 fork, Nginx e Cloudflare; migrations aplicadas uma vez por release
  com role de migration.
- Abuse guard anti-scanner: 3 níveis configuráveis em `server/utils/abuse-limits.ts` (scanner
  10/10 min, 404 comum 30/5 min, genérico 180/min), bloqueio temporário de 10 min, strikes
  persistentes 3/7 dias → 24 h/7 d/30 d e sincronização entre instâncias por
  `serverSideEmit` + refresh de 5 min.
