# Registro de incidentes

Erros reais cometidos pelo agente durante a construção deste harness. Cada entrada traz o que aconteceu, a mudança no harness (script, configuração de gate, hook ou documentação para agentes) que impede a repetição e o commit dessa mudança, todos no histórico publicado da `main`. Para conferir um deles: `git show --stat <hash>`.

| # | Incidente | Commit da mudança |
|---|---|---|
| 1 | G3 citava a configuração do Vitest em vez do teste que quebrou | `2436dc9`, provado em `9b3cafc` |
| 2 | O hook ficou sem bit executável no índice do Git | `185068f`, provado em `2b9cb05` |
| 3 | `verificar.sh` em CRLF quebrou o bash do Linux | `3f00cd9` |
| 4 | Gates declarados verdes com a G10 incompleta | `9b3cafc`, provado em `2b9cb05` |
| 5 | `npm uninstall` reescreveu o lockfile com metadados `peer` | `0435640` |
| 6 | O ESLint passou a analisar `web/dist` ao ligar o preset | `9b3cafc` |
| 7 | O `AGENTS.md` citou um caminho que não existe | `23d1c33` |
| 8 | O supervisor criava processos netos na subida | `3550d8b` |

## 1. G3 citava a configuração, não o teste

**O que aconteceu.** Ao montar o agregador de gates, assumi que `vitest --reporter=json` imprimia o relatório na saída padrão. Ele grava em arquivo. O agregador não achava o JSON e, ao falhar, apontava `api/vitest.config.mts`: com um teste quebrado, a lista dizia o arquivo errado e o kit marcaria "sem o arquivo". Percebi antes do primeiro commit do agregador.

**Mudança no harness.** `scripts/gates.mjs` roda o Vitest com `--outputFile` num diretório temporário, lê o relatório e emite `G3 <arquivo do teste>`. `scripts/provar-gates.mjs` ganhou o caso "G3 teste quebrado cita o arquivo do teste", que planta um teste quebrado e exige a linha com o arquivo dele.

**Commit.** `2436dc9` (primeira versão publicada do agregador, já com `--outputFile`; a versão errada nunca foi commitada). A prova está em `9b3cafc`.

## 2. Bit executável do hook fora do índice

**O que aconteceu.** Rodei `git update-index --chmod=+x` antes de `git add` no hook novo; o Git recusou ("cannot add to the index") e eu segui adiante. Um clone Linux receberia `.githooks/pre-commit` sem permissão de execução e o Git ignora hook não executável, ou seja, o commit não seria bloqueado em silêncio.

**Mudança no harness.** O hook foi adicionado com `git add --chmod=+x` (modo `100755` no índice), a subida (`npm run up`) reforça o `chmod` ao ativar `core.hooksPath` e `scripts/provar-gates.mjs` confere que o índice tem `100755`.

**Commit.** `185068f` (hook e `chmod` na subida). A conferência do modo está em `2b9cb05`.

## 3. `verificar.sh` em CRLF

**O que aconteceu.** No Windows o `core.autocrlf=true` entregou `kit-gates/verificar.sh` com fim de linha CRLF. No contêiner Linux o bash falhou com `invalid option` e `$'\r': command not found`, e o kit não rodou. A tentação era converter o arquivo do kit; o kit não deve ser editado, o defeito era do nosso repositório.

**Mudança no harness.** `.gitattributes` com `* text=auto eol=lf` e `*.sh text eol=lf`: o checkout sai em LF em qualquer máquina. O kit continua idêntico ao do repositório base. A validação posterior, em clone limpo num contêiner Linux, mostrou o arquivo como `w/lf`.

**Commit.** `3f00cd9`.

## 4. Gates declarados verdes com a G10 incompleta

**O que aconteceu.** Reportei os gates como passando, mas o Knip estava configurado com os testes como entradas e contava o uso por teste: um export usado só por um `*.test.ts` passava. A regra pede o contrário. Só uma prova adversarial (planta de export só de teste) mostrou a lacuna, e ela também revelou duas violações reais escondidas (`classifyFake` e `suggestReplyFake`).

**Mudança no harness.** A G10 roda o Knip duas vezes: completa e em modo produção (entradas marcadas com `!`, testes não contam como uso), e acusa export ou tipo com arquivo e nome. `scripts/provar-gates.mjs` ganhou os casos de G10: export só de teste (denunciado), export de produção (não denunciado) e dependência nova sem uso (com o nome).

**Commit.** `9b3cafc` (Knip em duas passadas); a correção do código que a regra passou a acusar está em `04f5e17`, e os casos de prova em `2b9cb05`.

## 5. `npm uninstall` reescreveu o lockfile

**O que aconteceu.** Ao remover `lodash`, o `npm uninstall` regravou o `api/package-lock.json` com dezenas de linhas `"peer": true` em pacotes alheios, sem relação com a mudança. Percebi ao auditar o diff antes de commitar e refiz o lockfile a partir do original, removendo só o `lodash`.

**Mudança no harness.** Regra no `AGENTS.md`: instalar com `npm ci`, e ao adicionar ou remover dependência conferir o `git diff` do `package-lock.json`, aceitando só as linhas do pacote, e desfazer a reescrita de metadados. É uma regra de documentação para agentes, não um gate: não existe verificação automática do lockfile.

**Commit.** `0435640` (`AGENTS.md`). A correção pontual do lockfile daquele momento ficou em `f876e55`, que é código de aplicação.

## 6. O ESLint analisou `web/dist`

**O que aconteceu.** Ao ligar o preset recomendado do typescript-eslint, passei a pasta `web` inteira ao ESLint. Ele analisou o bundle de build `web/dist` (ignorado pelo Git) e gerou centenas de falsos erros em arquivo gerado. Não resolvi ignorando `dist`: ignorar caminho é o caminho da exclusão escondida.

**Mudança no harness.** `scripts/gates.mjs` passa ao ESLint alvos explícitos de fonte (`api/src`, `api/prisma`, `api/test`, as configurações do Vitest, `web/src` e `web/vite.config.ts`) e `eslint.config.mjs` não tem lista de `ignores`; as demais ferramentas também não excluem arquivo de `api/src` ou `web/src`.

**Commit.** `9b3cafc`.

## 7. O `AGENTS.md` citou um caminho que não existe

**O que aconteceu.** A primeira versão do `AGENTS.md` citava `R1.ts.modelo` sem o diretório (`harness/violacoes/`). Só uma conferência feita à mão contra o disco pegou o erro, antes do commit. O mesmo tipo de erro (documentação que cita o que não existe) é justamente o defeito do `CLAUDE.md` antigo.

**Mudança no harness.** `scripts/conferir-docs.mjs`, exposto como `npm run docs:check`, falha se `AGENTS.md` passar de 60 linhas, se `CLAUDE.md` deixar de apontar para ele, se um caminho ou `npm run X` citado em `AGENTS.md`, `README.md` ou nos documentos do harness não existir e se o README perder as seções do entregável. Rodando contra o README antigo ele acusou `npm run seed`, `npm run dev` e `/tmp/balcao/uploads`.

**Commit.** `23d1c33`.

## 8. O supervisor criava processos netos

**O que aconteceu.** A primeira versão do supervisor iniciava API e worker pelo CLI do `tsx`, que por sua vez cria um segundo processo Node. Ao inspecionar a árvore de processos vi netos fora do controle do supervisor, com risco de ficarem órfãos depois da derrubada.

**Mudança no harness.** O supervisor passou a iniciar o Node diretamente com `--import tsx`, sem CLI intermediário. A derrubada autenticada encerra os processos filhos do supervisor, e nas provas das duas cópias não sobraram processos nem portas ocupadas. Não existe teste automático dedicado a processos órfãos: a proteção é a forma como o supervisor lança os processos.

**Commit.** `3550d8b`.
