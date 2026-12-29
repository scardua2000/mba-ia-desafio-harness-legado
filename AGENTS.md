# AGENTS.md

Balcão: central de chamados (API Express + Prisma, worker de triagem, front React + Vite). Este arquivo é só o índice; o detalhe fica nos arquivos citados.

## Comandos (rodar na raiz do repositório)

- `npm run up`: sobe API, worker, front e Postgres desta cópia, com banco migrado e seed carregada. Instala dependências com `npm ci` na primeira vez. Imprime os endereços da API e do front, o banco e a pasta de anexos. Rodar de novo é seguro.
- `npm run down`: derruba só esta cópia. Os dados do banco ficam para a próxima subida.
- `npm run gates`: roda todas as verificações sem parar na primeira falha e lista uma violação por linha (`G4 api/src/http/routes/stats.ts`). Código de saída 0 só se a lista estiver vazia. `node scripts/gates.mjs G4 R1` roda só as regras citadas.
- `npm --prefix api test`: testes unitários da API (`api/src/**/*.test.ts`).
- `npm run docs:check`: confere que os comandos e caminhos citados em AGENTS.md e README.md existem e que AGENTS.md tem no máximo 60 linhas.
- Contrato HTTP (com a cópia no ar, usando o endereço da API impresso pelo `npm run up`): `cd blackbox && npm ci && API_URL=<endereço da API> npm test`.

## Cópias isoladas

Portas, banco, pasta de anexos e worker são por cópia (identidade derivada do caminho da pasta). Nunca assuma porta fixa: leia o endereço impresso pelo `npm run up`. Duas worktrees (`git worktree add ../outra`) sobem juntas, cada uma com o seu `npm run up`.

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Regras de camada (os gates barram o desvio)

- G4: `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/`; use `api/src/services/dependencies.ts`.
- G5: `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/`.
- G6: `api/src/services/` não importa `express`, `multer` nem `api/src/http/`, nem só como tipo; `HttpError` está em `api/src/domain/http-error.ts`.
- G7: o pacote `openai` só em `api/src/integrations/`.
- G8: `web/` não importa nada de `api/`, nem só tipo; tipos compartilhados são copiados em `web/src/domain/`.
- R1: sem `console.log` em `api/src/`; use `api/src/logger/index.ts`.
- R2: sem `(req as any).user`; a `Request` já é tipada em `api/src/http/request.d.ts`.
- G9 sem import circular; G10 sem arquivo, export, tipo ou dependência sem uso (export usado só por teste conta como sem uso).

## Hábitos que evitam retrabalho

- Antes de commitar, rode `npm run gates`. O hook `.githooks/pre-commit` roda só tipo e lint (G1, G2) sobre a árvore de trabalho e bloqueia o commit; ele é ativado por `npm run up`.
- Nunca silencie uma regra: sem `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` e sem excluir arquivo de `api/src` ou `web/src` de qualquer ferramenta.
- Não mude rotas, corpos, status nem códigos de erro da API; `blackbox/` é o contrato.
- `.env`, `.balcao/` e `node_modules` não são versionados.
- Lockfiles: instale com `npm ci`, que não os altera. Ao adicionar ou remover dependência, confira `git diff` do `package-lock.json`: só as linhas daquele pacote podem mudar (o npm costuma reescrever metadados `peer` de pacotes alheios; desfaça isso). Não há gate automático para isso.

## Onde está o detalhe

- `README.md`: como rodar, contas, gates, decisões.
- `harness/gates.md`: ferramenta e escopo de cada regra, G10 em duas passadas.
- `harness/violacoes/README.md`: motivação de R1 e R2 e exemplos de violação (`harness/violacoes/R1.ts.modelo`, `harness/violacoes/R2.ts.modelo`).
- `docs/incidentes.md`: erros reais já cometidos e a mudança de harness que impede a repetição.
- `scripts/provar-gates.mjs`: planta violações uma a uma e confere a linha de cada gate.
- `kit-gates/`: kit de validação dos gates, não editar (`bash kit-gates/verificar.sh . "npm run gates"`, exige árvore Git limpa, Linux ou macOS).
