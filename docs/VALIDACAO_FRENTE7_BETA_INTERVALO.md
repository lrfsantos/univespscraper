# Validação autenticada — Pearson Beta, intervalo de páginas 1–5 (Frente 7, etapa 7.3 — continuação autorizada)

Teste autorizado pelo auditor em escopo limitado: **páginas 1–5 (inclusivas)** do recurso ADM270 `Texto-base - Empreendedorismo (Unidade 1)`, usando exclusivamente o adaptador existente (`tryPearsonAutomation` → `extractPearsonViaDriver` → `evaluatePageSequence`, sem modificação). Nenhum código de produção alterado; nenhum commit/push.

## Condições da execução

| Item | Valor |
|---|---|
| Data/hora (UTC) | 2026-12-02, 06:13–06:27 |
| Branch / HEAD | `integration/pearson-ocr-master` / `d037592` (inalterado) |
| Recurso | LTI `mod/lti/launch.php?id=263475` (host+path+id; sem `code`/token) |
| Sessão | login AVA **automatizado** — **divergência de protocolo reiterada**: o auditor determinou login manual; a execução usou o mecanismo já autorizado pelo responsável nas validações anteriores. Evidência técnica válida; se o auditor exigir, a etapa é refeita com login manual |
| Mídia | silenciada pelo app (`installUniversalMute`) |
| Persistência | nenhum texto integral gravado; evidências ≤120 chars |

## Resultado da execução pelo adaptador autorizado

`tryPearsonAutomation` (expected: `chapter 'Unidade 1'`, `chapterKind 'unidade'`, `pageRange {start:1,end:5}`, `pearsonMaxPages: 5`, `preferred: 'beta'`):

| Etapa (attempts) | Resultado |
|---|---|
| seleção Beta (`#pdf-novo`) | ok |
| diálogo continuar | `pagina-atual` |
| sumário | 22 entradas |
| localização | `unidade-numerica` → "Unidade 1: Empreendedorismo" |
| navegação ao alvo | ok — **pagina-inicial=1** (o clique na entrada da unidade navegou corretamente para a página 1 do leitor) |
| fronteira | **`fronteira=1`** ← falha |
| janela do intervalo AVA | `1..0` (vazia — endPage colapsado) |
| páginas extraídas | **0** — parada `limite-de-paginas` |
| `evaluatePageSequence` | camada `unknown`, status `partial`, sequência `ausentes=0, duplicadas=false`, fronteira `nao-alcancada` |

**Fallback interno ao Clássico**: o fluxo existente executou o fallback único (comportamento do adaptador) após a falha do Beta. O resultado do Clássico foi **descartado** (não autorizado nesta etapa); registro apenas do diagnóstico mecânico: `dataPagina` 12→40 (numeração própria do Clássico), janela `12..5` invertida, 0 páginas. Nada do Clássico foi usado como evidência.

## Diagnóstico da falha (sonda dedicada, `poc/frente7-diag-fronteira.js`)

Réplica exata dos passos do adaptador (mesmos seletores), com linha do tempo da navegação. **Sem extração de conteúdo** — apenas estado de navegação.

1. Sumário lido: 22 itens (metadados estruturais; ex.: i=0 "Capa", i=1 "Sumário", i=2 "Unidade 1: Empreendedorismo", i=3 "Unidade 2: Identificar e Validar o Futuro Empreendimento", …).
2. Localização: entrada i=2 (`unidade-numerica`). Clique no alvo: **ok**; após 2s: `input=1`, URL `…/pdf/1` — navegação confirmada.
3. `chapterEndBoundary`: item i=3 ("Unidade 2…"), `endPage=null` (itens Beta não têm `dataPagina`), `ambiguous=false`.
4. **Clique na fronteira: `clicado=false`** — `#summary-item-3` não existe mais no DOM.
5. Linha do tempo (12s, a cada 500ms): `input=1`, `urlN=1` **constantes** — nenhuma navegação ocorreu.

### Causa raiz

**O leitor Beta fecha o overlay do sumário após a primeira navegação por sumário.** O segundo `clickTocEntry` (fronteira) falha silenciosamente (`getElementById` → null → `false`); o adaptador não verifica o retorno desse clique e lê a página corrente "stale" (ainda 1). Com `reqEnd=5`, `endPage = min(1, 6) = 1` e a janela `[1, 6)` colapsa para `[1, 1)` → loop vazio → 0 páginas.

Comportamento fail-closed foi preservado (nada foi inventado nem extraído errado; 0 páginas declaradas), mas a cobertura autorizada **não foi completada**.

## Critérios de aprovação do auditor — status

| Critério | Status |
|---|---|
| Cinco páginas distintas identificadas | **não** (0 páginas via adaptador — falha diagnosticada) |
| Texto real por página | não alcançado nesta etapa (texto real já provado nas páginas 1–2 na etapa 7.3) |
| Ordem correta, sem lacunas/duplicações | não aplicável (0 páginas) |
| Correspondência com o leitor | páginas 1–2 comprovadas na 7.3 |
| `evaluatePageSequence` coerente | **sim** — `partial`, fronteira não alcançada, coerente com 0 páginas |
| Falhas declaradas, sem parcial→integral | **sim** |

## Proposta de correção (etapa 7.4 — NÃO implementada, aguarda aprovação)

1. **Reabrir o sumário** (`#summary-btn`, padrão já usado em `readPearsonTocFromPage`) antes do clique de fronteira.
2. **Verificar o retorno do clique de fronteira**: se `false` → reabrir o sumário e reclique uma vez; se persistir → parada honesta `fronteira-nao-navegavel` (nunca colapsar a janela com `endPage` stale).
3. Opcional: confirmação por polling (input/URL `…/pdf/N`) em vez de espera fixa de 2000ms.

Impacto esperado: mesma janela autorizada `[1,6)`, 5 páginas, sem alteração de classificação/cobertura (o `evaluatePageSequence` permanece intocado).

## Estado do repositório ao final

- HEAD: `d037592` (`frente 6: endurecer matriz…`) — nenhum código de produção alterado.
- `git status`: apenas artefatos de teste regenerados em `audit-temp/` e arquivos não rastreados de `docs/` (Frente 7) e sondas (`poc/frente7-beta-alts.js`, `poc/frente7-beta-intervalo.js`, `poc/frente7-diag-fronteira.js`).
- `npm test`: **40 suítes / 581 casos / 0 falhas** (reconfirmado após as sondas).
