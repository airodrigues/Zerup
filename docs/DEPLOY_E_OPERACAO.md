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

As migrações 0012 e 0013 precisam ser aplicadas nas duas bases locais, `state` e `state-teste`. A 0013 remove colunas de `users`.

## Limites

Sem domínio, deploy, banco remoto, chaves de produção, envio push ou IA remota. A suíte gera chaves descartáveis e simula a leitura de recibos. Não publique esta configuração. Cadastro e recuperação funcionam com códigos simulados na prévia de teste. O envio real depende do serviço de e-mail.

## Fases 4 a 7 · configuração local e serviços opcionais

Para servir a prévia isolada no celular, execute na pasta `app/` após instalar as dependências e preparar as variáveis locais. Substitua `IP_DA_REDE` pelo IPv4 do computador na rede local.

```sh
npm run db:migrate:local -- --persist-to .wrangler/state-teste
npm run build -- --mode teste
npm run preview -- --mode teste --host IP_DA_REDE --port 5274 --strictPort
```

Abra o endereço mostrado pelo Vite em um aparelho na mesma rede. As duas etapas usam o mesmo modo. A compilação de teste mostra códigos .test na resposta e abre métricas agregadas. Nunca distribuir esse artefato. Recompilar com npm run build para a versão normal.

Na compilação normal, MAILER é um serviço privado que recebe POST /code com email, code, purpose, language e minutes em JSON. Responder 2xx ao aceitar. Não registrar o corpo. Sem o serviço, envio desativado. Cadastro, recuperação e aceite de convite por quem não tem conta respondem 503. Para habilitar Google, definir PUBLIC_ORIGIN HTTPS sem barra final, GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET. Registrar o retorno /api/google/callback nessa origem. Configurações externas ainda não aplicadas.

O painel /operacao requer OPS_TOKEN de pelo menos 32 caracteres fora dos testes. A chave é enviada como Bearer e permanece apenas em memória. A pessoa responsável por um grupo não ganha acesso técnico. MONTHLY_LIMITS pode definir cotas em JSON para mail, scan e live. Padrões provisórios de 1000, 300 e 500 solicitações por mês UTC, respectivamente. Zero desliga a operação. O painel alerta em 80%. Os contadores incluem reservas com falha e não medem cobrança, tráfego, banco ou armazenamento. Revisar limites antes do beta.
