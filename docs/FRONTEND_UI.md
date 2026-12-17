# Frontend & UI — Zerup

A marca textual usa `t.app.nome`. Os ícones com Z são provisórios até a definição visual do produto.

## Rotas e Casca
- Definidas em `src/app/App.tsx`: `/grupos`, `/grupos/:id`, `/grupos/:id/totais`, `/amigos`, `/amigos/:id`, `/atividade`, `/conta`, `/despesas/nova`, `/despesas/:id`, `/ao-vivo/nova`, `/ao-vivo/:id`, `/entrar`, `/instalar`, `/convite/:token`, `/g/:code`, `/administrador`.
- `AppShell.tsx`: barra inferior (4 abas) no mobile e barra lateral em `>= 900px`. Em `/grupos/:id` (e `/grupos/:id/totais` quando `layout === "comanda"`), aplica `casca--grupo` para esconder a barra-topo/abas e dar foco à tela.

## Layouts (`comanda` vs `pulso`)
- Controlado por `src/app/layout.ts` (`localStorage["zerup-layout"]` + `data-layout` em `<html>`, aplicado antes do CSS em `index.html`).
- **`comanda` (padrão):** tokens e estilos em `src/app/styles/comanda.css`. Claro: `#f6f3ec` / `#fffdf9`, terracota `#d96b38`, pinho `#1b5e4b`. Escuro: `#141311` / `#1f1d1a`, terracota `#f4a261`, sálvia `#6ee7b7`, pagar `#ffb3a7`.
  - `GroupComanda.tsx`: card da comanda com picote, link `Gráficos ›`, barra proporcional de quanto cada um pagou e atalho de acertos.
  - `TotalsPage.tsx` (`ComandaGraficos`): KPIs (`Total`, `Por pessoa`, `Por dia`), Gastos por dia, Por pessoa (com linha de média), matriz Dia × Pessoa e Por categoria.
- **`pulso` (legado preservado):** estilos em `pulso.css`, `GroupPulse.tsx` e visualização clássica de `TotalsPage.tsx` 100% mantidos para futura troca via painel de admin.

## Tema (`claro` | `escuro` | `auto`)
- Gerenciado por `src/app/tema.ts` (`localStorage["zerup-tema"]` + `data-tema` em `<html>`), sincronizando `<meta name="theme-color">`.

## Avatares
- Catálogo em `src/shared/avatars.ts`, renderização em `ui/bits.tsx` e seletor/recorte em `ui/ProfileAvatar.tsx`.
- **32 avatares em sprites 4×4:** `turma1-0..15` (`public/turma-1.webp`) e `turma2-0..15` (`public/turma-2.webp`), além de upload de foto JPEG 512×512 (armazenada no R2).

## PWA, Offline, Push, Biometria e Modo de Teste
- `vite-plugin-pwa` com `registerType: "prompt"` (`pwa.tsx`), cache offline e fila `outbox` (`offline.tsx`), Web Push (`push.tsx` com `PushCard` em `GroupsPage` e `FriendsPage` + `public/push-sw.js` com `renotify` e refresh automático em janelas abertas) e Passkeys (`biometria.tsx`).
- `AccountPage.tsx` (exclusivo `isOwner`): checkbox **Modo de teste** (`localStorage["zerup-modo-teste"]`) que libera limpeza total da base mediante confirmação `LIMPAR`, preservando a conta do administrador.
