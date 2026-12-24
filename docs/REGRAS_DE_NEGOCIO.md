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

## Participação e permissões
- A conta identifica quem entra. Participantes sem conta podem constar no rateio apenas pelo nome. O nome não vincula pessoas automaticamente.
- O criador é o responsável atual pela gestão. Pode transferir essa função para outro integrante com conta. Somente ele altera configurações, gerencia participantes e convites, fecha, reabre, exclui e restaura o grupo. Não há administrador global ou segundo papel de gestão.
- Qualquer membro pode consultar e corrigir despesas abertas do grupo, inclusive fora do próprio rateio. O registro conserva a autoria original, guarda versões anteriores e avisa os envolvidos. Despesas particulares, fotos dos recibos e acertos têm autorização específica.
- Estar no mesmo grupo não cria amizade. Convites coletivos valem sete dias e exigem aprovação por padrão. O responsável pode habilitar entrada automática. Convites individuais de grupo sempre exigem aprovação para assumir uma participação. O histórico transferido se limita ao grupo.
- Qualquer participante pode sair mesmo com saldo pendente. O responsável transfere a gestão antes. A saída encerra o acesso ao grupo, preserva lançamentos e mantém os próprios saldos. Recorrências envolvendo quem saiu são interrompidas.
- Entre contas, o aviso do pagador aguarda confirmação do recebedor, que também pode contestar. O pagador pode cancelar o aviso. O recebimento registrado diretamente pelo credor já afeta o saldo. Se uma parte não possui conta, o responsável pode registrar manualmente. Nenhuma operação representa verificação bancária.

## Identidade e contatos
- Conta nova é identificada por e-mail confirmado, inclusive ao aceitar um convite. O link prova o convite, não a identidade. Contas anteriores e a da instalação continuam entrando pelo celular (`phone_login`).
- O celular de um contato é anotação privada de quem o cadastrou. Não identifica, não autentica e pode constar na agenda de várias pessoas. A API não informa se o número pertence a uma conta.
- Remover um amigo impede que ele lance despesas diretas, inclua a pessoa em grupo ou mesa, altere, exclua ou comente despesas diretas antigas e mande lembretes. As repetições diretas entre os dois param. O histórico continua visível e um saldo aberto depois ainda pode ser pago. Grupos em comum não mudam.
- Lembrete: um por dia para cada amigo.
- Despesa offline recusada pelo servidor fica no aparelho, com o motivo, até a pessoa tentar de novo ou descartar. Ela não entra nos saldos.

## Acesso público e saída definitiva
- O cadastro por e-mail dispensa telefone. Contas existentes podem vincular um e-mail próprio. Participar de grupo continua dependendo das regras do convite. A recuperação não transfere a titularidade de participações.
- A mesa usa um QR por pessoa sem conta, limitado a quatro horas e à duração da mesa. Substituir, revogar ou fechar invalida o link. Participar por ele não cria credenciais de acesso ao grupo.
- A exclusão exige resolver pagamentos, saldos e gestão de grupos ativos. A identidade financeira continua sem acesso, com nome genérico e sem credenciais. O histórico de despesas e anexos de terceiros não é apagado. O JSON pessoal cobre perfil, vínculos, parcelas, mensagens próprias e pagamentos. O CSV do grupo continua separado.
