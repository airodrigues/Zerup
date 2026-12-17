# Erros e Correções

Consulte este arquivo antes de tarefas sensíveis ou recorrentes.

## 1. Edição parcial de variáveis CSS do tema escuro (`comanda.css`)
- **Erro:** ao clarear `--pagar` no tema escuro, apenas o bloco `@media (prefers-color-scheme: dark)` foi atualizado (indentação de 4 espaços); o bloco `:root[data-layout="comanda"][data-tema="escuro"]` (2 espaços) continuou com a cor antiga.
- **Causa raiz:** `edit_file` com target de 4 espaços casou apenas com uma das duas regras de tema escuro.
- **Correção:** aplicar o mesmo valor nos dois seletores (`@media (prefers-color-scheme: dark)` e `[data-tema="escuro"]`) e confirmar via `read_file`.
- **Regra definitiva:** sempre que alterar tokens de tema escuro em `tokens.css` ou `comanda.css`, verificar ambos os blocos no arquivo antes de fazer build/deploy.

## 2. Baixo contraste de `--pagar` no tema escuro quente
- **Erro:** `--pagar: #ff8f80` sobre fundo `#1f1d1a` ficou visualmente apagado em comparação ao `--receber: #6ee7b7`.
- **Causa raiz:** luminância insuficiente do coral sobre o cartão café-carvão.
- **Correção:** ajustado para `--pagar: #ffb3a7`.
- **Regra definitiva:** validar contraste de cores semânticas sobre `--folha` (`#1f1d1a` e `#fffdf9`) antes de publicar ajustes visuais.

## 3. Listagem recursiva travando/truncando com `node_modules` no PowerShell 5.1
- **Erro:** `Get-ChildItem -Recurse -Exclude node_modules` percorreu milhares de arquivos dentro de `node_modules`.
- **Causa raiz:** `-Exclude` no PowerShell 5.1 filtra nomes na saída, mas ainda entra nos subdiretórios.
- **Correção:** apontar diretamente para `app\src` ou listar pastas de nível superior separadamente.
- **Regra definitiva:** nunca usar `Get-ChildItem -Recurse` na raiz com `-Exclude node_modules`; mirar apenas os diretórios de interesse.

## 4. Matriz `Dia × Pessoa` sem scroll horizontal e ocultando dias antigos
- **Erro:** dias mais antigos (ex.: `07/dez`) sumiam da matriz `Dia × Pessoa` e a tabela não rolava horizontalmente no mobile.
- **Causa raiz:** `activeDays.slice(-5)` cortava dias anteriores e `.graficos__card` / `.graficos__matriz-wrap` em CSS Grid não tinham `min-width: 0`.
- **Correção:** remover o `.slice(-5)`, adicionar `min-width: 0` nos contêineres grid, `width: max-content` na tabela e primeira coluna fixa (`position: sticky; left: 0`).
- **Regra definitiva:** nunca truncar séries temporais com `.slice(-N)` sem controle de paginação/scroll, e sempre aplicar `min-width: 0` em grid items com `overflow-x: auto`.

## 5. Pontinho de atividade não lida não sumia ao abrir os itens
- **Erro:** abrir uma notificação na aba Atividade ou direto pelo push não apagava o indicador vermelho da aba.
- **Causa raiz:** os links de `ActivityPage` não chamavam `POST /api/activity/read` (apenas o botão "Marcar tudo como lido" fazia isso) e a API não aceitava marcação por item/contexto.
- **Correção:** `POST /api/activity/read` passou a aceitar `{ id?, expenseId?, groupId? }`, com atualização otimista no `useMarkActivityRead()` e marcação automática ao clicar no item ou abrir `ExpensePage`/`GroupPage`.
- **Regra definitiva:** toda rota/item de notificação deve marcar o respectivo registro como lido no servidor ao ser aberto.

## 6. Separação de ambiente e identidade
- O texto da marca estava repartido entre elementos JSX e escapava à busca pelo nome completo. Centralizado em `t.app.nome`. Conferir também ícones, manifesto e nomes de chaves locais.
- A regeneração dos tipos sem segredos de push revelou uma incompatibilidade com o ambiente local. Os campos VAPID são opcionais em `src/worker/push-env.d.ts`. Se o TypeScript mantiver erros em cache após mudar declarações globais, repetir com `npm run typecheck -- --force`.
