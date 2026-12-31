# Sprint atual — Zerup

## Avatares de futebol

O seletor de perfil oferece um torcedor e uma torcedora de São Paulo, Corinthians e Santos. Os 32 desenhos anteriores mantêm as mesmas chaves.

## Entrega para avaliação

A referência atual está em [Bloqueadores do beta](#bloqueadores-do-beta--24122026), sobre a entrega das [Fases 4 a 7](#fases-4-a-7--avaliação-integrada-local--17122026). Os registros anteriores documentam a evolução do produto. O código e a documentação ficam na branch `main` do [GitHub privado do Zerup](https://github.com/airodrigues/Zerup). O envio do código é independente da ativação do serviço em produção.

A revisão para integração confirmou a compilação normal, a verificação completa de tipos e os 318 testes em 31 arquivos. O Vite ainda aponta o tamanho do pacote e a importação estática e dinâmica de `offline.tsx`.

## Fase 2 · 16/12/2026
Alexandre aprovou a proposta de contas e participação com um ajuste no item 8. Todos os integrantes podem corrigir despesas do grupo. A gestão fica com o criador ou seu sucessor, sem administradores adicionais. As regras completas ficam em REGRAS_DE_NEGOCIO.md.

## Implementado localmente
- Remoção dos privilégios globais, limpeza de teste e recuperação por terceiros. Migrações 0009 e 0010 aplicadas no D1 local.
- Participação pelo nome, convites com aprovação, transferência de gestão, saída com saldos, histórico de correções e confirmação de pagamentos.
- Separação de cache e fila de despesas por conta. A sessão é conferida pelo servidor no reenvio da fila.
- Fase 1 preservada com Git independente e sem serviços de produção configurados.

## Verificado
- TypeScript com reconstrução completa, build do Worker e PWA e 310 testes em 27 arquivos passaram. As expectativas de privilégios e amizades automáticas foram substituídas por testes das regras aprovadas.
- Servidor local respondeu com título Zerup, banco saudável e instalação pendente. Perfil e pagamentos pendentes recusaram consultas anônimas. Sem publicação.
- O build ainda avisa sobre tamanho do pacote e importação dinâmica de offline.tsx.

## Pendências registradas na fase 2
- Conferir visualmente com contas fictícias em navegadores distintos. Testar troca de sessão em abas simultâneas, fila offline em aparelho real, passkeys, recibos e notificações. O armazenamento local por conta não constitui criptografia. Não há atribuição automática da fila antiga sem identificação de conta.
- A autenticação local ainda usa celular e senha ou passkey. Cadastro público, verificação e recuperação por e-mail pertencem à fase 4. A entrada temporária sem conta na divisão ao vivo e a demonstração serão tratadas antes do lançamento.
- O painel técnico da plataforma continua separado do escopo de grupos e não foi criado.

## Fase 3 · Aprovação visual
Protótipos independentes de boas-vindas, grupos, Comanda e nova despesa aprovados por Alexandre como referência para implementação. Links em FRONTEND_UI.md.
- Conferidos no Chromium em larguras de 320 a 1690 px, com verificação de temas, navegação, troca de pagador e divisão em centavos. A simulação de R$ 100,01 entre três pessoas resultou em R$ 33,34, R$ 33,34 e R$ 33,33 e atualizou a Comanda.

## Implementação visual · 17/12/2026
Boas-vindas, Grupos, Comanda e Nova despesa integradas ao aplicativo em Cream e Petrol. Métodos reais de acesso preservados. E-mail e Google ainda dependem da etapa de autenticação pública.

- Validação local com dados fictícios em state-teste. Vitest passou nos 310 casos de 27 arquivos. TypeScript e build da PWA aprovados. Persistem os avisos de tamanho do pacote e importação dinâmica de offline.tsx.
- Chromium em modo automático claro e escuro. Conferidos os quatro fluxos, os cinco seletores de divisão, múltiplos pagadores, leitura de recibos até a seleção de arquivo, notas, repetição, menu do grupo e gráficos. Formulário verificado entre 320 e 1200 px. Lançamento de R$ 168,00 em quatro partes de R$ 42,00 salvo e reaberto para edição.
- Pendente validação de uso em celular físico, autenticação biométrica, leitura remota de recibos e revisão visual da implementação por Alexandre. Sem deploy.

## Teste local de entrada · 17/12/2026
- Prévia em rede local com banco state-teste, dados fictícios e cadastro por convite individual. Conferidos no Chromium o envio de nome próprio, pedido pendente e novo login por celular e senha. Aprovação e acesso ao grupo conferidos pela API local. Pendentes aparelho físico e cadastro público.
- TypeScript e build passaram após o ajuste do formulário de convite. Nenhuma publicação.

## Unificação do fluxo de entrada · 17/12/2026
- Aplicado o padrão visual aprovado às rotas de entrada existentes. Prévia local recompilada e reiniciada na porta 5274, com banco de teste separado.
- TypeScript, build e 310 testes passaram. Chromium confirmou o convite individual real em Cream e Petrol sem enviá-lo, a volta do login mantendo o nome digitado e o link inválido. Configuração inicial, convite coletivo e pedido pendente conferidos com respostas simuladas. Pendente validação no celular físico.
- A recuperação autônoma de senha segue na etapa de autenticação pública. Sem deploy.

## 17/12/2026 — Ajuste no lançamento de despesas
- Formulário atualizado na prévia local de teste na porta 5274. TypeScript, build e 310 testes passaram. Chromium em 360 px confirmou foco e contraste nos dois temas e divisão igual de R$ 168 entre quatro participantes fictícios. Pendente avaliação em celular físico.

## 17/12/2026 — PlumaByte v2 no Zerup
- Aplicados os componentes e temas da v2 à interface, usando o histórico local como referência de layout e preservando os fluxos próprios do Zerup. Prévia local atualizada na porta 5274, sem publicação.
- TypeScript, build e 310 testes passaram. Chromium em 320, 390 e 1280 px cobriu entrada, grupos, Comanda, Pulso, gráficos, preferências e rateio. Convites conferidos com respostas fictícias. Falta avaliação no aparelho físico.

## Continuidade após aprovação da v2
- Interface aprovada. Preservar a ilustração de entrada. Prévia de teste na porta 5274 atualizada após corrigir a sincronização da sessão. Chromium confirmou saída e novo login em duas abas com uma conta fictícia. TypeScript, build e os 310 testes passaram.
- Próxima prioridade da fase 4 é cadastro sem convite, login por e-mail, verificação e recuperação de senha. Planejar a continuidade das contas por celular e dos convites. Google segue como opção a avaliar.
- Depois, revisar convidados temporários na divisão ao vivo, internacionalização, exportação de dados pessoais e exclusão de conta com preservação dos saldos. Permanecem os testes em aparelhos físicos e em perfis distintos. A demonstração de rateio já está disponível.

## Fases 4 a 7 · avaliação integrada local · 17/12/2026

Alexandre aprovou a v2 e pediu uma única rodada de testes ao final da fase 7. A prévia de teste está na porta 5274. Seguir [roteiro de avaliação](TESTE_FASES_4_A_7.md). Nenhum deploy.

- Fase 4. Cadastro sem convite, e-mail opcional nas contas antigas, login, troca de senha por código e integração Google condicionada à configuração. O transporte de e-mail é simulado no modo teste.
- Fase 5. Interface em português e inglês por dispositivo, com datas e moeda localizadas. Revisão editorial das mensagens secundárias, compartilhamento e notificações do servidor ainda necessária.
- Fase 6. Mesa por link individual para pessoa sem conta, 20 moedas, troca de precisão sem arredondamento e correção da fila offline.
- Fase 7. Exportação, exclusão com preservação do histórico compartilhado, aviso de privacidade e termos preliminares, painel técnico e limites de consumo.
- Verificação. Migração 0011 aplicada somente nas duas bases locais. TypeScript, build de teste e 318 testes em 31 arquivos passaram. Chromium confirmou cadastro, login anterior por celular, recuperação, convite com aprovação em outro perfil, idioma, exportação, exclusão, geração e revogação de QR e reenvio offline de uma despesa após fechar a aba. O código de teste não foi encontrado no Worker da compilação normal verificada.
- Pendências antes da publicação. Ativar e validar e-mail e Google com credenciais autorizadas, revisar proteção contra abuso, retenção e textos jurídicos, escolher canal de suporte, aferir custos reais e testar passkeys, push, leitura de recibos e instalação/offline com HTTPS e aparelhos físicos. Próxima etapa após o retorno de Alexandre é a fase 8.

## Bloqueadores do beta · 24/12/2026

Revisão independente apontou seis problemas a resolver antes de um beta público. Corrigidos localmente, sem deploy.

- Fila offline preserva o que o servidor recusa. Novidades com custo independente do tamanho do banco. Limites de senha por rede e conta. Cotas com limite por rede e por conta e reserva para recuperação. Remoção de amigo com efeito no servidor. Alexandre decidiu que contas novas se identificam por e-mail confirmado e o celular vira contato.
- Migrações 0012 e 0013 aplicadas somente na base de teste local. Conferido que a migração marca contas antigas para entrar pelo celular.
- O convite de amigo pode ser aceito por quem já tem conta, com transferência das despesas diretas.
- TypeScript, build e 348 testes em 33 arquivos passaram. Chromium em 375 px confirmou convite de grupo, convite de amigo com e sem conta e revisão de despesa recusada.
- Pendente. Avaliar Turnstile contra abuso distribuído. Calibrar em homologação os limites por rede, que podem atingir celulares atrás do mesmo IPv4. O envio real e o IP real do visitante ainda não foram exercitados. Seguem abertos os itens importantes da revisão, entre eles sair do grupo pela tela, aviso de pagamento ao credor, textos em português no modo inglês, exclusão de conta com grupo sem outra conta, CI e ambiente de homologação.

## Decisões de produto · 24/12/2026

Respostas de Alexandre às dúvidas da revisão.

- Infraestrutura. Usar os recursos do plano Workers Paid de US$ 5, que Alexandre já assina. A autorização explícita para criar recursos remotos, DNS e deploy continua necessária.
- Beta somente no Brasil. O inglês fica para depois.
- Qualquer membro continua podendo corrigir despesas do grupo.
- Viagem é o uso principal por enquanto.
- A paleta laranja com DM Sans (PlumaByte v2) é a identidade definitiva e substitui Cream e Petrol do briefing.
- O Zerup será sempre gratuito e de código aberto, com licença MIT e repositório público. Nenhuma chave entra em arquivo versionado. Manter limites por conta e por rede para conter o custo.
- Contas novas se identificam por e-mail confirmado, exceto quem recebe um convite pessoal, que entra direto com um toque e pode salvar e-mail e PIN depois.
- A senha de dez caracteres deu lugar a um PIN de quatro números, porque o público é leigo e o app não movimenta dinheiro. Em troca, PINs óbvios são recusados e a conta aceita dez erros por dia. Um PIN não resiste a um vazamento do banco; avaliar um segredo do servidor no hash antes do beta aberto.

## Caminho até o beta · 24/12/2026

1. **Avisos e saída do grupo. Concluído localmente.** Pagamento informado e contestado, convite aceito e pedido de entrada chegam ao feed e ao push. Sair do grupo com saldo pendente funciona pela tela. TypeScript, build e 357 testes em 34 arquivos passaram. Chromium em 375 px confirmou a saída, o acerto posterior, o aviso e a contestação. Push real só pode ser conferido em homologação.
2. **Viagem em andamento. Concluído localmente.** Pix com o grupo aberto e entre amigos, com permissão de quem recebe. Arquivamento pessoal de grupos. Exclusão de conta sem apagar despesa por despesa. Página de quem só é conhecido por um grupo sem ações que falhavam. TypeScript, build e 365 testes em 35 arquivos passaram, e Chromium em 375 px confirmou os fluxos. Migração 0014. Para a revisão jurídica: grupos excluídos junto com a conta ficam inacessíveis, mas as linhas permanecem no banco sem expurgo.
3. **Preparação para publicar. Concluído localmente.** Envio pela Cloudflare, conferido na simulação do Wrangler. Cabeçalhos de segurança, conferidos no Chromium com a compilação normal, sem bloqueios em cadastro, mesa ao vivo, imagens e service worker. Inglês desligado. Hono atualizado, duas fontes sem uso removidas e nenhuma vulnerabilidade conhecida em produção. 374 testes em 37 arquivos passaram. O fluxo do GitHub está escrito, mas só roda depois de enviado.
4. **Homologação no ar desde 24/12/2026** em https://zerup-teste.plumabyte.app, autorizada por Alexandre. Conferidos HTTPS, banco, cabeçalhos, recusa de outra origem, painel técnico com chave, registros DNS do remetente e login com o custo real de senha. O cadastro abre direto, sem código de instalação. Falta o teste no celular: e-mail real, push, biometria, recibo por IA e app instalado. Passos em [Operação](DEPLOY_E_OPERACAO.md#homologação). Definir endereço, remetente (`MAIL_FROM`), `PASSKEY_ORIGIN`, chaves de push, `OPS_TOKEN` e binding de IA.
   - Retorno do teste de Alexandre. O e-mail real chegou. Tela do grupo igualada ao Rachaí por um print: barra de baixo, topo, saldos de todos, selo e cores. Transporte e lazer antes de casa. Vistoria completa feita com o código do Rachaí e os dois apps lado a lado; acabamento copiado para o app todo, com o cartão Saldo geral mantido por decisão dele. 377 testes passaram e o Chromium confirmou 320, 375 e 1200 px e os dois temas.
   - Teste no celular concluído por Alexandre em 24/12/2026, sem falhas relatadas. Entrada direta pelo convite, PIN de quatro números, painel de operação e telas largas já estavam nessa versão.
5. **Produção em 24/12/2026** em https://zerup.plumabyte.app, autorizada por Alexandre para uma viagem com amigos próximos. O zerup-teste segue para validar antes. Continua fora dos buscadores. A revisão dos textos de privacidade fica para antes de abrir a desconhecidos.

## Evitar participante repetido · 27/12/2026
- Dúvida surgida no primeiro uso em produção: quem é incluído como contato e depois se cadastra sozinho não é ligado ao grupo, porque o celular é só anotação.
- A aprovação do link geral agora pergunta se a pessoa já está na lista e passa o lugar e as despesas do contato para a conta. Quem não tem grupo vê a orientação de pedir o convite pessoal. A entrada automática avisa do risco de repetição.
- Conferido localmente com contas fictícias, em celular e computador, claro e escuro. Seis testes novos em `join-match.test.ts`, 394 no total.
- Continua possível repetir alguém com a entrada automática ligada. O contato permanece em Amigos depois da troca, porque pode estar em outros grupos.

## Prévia local de 28/12/2026

Dependências instaladas com npm ci na revisão cb2a8e8. Após backup, as bases locais state e state-teste receberam as migrações 0012 a 0014. Em modo teste na porta 5274, a página inicial e a consulta de configuração responderam por localhost e pelo IP da rede. A base de teste já estava configurada. Acesso físico pelo celular ainda não verificado.

## Separação de ambientes · 28/12/2026

Desenvolvimento e homologação na develop, promoção para main por pull request com verificação obrigatória. Simulações locais dos dois ambientes concluídas. A ativação no painel da Cloudflare segue o [guia de operação](DEPLOY_E_OPERACAO.md#publicação-pelo-github).

## Teste de isolamento das branches

Após a configuração das branches no painel, a compilação de homologação identifica a tela de boas-vindas e usa Zerup Teste no título da aba. Comparar os checks do SHA exclusivo de develop e os arquivos servidos pelos dois domínios. Referência anterior em main e develop no commit a7a5fbb.
