# Backend & API — Zerup

## Entrypoint (`src/worker/index.ts`)
- Monta rotas Hono sob `/api` com `cache-control: no-store`, proteção `sameOriginWrites` e tratamento centralizado de `HttpError`.
- WebSocket `/api/live/:id/ws` fica fora do middleware `api` para permitir upgrade HTTP `101` após validar sessão e participação.
- Exporta `scheduled` (cron de recorrências) e o Durable Object `LiveSplit`.

## Rotas principais (`/api/*`)
- `GET /health` — status do Worker e conectividade D1.
- `/setup`, `/auth`, `/passkeys`, `/me` — instalação local, sessão, chaves de acesso e perfil.
- `/avatars` — `GET /`, `GET /:id/:key` (R2), `PUT /` (sprite key ou JPEG 512×512).
- `/people`, `/invites`, `/balances`, `/friends` — amigos, convites pessoais, saldos consolidados e lembretes.
- `/groups` — CRUD, membros, notas, link de convite, `GET /:id/totals` (inclui `byDayPerson`) e `GET /:id/export.csv`.
- `/expenses`, `/payments` — lançamentos, edição com controle de versão, recibos no R2 e `POST /receipts/scan` (Workers AI).
- `/live`, `/push`, `/activity` — divisão ao vivo (Durable Object), assinaturas Web Push (`urgency: "high"`, notificações em despesas, acertos, comentários, grupos, fechamento para devedores e credores, lembretes e recorrência de grupo) e feed de novidades.

## Banco D1 (`src/worker/db/schema.ts`)
- Tabelas: `users`, `sessions`, `passkeys`, `passkey_challenges`, `invites`, `friendships`, `groups`, `group_members`, `expenses`, `shares`, `comments`, `activity`, `push_subscriptions`, `access_requests`, `departures`, `payment_reports` e `expense_revisions`.

## Segurança e Sessão
- Sessões por cookie (token com SHA-256 salvo em `sessions`), senhas com PBKDF2 (`PBKDF2_ITERS=100000`), WebAuthn validado contra `PASSKEY_ORIGIN`.
- A sessão exige conta ativa com account_id. Removidos is_owner, modo observador, limpeza de dados e recuperação de terceiros. O telefone fica fora do perfil compartilhado.
- POST /groups/:id/requests/:requestId decide a entrada ou vinculação. O campo opcional `participant` indica o contato sem conta cujo lugar a pessoa assume. Uma recusa (409) mantém o pedido. POST /groups/:id/transfer transfere a gestão. Os dois verificam o responsável no servidor.
- GET /payments/reports mostra avisos pendentes das partes. POST /payments/reports/:id recebe confirmed, cancelled ou disputed. Confirmação grava as duas partes e o lançamento no mesmo lote.
- PUT /expenses/:id guarda a revisão com a alteração. POST /expenses rejeita a fila de outra conta com HTTP 412 quando o cabeçalho X-Zerup-Account diverge da sessão.

## E-mail e cabeçalhos
- `POST /access/code` responde igual para e-mail com e sem conta. No cadastro, o dono de um endereço já cadastrado recebe um aviso no lugar do código. Na recuperação, o envio roda depois da resposta, e uma falha aparece só no log.
- Toda resposta de `/api` leva CSP `default-src 'none'`, `nosniff` e `no-store`.

## Limites contra abuso
- Todos usam `usage_counts` por `reserve()` em `lib/usage.ts`. A janela começa no primeiro uso. A rede é o IPv4 ou o bloco IPv6 /64 (`networkOf`), guardada como resumo.
- PIN (`pinSchema` em `shared/schemas.ts`): quatro números, sem os óbvios de `obviousPin`. O login ainda aceita a senha longa de contas antigas, e qualquer troca vira PIN.
- Tentativas de PIN (`auth/attempts.ts`): 5 erros em 15 min por rede e conta, 30 por hora por rede e 10 por dia por conta somando todas as redes. O acerto zera a conta e não gasta o limite da rede. A resposta é igual para conta inexistente. Recuperar o PIN por e-mail libera a conta na rede de quem recuperou.
- Códigos por e-mail: 20 por hora e 60 por dia por rede, 8 por hora por endereço. Cadastros param em 80% da cota mensal, e o restante fica para recuperação e vínculo.
- Recibos e mesas: cada conta usa até 10% da cota mensal do serviço.
- Avisos de pagamento vão sem `groupId`, para alcançar quem saiu do grupo, e guardam em `data.report` o pagamento a que se referem. O destino de cada aviso fica em `activityUrl`, usado pelo feed e pelo push.
- `visibleActivity` em `collab.ts` usa EXISTS correlacionado. Não trocar por IN com subconsulta em `expenses`: ela leria a tabela inteira a cada consulta.

## Acesso, privacidade e operação · migração 0011
- POST /access/code e /access/confirm separam cadastro, recuperação e vínculo. O código expira em dez minutos, admite cinco tentativas e o novo substitui o anterior. Somente o resumo do código é persistido. A recuperação revoga sessões e push. POST /auth/login aceita e-mail ou celular no campo histórico phone. O e-mail só é retornado ao titular.
- POST /invites/:token/accept não recebe dados. Sem sessão, entra direto (`enter`) quando GET /invites/:token informa `direct`; senão responde 403. Com sessão, o convite de grupo usa `admit`, a mesma rotina da aprovação, e o de amigo usa `joinContact`. POST /people/:id/invite devolve `kind: reset` quando reabre uma conta. POST /access/confirm com vínculo aceita o PIN de quem ainda não tem. A conferência do código fica em `lib/email-code.ts`.
- GET /google e /google/callback usam código de autorização, estado em cookie, PKCE e perfil confirmado via UserInfo. O vínculo primário usa sub. Não há fusão automática por endereço.
- POST /guest/link exige o criador da mesa. POST /guest/bill recebe o segredo do fragmento no corpo e aceita apenas a seleção da própria pessoa. A resposta omite identificadores dos demais participantes e do grupo.
- POST /payments/pix substitui a rota de Pix do grupo. Recebe a outra pessoa, o contexto, o valor e o sentido, e confere o saldo por `pairBalances`.
- PUT /groups/:id/archive arquiva para quem pede. GET /privacy/erase devolve o que impede a exclusão, pela mesma função usada em POST (`lib/erasure.ts`).
- GET /privacy/export gera JSON do titular. POST /privacy/erase exige PIN e confirmação. GET /ops retorna contagens e cotas agregadas. O cron também descarta códigos, links e contadores expirados.
