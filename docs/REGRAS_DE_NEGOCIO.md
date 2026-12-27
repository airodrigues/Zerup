# Regras de Negócio — Zerup

## Valores e Moedas
- Todos os valores monetários são armazenados e calculados em inteiros (`minor units`: `costMinor`, `amountMinor`, `paidMinor`, `owedMinor`) com código ISO da moeda (`BRL`, `USD`, `EUR`, etc.).
- Lançamentos podem ocorrer em grupos ou diretamente entre amigos (`groupId: null`).

## Modos de Divisão e Acertos
- Despesas suportam `equal`, `exact`, `percent`, `shares`, `adjustment` e `itemized` (vindo da divisão ao vivo).
- Acertos (`isPayment = true`, `splitType = "payment"`) registram transferências entre duas pessoas para quitar dívidas e **nunca** entram nos totais/gráficos de gasto do grupo.

## Grupos, Fechamento e Pix
- `simplifyByDefault`: reduz o número de transferências entre membros do grupo.
- Fechamento (`closedAt`): congela novos lançamentos e avisa quem deve.
- Pix (somente `BRL`): a chave sai apenas para as duas partes de um saldo em aberto e com o valor exato, em grupo, entre amigos ou depois de sair do grupo. Antes do fechamento, depende da opção Mostrar durante a viagem de quem recebe (`anytime`). Chaves salvas antes dessa opção continuam só no fechamento até a pessoa mudar.
- Arquivar é pessoal: tira o grupo da lista de quem arquivou, sem mudar o grupo, os saldos ou os avisos.
- Exclusão lógica (`deletedAt`) em despesas e grupos com opção de restaurar; grupos com despesas/acertos não podem ser excluídos.

## Recorrência
- Despesas com `repeatInterval !== "never"` geram novas ocorrências via cron diário (`09:00 UTC` / `06:00 BRT`).
- A recorrência agenda apenas datas futuras (`nextRepeatDate > hoje`), nunca preenchendo o passado.

## Participação e permissões
- A conta identifica quem entra. Participantes sem conta podem constar no rateio apenas pelo nome. O nome não vincula pessoas automaticamente.
- O criador é o responsável atual pela gestão. Pode transferir essa função para outro integrante com conta. Somente ele altera configurações, gerencia participantes e convites, fecha, reabre, exclui e restaura o grupo. Não há administrador global ou segundo papel de gestão.
- Qualquer membro pode consultar e corrigir despesas abertas do grupo, inclusive fora do próprio rateio. O registro conserva a autoria original, guarda versões anteriores e avisa os envolvidos. Despesas particulares, fotos dos recibos e acertos têm autorização específica.
- Estar no mesmo grupo não cria amizade. Convites coletivos valem sete dias e exigem aprovação por padrão. O responsável pode habilitar entrada automática. O convite individual vem do responsável e já vale como aprovação. Quem tem conta assume só a participação daquele grupo.
- Ao aprovar um pedido do link geral em um grupo com contatos sem conta, o responsável diz se a pessoa é um deles. Se for, a conta assume o lugar e as despesas do contato naquele grupo, e o convite pessoal pendente dele deixa de valer. Não dá para desfazer. É recusado se o contato já tem conta ou saiu do grupo, ou se a pessoa já teve despesas ali. Com entrada automática não há essa pergunta, e a tela recomenda o convite pessoal.
- Todos os integrantes veem em Saldos quem paga a quem no grupo inteiro (`transfers`), inclusive quem já saiu. A aba Acertos mostra só o que cabe à própria pessoa (`debts`).
- Qualquer participante pode sair mesmo com saldo pendente. O responsável transfere a gestão antes. A saída encerra o acesso ao grupo, preserva lançamentos e mantém os próprios saldos. Recorrências envolvendo quem saiu são interrompidas.
- Entre contas, o aviso do pagador aguarda confirmação do recebedor, que também pode contestar. O pagador pode cancelar o aviso. O recebimento registrado diretamente pelo credor já afeta o saldo. Se uma parte não possui conta, o responsável pode registrar manualmente. Nenhuma operação representa verificação bancária.
- São avisados, no feed e por push, quem deve confirmar um pagamento informado, quem teve o pagamento contestado, quem convidou um amigo que aceitou e o responsável por um grupo que recebeu pedido de entrada. Um pagamento respondido deixa de ser novidade e o cancelado some do feed. São até 20 avisos de pagamento por dia entre as mesmas pessoas.

## Identidade e contatos
- O cadastro pelo site e pelo link geral do grupo exige e-mail confirmado e PIN. O convite pessoal entra direto: o contato vira a conta, com tudo o que já foi lançado no nome dele, sem e-mail, PIN ou aprovação. O link vale uma vez, por sete dias.
- A entrada direta só existe se quem convidou cadastrou o contato e já vê todos os grupos, despesas diretas e amizades dele (`lib/reach.ts`). Fora disso, a pessoa entra ou cria conta e assume só aquela participação.
- Quem entrou pelo link e não salvou e-mail nem biometria pode receber de quem o cadastrou um novo link de 24 horas, com a mesma condição de alcance. O novo acesso encerra as sessões anteriores e apaga a chave Pix. Depois de salvar o acesso, só a própria pessoa recupera a conta.
- Contas anteriores e a da instalação continuam entrando pelo celular (`phone_login`).
- O celular de um contato é anotação privada de quem o cadastrou. Não identifica, não autentica e pode constar na agenda de várias pessoas. A API não informa se o número pertence a uma conta.
- Quem já tem conta aceita o convite de amigo sem sair dela. As despesas diretas lançadas no contato passam para a conta e o contato sai da lista de quem convidou. O aceite é recusado se a conta e o contato já estão na mesma despesa, se quem convidou removeu a pessoa ou se é o próprio autor do convite. Participação em grupo continua dependendo do convite do grupo.
- Remover um amigo impede que ele lance despesas diretas, inclua a pessoa em grupo ou mesa, altere, exclua ou comente despesas diretas antigas e mande lembretes. As repetições diretas entre os dois param. O histórico continua visível e um saldo aberto depois ainda pode ser pago. Grupos em comum não mudam.
- Lembrete: um por dia para cada amigo.
- Despesa offline recusada pelo servidor fica no aparelho, com o motivo, até a pessoa tentar de novo ou descartar. Ela não entra nos saldos.

## Acesso público e saída definitiva
- O cadastro por e-mail dispensa telefone. Contas existentes podem vincular um e-mail próprio. Participar de grupo continua dependendo das regras do convite. A recuperação não transfere a titularidade de participações.
- A mesa usa um QR por pessoa sem conta, limitado a quatro horas e à duração da mesa. Substituir, revogar ou fechar invalida o link. Participar por ele não cria credenciais de acesso ao grupo.
- A exclusão da conta só é impedida pelo que afeta outra conta: pagamentos pendentes, saldos com outras contas e gestão de grupos com mais alguém que tenha conta. Grupos em que só a pessoa tem acesso são excluídos junto. O celular dos contatos que ela cadastrou é apagado, e o nome só fica onde outro grupo ainda precisa dele. A identidade financeira continua sem acesso, com nome genérico e sem credenciais. O histórico de despesas e anexos de terceiros não é apagado. O JSON pessoal cobre perfil, vínculos, parcelas, mensagens próprias e pagamentos. O CSV do grupo continua separado.
