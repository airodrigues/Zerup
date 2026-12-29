# Zerup em dois computadores

O GitHub privado [airodrigues/Zerup](https://github.com/airodrigues/Zerup) mantém o código e a memória do projeto. A conversa do outro computador pode estar indisponível. Comece pelo índice, confira a [sprint](SPRINT_ATUAL.md) e consulte os [erros conhecidos](ERROS_E_CORRECOES.md).

| Objetivo | Ação | Efeito |
| --- | --- | --- |
| Retomar o trabalho | Atualizar a cópia local de `develop` | Nenhuma publicação |
| Avaliar localmente | Rodar o app com dados fictícios | Banco exclusivo deste computador |
| Entregar para teste | Push autorizado para `develop` | [Homologação](https://zerup-teste.plumabyte.app) |
| Liberar uma versão aprovada | Mesclar PR de `develop` para `main` | [Produção](https://zerup.plumabyte.app) |

## 1. Começar em qualquer PC

Se ainda não houver uma cópia, use `git clone --branch develop https://github.com/airodrigues/Zerup.git`. Em uma cópia existente, execute na raiz do repositório.

```sh
git status -sb
git remote -v
git fetch origin
git branch -vv
git log -3 --oneline origin/develop
```

Confirme o repositório e confira se há alterações, arquivos novos ou commits locais. Preserve o trabalho de ambas as máquinas. Se houver mudanças pendentes, identifique a origem delas antes de trocar de branch. Não use reset destrutivo, limpeza automática ou push forçado.

Com a árvore limpa, execute `git switch develop`. Se a branch ainda não existir localmente, use `git switch --track origin/develop`. Em seguida, execute os comandos abaixo, um por vez.

```sh
git merge --ff-only origin/develop
git log --oneline --left-right HEAD...origin/main
```

Depois de uma promoção, a `main` pode estar um commit à frente por causa da mesclagem. Se `HEAD` for ancestral de `origin/main`, execute `git merge --ff-only origin/main` localmente antes da próxima edição. Se a main já estiver contida em develop, prossiga. Se houver commits exclusivos dos dois lados, examine as diferenças, integre o trabalho sem apagar históricos e valide a resolução antes de enviar. Um push apenas para igualar os ponteiros dispararia outra publicação.

Leia novamente as instruções e a sprint se a atualização as tiver alterado. Para recuperar este guia a partir de uma cópia antiga, após o fetch use `git show origin/develop:docs/FLUXO_DE_TRABALHO.md`.

## 2. Desenvolver e testar

Na primeira execução siga o [README](../README.md#executar-a-partir-de-uma-cópia-nova). Ao mudar o arquivo de dependências travadas, rode `npm ci` em `app/`. Confira as migrações novas e atualize as [bases locais](DEPLOY_E_OPERACAO.md) usadas nesse PC. Bancos, sessões, segredos e arquivos ignorados pelo Git não acompanham a troca de computador.

Para testar no celular, rode em `app/` o comando abaixo em rede de confiança. Use o IPv4 atual do computador na porta 5274 e mantenha a sessão do servidor aberta.

```sh
npm run dev -- --mode teste --host 0.0.0.0 --port 5274 --strictPort
```

Para alterações de código, rode em `app/` a verificação de tipos, os testes e a compilação conforme o [guia de operação](DEPLOY_E_OPERACAO.md#validação). Ao alterar a publicação, rode também `node --test scripts/publicacao.test.mjs` e as duas simulações. Revise os arquivos preparados com `git diff --cached` e `git diff --cached --check`. Exclua segredos, bancos, anexos pessoais e artefatos gerados.

## 3. Entregar em homologação

1. Atualize a documentação e faça o commit na `develop`. Confirme a autorização para publicar. Mesmo um push só de documentação pode acionar o Worker.
2. Reconfira o remoto com `git fetch origin`. Se o outro PC avançou, integre e teste antes de enviar. Use `git push origin develop` e registre o SHA com `git rev-parse HEAD`.
3. Confira o GitHub Actions e o Workers Builds do commit conforme a seção 5. Acesse a homologação com dados fictícios. A aba deve mostrar **Zerup Teste** e as boas-vindas devem exibir **Homologação**.
4. Informe a Alexandre o endereço, o commit, o que testar e as pendências. Aguarde a aprovação dessa versão para produção. Se entrar outra mudança funcional, apresente a nova versão para validação.

## 4. Promover para produção

1. Com autorização explícita de Alexandre, confira `git diff --stat origin/main...origin/develop` após um fetch. Revise migrações e confirme que o SHA a promover foi homologado. Para mudanças destrutivas no banco, siga as precauções do [guia de produção](DEPLOY_E_OPERACAO.md#produção).
2. Abra ou reutilize um PR com base `main` e origem `develop`. A proteção exige branch atualizada, conversas resolvidas e o check `app` aprovado. A aprovação de Alexandre é uma decisão de publicação, independente da contagem de revisores no GitHub.
3. Confira se a origem continua no SHA aprovado. Mescle com **Create a merge commit**, preservando a `develop`. Não faça push direto na `main`. O próprio merge aciona a produção.
4. Confira o novo SHA de merge, os checks e a página pública. Use apenas consultas públicas de leitura. Não consulte dados reais nem faça testes de cadastro em produção. Retome a etapa 1 no próximo ciclo.

## 5. Verificar o destino e tratar falhas

No GitHub, abra os checks do commit exato. Com a CLI autenticada, substitua `SHA_DO_COMMIT` pelo hash completo.

```sh
gh api repos/airodrigues/Zerup/commits/SHA_DO_COMMIT/check-runs --jq '.check_runs[] | [.name,.status,.conclusion] | @tsv'
```

Espere a conclusão de `app` e do Worker correspondente na [tabela de ambientes](DEPLOY_E_OPERACAO.md#publicação-pelo-github). O Workers Builds pode terminar antes do Actions. Para confirmar o isolamento, confira se o outro ambiente permaneceu na versão anterior. Se as branches compartilharem o SHA, confira a branch nos logs do painel. Uma alteração só de documentação pode manter os mesmos arquivos do site.

Se algo falhar, consulte o log da etapa, identifique o commit e informe o impacto. Se o destino for inesperado, interrompa novas promoções e confira a configuração. Evite repetir o deploy manualmente. Uma reversão de código não desfaz migrações. Obtenha autorização antes de intervir em produção.

## 6. Encerrar e trocar de PC

Atualize a sprint com entregas, validações, pendências e a próxima ação. Registre erros e correções no arquivo próprio. Informe branch, SHA local e remoto, PR, resultado dos builds e se há trabalho apenas local. Confirme com `git status -sb` e `git ls-remote origin refs/heads/develop refs/heads/main`. Um commit sem push continua apenas neste computador.
