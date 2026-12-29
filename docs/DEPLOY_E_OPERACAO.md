# Operação local do Zerup

Na pasta `app/`, use Node.js compatível com as dependências do projeto. Ambiente validado com Node 26 e npm 11.

```sh
npm ci
npm run setup:local
npm run db:migrate:local
npm run dev
```

Abra http://localhost:5273. A instalação pede o valor de `SETUP_TOKEN` gerado em `app/.dev.vars`. Cadastre apenas dados fictícios. O comando de preparação preserva arquivos existentes. O código é exclusivo da instalação local. Mantenha-o em sigilo.

O D1 usa o identificador local `local-zerup`. Banco, objetos e sessões ficam em `.wrangler/state`. O modo `teste` usa `.wrangler/state-teste` e exige migrações próprias com `npm run db:migrate:local -- --persist-to .wrangler/state-teste`.

## Validação

- `npm run typecheck`, `npm test` e `npm run build` verificam os tipos, a suíte local e a compilação.
- `npm run preview` serve o build em http://localhost:4273. O plugin da Cloudflare copia variáveis locais para `dist/zerup/.dev.vars` para essa prévia. Nunca compartilhe a pasta dist. Os arquivos públicos ficam em `dist/client`.
- `GET /api/health` deve confirmar Worker e banco. `GET /api/setup/status` indica se falta instalar.
- Para atualizar os tipos após mudanças de configuração, execute `npx wrangler types` com o ambiente local preparado.

As migrações 0012 a 0014 precisam ser aplicadas nas duas bases locais, `state` e `state-teste`. A 0013 remove colunas de `users`.

## Limites

Sem domínio, deploy, banco remoto, chaves de produção, envio push ou IA remota. A suíte gera chaves descartáveis e simula a leitura de recibos. Não publique esta configuração. Cadastro e recuperação funcionam com códigos simulados na prévia de teste. O envio real depende de um domínio ativado na Cloudflare.

## Fases 4 a 7 · configuração local e serviços opcionais

Para servir a prévia isolada no celular, execute na pasta `app/` após instalar as dependências e preparar as variáveis locais. Substitua `IP_DA_REDE` pelo IPv4 do computador na rede local.

```sh
npm run db:migrate:local -- --persist-to .wrangler/state-teste
npm run build -- --mode teste
npm run preview -- --mode teste --host IP_DA_REDE --port 5274 --strictPort
```

Abra o endereço mostrado pelo Vite em um aparelho na mesma rede. As duas etapas usam o mesmo modo. A compilação de teste mostra códigos .test na resposta e abre métricas agregadas. Nunca distribuir esse artefato. Recompilar com npm run build para a versão normal.

Na compilação normal, os códigos saem pela Cloudflare Email Sending (binding `EMAIL`, em `lib/mail.ts`) com o remetente de `MAIL_FROM`. Em desenvolvimento e na prévia, o Wrangler só simula: mostra o assunto com o código no terminal e grava a mensagem em `.wrangler/tmp/email`. No ar, o domínio do remetente precisa estar ativado em Email Sending e enviar a qualquer destinatário exige o plano Workers Paid, com 3.000 mensagens por mês para a conta Cloudflare inteira. Falhas aparecem no log só com o código do erro. Para habilitar Google, definir PUBLIC_ORIGIN HTTPS sem barra final, GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET. Registrar o retorno /api/google/callback nessa origem. Configurações externas ainda não aplicadas.

O painel /operacao requer OPS_TOKEN de pelo menos 32 caracteres fora dos testes. A chave é enviada como Bearer e permanece apenas em memória. A pessoa responsável por um grupo não ganha acesso técnico. MONTHLY_LIMITS pode definir cotas em JSON para mail, scan e live. Padrões provisórios de 1000, 300 e 500 solicitações por mês UTC, respectivamente. Zero desliga a operação. O painel alerta em 80%. Os contadores incluem reservas com falha e não medem cobrança, tráfego, banco ou armazenamento. Revisar limites antes do beta.

## Cabeçalhos e verificação automática

`public/_headers` define a política de segurança das páginas. Vale na compilação, na prévia e no ar, mas não em `npm run dev`. Script embutido no HTML é recusado: o ajuste inicial de tema fica em `public/inicio.js`. Ao usar um recurso externo novo, ajustar a política e conferir com `npm run build` e `npm run preview`.

`.github/workflows/verificar.yml` roda tipos, testes, compilação, busca por códigos simulados no Worker e auditoria das dependências de produção em cada pull request e nos envios para `develop` e `main`. As ações ficam fixadas pelo hash. O fluxo não publica nada nem usa segredos.

`npm test` tem dois conjuntos. `app` roda com o modo de teste ligado e `producao`, em `test/production`, com ele desligado, para exercitar os caminhos que só existem no ar.

## Homologação

Ambiente `homologacao` em `wrangler.jsonc`, com app, banco e armazenamento próprios em https://zerup-teste.plumabyte.app. O remetente usa o subdomínio de teste: ativar o domínio principal criaria nele uma regra DMARC `p=reject`.

1. `npx wrangler login`, aprovado por Alexandre no navegador.
2. Uma vez: criar o D1 e o R2 `zerup-homologacao`, copiar o id do banco para `database_id` e ativar o envio com `npx wrangler email sending enable zerup-teste.plumabyte.app`.
3. `npm run deploy:homologacao` recompila, recusa pacote com códigos simulados, aplica as migrações e publica.
4. Uma vez, depois da primeira publicação: `npm run segredos:homologacao`. Os valores ficam em `app/.dev.vars.homologacao`, fora do Git. O arquivo contém o `OPS_TOKEN` do painel. O `SETUP_TOKEN` só é pedido em ambientes sem envio de e-mail e no modo de teste local.

Os passos 1, 2 e 4 já foram feitos em 24/12/2026. Para atualizar o ambiente daqui, basta o passo 3.

### Publicação pelo GitHub
O fluxo de trabalho começa em `develop`. Testar em homologação antes de abrir o pull request para `main`. A regra da main exige branch atualizada, conversas resolvidas e o check `app` do GitHub Actions aprovado. Não exige outra pessoa para aprovar. Após a mesclagem, sincronizar develop com main por fast-forward antes da próxima entrega.

| Worker | Production branch | Deploy command |
| --- | --- | --- |
| zerup-homologacao | develop | npm run deploy:homologacao |
| zerup-producao | main | npm run deploy:producao |

Ativação no painel da Cloudflare em Workers & Pages → Worker → Settings → Build. Primeiro mudar a branch da homologação e testar um build da develop. Depois conectar o Worker de produção existente ao mesmo repositório privado `airodrigues/Zerup`. A conexão pode iniciar a primeira publicação. Em ambos, diretório /app, Build command vazio, Preview builds desativado, variável de build NODE_VERSION=26 e token próprio para publicar o Worker e editar D1. Manter os segredos de execução na Cloudflare. Confirmar o SHA e o destino no histórico de builds.

O Workers Builds reage ao push sem aguardar o Actions. A validação obrigatória ocorre no pull request para main. Enquanto a homologação ainda observar main, seu comando registra que ignorou o evento e termina sem publicar. Um check verde desse gatilho antigo não confirma publicação. Não definir manualmente WORKERS_CI, WORKERS_CI_BRANCH ou WORKERS_CI_COMMIT_SHA.

`node scripts/ambiente.mjs simular homologacao` confere a publicação sem enviar nada. O cabeçalho `X-Robots-Tag: noindex` precisa sair de `public/_headers` no lançamento.

Logo após publicar, alguns arquivos podem responder 500 por instantes enquanto a versão se propaga. Repetir antes de investigar. O navegador embutido do Claude não registra service worker em sites externos, então instalação e push devem ser conferidos em um navegador comum. A Cloudflare insere um script de estatísticas nas páginas do domínio, que a política de segurança bloqueia de propósito.

## Produção

Ambiente `producao` em `wrangler.jsonc`, com app, banco e armazenamento `zerup-producao`, em https://zerup.plumabyte.app. O `zerup-redireciona` (`src/redirect`, `wrangler.redireciona.jsonc`) leva zerup.plumabyte.com para o .app, porque sessão, biometria e app instalado pertencem a um endereço só.

- Contém dados de verdade. Não usar para teste nem consultar conteúdo do banco.
- Com a conexão ativa, a main atualiza o Worker de produção e aplica as migrações D1. O redirecionamento .com permanece no Worker separado. O comando manual npm run deploy:producao continua exigindo cópia limpa e idêntica à main remota e publica também o redirecionamento. Para simular sem publicar, usar node scripts/ambiente.mjs simular producao.
- Os segredos ficam em `app/.dev.vars.producao`, fora do Git, gravados uma vez com `npm run segredos:producao`. Trocar as chaves VAPID desliga as notificações de todos os aparelhos.
- As cotas são as padrão de `lib/usage.ts`. O e-mail é dividido com os outros apps da conta.
- Na homologação, o app instalado se chama Zerup Teste.
- Voltar atrás: `npx wrangler rollback --env producao` troca o código, mas não desfaz migração. Antes de migração que apague dados, exportar o banco.
