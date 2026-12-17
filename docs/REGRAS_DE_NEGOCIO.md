# Regras de Negócio — Zerup

## Valores e Moedas
- Todos os valores monetários são armazenados e calculados em inteiros (`minor units`: `costMinor`, `amountMinor`, `paidMinor`, `owedMinor`) com código ISO da moeda (`BRL`, `USD`, `EUR`, etc.).
- Lançamentos podem ocorrer em grupos ou diretamente entre amigos (`groupId: null`).

## Modos de Divisão e Acertos
- Despesas suportam `equal`, `exact`, `percent`, `shares`, `adjustment` e `itemized` (vindo da divisão ao vivo).
- Acertos (`isPayment = true`, `splitType = "payment"`) registram transferências entre duas pessoas para quitar dívidas e **nunca** entram nos totais/gráficos de gasto do grupo.

## Grupos, Fechamento e Pix
- `simplifyByDefault`: reduz o número de transferências entre membros do grupo.
- Fechamento (`closedAt`): congela novos lançamentos e libera o fluxo de acerto via Pix (para `BRL`), exibindo a chave Pix apenas às partes envolvidas.
- Exclusão lógica (`deletedAt`) em despesas e grupos com opção de restaurar; grupos com despesas/acertos não podem ser excluídos.

## Recorrência
- Despesas com `repeatInterval !== "never"` geram novas ocorrências via cron diário (`09:00 UTC` / `06:00 BRT`).
- A recorrência agenda apenas datas futuras (`nextRepeatDate > hoje`), nunca preenchendo o passado.

## Permissões e Admin
- A instalação local cria o proprietário com token. O acesso de observador está desligado no aplicativo e habilitado na suíte para cobrir esse comportamento. Ainda há permissões diretas de `isOwner` a revisar antes de uso público.
