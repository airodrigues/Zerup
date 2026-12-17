# Operação local do Zerup

Na pasta `app/`, use Node.js compatível com as dependências do projeto. Ambiente validado com Node 26 e npm 11.

```sh
npm ci
npm run setup:local
npm run db:migrate:local
npm run dev
```

Abra http://localhost:5273. A instalação pede o valor de `SETUP_TOKEN` gerado em `app/.dev.vars`. Cadastre apenas dados fictícios. O comando de preparação preserva arquivos existentes. O código também permite recuperação administrativa, portanto mantenha-o em sigilo.

O D1 usa o identificador local `local-zerup`. Banco, objetos e sessões ficam em `.wrangler/state`. O modo `teste` usa `.wrangler/state-teste` e exige migrações próprias com `npm run db:migrate:local -- --persist-to .wrangler/state-teste`.

## Validação

- `npm run typecheck`, `npm test` e `npm run build` verificam os tipos, a suíte local e a compilação.
- `npm run preview` serve o build em http://localhost:4273. O plugin da Cloudflare copia variáveis locais para `dist/zerup/.dev.vars` para essa prévia. Nunca compartilhe a pasta dist. Os arquivos públicos ficam em `dist/client`.
- `GET /api/health` deve confirmar Worker e banco. `GET /api/setup/status` indica se falta instalar.
- Para atualizar os tipos após mudanças de configuração, execute `npx wrangler types` com o ambiente local preparado.

## Limites

Sem domínio, deploy, banco remoto, chaves de produção, envio push ou IA remota. A suíte gera chaves descartáveis e simula a leitura de recibos. Não publique esta configuração. As rotas administrativas e o cadastro precisam de revisão.
