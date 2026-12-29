# ![Zerup by PlumaByte](./.github/capa.jpg)

<p align="center">
  <a href="https://zerup.plumabyte.app/"><img src="./.github/botao.svg" alt="Abrir Zerup" width="168"></a>
</p>

No fim de um jantar, uma pessoa paga a conta inteira. Duas dividiram uma entrada e cada uma pediu um prato diferente. O Zerup permite organizar os itens em uma comanda compartilhada e acompanhar quanto cada pessoa deve.

**React · TypeScript · Hono · Drizzle ORM · Cloudflare D1**

## Da comanda ao acerto

1. Registre os itens na [comanda do grupo](app/src/app/routes/GroupComanda.tsx).
2. Consulte a [despesa](app/src/app/routes/ExpensePage.tsx) e acompanhe os saldos entre os participantes.
3. Faça a transferência fora do aplicativo e registre o acerto. O Zerup não movimenta dinheiro.

## Executar a partir de uma cópia nova

Para desenvolver, use a branch `develop`. Consulte o [fluxo entre PCs, homologação e produção](https://github.com/airodrigues/Zerup/blob/develop/docs/FLUXO_DE_TRABALHO.md) antes de começar.

Use Node.js 26 e npm 11, versões usadas na validação. Execute na raiz da cópia local.

```sh
cd app
npm ci
npm run setup:local
npm run db:migrate:local -- --persist-to .wrangler/state-teste
npm run dev -- --mode teste --port 5274 --strictPort
```

Abra [o ambiente de teste](http://localhost:5274/). Em banco vazio, escolha **Configurar o Zerup**. Use o código gerado em `app/.dev.vars` e dados fictícios para a primeira conta. Para testar o cadastro por e-mail, saia e escolha **Criar conta**. Use um endereço novo terminado em `.test`. O código aparece na tela.

A cópia do GitHub inclui as migrações e os testes. Cada instalação cria os próprios bancos, credenciais e contas. O modo de teste expõe códigos simulados e métricas de uso. Restrinja a prévia a uma rede de confiança.

## Onde encontrar cada assunto

| Objetivo | Documento |
| --- | --- |
| Avaliar cadastro, idiomas, acertos e privacidade | [Roteiro integrado](docs/TESTE_FASES_4_A_7.md) |
| Entender grupos, participações e regras financeiras | [Regras de negócio](docs/REGRAS_DE_NEGOCIO.md) |
| Conhecer a interface e os dois layouts | [Frontend](docs/FRONTEND_UI.md) |
| Localizar o código e as migrações | [Arquitetura](docs/ARQUITETURA.md) |
| Consultar rotas, sessões e permissões | [API](docs/BACKEND_API.md) |
| Compilar, testar e configurar serviços externos | [Operação](docs/DEPLOY_E_OPERACAO.md) |
| Conferir decisões, validações e pendências | [Sprint](docs/SPRINT_ATUAL.md) e [índice](docs/INDEX.md) |

Os protótipos em `prototipos/fase-3/` registram o estudo visual anterior. A interface em `app/` usa o Design System v2.

## Validação

Na pasta `app/`, execute os comandos abaixo. A suíte usa dados fictícios e recursos locais.

```sh
npm run typecheck -- --force
npm test
npm run build
```

A compilação normal substitui o conteúdo de `dist/`. Para uma prévia com códigos simulados, compile novamente com `npm run build -- --mode teste`. Veja as [instruções de operação](docs/DEPLOY_E_OPERACAO.md) para configurar a rede local.

## Licença

O código é aberto, sob a [licença MIT](LICENSE). As fontes e os ícones de terceiros mantêm as próprias licenças: [DM Sans](app/src/app/styles/dm-sans-LICENSE.txt), [Space Grotesk](prototipos/fase-3/assets/OFL-Space-Grotesk.txt) e [Lucide](prototipos/fase-3/assets/Lucide.txt).

---

[Mais projetos de Alexandre Iglesias Rodrigues](https://github.com/airodrigues)
