# Ahriademia

**Sua academia para evoluir no Rift.**

Plataforma brasileira de análise de League of Legends. O objetivo é transformar
dados de partidas em explicações claras, benchmarks e metas de treino
personalizadas.

## Estado do projeto

A fundação local do backend (T-014) e a configuração inicial do frontend (T-015)
estão concluídas. O cliente da Riot (T-016) e a integração do Data Dragon (T-017)
estão parcialmente implementados; staging/CI (T-018), monitoramento e backups
(T-019) e a landing com páginas legais (T-020) ainda estão pendentes. Os status
e critérios completos estão no backlog.

Também estão implementadas, mas ainda sem validação completa com dados reais, as telas de
**campeões** (`/campeoes`), **confrontos** (`/matchup`) e **builds salvas**
(`/builds`, guardadas no navegador até existirem contas). O montador de builds
agora filtra variantes especiais/Arena e itens duplicados do catálogo do Data Dragon.

A **parte de IA ainda não foi concluída**. O repositório contém experimentos técnicos
de integração com LLM, mas eles não são considerados uma funcionalidade pronta do
produto. A análise pós-jogo com IA, a explicação final das partidas e a experiência
completa do treinador ainda não foram implementadas/validadas para uso. O motor de
análise pós-jogo (métricas, benchmark e notas) existe como funções puras e testadas,
mas ainda não está ligado à coleta da timeline nem a uma tela.

O **Plano de jogo** agora fica como uma aba dentro de `/matchup/`, junto aos
confrontos. O endereço antigo `/plano-de-jogo/` redireciona para a aba correta.
Ele monta uma leitura pré-partida com as cinco posições dos dois times. Usa tags
e notas do Data Dragon para estimar composição e confrontos já agregados no banco;
não consulta partidas ao vivo.

A coleta automática do GitHub Actions mantém uma única coleta de partidas BR.
Ela alimenta tier list, builds, runas, feitiços e confrontos. A conexão com o
PostgreSQL possui preflight e tentativas antes da coleta, mas a validade oficial
dos dados reais ainda depende de amostras maiores e conferência manual.

O planejamento e a arquitetura estão no
[documento de requisitos](documentação/Documento%20de%20Requisitos%20%E2%80%93%20Plataforma%20de%20An%C3%A1lise%20de%20League%20of%20Legends%20%281%29.md).

## Stack escolhida

- **Frontend e API:** Next.js, React, TypeScript e Tailwind CSS
- **Worker:** processo Node.js/TypeScript separado, no mesmo repositório
- **Banco e fila:** PostgreSQL, Prisma e pg-boss
- **Cliente Riot:** cliente centralizado usado pelo coletor único; no ambiente
  atual, o GitHub Actions executa os scripts de coleta em produção
- **Texto das análises:** IA ainda não concluída; o projeto não depende dela para
  os fluxos atuais
- **Ambiente local:** Docker e Docker Compose
- **Testes e qualidade:** Vitest, Playwright, ESLint e Prettier

As escolhas de hospedagem e de provedor de autenticação permanecem abertas até
as tarefas correspondentes do backlog.

## Princípios técnicos

1. Arquitetura inicial: monólito modular para a aplicação web e worker separado para tarefas demoradas; sem microserviços ou Redis até haver necessidade medida.
2. Seguir a ordem e as dependências do backlog.
3. Manter chaves e integrações privilegiadas exclusivamente no servidor.
4. Identificar jogadores internamente pelo PUUID e exibir o Riot ID na interface.
5. Centralizar as chamadas à Riot em um único coletor de produção (atualmente o
   workflow do GitHub Actions) e tratar limites, `Retry-After`, novas tentativas
   e erros; não agendar uma coleta paralela pelo worker.
6. Calcular métricas e diagnósticos com regras testáveis antes de solicitar explicações ao LLM.
7. Manter textos em português do Brasil, com tom construtivo e sem humilhar o jogador.
8. Respeitar as políticas da Riot e a LGPD.

## Desenvolvimento

Requisitos: Node.js 22.12 ou superior, npm e Docker Desktop ativo. No
PowerShell do Windows, use `npm.cmd` nos comandos abaixo se a política do sistema
bloquear `npm.ps1`.

1. Copie `.env.example` para `.env`: `Copy-Item .env.example .env`.
2. Instale as dependências: `npm.cmd install`.
3. Inicie o PostgreSQL: `docker compose up -d db`.
4. Gere o cliente do Prisma: `npm.cmd run db:generate`.
5. Inicie a aplicação e o worker: `npm.cmd run dev`.

A interface técnica inicial fica em `http://localhost:3000`; o endpoint
`http://localhost:3000/api/v1/health` verifica a conexão com o banco. O worker e
a aplicação podem ser iniciados separadamente com `npm.cmd run dev:worker` e
`npm.cmd run dev:web`. Nunca copie chaves reais para arquivos versionados; use o
`.env` local baseado em `.env.example`.

## Coleta de dados

O workflow `coleta-tierlist.yml` mantém uma única coleta de partidas ranqueadas
BR. As mesmas partidas alimentam a tier list, estatísticas de builds (itens
finais, runas e feitiços) e confrontos diretos por função; não há coletores
separados fazendo chamadas duplicadas à Riot. Partidas existentes que ainda não
têm os novos campos de build podem ser atualizadas quando voltarem a aparecer
nos históricos consultados, até o limite `RIOT_BACKFILL_MAX_MATCHES` por
execução. A própria coleta recalcula os patches afetados; não é necessário
executar uma agregação completa de todos os patches logo depois. Para recalcular
o histórico manualmente, use
`npm.cmd run tierlist:aggregate`. A ordem de compra e a evolução de habilidades
exigem dados de timeline e continuam sendo uma coleta futura, separada.

No GitHub Actions, configure `RIOT_API_KEY` e `DATABASE_URL` em **Secrets**.
`RIOT_BACKFILL_MAX_MATCHES` pode ser definido em **Variables**; o padrão é 150.
`RIOT_MIN_BUILD_GAMES` (20) e `RIOT_MIN_MATCHUP_GAMES` (15) são limites de
confiabilidade exibidos pela aplicação, não impedem a coleta ou persistência dos
dados. Configure-os no ambiente da aplicação. Para os textos opcionais de IA,
configure `ANTHROPIC_API_KEY`; `ANTHROPIC_MODEL` vazio usa o modelo padrão.
`AI_VISITOR_LIMIT_PER_10_MIN` e `AI_DAILY_REQUEST_LIMIT` controlam o uso da IA
por instância da aplicação. Todos esses parâmetros e seus valores locais estão
em `.env.example`.

## Testes

- `npm.cmd test` executa as suítes unitária e de integração.
- `npm.cmd run test:unit` executa somente testes unitários.
- `npm.cmd run test:integration` executa testes das rotas e contratos de API.
- `npm.cmd run test:coverage` gera relatório textual e HTML em `coverage/`.
- `npm.cmd run test:e2e` executa o fluxo da tier list no Playwright, iniciando um
  Next.js isolado em `localhost:3100` quando necessário.

Na primeira execução do E2E, instale o navegador com
`npx.cmd playwright install chromium`. Os testes unitários e de integração usam
dados simulados; o E2E intercepta a API para testar filtros e comparação sem
depender da amostra do banco. A cobertura do Vitest inclui módulos `.ts`, não
componentes `.tsx`; a interface é validada pelo Playwright.

## Licença

Este projeto está disponível sob a licença MIT. Consulte [LICENSE](LICENSE).
