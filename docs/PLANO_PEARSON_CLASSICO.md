# Frente 7 — Pearson Clássico: plano de validação de `fetchPaginationPage` (para aprovação do auditor)

Data: 2026-12-02 · Prioridade 1 definida pelo auditor · **Nada executado antes da aprovação deste plano.**

## Registro dos commits autorizados (executados nesta data)

Auditoria continuada em novo chat (o anterior travou com contexto cheio): `chatgpt.com/c/6b104a53-b660-83e9-b7b2-e2cf976f3f07`. O novo auditor confirmou o estado consolidado da Frente 7.4 e autorizou commits com escopo restrito (sem push/PR/merge/alteração de master/histórico).

| Commit | Conteúdo | Diff |
|---|---|---|
| `050b242` | Implementação 7.4: `src/extract/books.js`, `poc/test-frente7-fronteira-m3.js` (novo), `poc/test-pearson-production-m3.js`, `scripts/test-all.js` | 4 arquivos, +409/−11 |
| `8aceb08` | Documentação: `docs/VALIDACAO_FRENTE7_BETA_RETESTE_1_5.md`, `docs/INVENTARIO_ARQUIVOS_FRENTE7.md` | 2 arquivos, +148 |

- Condição do auditor cumprida antes do commit: verificado que os 4 arquivos de implementação não contêm credenciais, dados sensíveis ou conteúdo integral de livros (testes com conteúdo **sintético**; em `books.js`, apenas o regex sanitizador `SENSITIVE_REPORT_RE` e a chamada `/Leitor/pagination` com `encodeURIComponent`).
- Fora dos commits, conforme decisão: sondas `poc/frente7-*.js` (não rastreadas; commit próprio avaliado individualmente depois), demais docs não rastreados, `audit-temp/` (31 regenerados).
- `npm test` após os commits: **41 suítes / 590 casos / 0 falhas**. HEAD: `8aceb08` (branch `integration/pearson-ocr-master`).

## O mecanismo a validar

`fetchPaginationPage(p)` (`src/extract/books.js`, ~L2502): XHR `GET /Leitor/pagination?code=<encodeURIComponent>&page=N&paginaAnteriorId=0` com `withCredentials`, no contexto da página do leitor Clássico; texto = `aria-label` de `#divBookMark`; `hasImageUrl` de `#page-canvas[data-src]`. Proteções já implementadas (auditoria §4): timeout 15 s + fallback 30 s (nunca pendente), HTTP ≠ 200, redirecionamento para login, sessão expirada, resposta sem `#divBookMark`, texto vazio — falhas **por página** com razões sanitizadas.

No walk do Clássico (~L2200), cada página do intervalo vem **exclusivamente** do XHR (o leitor não é navegado); falha → `falha-de-paginacao` + parada; resultado passa por `evaluatePageSequence` (intocado).

**Ponto cego declarado (objeto desta validação):** a correspondência "texto recebido ↔ página N" é presumida da API. Ninguém provou ainda que o XHR devolve o CONTEÚDO da página N — e não metadados, resíduo de outra página ou conteúdo residual.

## Plano de execução proposto

1. **Sonda autenticada com LOGIN MANUAL** (`poc/frente7-classico-pagination.js`, a criar): adapta o padrão de `poc/frente7-reteste-manual.js` — **não lê nem preenche credenciais**; abre `ava.univesp.br/login` e aguarda o responsável autenticar na janela do Electron (polling de URL/form, tolerância 10 min).
2. **Escopo proposto**: mesmo recurso ADM270 (`mod/lti/launch.php?id=263475`; host+path+id apenas), leitor **Clássico preferido explicitamente** (`preferred: 'classic'`); **páginas 1–5 do leitor** (inclusivas), `maxPages: 5`; sem livro inteiro, sem outros recursos, sem outros leitores. Se o resultado interno envolver Beta, é descartado e registrado.
3. **Prova de correspondência (núcleo da validação)** — para cada página N do intervalo:
   - (a) `fetchPaginationPage(N)` → texto XHR;
   - (b) navegar o leitor Clássico até N (`navigateToPage`) e capturar o conteúdo visível (imagens/alts do Clássico);
   - (c) **comparar**: correspondência por trechos sanitizados (≤120 chars) + assinatura normalizada (texto sem espaço/maiúsculas); divergência é **achado**, não máscara.
4. **Determinismo**: re-fetch de N depois de buscar N+1 deve devolver o mesmo texto (sem dependência do estado de navegação do leitor).
5. **Sem metadados/resíduo**: textos de páginas consecutivas devem diferir; heurística `noNonsense` existente aplicada; se o texto contiver título/autor/índice em vez de conteúdo → registrado como falha honesta.
6. **Sanitização**: evidências ≤120 chars/página; nenhum texto integral gravado em arquivo; nenhuma credencial/code/URL assinada em logs.
7. **Critérios de sucesso**: 5/5 fetch ok; correspondência XHR↔visível confirmada por página; determinismo ok; sequência ok (`evaluatePageSequence` intocado); `npm test` verde; nenhuma alteração de produção (qualquer correção decorrente de achado só após autorização do auditor).
8. **Relatório**: `docs/VALIDACAO_FRENTE7_CLASSICO_PAGINACAO.md` (novo; não commitado sem autorização).

## Perguntas ao auditor (antes de executar)

1. O plano e o escopo (mesmo recurso ADM270 forçando Clássico, páginas 1–5, `maxPages: 5`) estão aprovados?
2. A comparação XHR↔página visível deve cobrir **todas** as páginas do intervalo ou uma amostra?
3. Autoriza a criação da sonda de execução autenticada (login manual) desta frente?
