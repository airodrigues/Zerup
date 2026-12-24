# Zerup · roteiro único de avaliação

Use apenas dados fictícios e uma senha exclusiva para o teste. O computador e o celular precisam estar na mesma rede. Consulte [Operação](DEPLOY_E_OPERACAO.md) para iniciar a prévia. Abra o endereço exibido pelo Vite. No próprio computador, com o servidor em localhost, use [Abrir Zerup](http://localhost:5274/).

## 1. Cadastro e recuperação

- [ ] Em uma aba anônima, toque em **Criar conta**. Digite um endereço fictício novo como `viagem17@zerup.test`. Use o código de oito dígitos exibido na tela, seu nome de teste e uma senha de pelo menos dez caracteres.
- [ ] Saia em **Conta**. Entre com e-mail e senha. Confira a sessão em outra aba do mesmo perfil.
- [ ] Saia novamente. Use **Entrar → Esqueci minha senha**. Solicite outro código e confira que somente o último funciona. Entre com a nova senha.
- [ ] Em uma conta antiga com celular, use **Conta → Vincular e-mail** com outro endereço de teste. Entre pelo e-mail e confira que os grupos continuam os mesmos.
- [ ] Abra um convite individual em um navegador sem sessão. Confirme um e-mail fictício na própria tela do convite, envie o pedido e aprove pelo perfil responsável pelo grupo.

## 2. Idioma e dinheiro

- [ ] Escolha **English** na entrada ou em **Conta**. Alterne o tema. Confira datas, valores, nomes dos participantes e a descrição de uma despesa.
- [ ] Mude a moeda padrão. Confira que os lançamentos antigos mantêm a moeda original. Retorne a **Português**.
- [ ] Divida R$ 100,01 em três partes. Espere duas de R$ 33,34 e uma de R$ 33,33. Teste também JPY sem casas decimais e KWD com três.
- [ ] Digite 15,00 em BRL e selecione JPY. O valor deve ser 15. Para 15,01 a troca deve pedir ajuste, sem arredondamento silencioso.

## 3. Mesa com convidado e uso sem rede

- [ ] Em **Grupos → Dividir conta ao vivo**, mantenha a opção sem grupo, inclua alguém pelo nome, informe um item e comece a divisão. O nome ficará na lista de amigos.
- [ ] Na mesa, selecione essa pessoa em **Marcando por** e abra **Convidar sem conta → Gerar QR Code**. Use o celular para ler o QR ou copie o link completo, incluindo o trecho após #. O link geral da mesa continua reservado aos participantes com conta.
- [ ] No celular, marque e desmarque itens. Confira a atualização no computador. Revogue o link e verifique que o acesso cessa. Gere outro, conclua o rateio e confira a despesa gravada.
- [ ] Com o formulário de nova despesa já aberto, desligue a rede do celular, salve uma despesa simples e aguarde o aviso da fila. Reconecte e confira um único lançamento. Instalação e abertura a frio offline dependem de um contexto seguro.

- [ ] Com o formulário aberto e sem rede, salve uma despesa em um grupo. Em outro aparelho, encerre o grupo. Reconecte e confira a faixa de despesa não enviada. Reabra o grupo, toque em **Tentar de novo** e confira um único lançamento.
- [ ] Remova um amigo sem saldo pendente. No aparelho dele, confira que não é possível lançar uma despesa com você nem mandar lembrete.

## 4. Privacidade e operação

- [ ] Em **Conta → Seus dados**, baixe o JSON e confira seu perfil, grupos, parcelas, comentários e pagamentos.
- [ ] Use uma conta descartável. Confira o bloqueio de exclusão enquanto for responsável por um grupo ou houver saldo pendente. Após resolver as pendências, confirme com a senha e a palavra ZERUP. O acesso deve ser encerrado.
- [ ] Abra o caminho `/operacao` no mesmo endereço e confira os dados agregados de uso. A prévia permite consultar o painel sem chave por conter apenas dados fictícios.

## Limites da prévia

O código é simulado na tela apenas para endereços terminados em `.test`. Não use e-mail, senha, documentos, fotos ou dados bancários reais. Google e envio real de e-mail precisam de configuração externa. A prévia HTTP na rede local não cobre passkeys, notificações, instalação da PWA e leitura remota de recibos em condições de produção.
