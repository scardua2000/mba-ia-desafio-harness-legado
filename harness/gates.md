# Gates do Balcão

`npm run gates` (ou `node scripts/gates.mjs [REGRA...]`) roda tudo, sem parar na primeira falha, e imprime uma linha por violação (`G4 api/src/http/routes/stats.ts`, `G10 api/package.json lodash`), ordenada e com barras normais. Sai com código diferente de zero se houver qualquer linha. Sem dependências instaladas, o próprio comando faz `npm ci` e `prisma generate`.

| Regra | Ferramenta | Escopo (nenhum arquivo de `api/src` ou `web/src` fica de fora) |
|---|---|---|
| G1 | `tsc --noEmit` | `api/tsconfig.json` inclui `src`, `prisma`, `test`; `web/tsconfig.json` inclui `src` |
| G2 | ESLint 9 + typescript-eslint (versões fixas), `--max-warnings 0`; varredura de `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` | `api/src`, `api/prisma`, `api/test`, configs do Vitest, `web/src`, `web/vite.config.ts` |
| G3 | Vitest, relatório JSON por arquivo | `api/src/**/*.test.ts` |
| G4 a G8 | AST do compilador TypeScript (`import`, `import type`, `import { type X }`, `export ... from`, `export type ... from`, `import()`, `import x = require()`, `require()`, tipos `import('x')`) | todo `.ts/.tsx/.mts/.cts` de `api/src` e de `web/` |
| G5 | idem, mais `process['env']`, desestruturação e alias de `process`, `globalThis.process`, `import.meta.env` | exceção que define a regra: `api/src/config/` e `web/src/config/` |
| G9 | AST + componentes fortemente conexos (Tarjan), incluindo imports só de tipo e auto-import | `api/src` e `web/` |
| G10 | Knip em duas passadas | ver abaixo |
| R1 | AST: `console.log`, `console['log']`, desestruturação e alias de `console` | `api/src`; exceção que define a regra: `api/src/logger/` |
| R2 | AST: acesso a `.user` sobre cast (`as any`, `<any>`, `as unknown as`) | `api/src` |

## G10 em duas passadas

1. **Completa** (`knip.<parte>.json`): entradas de produção mais os testes (`*.test.ts`). Acusa arquivo sem uso, dependência e devDependência declaradas sem uso, export e tipo sem uso em qualquer lugar.
2. **Produção** (`--production`): só as entradas marcadas com `!` (`main.ts`, `triage-worker.ts`, `seed.ts`, `main.tsx`, `vite.config.ts`); os arquivos `*.test.ts` não contam como uso. Acusa o export, inclusive de tipo, que só um teste importa, e o arquivo que só um teste importa (neste caso a linha também lista cada export do arquivo).

Os testes não são excluídos da verificação: eles entram como entradas na passada completa. Só deixam de valer como prova de uso na passada de produção, que é a definição da regra.

## Provas

`node scripts/provar-gates.mjs` planta cada forma de violação (inclusive as de G10: export só de teste, export de produção que não pode ser acusado e dependência sem uso), uma por vez, confere a linha esperada, desfaz, confere o bit executável do hook no índice e roda uma rodada com todas as regras juntas.
