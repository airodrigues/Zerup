# Erros e Correções

Consulte este arquivo antes de tarefas sensíveis ou recorrentes.

## 1. Edição parcial de variáveis CSS do tema escuro (`comanda.css`)
- **Erro:** ao clarear `--pagar` no tema escuro, apenas o bloco `@media (prefers-color-scheme: dark)` foi atualizado (indentação de 4 espaços); o bloco `:root[data-layout="comanda"][data-tema="escuro"]` (2 espaços) continuou com a cor antiga.
- **Causa raiz:** `edit_file` com target de 4 espaços casou apenas com uma das duas regras de tema escuro.
- **Correção:** aplicar o mesmo valor nos dois seletores (`@media (prefers-color-scheme: dark)` e `[data-tema="escuro"]`) e confirmar via `read_file`.
- **Regra atual:** alterar a paleta central em tokens.css e verificar a escolha manual e automática nos dois temas. Os blocos antigos foram substituídos.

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

## 7. Permissões independentes da ordem de instalação
- Desativar o modo observador deixava exceções diretas de proprietário em grupos, exportações e acertos. A primeira conta agora segue as mesmas regras das demais.
- Em rotas novas, validar a participação e a ação no servidor. Testar com primeira conta externa ao grupo, responsável, membro fora do rateio, ex-integrante e partes de um acerto.
- A fila compartilhada podia reenviar despesas como outra conta ou perder pendências na saída. A fila é separada por usuário e o servidor confere a identidade do reenvio.

## 8. Revisão do protótipo em navegador
- Um nome de função global colidiu com window.top e impediu a montagem das telas. Renomeado para pageHeader. Conferir sempre o HTML empacotado.
- A data nativa apareceu em formato americano. A prévia agora mostra dia, mês e ano em português e mantém o seletor nativo. Revisado também o contraste da paisagem no Petrol e a posição da ação Salvar em telas baixas.

## 9. Data e contraste do formulário real
- O campo date nativo apareceu em formato americano mesmo com o navegador em português. Fora do foco, a data é apresentada em dia/mês/ano. A edição mantém o controle nativo e o valor ISO.
- Avatares com fundos claros fixos herdavam letras claras no Petrol. Fixada cor de texto escura nesses fundos. Testar também participantes sem foto.

## 10. Nome digitado no convite individual
- A variável local name do convite ocultava o estado React do campo de cadastro. O nome sugerido aparecia preenchido mesmo com estado vazio, resultando em erro 400. A saudação agora usa invitedName e o campo usa o estado digitado.
- Ao testar, usar um nome diferente da saudação e confirmar o pedido, a aprovação e a entrada em outra sessão. Reiniciar a prévia após recompilar para servir o novo bundle.

## 11. Convite no celular exibia a identidade antiga
A URL de convite montava uma tela independente com cartão verde, enquanto a verificação visual cobria a página de boas-vindas. Substituídos os estilos exclusivos pela apresentação compartilhada. Ao revisar a entrada, testar também os links diretos, inclusive sem sessão, sem enviar convites reais.

## 12. Cursor difícil de localizar ao digitar o valor
A centralização e a largura variável deslocavam a posição inicial dos dígitos. Ao testar o formulário em telas estreitas, conferir a posição do cursor com o campo vazio e preenchido e verificar se a tecla Tab leva da descrição ao valor.

## 13. Data e nomes em telas estreitas
Ao recuperar a disposição anterior, o navegador exibiu mês antes do dia e o saldo reduziu o espaço do nome do grupo. Mantida a apresentação dia/mês/ano fora do foco e permitida a quebra do nome. Conferir em 320 px com saldo não zerado e manter o seletor de data nativo durante a edição.

## 14. Saldo visível em outra aba após sair
Reproduzido com Grupos e Conta abertos no mesmo perfil. A aba de Grupos mantinha o resumo após sair em Conta. Ao testar uma mudança de sessão, verificar a aba inativa sem recarregar ou devolver o foco, depois entrar novamente e verificar as duas abas.

## 15. Cadastro pelo botão de boas-vindas
A mudança do parâmetro de consulta mantinha o componente de login montado. O formulário ativo agora acompanha a URL. Testar o botão na página inicial e o retorno ao convite, além do endereço direto.

## 16. Criação offline pausada
A política padrão de rede pausava a mutação antes do tratamento de erro que alimenta a fila. Usar networkMode always para novas despesas. A verificação deve incluir fechar a aba offline, reconectar e confirmar um único lançamento com o GUID original.

## 17. Precisão na mudança de moeda
A troca conservava as unidades mínimas sem considerar as casas decimais. Converter a representação da quantia e das partes, recusando valores inexatos. Exercitar BRL, JPY e KWD na ida e na volta.

## 18. Instruções de instalação desatualizadas
O guia ainda indicava que cadastro e recuperação estavam indisponíveis. A partir da fase 4, distinguir a simulação local do envio real. Ao documentar uma nova instalação, conferir o caminho do banco de teste, o primeiro acesso e o modo usado na compilação e na prévia.


## 19. Despesa recusada saía da fila offline
A recusa do servidor apagava a despesa e deixava só um aviso rápido. Agora a fila guarda o item com o motivo. Nenhum caminho automático pode apagar um lançamento que a pessoa não descartou.

## 20. Subconsulta que lia despesas de todos os usuários
`IN (SELECT id FROM expenses WHERE ...)` com filtro que não usa índice faz o SQLite montar a lista da tabela inteira. As novidades liam uma linha por despesa do banco. Em consulta frequente, usar EXISTS correlacionado e medir `meta.rows_read`, como em `activity-cost.test.ts`.

## 21. Bloqueio de conta usado contra o próprio dono
O contador único por conta permitia que qualquer pessoa trancasse outra com cinco erros. Limites de senha combinam rede e conta. Cota global precisa de limite por pessoa ou rede e de reserva para a recuperação de senha.

## 22. Celular único entre todos os usuários
A unicidade global impedia duas pessoas de terem o mesmo contato e revelava números cadastrados. Dado digitado por terceiro nunca é credencial nem chave única global.

## 23. Remoção de amigo só escondia a lista
A amizade oculta continuava valendo como autorização. Para agir sobre outra pessoa, usar `canInvolve` ou `ensureNotRemoved`. `areFriends` serve apenas para consultar o histórico.

## 24. Regra permitida pela API e bloqueada na tela
O botão Sair do grupo reaproveitava a trava de remover outra pessoa e ficava desabilitado para quem tinha despesas. Ao mudar uma permissão no servidor, conferir na tela o caminho de quem a usa.

## 25. Nome de quem saiu do grupo
As telas montavam os nomes só com os participantes atuais, e um acerto com quem saiu apareceria como undefined. Usar também `former`, que traz quem saiu e ainda está nos lançamentos.

## 26. Inicialização local em segundo plano

O ambiente bloqueou a tentativa de iniciar o Vite por Start-Process com redirecionamento de logs. Funcionou executar o script dev diretamente em sessão ativa, com os argumentos --mode teste --host 0.0.0.0 --port 5274 --strictPort. Encerrar essa sessão interrompe o acesso.

## 27. Gatilho antigo na troca de branches

O vínculo de homologação ainda pode apontar para main durante a transição. Conferir a branch e o SHA nos logs do Workers Builds antes de considerar uma versão publicada. O teste em scripts/publicacao.test.mjs cobre a transição e impede publicação cruzada.

## 28. Dois ambientes no mesmo commit

Quando main e develop apontam para o mesmo SHA, o GitHub reúne os checks dos dois ambientes. Para verificar o isolamento, usar uma alteração exclusiva da develop e comparar também o HTML e o JavaScript servidos antes e depois.

## Vitest sem acesso à porta local

Se o pool da Cloudflare falhar com `listen EPERM 127.0.0.1` antes de executar os testes, o ambiente bloqueou a abertura da porta local. Execute `npm test` em um ambiente com permissão de escuta local e confira a contagem de testes executados.
