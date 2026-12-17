# Sprint atual — Zerup

## Fase 1 · 16/12/2026
Alexandre aprovou a separação local e o repositório independente. O código fica em `app/`, com Git próprio na raiz e sem remoto. O histórico, os dados, os anexos e os segredos anteriores ficaram fora do projeto. Ambiente local novo, sem usuários importados. Marca e ícones provisórios. A Comanda permanece como padrão.

## Verificações
- Dependências reinstaladas pelo lockfile e migrações aplicadas ao D1 local vazio.
- TypeScript aprovado. Vitest passou nos 304 casos de 26 arquivos. A suíte inclui o modo de observador para regressão.
- Build do Worker e da PWA concluído. Há avisos de tamanho do pacote e importação dinâmica de offline.tsx.
- Servidor local respondeu com título Zerup, banco saudável, instalação pendente e acesso anônimo recusado em /api/me.
- Sem publicação ou validação visual em aparelho. Ainda faltam testes completos de PWA, sincronização, passkeys e fluxos de usuário.

## Próxima fase proposta
Revisar permissões de proprietário e grupos, sessão, recuperação, administração e isolamento dos dados locais. Remover a limpeza de testes de qualquer configuração pública. Validar com contas fictícias antes de avançar para o beta. Identidade definitiva e cadastro público ainda pendentes.
