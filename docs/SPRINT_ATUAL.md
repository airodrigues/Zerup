# Sprint atual — Zerup

## Entrega para avaliação

A referência atual está em [Fases 4 a 7](#fases-4-a-7--avaliação-integrada-local--17122026). Os registros anteriores documentam a evolução do produto. O código e a documentação ficam na branch `main` do [GitHub privado do Zerup](https://github.com/airodrigues/Zerup). O envio do código é independente da ativação do serviço em produção.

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
