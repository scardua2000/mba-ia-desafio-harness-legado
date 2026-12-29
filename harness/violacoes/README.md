# Regras próprias do Balcão

Os exemplos ficam aqui, fora de `api/src` e `web/src`, com extensão `.modelo` para que nenhuma ferramenta os analise até serem aplicados.

## R1: nenhum `console.log` direto em `api/src/` fora do logger

**Motivação.** O código legado espalhava `console.log` em rota, serviço e worker (`errors.ts`, `health.ts`, `triage-worker.ts`, `notification-service.ts`, `main.ts`), e o CLAUDE.md antigo mandava depurar assim. Log solto vaza dados, não tem formato único e some em produção. Toda saída passa por `api/src/logger/index.ts`, o único ponto que pode trocar de formato ou destino.

**Aplicar o exemplo:**

```bash
cp harness/violacoes/R1.ts.modelo api/src/services/exemplo-r1.ts
npm run gates        # lista: R1 api/src/services/exemplo-r1.ts (e G10, porque o arquivo copiado não é usado)
rm api/src/services/exemplo-r1.ts
```

## R2: proibido `(req as any).user` e formas equivalentes

**Motivação.** O usuário autenticado era pendurado na Request por cast para `any` em `auth.ts` e `attachment-service.ts`, o que desliga o compilador justo na fronteira de segurança: um `req.usr` passaria. A Request é tipada em `api/src/http/request.d.ts` e o usuário tem tipo próprio (`CurrentUser`).

**Aplicar o exemplo:**

```bash
cp harness/violacoes/R2.ts.modelo api/src/services/exemplo-r2.ts
npm run gates        # lista: R2 api/src/services/exemplo-r2.ts (e G2, por causa do any, e G10)
rm api/src/services/exemplo-r2.ts
```
