# Backend & API — Zerup

## Entrypoint (`src/worker/index.ts`)
- Monta rotas Hono sob `/api` com `cache-control: no-store`, proteção `sameOriginWrites` e tratamento centralizado de `HttpError`.
- WebSocket `/api/live/:id/ws` fica fora do middleware `api` para permitir upgrade HTTP `101` após validar sessão e participação.
- Exporta `scheduled` (cron de recorrências) e o Durable Object `LiveSplit`.

## Rotas principais (`/api/*`)
- `GET /health` — status do Worker e conectividade D1.
- `/setup`, `/auth`, `/passkeys`, `/me`, `/admin` — setup inicial, login/logout, Passkeys (WebAuthn), perfil/senha e limpeza de base de testes (`POST /admin/reset-test-data`, restrito a `isOwner`).
- `/avatars` — `GET /`, `GET /:id/:key` (R2), `PUT /` (sprite key ou JPEG 512×512).
- `/people`, `/invites`, `/balances`, `/friends` — amigos, convites pessoais, saldos consolidados e lembretes.
- `/groups` — CRUD, membros, notas, link de convite, `GET /:id/totals` (inclui `byDayPerson`) e `GET /:id/export.csv`.
- `/expenses`, `/payments` — lançamentos, edição com controle de versão, recibos no R2 e `POST /receipts/scan` (Workers AI).
- `/live`, `/push`, `/activity` — divisão ao vivo (Durable Object), assinaturas Web Push (`urgency: "high"`, notificações em despesas, acertos, comentários, grupos, fechamento para devedores e credores, lembretes e recorrência de grupo) e feed de novidades.

## Banco D1 (`src/worker/db/schema.ts`)
- Tabelas: `users`, `sessions`, `passkeys`, `passkey_challenges`, `invites`, `friendships`, `groups`, `group_members`, `expenses`, `shares`, `comments`, `activity`, `push_subscriptions`.

## Segurança e Sessão
- Sessões por cookie (token com SHA-256 salvo em `sessions`), senhas com PBKDF2 (`PBKDF2_ITERS=100000`), WebAuthn validado contra `PASSKEY_ORIGIN`.
- A rota de recuperação administrativa por código ainda existe, sem emissor remoto. Revisar na fase 2.
