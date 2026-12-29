# Balcão

Central de chamados. Clientes abrem chamados, uma IA faz a triagem (categoria e prioridade) em segundo plano, atendentes assumem, respondem e resolvem, e o admin acompanha as estatísticas.

- `api/`: API Express + Prisma e o worker de triagem (processo separado).
- `web/`: front React + Vite.
- `blackbox/`: testes caixa-preta do contrato HTTP da API.
- `scripts/`: subida, derrubada e gates, todos em Node.
- `harness/`, `docs/`, `kit-gates/`: regras próprias, incidentes e o kit de validação dos gates.

Este repositório é um legado domado para trabalhar com agentes: qualquer agente (ou pessoa) sobe o ambiente com um comando, mexe no código e prova com outro comando que não quebrou nada. Instruções para agentes: [AGENTS.md](AGENTS.md).

## Como rodar

### Pré-requisitos

- Node.js LTS (o `package.json` pede 22 ou superior) e npm.
- Docker com `docker compose`, com o daemon ligado. A subida falha com uma mensagem clara se ele estiver parado.
- Git.

Os scripts são em Node e rodam igual no Windows, Linux e macOS. Só o kit de validação dos gates exige `bash` (ver [Gates](#gates)).

### Subir

```bash
git clone https://github.com/scardua2000/mba-ia-desafio-harness-legado.git
cd mba-ia-desafio-harness-legado
npm run up
```

Esse único comando, a partir de um clone limpo: instala as dependências com `npm ci` (raiz, `api/` e `web/`, respeitando os lockfiles), gera o cliente Prisma, sobe um Postgres só desta cópia, aplica as migrations, carrega a seed, sobe API, worker e front e ativa o hook de commit. Na primeira vez baixa a imagem `postgres:16`, por isso demora mais. No fim imprime, em formato estável:

```
Cópia: <identificador da cópia>
API: http://localhost:<porta>
Front: http://localhost:<porta>
Banco: <nome do banco> (127.0.0.1:<porta>, projeto <nome do projeto Compose>)
Anexos: <caminho absoluto da pasta de anexos>
```

As portas são sempre as da sua cópia: não existe endereço fixo. Abra o endereço do front e entre com uma das [contas da seed](#contas-da-seed). A IA roda em modo fake (por palavras-chave) e não precisa de chave; a subida não oferece modo OpenAI.

### Subir de novo é seguro

Rodar `npm run up` outra vez, sem derrubar, termina sem erro: se a cópia já está no ar, ele só imprime os endereços; se não está, sobe de novo reaproveitando as portas e os dados. A seed é idempotente (contas por e-mail, chamados de exemplo só se ainda não existirem), então nada duplica.

### Derrubar

```bash
npm run down
```

Encerra API, worker, front e o contêiner desta cópia, sem tocar em outras cópias nem em processos de terceiros. Derrubar uma cópia já derrubada não dá erro. Os dados do banco persistem para a próxima subida. Para apagar os dados de uma cópia derrubada, remova o volume dela, usando o nome do projeto impresso na subida: `docker volume rm <projeto>_pgdata`.

### Duas cópias ao mesmo tempo

Cada pasta do repositório é uma cópia, com portas, banco, pasta de anexos e worker próprios. Para ter duas:

```bash
git worktree add ../balcao-b
cd ../balcao-b
npm run up
```

Cada uma imprime os seus endereços; o front de cada cópia conversa com a API da mesma cópia. Cada worktree instala as suas próprias dependências na primeira subida.

### Testes e gates

```bash
npm run gates                  # todas as verificações, ver a seção Gates
npm --prefix api test          # testes unitários da API
npm run docs:check             # confere comandos e caminhos citados na documentação
cd blackbox && npm ci && API_URL=<endereço da API> npm test
```

O último comando roda o contrato HTTP contra uma cópia no ar; troque `<endereço da API>` pela linha `API:` que o `npm run up` imprimiu. No PowerShell, defina antes a variável: `$env:API_URL = "<endereço da API>"`.

### Limites que vale conhecer

- O hook de commit só passa a valer depois do primeiro `npm run up` (é ele que ativa `core.hooksPath`), roda só tipo e lint (G1 e G2) e valida a árvore de trabalho, não o conteúdo que está no índice do Git.
- A primeira rodada de `npm run gates` num clone sem dependências é bem mais lenta: ela executa `npm ci` antes de verificar (cerca de 100 s na medição em contêiner Linux). As seguintes levam alguns segundos.
- `api/.env.example` e os scripts `dev`, `start`, `worker` e `seed` de `api/package.json` são herança do legado, dependem de um `.env` e não fazem parte do fluxo: a subida injeta a configuração sozinha.
- Os testes de integração de `api/test/integration/` precisam de um banco de teste à parte e não fazem parte dos gates nem foram executados nesta entrega.

## Contas da seed

| Papel | E-mail | Senha | O que faz |
|---|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` | vê todos os chamados e as estatísticas, pode resolver qualquer um |
| atendente | `agente@balcao.dev` | `Agente@123` | assume, responde e resolve chamados |
| cliente | `cliente@balcao.dev` | `Cliente@123` | abre chamados, anexa arquivos e responde |

## Gates

`npm run gates` (ou `node scripts/gates.mjs`) roda todas as verificações sem parar na primeira falha e termina com a lista de violações, uma por linha, ordenada e com barras normais:

```
G4 api/src/http/routes/stats.ts
G2 api/src/http/errors.ts 13:40 @typescript-eslint/no-explicit-any
G10 api/package.json lodash
```

A linha começa com o ID da regra e o arquivo; G2 acrescenta `linha:coluna` e a regra do ESLint, G10 acrescenta o nome do export ou da dependência. Lista vazia com código de saída 0 significa que passou; qualquer linha dá código diferente de zero. `node scripts/gates.mjs G4 R1` roda só as regras citadas.

| Regra | O que exige | Ferramenta |
|---|---|---|
| G1 | zero erro de tipo em `api/` e `web/`, incluindo `api/prisma` e `api/test` | `tsc --noEmit` |
| G2 | lint sem erro nem warning; acusa variável e import sem uso e `any` explícito; comentário de supressão também é violação | ESLint 9 + typescript-eslint (versões fixas), `--max-warnings 0` |
| G3 | testes unitários `api/src/**/*.test.ts` rodam e passam; a linha cita o arquivo do teste | Vitest (relatório JSON) |
| G4 | `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/` | análise da AST do compilador TypeScript |
| G5 | `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` | AST |
| G6 | `api/src/services/` não importa `express`, `multer` nem `api/src/http/` | AST |
| G7 | `openai` só em `api/src/integrations/` | AST |
| G8 | `web/` não importa arquivos de `api/` | AST |
| G9 | nenhum import circular em `api/src/` nem `web/src/` | grafo de imports da AST + componentes fortemente conexos |
| G10 | nenhum arquivo, export, tipo ou dependência sem uso em `api/` e `web/` | Knip em duas passadas |
| R1 | nenhum `console.log` em `api/src/` fora de `api/src/logger/` | AST |
| R2 | nenhum `(req as any).user` ou equivalente em `api/src/` | AST |

**Import só de tipo.** G4 a G9 olham a AST antes de o TypeScript apagar os tipos, então `import type`, `import { type X }`, `export type { X } from`, `import()`, `require()` e reexports contam como import. G9 inclui ciclos só de tipos.

**Código morto.** O Knip roda duas vezes: completo (os testes são entradas) e em modo produção (testes não contam como uso). Por isso um export, inclusive de tipo, que só um teste usa é violação de G10; o que a produção usa não é acusado. Nenhum arquivo de `api/src` ou `web/src` é excluído de nenhuma ferramenta, e a exceção que define cada regra (`api/src/config/` e `web/src/config/` na G5, `api/src/logger/` na R1) está no código da regra. Detalhes e escopo em [harness/gates.md](harness/gates.md).

### Regras próprias

**R1, sem `console.log` direto.** O legado espalhava `console.log` em rota, serviço e worker, e o CLAUDE.md antigo mandava depurar assim; log solto vaza dados, não tem formato único e some em produção. Toda saída passa por `api/src/logger/index.ts`.

**R2, sem cast de `req.user`.** O usuário autenticado era pendurado na Request com `any`, o que desliga o compilador justo na fronteira de segurança: um `req.usr` passaria. A Request é tipada em `api/src/http/request.d.ts` e o usuário tem tipo próprio. A motivação completa e os exemplos estão em [harness/violacoes/README.md](harness/violacoes/README.md).

Para ver os gates falharem, aplique o exemplo de violação (ele fica fora de `api/src` e `web/src`, com extensão `.modelo`, para que nenhuma ferramenta o analise até você copiá-lo) e depois desfaça:

```bash
cp harness/violacoes/R1.ts.modelo api/src/services/exemplo-r1.ts
npm run gates      # lista: R1 api/src/services/exemplo-r1.ts (e G10, porque o arquivo não é usado)
rm api/src/services/exemplo-r1.ts

cp harness/violacoes/R2.ts.modelo api/src/services/exemplo-r2.ts
npm run gates      # lista: R2 api/src/services/exemplo-r2.ts (e G2, por causa do any, e G10)
rm api/src/services/exemplo-r2.ts
```

No PowerShell `cp` e `rm` funcionam como aliases. Com os arquivos removidos, `npm run gates` volta a passar.

### Provar que os gates pegam o desvio

- `node scripts/provar-gates.mjs` planta dezenas de formas de violação (import de tipo, import dinâmico, `require`, reexport, `process['env']`, subcaminhos do pacote `openai`, ciclo só de tipos, export só de teste, dependência sem uso), uma de cada vez, confere a linha gerada, desfaz tudo e termina com uma rodada com várias regras ao mesmo tempo.
- `kit-gates/` é o kit de validação do desafio, que não deve ser editado. Ele exige árvore Git limpa e `bash`, então roda em Linux ou macOS. No Windows, rode num contêiner:

```bash
docker run --rm node:lts bash -lc 'git clone -q https://github.com/scardua2000/mba-ia-desafio-harness-legado.git fork && cd fork && bash kit-gates/verificar.sh . "npm run gates"'
```

### Hook de commit

`.githooks/pre-commit` roda `node scripts/gates.mjs G1 G2` (tipo e lint) e bloqueia o commit se houver qualquer linha. Ele fica ativo depois de `npm run up`. Não use `--no-verify`.

## Decisões

### Como as cópias foram isoladas

- **Identidade por caminho.** O identificador da cópia é um hash curto do caminho absoluto da pasta: o mesmo caminho gera sempre o mesmo identificador, e nenhum caminho absoluto é versionado. Dele saem o nome do projeto Compose, o nome do banco, a pasta de anexos e os arquivos de estado em `.balcao/` (ignorado pelo Git).
- **Portas livres.** As portas de API, front e Postgres são pedidas ao sistema operacional e gravadas em `.balcao/`. Numa subida repetida a cópia reaproveita as suas portas se estiverem livres ou ainda forem dela; se um terceiro ocupou uma, escolhe outra. Nunca se mata processo de terceiro. Alternativa descartada: faixa fixa por cópia, que colide com qualquer coisa que já escute lá.
- **Postgres por cópia.** Cada cópia sobe o seu contêiner num projeto Compose próprio, com volume próprio. É mais memória do que um Postgres compartilhado, mas a derrubada é simples e não afeta a outra cópia.
- **Anexos com caminho absoluto.** A pasta de anexos fica dentro de `.balcao/`, com caminho absoluto resolvido pelo script. O `/tmp/...` do legado não é absoluto no Windows, o que fazia o download de anexo responder 500 e reprovava dois testes caixa-preta.
- **Seed idempotente.** Contas por `upsert` de e-mail e chamados de exemplo só se ainda não existirem; a seed antiga falhava com violação de unicidade na segunda subida.
- **Nada de endereço fixo.** A porta da API, o CORS (aceita `localhost` e `127.0.0.1` na porta do front da cópia), a URL da API no front (um único ponto, `web/src/config/env.ts`), a porta do Vite, a `DATABASE_URL`, o segredo do JWT e a pasta de anexos vêm da configuração da cópia. O worker é um processo separado, com o banco da cópia, e é derrubado junto.
- **Scripts em Node.** Sem `bash` obrigatório, iguais no Windows, Linux e macOS. Um supervisor por cópia mantém API, worker e front sob um só controle autenticado, usado pela derrubada.

### Como as violações que já existiam foram corrigidas

Nenhuma foi escondida: não há comentário de supressão nem arquivo excluído de verificação.

- **G1:** já estava limpa; os `tsconfig` cobrem `src`, `prisma` e `test`.
- **G2:** 33 `any` viraram tipos reais (tipos gerados do Prisma, `unknown` com `instanceof`) e as 3 variáveis sem uso saíram.
- **G4:** as rotas pararam de falar com o banco; passam por `api/src/services/dependencies.ts`, que monta os serviços e concentra as consultas de estatística e de saúde.
- **G5:** a leitura de ambiente foi para `api/src/config/runtime.ts`; no front, as três cópias da URL da API viraram uma.
- **G6:** `HttpError` saiu de `api/src/http/` para `api/src/domain/http-error.ts` (mesma classe, mesmo corpo, status e código de erro) e o serviço de anexos recebe usuário e arquivo simples em vez da `Request` do Express.
- **G7:** a rota de sugestão de resposta deixou de instanciar `openai` e chama `api/src/integrations/ai-client.ts`, preservando o prompt e o retorno do modo OpenAI.
- **G8:** os tipos compartilhados são cópia local em `web/src/domain/`.
- **G9:** `formatTicketRef` foi para `api/src/domain/ticket-ref.ts`, o que desfez o ciclo entre `ticket-service` e `notification-service`.
- **G10:** saiu o arquivo `legacy-sla` (utilitário sem uso), saíram as dependências `lodash` e `axios`, e exports e tipos mortos; `classifyFake` e `suggestReplyFake` deixaram de ser exports usados só por teste, e o teste passou a exercitar a API pública do módulo.
- **R1 e R2:** logger dedicado e `Request` tipada, com os usos antigos migrados.

O comportamento da API (rotas, corpos, status e códigos de erro) e as contas da seed não mudaram; o contrato é a suíte de `blackbox/`.

### O que mudou na documentação para agentes e por quê

O `CLAUDE.md` antigo mentia: mandava rodar um script `migrate` que não existe, citava pastas inexistentes (`controllers`, `middlewares`, `tests`, `store`), proibia teste dentro de `src` (o padrão exigido é `api/src/**/*.test.ts`), mandava usar `axios` e `any` e travava as portas 4000, 5173 e 5432, o que impede duas cópias. Agora `AGENTS.md` é um índice curto (no máximo 60 linhas) com os comandos reais e as regras de camada, e o `CLAUDE.md` só aponta para ele, sem regra própria que possa divergir. `npm run docs:check` falha se um comando ou caminho citado deixar de existir. Uma sessão de agente já aberta continua com as instruções antigas: depois de trocar esse arquivo, abra uma sessão nova.

## Registro de incidentes

Os erros reais cometidos durante este trabalho, a mudança de harness que impede cada repetição e o commit dela estão em [docs/incidentes.md](docs/incidentes.md).
