# Frontend & UI — Zerup

A marca textual usa `t.app.nome`. Os ícones com Z são provisórios até a definição visual do produto.

## Rotas e Casca
- Definidas em `src/app/App.tsx`: `/grupos`, `/grupos/:id`, `/grupos/:id/totais`, `/amigos`, `/amigos/:id`, `/atividade`, `/conta`, `/despesas/nova`, `/despesas/:id`, `/ao-vivo/nova`, `/ao-vivo/:id`, `/entrar`, `/instalar`, `/convite/:token`, `/g/:code`.
- `AppShell.tsx`: barra inferior (4 abas) no mobile e barra lateral em `>= 900px`. Em `/grupos/:id` (e `/grupos/:id/totais` quando `layout === "comanda"`), aplica `casca--grupo` para esconder a barra-topo/abas e dar foco à tela.

## Layouts (`comanda` vs `pulso`)
- Controlado por `src/app/layout.ts` (`localStorage["zerup-layout"]` + `data-layout` em `<html>`, aplicado antes do CSS em `index.html`).
- **Comanda (padrão)** usa os estilos de comanda.css e zerup.css. O menu de opções reúne o resumo e as ações de fechar e reabrir.
  - `GroupComanda.tsx`: card da comanda com picote, link `Gráficos ›`, barra proporcional de quanto cada um pagou e atalho de acertos.
  - `TotalsPage.tsx` (`ComandaGraficos`): KPIs (`Total`, `Por pessoa`, `Por dia`), Gastos por dia, Por pessoa (com linha de média), matriz Dia × Pessoa e Por categoria.
- **Pulso** usa GroupPulse e os gráficos diários. A escolha entre Comanda e Pulso fica em Conta → Visual dos grupos e afeta apenas o aparelho atual.

## Tema (`claro` | `escuro` | `auto`)
- Gerenciado por `src/app/tema.ts` (`localStorage["zerup-tema"]` + `data-tema` em `<html>`), sincronizando `<meta name="theme-color">`.

A primeira visita abre no claro, como no Rachaí; em Conta dá para seguir o aparelho. A paleta PlumaByte v2 (Light e Dark) é compartilhada pelos layouts em `styles/tokens.css`. A fonte variável DM Sans e a licença ficam em `src/app/styles/`. As cores de abertura também aparecem em index.html, tema.ts e no manifesto PWA.

## Telas do aplicativo
- WelcomePage mostra o acesso disponível conforme a instalação, a biometria em aparelhos compatíveis e uma demonstração local de rateio. LoginPage mantém os fluxos por convite e PIN.
- GroupsPage usa os saldos líquidos por contato da consulta de saldos. Separa as moedas e calcula créditos e débitos sem somar moedas diferentes.
- ExpenseFormPage mantém os cinco modos de rateio, os múltiplos pagadores e a edição. O botão de leitura fica visível no cadastro. O formulário agrupa recorrência e notas. A barra de salvar fica fixa durante a rolagem.

## Avatares
- Catálogo em `src/shared/avatars.ts`, renderização em `ui/bits.tsx` e seletor/recorte em `ui/ProfileAvatar.tsx`.
- **38 avatares em sprites 4×4:** `turma1-0..15` (`public/turma-1.webp`), `turma2-0..15` (`public/turma-2.webp`) e `futebol1-0..5` (`public/futebol-1.webp`), além de upload de foto JPEG 512×512 (armazenada no R2).

## PWA, Offline, Push, Biometria
- `vite-plugin-pwa` com `registerType: "prompt"` (`pwa.tsx`), cache offline e fila `outbox` (`offline.tsx`), Web Push (`push.tsx` com `PushCard` em `GroupsPage` e `FriendsPage` + `public/push-sw.js` com `renotify` e refresh automático em janelas abertas) e Passkeys (`biometria.tsx`).
- Participantes e pedidos ficam em GroupPage. `JoinRequest` pergunta se quem pede entrada já está na lista. GroupsPage orienta quem não tem grupo a pedir o convite pessoal. O responsável também controla aprovação em GroupExtras. ExpensePage exibe o histórico. PaymentReports mostra avisos em Grupos.
- Cache de consulta e fila usam chaves por conta. Ao sair, a interface alerta sobre lançamentos pendentes e remove o cache de leitura. A fila permanece no IndexedDB para reenvio pela mesma conta. Um evento de armazenamento sem dados pessoais sincroniza entrada e saída nas abas da mesma origem. As outras abas descartam consultas privadas e, na entrada, consultam /me. A troca de usuário remonta a interface autenticada.

## Protótipos da fase 3
- [Zerup.html](../prototipos/fase-3/Zerup.html) abre offline. Visão geral exibe quatro telas por tema. Comparar exibe a mesma tela nas duas paletas. Navegar simula o fluxo da viagem. Os dados fictícios são restaurados ao recarregar.
- Fontes em `prototipos/fase-3/`. Rode `node prototipos/fase-3/pack.cjs` na raiz para gerar o HTML único. As capturas estão em [Cream](../prototipos/fase-3/cream.png) e [Petrol](../prototipos/fase-3/petrol.png).
- Origem dos recursos locais — CSS adaptado de `experiments/design-system/system.css` da PlumaByte, pluma e Space Grotesk de `brand/`, ícones Lucide da dependência do app e avatares de `app/public/turma-1.webp`. Licenças da fonte e dos ícones em `assets/` e no HTML. Paisagem e miniaturas desenhadas em SVG para o estudo.
- Simulação limitada à viagem Rio com amigos e divisão igual em BRL. Entrada, leitura de recibo e persistência são simuladas. Sem chamadas ao Worker.

## Layout compartilhado de entrada
EntryBrand reúne a marca, a assinatura e a paisagem de cada tema. Em telas largas, o formulário de entrada exibe uma comanda de exemplo ao lado. EntryLayout envolve login, instalação inicial, convite individual, convite de grupo e estados de erro e confirmação. A rota /g/:code fica fora do AppShell para evitar cabeçalho duplicado. O login aberto pelo convite pessoal retorna ao mesmo formulário, preservando os dados digitados.

Sem sessão, InvitePage entra com um toque. AccessCard, em Grupos e Amigos, sugere salvar e-mail e PIN antes de instalar, porque o app instalado no iPhone pode não herdar a sessão. Conta avisa quem tenta sair sem ter como voltar, e Criar PIN abre a mesma folha de e-mail e PIN para quem ainda não tem e-mail. Já tenho conta abre o login e volta ao convite, que explica o que passa para a conta antes de aceitar.

## Tela do grupo
A referência é o Rachaí, a pedido de Alexandre. O topo tem só o nome, o tema e as opções. Voltar fica na barra de baixo, em Grupos, ao lado de Nova despesa e Encerrar. O selo da Comanda conta os acertos da pessoa. Os links Gráficos e Totais usam a cor `--caneta`, como no original, com contraste menor que o de `--caneta-forte`. As categorias seguem a ordem de viagem: comida, transporte, lazer e só depois casa.

O acabamento geral também segue o Rachaí, de um clone de referência em `D:\IA\Rachai`, somente leitura. Texto base de 16 px, campos de 52 px com borda de 2 px, botão de contorno e links em `--caneta`, botão quieto só com texto, perigo em contorno. Item ativo da navegação e opção escolhida em `--via-amarela`. São diferenças mantidas de propósito: topo do grupo sem seta, cartão Saldo geral em Grupos, data em dia/mês/ano e tela de entrada ilustrada. O laranja vivo em texto pequeno tem menos contraste que o marrom anterior.

## Grupos arquivados e pessoas de grupo
GroupsPage separa os arquivados em uma seção recolhida, e os formulários deixam de sugeri-los. FriendPage mostra só Acertar e Pix quando a pessoa é conhecida apenas por um grupo (`friend` falso).

## Despesas não enviadas
A faixa vermelha em AppShell abre a lista do que o servidor recusou, com motivo, Tentar de novo e Descartar. A faixa amarela conta só o que espera conexão.

## Formulário de despesa
Na criação e na edição, a tela mantém o topo do app e as abas. A descrição vem antes do valor, que usa o campo grande do tema. Moeda e data ficam abaixo. Repetição e observações ficam sempre abertas. Em Grupos, Nova despesa é um botão flutuante, com `.espaco-flutuante` no fim da página para ele não cobrir o último item.

## Navegação pública e preferências
- O inglês está desligado por `ENGLISH_READY` em `shared/locale.ts` até a tradução ficar completa. O seletor some e a preferência antiga é ignorada.
- O idioma é local ao aparelho na chave zerup-language. O catálogo inglês em english.ts acompanha a estrutura de strings.ts. A mudança recarrega a página. Categorias e moedas mantêm identificadores independentes do idioma.
- A entrada oferece cadastro, login e recuperação. A conta permite vincular e-mail, exportar e excluir. As páginas /privacidade, /operacao e /mesa ficam fora da navegação autenticada.
- O atalho em Grupos abre a divisão ao vivo. Um convidado individual usa /mesa com segredo no fragmento. O navegador consulta a conta a cada cinco segundos e atualiza a própria seleção por HTTP. Não guardar o segredo na fila, nas métricas ou no cache de consultas.

## Tamanhos de tela
Até 899 px o app usa abas embaixo e uma coluna de até 640 px; de 672 px em diante a lista vira cartão. A partir de 900 px entra a lateral e o conteúdo fica centralizado. A partir de 1200 px, grupo e gráficos usam duas colunas de até 1120 px (`.pulso__resumo` e `.pulso__lista`) e as demais telas, 720 px. O painel `/operacao` tem layout próprio, `.operacao`, pede a chave antes de mostrar os números e a esquece ao fechar.
