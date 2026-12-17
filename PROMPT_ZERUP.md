> Briefing inicial adaptado para o repositório independente. A análise da seção 27 já foi realizada. O estado vigente está em docs/SPRINT_ATUAL.md.

# Zerup — Primeiro produto da PlumaByte

Você está assumindo o desenvolvimento do Zerup, o primeiro aplicativo da PlumaByte.

Converse comigo sempre em português do Brasil. Meu nome é Alexandre.

## 1. Contexto do projeto

Este projeto é uma cópia de um aplicativo que desenvolvi anteriormente, originalmente criado para dividir despesas de uma viagem entre amigos.

O aplicativo evoluiu bastante e possui uma quantidade significativa de funcionalidades implementadas.

Agora quero transformá-lo em um produto de mercado, gratuito, internacional, acessível ao público e com a identidade visual da PlumaByte.

O novo nome de trabalho será Zerup.

A inspiração do nome vem de "Zero up", remetendo ao conceito de zerar os saldos entre as pessoas após a divisão e o acerto das despesas.

Uma proposta inicial de slogan é:

Zerup
Split it. Settle it. Zero it.

O nome ainda deverá passar por uma pesquisa mais aprofundada de disponibilidade comercial e de marca antes do lançamento definitivo.

O desenvolvimento será inicialmente como PWA, permitindo o uso em celulares e computadores, diretamente no navegador ou instalado como aplicativo.

Futuramente poderemos considerar aplicativos nativos para Android, iOS e outras plataformas.

## 2. Filosofia da PlumaByte

A PlumaByte é uma marca independente de desenvolvimento de software.

Slogan oficial:

Light software. Big impact.

Nossa filosofia é criar aplicativos:

- Leves.
- Rápidos.
- Intuitivos.
- Visualmente elegantes.
- Gratuitos, inicialmente.
- Sem complexidade desnecessária.
- Sem publicidade invasiva.
- Com respeito à privacidade.
- Com baixo custo de infraestrutura e manutenção.
- Com uma identidade visual consistente entre todos os produtos.

Queremos que uma pessoa que já utilizou um aplicativo da PlumaByte reconheça imediatamente a identidade dos demais.

## 3. Estrutura e independência dos projetos

O projeto principal da marca está localizado em:

D:\IA\PlumaByte

O projeto original fica fora deste repositório.

O novo projeto Zerup estará localizado dentro de:

D:\IA\PlumaByte\Apps\Zerup

Confirme a estrutura real das pastas antes de iniciar.

IMPORTANTE:

- Não altere o projeto original do aplicativo anterior.
- Não altere o site oficial da PlumaByte.
- Não altere diretamente o Design System da PlumaByte.
- Não altere os arquivos do repositório pai.
- O Zerup terá seu próprio repositório Git e GitHub privado.
- A pasta Apps já está ignorada pelo Git do projeto PlumaByte.
- Verifique se a cópia trouxe uma pasta .git do projeto anterior antes de executar operações Git.
- Confira se a cópia contém alterações ainda não registradas no Git original.
- Não descarte arquivos locais nem substitua a cópia pelo último commit do aplicativo anterior.

Verifique se foram copiados arquivos de configuração, bancos locais, credenciais, caches, logs, identificadores e outros dados específicos do projeto anterior.

Nunca publique ou registre credenciais no Git.

O Zerup deverá funcionar de forma independente.

## 4. Identidade visual e Design System

Já desenvolvemos um Design System próprio da PlumaByte, que deverá servir como referência visual e técnica para o Zerup.

Antes de propor qualquer alteração visual, leia e examine os seguintes arquivos, se disponíveis:

D:\IA\PlumaByte\AGENTS.md
D:\IA\PlumaByte\README.md
D:\IA\PlumaByte\brand\README.md
D:\IA\PlumaByte\docs\CONTINUIDADE.md

Design System interativo:

D:\IA\PlumaByte\experiments\design-system\index.html

Fontes do Design System:

D:\IA\PlumaByte\experiments\design-system\system.css
D:\IA\PlumaByte\experiments\design-system\gallery.css
D:\IA\PlumaByte\experiments\design-system\page.html
D:\IA\PlumaByte\experiments\design-system\showcase.js
D:\IA\PlumaByte\experiments\design-system\icons.json

Demonstração do futuro catálogo de produtos:

D:\IA\PlumaByte\experiments\home\index.html

Acervo gráfico e identidade visual:

D:\IA\PlumaByte\brand\kit\index.html

Estúdio de criação de imagens para aplicativos:

D:\IA\PlumaByte\brand\kit\studio.html

Site oficial atual:

D:\IA\PlumaByte\website\dist\index.html

A referência principal para os componentes de interface é o Design System, incluindo os ajustes mais recentes dos botões, campos, textos e controles.

Utilize essas referências em modo de leitura.

O Zerup deverá incorporar localmente os recursos necessários para sua identidade visual, com documentação de origem e licenças, sem depender de caminhos absolutos ou da presença do projeto pai para funcionar.

## 5. Paleta oficial escolhida

Após diversas experiências visuais, decidimos utilizar os temas Cream e Petrol.

O antigo tema Silver, com fundo azul-marinho e destaques violetas, não será utilizado no Zerup.

Não queremos que o aplicativo reproduza a estética genérica de ferramentas de inteligência artificial com excesso de roxo, azul neon e gradientes.

### Tema claro — Cream

- Fundo principal: #F6F3E9
- Superfície dos cartões: #FFFDF7
- Texto principal: #121212
- Texto secundário: #121212
- Bordas: #DCD8CC
- Campos: #FFFCF5
- Superfícies suaves: #EEEAE0
- Cor de destaque: #394446
- Destaque suave: #D9E6E3
- Sucesso: #106649
- Atenção: #8C5000
- Erro: #B62A41
- Informação: #1954BD
- Bordas dos campos: #AFA99C

Botões:

- Primário: fundo #394446 com letras brancas.
- Secundário preenchido: fundo #5A6667 com letras brancas.
- Destrutivo: fundo #B62A41 com letras brancas.
- Details e ações discretas: fundo #DFE6E5.
- Botões de contorno: fundo suave #EEEAE0.
- Desabilitado: fundo Petrol com letras brancas e opacidade reduzida.
- Barras de progresso: #394446.

### Tema escuro — Petrol

- Fundo principal: #394446
- Superfície dos cartões: #303B3D
- Texto principal: #DEE2E3
- Texto secundário: #C1CDCE
- Bordas: #546365
- Campos: #263133
- Superfícies suaves: #222E30
- Cor de destaque: #9FE2DC
- Texto sobre destaque: #172A2B
- Destaque suave: #254849
- Sucesso: #92EBBA
- Atenção: #FFDA91
- Erro: #FFACAC
- Informação: #ADD9FF
- Bordas dos campos: #899C9E

Botões:

- Primário: fundo verde-água #9FE2DC.
- Secundário: fundo #DEE2E3.
- Destrutivo: fundo #FFACAC.
- Details: fundo #254849 com texto #9FE2DC.
- Botões de contorno: fundo #222E30.

Em caso de divergência entre esta descrição e os componentes atuais, confira o CSS e a demonstração interativa do Design System.

### Tipografia

Utilizar Space Grotesk como fonte principal, seguindo o padrão visual da PlumaByte.

Avaliar a legibilidade dos valores monetários, números pequenos, tabelas e gráficos.

Preservar fontes locais, funcionamento offline e respectivas licenças.

### Comportamento dos temas

O aplicativo deverá:

- Detectar automaticamente o tema do sistema operacional.
- Permitir alternância manual.
- Salvar a escolha do usuário.
- Oferecer opção de retornar ao tema automático.
- Evitar flashes de tema incorreto durante a inicialização.
- Atualizar a cor da interface do navegador e da PWA.
- Manter consistência entre todas as telas.

Utilizar fundos uniformes, sem efeito Aurora.

## 6. Personalidade visual própria do Zerup

Apesar de seguir o Design System da PlumaByte, o Zerup deverá possuir personalidade própria.

Gostei muito do layout atual chamado Comanda Brasileira Contemporânea do aplicativo anterior.

Quero preservar, sempre que fizer sentido:

- A representação visual de uma comanda.
- O formato de recibo.
- Os detalhes de picote.
- A organização dos gastos.
- As barras proporcionais de participação.
- Os avatares.
- A simplicidade da navegação.
- A facilidade para adicionar uma despesa.
- A visualização dos saldos.
- A experiência dos gráficos.

A ideia é evoluir o projeto existente e aproveitar o que já funciona bem.

Não redesenhe tudo indiscriminadamente.

Estude como incorporar o Design System da PlumaByte sem perder a personalidade e a usabilidade do aplicativo original.

Desejo uma aparência profissional, elegante, moderna, acolhedora e minimalista.

Evite:

- Excesso de cartões dentro de cartões.
- Sombras exageradas.
- Gradientes decorativos desnecessários.
- Glassmorphism excessivo.
- Ícones de estilos diferentes.
- Textos muito pequenos.
- Controles sem contraste.
- Interfaces que pareçam um painel administrativo genérico.
- Espaços desperdiçados em telas pequenas.

## 7. Identidade gráfica do produto

Futuramente precisaremos criar uma identidade própria para o Zerup.

Avaliar possibilidades de:

- Logotipo.
- Símbolo.
- Ícone do aplicativo.
- Versões monocromáticas.
- Favicon.
- Ícones PWA.
- Ícones maskable.
- Ícone de instalação no iOS.
- Tela inicial.
- Imagens de compartilhamento.
- Imagens para o catálogo da PlumaByte.
- Recursos futuros para Google Play e App Store.

Podemos explorar conceitos como:

- Zero.
- Equilíbrio.
- Divisão.
- Igualdade.
- Pessoas conectadas.
- Acerto de contas.
- A letra Z.

O produto deverá aparecer como:

Zerup
by PlumaByte

A pluma é a identidade da empresa. O Zerup poderá ter seu próprio símbolo.

Não crie a identidade definitiva antes de discutirmos as propostas.

## 8. Levantamento técnico existente

Uma análise anterior identificou a seguinte arquitetura no aplicativo anterior:

- React 19.
- TypeScript.
- Vite 8.
- React Router.
- TanStack Query.
- Cloudflare Workers.
- Hono.
- Cloudflare D1.
- Drizzle ORM.
- Cloudflare R2.
- Cloudflare Workers AI.
- Durable Objects.
- Web Push.
- WebAuthn / Passkeys.
- Workbox.
- PWA.
- Cache offline.
- Fila de sincronização de operações offline.

Confirme essas informações no código atual.

A documentação anterior registra 304 testes aprovados na última publicação do aplicativo anterior.

Verifique a situação real dos testes na cópia atual.

Minha preferência é aproveitar a arquitetura existente, evitando reescritas e dependências desnecessárias.

## 9. Funcionalidades que deverão ser preservadas

Faça um inventário completo e confirme o funcionamento de cada recurso.

O levantamento anterior identificou:

- Cadastro de amigos.
- Grupos.
- Despesas entre duas pessoas.
- Despesas compartilhadas em grupos.
- Divisão igualitária.
- Divisão percentual.
- Divisão por valores exatos.
- Divisão por cotas.
- Divisão por ajustes.
- Múltiplos pagadores.
- Divisão por itens.
- Simplificação de dívidas.
- Acertos entre participantes.
- Fechamento de grupos.
- Despesas recorrentes.
- Convites por link.
- Convites por WhatsApp.
- Convites por QR Code.
- Leitura de recibos por fotografia usando IA.
- Divisão de contas ao vivo.
- Gráficos e estatísticas.
- Histórico de atividades.
- Notificações.
- Avatares personalizados.
- Fotos de perfil.
- Autenticação biométrica.
- Funcionamento offline.
- Sincronização.
- Suporte a várias moedas.
- Pix para participantes brasileiros.

Não remova funcionalidades existentes sem discutir comigo.

## 10. Transformação de aplicativo privado em produto público

Esta é provavelmente a etapa mais importante do projeto.

O aplicativo anterior foi criado inicialmente para utilização entre pessoas conhecidas.

O Zerup deverá funcionar de forma independente para pessoas do mundo inteiro que não possuem nenhuma relação comigo.

Analise cuidadosamente todas as decisões arquiteturais que pressupõem uma relação de confiança entre os participantes.

### 10.1 Cadastro e autenticação

Atualmente o aplicativo utiliza o telefone como identificador e depende de convites em vários fluxos.

Precisamos estudar uma experiência de entrada pública.

Avaliar:

- Cadastro independente.
- Login por e-mail e senha.
- Login com Google.
- Login com Apple.
- Passkeys.
- Links mágicos.
- Verificação de e-mail.
- Recuperação de senha.
- Recuperação de acesso em outro aparelho.
- Telefone como informação opcional.
- Convites para usuários ainda não cadastrados.
- Experiência de convidado.
- Possibilidade de experimentar o aplicativo antes de criar conta.

Apresente vantagens, desvantagens, custos e complexidade das alternativas.

Minha preferência é evitar dependências pagas, especialmente autenticação por SMS.

Não é necessário implementar todas as alternativas.

Quero uma solução simples, segura, internacional e economicamente sustentável.

### 10.2 Nova tela de entrada

Criar futuramente uma experiência de boas-vindas que apresente:

- Identidade do Zerup.
- Benefício principal.
- Entrada na conta.
- Criação de conta.
- Recuperação de acesso.
- Entrada por convite.
- Eventual demonstração com dados fictícios.

A primeira utilização deve ser intuitiva inclusive para quem nunca utilizou um aplicativo de divisão de despesas.

### 10.3 Privacidade e isolamento entre usuários

No projeto original existe uma configuração semelhante a:

ADMIN_GROUP_ACCESS = "enabled"

O administrador pode visualizar ou gerenciar grupos dos quais não participa.

Isso precisa ser revisto profundamente.

Quero que o Zerup tenha isolamento adequado entre os usuários e os grupos.

Por padrão:

- O administrador da plataforma não deve visualizar as despesas pessoais dos usuários.
- O administrador da plataforma não deve navegar livremente pelos grupos.
- Um usuário não deve visualizar dados de grupos dos quais não participa.
- Um participante deve acessar somente as informações necessárias.
- Chaves Pix, telefones, recibos e fotos devem possuir controle de acesso adequado.
- Consultas, alterações e exclusões devem ter autorização verificada no servidor.
- A interface não deve ser a única camada de proteção.

Diferencie claramente:

- Proprietário da plataforma.
- Administrador técnico.
- Criador de grupo.
- Administrador de grupo.
- Participante.
- Convidado.

Verifique também se a criação de uma instalação nova pode conceder privilégios administrativos indevidos ao primeiro usuário público.

### 10.4 Administração da plataforma

Quero estudar um painel administrativo independente para acompanhar a saúde do serviço.

Informações desejáveis:

- Quantidade de usuários.
- Usuários ativos.
- Quantidade de grupos.
- Volume de operações.
- Consumo de infraestrutura.
- Utilização de IA.
- Espaço utilizado.
- Erros de aplicação.
- Disponibilidade do serviço.
- Indicadores agregados de utilização.
- Gerenciamento de abuso e suporte.

Evitar a exposição desnecessária de dados pessoais e financeiros.

Qualquer acesso excepcional de suporte deverá ser restrito, justificado e auditável.

### 10.5 Remoção do modo pessoal de testes

O aplicativo anterior possui funcionalidades administrativas de limpeza de dados, incluindo uma operação semelhante a:

POST /api/admin/reset-test-data

Esse tipo de funcionalidade não deverá estar disponível no ambiente público de produção.

Estude como separar completamente:

- Desenvolvimento.
- Testes automatizados.
- Homologação.
- Produção.
- Demonstração com dados fictícios.

## 11. Internacionalização

O Zerup deverá nascer preparado para utilização internacional.

Primeira versão:

- Português do Brasil.
- Inglês internacional.

Preparar a arquitetura para adicionar outros idiomas futuramente, especialmente espanhol.

Verificar:

- Textos centralizados.
- Textos escritos diretamente nos componentes.
- Mensagens de erro do backend.
- Mensagens de atividade.
- Notificações.
- E-mails.
- Convites.
- Manifesto PWA.
- Datas.
- Horários.
- Fuso horário.
- Separadores decimais.
- Formatação monetária.
- Pluralização.
- Números de telefone.
- Códigos internacionais de país.

O idioma da interface e a moeda das despesas devem ser configurações independentes.

Detectar inicialmente o idioma do dispositivo e permitir configuração manual persistente.

O projeto já possui um arquivo strings.ts que poderá servir como ponto de partida.

## 12. Moedas e regras financeiras

O levantamento anterior identificou suporte a 16 moedas.

Verifique a implementação e avalie:

- Ampliação do catálogo de moedas.
- Moedas sem casas decimais.
- Moedas com três casas decimais.
- Critérios de arredondamento.
- Distribuição de centavos restantes.
- Despesas com vários pagadores.
- Saldos em moedas diferentes.
- Acertos parciais.
- Alterações retroativas.
- Exclusão e restauração de despesas.
- Despesas recorrentes.
- Precisão dos cálculos.
- Concorrência entre alterações.

Preserve o uso de valores inteiros na menor unidade monetária aplicável.

Não some moedas diferentes como se fossem iguais.

Avalie separadamente a possibilidade futura de conversão cambial, seus custos e suas implicações.

Nenhuma alteração de interface poderá comprometer a precisão do livro de despesas e saldos.

## 13. Pix e pagamentos internacionais

O Pix é um excelente diferencial para usuários brasileiros.

Manter as funcionalidades existentes quando aplicáveis.

Para utilização internacional:

- Não exigir Pix.
- Permitir acertos manuais.
- Possibilitar registrar que uma transferência foi realizada.
- Preparar a arquitetura para métodos de pagamento adicionais.

Inicialmente o Zerup será uma ferramenta de organização e registro de despesas.

Não pretendo custodiar dinheiro, movimentar recursos dos usuários ou atuar como instituição de pagamento.

Não tratar um pagamento informado manualmente como uma transferência bancária verificada pelo aplicativo.

## 14. Segurança e proteção de dados

Faça uma revisão defensiva da arquitetura e do código-fonte, com foco em:

- Autenticação.
- Autorização.
- Isolamento entre contas e grupos.
- Sessões.
- Senhas e mecanismos de recuperação.
- Validade e revogação de convites.
- Proteção contra abuso.
- Limitação de requisições.
- Validação de arquivos enviados.
- Armazenamento de recibos.
- Privacidade de fotos e avatares.
- Proteção de dados de contato.
- Segurança das notificações.
- Armazenamento offline.
- Limpeza de dados locais no logout.
- Tratamento seguro de erros.
- Proteção de credenciais.
- Dependências.
- Backups e recuperação.

Utilize dados fictícios em todos os testes.

Não realize testes contra o ambiente público do aplicativo anterior nem contra sistemas externos.

## 15. Privacidade, LGPD e preparação para lançamento

Identifique o que precisamos implementar ou preparar para disponibilizar o produto ao público.

Avaliar:

- Política de privacidade.
- Termos de uso.
- Exclusão de conta pelo próprio usuário.
- Exportação dos dados pessoais.
- Retenção e exclusão de recibos.
- Tratamento de dados de pessoas convidadas.
- Exclusão e anonimização de dados.
- Gestão de consentimentos quando aplicável.
- Transparência no uso de IA.
- Canal de contato e suporte.
- Cookies e armazenamento local.
- Requisitos aplicáveis aos mercados de lançamento.

A exclusão de uma conta merece atenção especial porque as despesas compartilhadas também pertencem ao histórico financeiro de outras pessoas.

Proponha soluções que preservem a integridade dos saldos e respeitem a privacidade.

Consulte fontes oficiais atuais quando necessário e diferencie recomendações técnicas de obrigações jurídicas que precisem de validação profissional.

## 16. Inteligência artificial e leitura de recibos

A leitura de recibos é uma das funcionalidades mais interessantes do produto.

Analise:

- Qual modelo está sendo utilizado.
- Qualidade da extração de itens.
- Reconhecimento de diferentes idiomas.
- Reconhecimento de moedas.
- Taxas de serviço.
- Descontos.
- Impostos.
- Itens duplicados.
- Conferência do total.
- Custo por utilização.
- Limites das cotas gratuitas.
- Proteção contra utilização abusiva.

Toda informação extraída pela IA deverá ser tratada como sugestão sujeita à confirmação do usuário.

O aplicativo deverá continuar utilizável caso o serviço de IA esteja indisponível ou tenha atingido sua cota.

Sempre oferecer lançamento manual.

## 17. Divisão de contas ao vivo

Considero essa funcionalidade um dos principais diferenciais do Zerup.

A experiência desejada é:

1. Uma pessoa fotografa a conta do restaurante.
2. O aplicativo identifica os itens.
3. Os participantes entram por link ou QR Code.
4. Cada pessoa seleciona os itens que consumiu.
5. Os valores são atualizados em tempo real.
6. Taxas e descontos são distribuídos.
7. O responsável confere os valores.
8. A despesa é finalizada e registrada.

Revise esse fluxo pensando em pessoas que ainda não possuem conta no Zerup.

Avalie como reduzir o atrito de entrada sem comprometer a privacidade e a integridade dos valores.

## 18. Experiência de utilização e acessibilidade

Revisar todas as telas existentes.

Especialmente:

- Boas-vindas.
- Login e cadastro.
- Recuperação de conta.
- Página inicial.
- Grupos.
- Amigos.
- Adicionar despesa.
- Editar despesa.
- Divisão da conta.
- Saldos.
- Acertos.
- Fechamento de grupos.
- Gráficos.
- Atividades.
- Convites.
- Notificações.
- Perfil.
- Configurações.
- Painel administrativo.
- Instalação da PWA.

Considerar:

- Mobile first.
- Utilização com uma mão.
- Telas pequenas.
- Tablets.
- Desktop.
- Orientação horizontal.
- Áreas seguras de celulares.
- Teclado virtual.
- Contraste de textos.
- Leitores de tela.
- Navegação por teclado.
- Ampliação de fonte.
- Preferência por movimento reduzido.
- Estados vazios.
- Carregamento.
- Falhas.
- Sucesso.
- Confirmações de operações destrutivas.

Quero interfaces que sejam fáceis de utilizar por pessoas comuns, incluindo usuários que não possuem familiaridade com tecnologia.

## 19. PWA e funcionamento offline

O aplicativo deverá funcionar bem como PWA desde o lançamento.

Avaliar:

- Instalação no Android e iOS.
- Instalação em computadores.
- Manifesto.
- Service worker.
- Atualização de versão.
- Cache.
- Funcionamento em conexões instáveis.
- Operações offline.
- Fila de sincronização.
- Prevenção de lançamentos duplicados.
- Resolução de conflitos.
- Segurança de dados em dispositivos compartilhados.
- Notificações push.
- Comportamento quando permissões são negadas.

Deixar evidente para o usuário quando uma operação ainda está aguardando sincronização.

Não perder despesas caso o aplicativo seja fechado antes da sincronização.

## 20. Infraestrutura e custos

Pretendo utilizar a infraestrutura da Cloudflare.

O site institucional já está publicado em:

https://plumabyte.com
https://plumabyte.app

Endereço pretendido para o aplicativo:

https://zerup.plumabyte.app

Endereço pretendido para a apresentação comercial:

https://plumabyte.com/zerup

Ainda não configure esses endereços.

O Zerup deverá utilizar recursos independentes do aplicativo anterior:

- Worker próprio.
- Banco D1 próprio.
- Bucket R2 próprio.
- Durable Objects próprios.
- Segredos próprios.
- Chaves VAPID próprias.
- Configuração de autenticação própria.
- Identificadores e caches próprios.
- Ambientes independentes de desenvolvimento e produção.

Meu objetivo é manter o aplicativo gratuito inicialmente e minimizar os custos de operação.

Faça posteriormente uma estimativa de custos com diferentes cenários:

- 100 usuários ativos.
- 1.000 usuários ativos.
- 10.000 usuários ativos.
- 100.000 usuários ativos.

Considere utilização realista de banco, armazenamento, recibos, notificações, autenticação, e-mail, IA e sessões ao vivo.

Consulte preços e limites oficiais atualizados da Cloudflare e dos demais serviços avaliados.

Não contrate serviços pagos sem minha autorização.

## 21. Observabilidade e manutenção

Preparar uma estratégia simples para:

- Registro de erros.
- Monitoramento de disponibilidade.
- Métricas de desempenho.
- Consumo de recursos.
- Alertas de custo.
- Identificação de falhas de sincronização.
- Backup.
- Recuperação de desastres.
- Migrações de banco.
- Reversão de versões.

Evitar registrar dados pessoais, conteúdo de recibos, senhas, tokens ou informações financeiras desnecessárias nos logs.

## 22. Qualidade e testes

Preservar e ampliar a suíte existente de testes.

Dar atenção especial a:

- Cálculos financeiros.
- Saldos.
- Arredondamentos.
- Controle de acesso.
- Isolamento entre grupos.
- Convites.
- Recuperação de conta.
- Recorrências.
- Operações offline.
- Sincronização.
- Internacionalização.
- Temas.
- Acessibilidade.
- Responsividade.
- Fluxos completos de utilização.

Nenhuma funcionalidade deverá ser considerada concluída apenas porque o código foi escrito.

Registrar o que foi implementado, o que foi efetivamente testado, o que foi aprovado por mim e o que foi publicado.

## 23. Preparação comercial e lançamento

Quando o produto estiver próximo da conclusão, precisaremos criar:

- Página de apresentação.
- Descrição curta e completa.
- Capturas de tela.
- Demonstrações com dados fictícios.
- Perguntas frequentes.
- Guia de primeiros passos.
- Instruções de instalação.
- Canal de suporte.
- Política de privacidade.
- Termos de uso.
- Histórico de versões.
- Eventual programa de testes beta.

A apresentação comercial será integrada futuramente ao catálogo da PlumaByte.

Não publique produtos fictícios ou funcionalidades que ainda não estejam disponíveis.

## 24. Organização e continuidade do projeto

Analise os arquivos AGENTS.md e a documentação herdada do aplicativo anterior.

O projeto original possui uma organização de documentação que inclui arquivos como:

- docs/INDEX.md
- docs/SPRINT_ATUAL.md
- docs/ARQUITETURA.md
- docs/REGRAS_DE_NEGOCIO.md
- docs/FRONTEND_UI.md
- docs/BACKEND_API.md
- docs/DEPLOY_E_OPERACAO.md
- docs/ERROS_E_CORRECOES.md

Quero manter uma memória organizada e atualizada do projeto Zerup.

Depois de aprovarmos o planejamento, adapte a documentação para o novo produto.

Mantenha registros claros de decisões, mudanças, problemas encontrados, soluções adotadas, pendências e próximos passos.

Evite duplicações e documentação desnecessariamente extensa.

## 25. Estratégia de desenvolvimento

Minha sugestão inicial de fases é:

Fase 0 — Auditoria e diagnóstico do projeto herdado.

Fase 1 — Independência do projeto, repositório, configurações e ambientes.

Fase 2 — Identidade visual do Zerup e protótipos com Cream e Petrol.

Fase 3 — Revisão do modelo de usuários, autenticação e isolamento de dados.

Fase 4 — Adaptação dos componentes e telas ao Design System.

Fase 5 — Internacionalização em português e inglês.

Fase 6 — Revisão das funcionalidades financeiras, colaboração e funcionamento offline.

Fase 7 — Privacidade, administração, infraestrutura e controle de custos.

Fase 8 — Testes completos e utilização beta.

Fase 9 — Preparação comercial e lançamento público.

Avalie se essa sequência é adequada e proponha ajustes quando necessário.

Quero evitar complexidade excessiva e transformar o projeto em um produto utilizável o mais cedo possível, sem negligenciar segurança, privacidade e integridade dos dados.

Diferencie claramente o que é indispensável para um MVP público, o que é recomendável e o que pode esperar por versões futuras.

## 26. Regras importantes

- Não faça deploy sem minha autorização explícita.
- Não altere DNS sem minha autorização.
- Não altere recursos existentes da Cloudflare sem minha autorização.
- Não publique no GitHub sem minha autorização.
- Não crie serviços pagos sem minha autorização.
- Não utilize dados reais de produção para testes.
- Não reutilize credenciais do aplicativo anterior.
- Não altere o projeto original.
- Não altere o projeto pai da PlumaByte.
- Não faça operações destrutivas em bancos de dados.
- Preserve as funcionalidades existentes.
- Não presuma que tudo precisa ser reescrito.
- Apresente alternativas com vantagens e desvantagens quando houver decisões importantes.
- Seja crítico e me avise quando identificar uma ideia ruim, inclusive se ela tiver sido proposta por mim.

## 27. Sua primeira tarefa — SOMENTE ANÁLISE

Neste primeiro momento, NÃO MODIFIQUE NENHUM ARQUIVO.

Não crie infraestrutura, não inicialize repositórios, não instale dependências, não execute migrações e não publique nada.

Primeiro, leia o projeto, examine a documentação, o código-fonte, os arquivos de configuração e as referências visuais da PlumaByte.

Depois, apresente um relatório em português contendo:

1. O que encontrou no projeto atual.
2. Uma avaliação da maturidade técnica do aplicativo.
3. Um inventário das funcionalidades existentes.
4. O que já pode ser aproveitado integralmente.
5. O que precisa ser adaptado.
6. O que precisa ser removido ou substituído.
7. Os principais riscos para disponibilização pública.
8. A situação da autenticação e privacidade.
9. A situação dos privilégios administrativos.
10. As adaptações necessárias para internacionalização.
11. Uma proposta de integração com o Design System.
12. Uma proposta de infraestrutura independente.
13. Uma estratégia para minimizar custos.
14. Uma avaliação das pendências para lançamento.
15. Uma estimativa preliminar de esforço por fase.
16. Uma proposta de roadmap para chegar ao MVP público.
17. As decisões que precisamos tomar juntos antes de começar.

Classifique as pendências por prioridade:

- Crítica — impede lançamento público.
- Alta — necessária para o MVP.
- Média — recomendada para uma boa experiência.
- Baixa — melhoria futura.

Fundamente as conclusões no código encontrado, indicando os arquivos relevantes.

Diferencie claramente fatos confirmados, hipóteses e recomendações.

Ao final, quero conversar sobre o diagnóstico e decidir com você por onde começar.

Somente depois da minha aprovação iniciaremos as modificações.
