# Zerup · roteiro único de avaliação

Use apenas dados fictícios e um PIN exclusivo para o teste. O computador e o celular precisam estar na mesma rede. Consulte [Operação](DEPLOY_E_OPERACAO.md) para iniciar a prévia. Abra o endereço exibido pelo Vite. No próprio computador, com o servidor em localhost, use [Abrir Zerup](http://localhost:5274/).

## 1. Cadastro e recuperação

- [ ] Em uma aba anônima, toque em **Criar conta**. Digite um endereço fictício novo como `viagem17@zerup.test`. Use o código de oito dígitos exibido na tela, seu nome de teste e um PIN de quatro números. Confira que 1234 é recusado.
- [ ] Saia em **Conta**. Entre com e-mail e PIN. Confira a sessão em outra aba do mesmo perfil.
- [ ] Saia novamente. Use **Entrar → Esqueci meu PIN**. Solicite outro código e confira que somente o último funciona. Entre com o novo PIN.
- [ ] Em uma conta antiga com celular, use **Conta → Vincular e-mail** com outro endereço de teste. Entre pelo e-mail e confira que os grupos continuam os mesmos.
- [ ] Abra um convite individual em um navegador sem sessão. Toque em **Entrar como** e confira o grupo e o saldo. Em **Grupos**, use **Salvar acesso** com um e-mail fictício e um PIN, saia e entre de novo.

- [ ] Em **Amigos**, cadastre alguém pelo nome, lance uma despesa direta e envie o convite. Abra o link em outro navegador, toque em **Já tenho conta**, entre e aceite. Confira o saldo nas duas contas.

## 2. Idioma e dinheiro

- [ ] O inglês está desligado no beta. Alterne o tema e confira datas, valores, nomes dos participantes e a descrição de uma despesa.
- [ ] Mude a moeda padrão. Confira que os lançamentos antigos mantêm a moeda original.
- [ ] Divida R$ 100,01 em três partes. Espere duas de R$ 33,34 e uma de R$ 33,33. Teste também JPY sem casas decimais e KWD com três.
- [ ] Digite 15,00 em BRL e selecione JPY. O valor deve ser 15. Para 15,01 a troca deve pedir ajuste, sem arredondamento silencioso.

## 3. Mesa com convidado e uso sem rede

- [ ] Em **Grupos → Dividir conta ao vivo**, mantenha a opção sem grupo, inclua alguém pelo nome, informe um item e comece a divisão. O nome ficará na lista de amigos.
- [ ] Na mesa, selecione essa pessoa em **Marcando por** e abra **Convidar sem conta → Gerar QR Code**. Use o celular para ler o QR ou copie o link completo, incluindo o trecho após #. O link geral da mesa continua reservado aos participantes com conta.
- [ ] No celular, marque e desmarque itens. Confira a atualização no computador. Revogue o link e verifique que o acesso cessa. Gere outro, conclua o rateio e confira a despesa gravada.
- [ ] Com o formulário de nova despesa já aberto, desligue a rede do celular, salve uma despesa simples e aguarde o aviso da fila. Reconecte e confira um único lançamento. Instalação e abertura a frio offline dependem de um contexto seguro.

- [ ] Com o formulário aberto e sem rede, salve uma despesa em um grupo. Em outro aparelho, encerre o grupo. Reconecte e confira a faixa de despesa não enviada. Reabra o grupo, toque em **Tentar de novo** e confira um único lançamento.
- [ ] Remova um amigo sem saldo pendente. No aparelho dele, confira que não é possível lançar uma despesa com você nem mandar lembrete.

- [ ] Informe um pagamento como devedor. Na conta do credor, abra o aviso em **Atividade**, conteste e confira o aviso na conta de quem pagou.
- [ ] Com saldo pendente, saia de um grupo em **Opções → Participantes**. Confira que o saldo continua em **Amigos** e pode ser acertado.

- [ ] Em **Conta → Minha chave Pix**, salve uma chave fictícia. Com o grupo aberto, abra **Acertos** na conta de quem deve e confira o QR Code e o valor. Desligue **Mostrar durante a viagem** e confira que a chave deixa de aparecer para quem deve.
- [ ] Arquive um grupo em **Opções** e confira que ele continua na lista da outra conta. Tire do arquivo.

## 4. Privacidade e operação

- [ ] Em **Conta → Seus dados**, baixe o JSON e confira seu perfil, grupos, parcelas, comentários e pagamentos.
- [ ] Use uma conta descartável. Confira em **Excluir minha conta** o que ainda impede a exclusão: grupo com outra conta ou saldo com ela. Um grupo só com contatos sem conta não impede e aparece como excluído junto. Após resolver as pendências, confirme com a senha e a palavra ZERUP. O acesso deve ser encerrado.
- [ ] Abra o caminho `/operacao` no mesmo endereço e confira os dados agregados de uso. A prévia permite consultar o painel sem chave por conter apenas dados fictícios.

## Limites da prévia

O código é simulado na tela apenas para endereços terminados em `.test`. Não use e-mail, senha, documentos, fotos ou dados bancários reais. Google e envio real de e-mail precisam de configuração externa. A prévia HTTP na rede local não cobre passkeys, notificações, instalação da PWA e leitura remota de recibos em condições de produção.


# Homologação no celular

Endereço https://zerup-teste.plumabyte.app. Aqui o e-mail é real. Use valores e recibos fictícios.

- [ ] Abra o endereço, toque em **Criar conta** e use seu e-mail. Confira se o código chega e se não cai no spam.
- [ ] Instale o app pela tela inicial, abra por ele e ative as notificações. Use o envio de teste.
- [ ] Ative a biometria, saia e entre com ela.
- [ ] Em **Nova despesa**, fotografe um recibo e confira valor, data e tempo de leitura.
- [ ] Convide outra pessoa, lance uma despesa e confira a notificação no outro aparelho.
- [ ] Cadastre a chave Pix e leia o QR Code com o app do banco, sem concluir o pagamento.
- [ ] Com o app aberto, desligue a rede, lance uma despesa e reconecte.
