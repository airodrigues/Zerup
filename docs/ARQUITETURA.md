# Arquitetura — Zerup

PWA de rateio de contas entre amigos e família, rodando como monólito web + API na Cloudflare (`app/`).

## Stack
- **Frontend:** React 19, Vite 8, React Router 8, TanStack Query 5, `vite-plugin-pwa` (Workbox).
- **Backend:** Hono sobre Cloudflare Workers, Drizzle ORM, Durable Object (`LiveSplit`).
- **Banco / Armazenamento / IA:** Cloudflare D1 e R2 locais. A integração opcional com Workers AI está desligada.

## Mapa de pastas (`app/`)
- `src/shared/` — regras puras compartilhadas (dinheiro, divisão, saldos, categorias, avatares, schemas Zod, Pix, WhatsApp, pulso).
- `src/worker/` — API Hono (`routes/`), auth (`auth/`), schema D1 (`db/`), livro-razão e helpers (`lib/`), Durable Object (`live/`).
- `src/app/` — SPA React (`routes/`, `shell/`, `ui/`, `styles/`, `layout.ts`, `tema.ts`, `queries.ts`, `offline.tsx`).
- `public/` — sprites de avatares (`turma-1.webp`, `turma-2.webp`), ícones PWA e `push-sw.js`.
- `drizzle/` — migrações SQL do D1.
- `test/` — testes Vitest (`shared/` e `worker/` rodando em pool Cloudflare Workers local).
- `scripts/` — utilitários (`vapid.mjs`, `setup-local.mjs`).

## Bindings (`app/wrangler.jsonc`)
- `DB` (D1 `zerup-db`), `RECEIPTS` (R2 `zerup-receipts`), `LIVE` (Durable Object `LiveSplit`), cron diário `0 9 * * *`.
