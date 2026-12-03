# Validação — Frente 7.4: correção da fronteira no leitor Pearson Beta (escopo aprovado pelo auditor)

Implementação da correção **7.4 autorizada** pelo auditor após o diagnóstico da falha do intervalo 1–5 (`docs/VALIDACAO_FRENTE7_BETA_INTERVALO.md`). Escopo autorizado: **(A)** reabrir o sumário (`#summary-btn`) antes do clique de fronteira; **(B)** verificar o RETORNO do clique — se `false`, reabrir e reclique **uma** vez; se persistir, parada honesta; a página corrente stale **nunca** vira `endPage`; **(C)** confirmação da navegação por **polling** (input e URL `/pdf/N`), não por espera fixa; **(D)** `evaluatePageSequence` **intocado**. E exigência de **mocks que reproduzam o comportamento real**.

## O que foi implementado (exatamente)

`src/extract/books.js` (único arquivo de produção alterado; +54/−11):

1. **Sinal novo no driver** (`readPagePath`): página corrente lida da URL `/pdf/N` do documento do leitor — evidência de navegação independente do input programático. É **opcional no contrato**: driver sem o método devolve `null` (compatibilidade com drivers/fakes existentes; confirmado pela suíte de produção).
2. **Bloco de fronteira Beta reescrito** (`extractPearsonRange`, ramo `beta`):
   - Antes do 1º clique: **reabre o sumário** via `readToc(true)` (mesmo padrão de `readPearsonTocFromPage`).
   - `navFronteira()`: clica a entrada de fronteira e **poll** (500 ms, prazo `max(pageWaitMs, 2000)` ms) por mudança **observável** de `input` ou da URL `/pdf/N` em relação ao estado-base capturado antes do clique.
   - Falha → registra `fronteira-1a-tentativa-falhou motivo=<clique-falhou|timeout-sem-mudanca>` → **reabre o sumário e tenta uma única vez** (recuperação única).
   - Confirmada → `endPage` = página navegada (`fronteira=<N> navegacao-confirmada`).
   - Não confirmada após a recuperação → `endPage = null` + `fronteira-nao-navegavel motivo=<...>` — **fail-closed**: sem pageRange do AVA → parada `sem-fronteira` (nunca integral); com pageRange → a janela vem do AVA (§2), nunca da página stale.
3. `evaluatePageSequence`, classificação de cobertura e as regras §2/§5/§6: **intocados**.

## Mocks que reproduzem o comportamento real (exigência do auditor)

**Nova suíte** `poc/test-frente7-fronteira-m3.js` — DOM simulado **stateful** reproduzindo o comportamento REAL observado na validação autenticada: overlay do sumário **fecha após a 1ª navegação por sumário**; ausência de `#ExibicaoAtual` (confirmação por input + assinatura do `alt`); clique sem efeito não muda estado. 9 casos:

| Caso | Cenário | Resultado |
|---|---|---|
| F1 | Overlay fecha após 1ª navegação → adaptador **reabre** e confirma fronteira | PASS |
| F2 | 1º acesso da fronteira falha → recuperação **única** reabre e confirma (2 cliques no opener, 1 clique de fronteira) | PASS |
| F3 | 2º clique funciona → navegação **confirmada** (input/URL), não presumida | PASS |
| F4 | 2º acesso também falha → `fronteira-nao-navegavel`; com pageRange do AVA a janela vem dele (nunca stale) | PASS |
| F4b | Sem pageRange + sem fronteira → parada `sem-fronteira`, **nunca integral** | PASS |
| F5 | Clique "ok" mas input/URL imutáveis → timeout → `fronteira-nao-navegavel motivo=timeout-sem-mudanca` | PASS |
| F6 | Bug original reproduzido (reabertura impossível) → página stale (1) **nunca** vira `endPage` | PASS |
| F6b | Bug original sem pageRange → `endPage` nulo, fail-closed | PASS |
| F7 | Fronteira confirmada → janela `[1,6)` derivada do AVA preservada; walk fail-closed | PASS |

**Suíte de produção atualizada** `poc/test-pearson-production-m3.js` — o driver falso do Beta agora modela o contrato REAL: clique no sumário **navega e o leitor atualiza o input** (observável via `readNavState`); `readPagePath` permanece ausente, provando o contrato opcional. Os 26 casos existentes (fronteira alcançada, limites→partial, §5 confirmação, §3 fallback, §6 ambiguidade, §2 pageRange) seguem **26/26 PASS** com o mesmo enunciado — nenhum enunciado de caso foi relaxado.

**Nota de limitação (declarada, não mascarada)**: no DOM simulado o leitor já exibe a página-alvo antes do walk, então a regra §5 do walk (1ª página exige mudança real de assinatura vs. referência capturada ANTES da navegação) não confirma a 1ª página — nos mocks o walk para honesto com 0 páginas. Na vida real a 7.3 provou que a página 1 é confirmada (referência capturada em estado anterior do leitor). O walk é código **intocado** nesta etapa; a prova definitiva segue sendo o re-teste real.

## Verificação completa

| Verificação | Resultado |
|---|---|
| Suíte nova de fronteira | 9/9 PASS |
| Suíte de produção (adaptador real + drivers falsos) | 26/26 PASS |
| `npm test` completo | **41 suítes / 590 casos / 0 falhas** |
| `evaluatePageSequence` | intocado (0 diff) |
| Classificação/cobertura | inalteradas |
| OCR/dependências | nada instalado |
| Commit/push | **nenhum** (aguarda decisão do auditor) |

## Estado do repositório

- HEAD: `d037592` — **nenhum commit** da Frente 7.
- `git status`: produção alterada **somente** `src/extract/books.js`; testes: `poc/test-pearson-production-m3.js` (fake alinhado ao contrato real), `scripts/test-all.js` (+1 linha: registro da suíte nova); novos: `poc/test-frente7-fronteira-m3.js`, `docs/Frente 7/*`, sondas `poc/frente7-*.js`; `audit-temp/` regenerado.
- Diff de produção: `src/extract/books.js` +54/−11 (sinal `readPagePath` + bloco de fronteira 7.4).

## Pendente para o auditor decidir

1. **Re-teste real do intervalo 1–5** com o adaptador corrigido — requer login **manual** no AVA (diretiva do auditor; não repetirei login automatizado). Se aprovado, preciso que o responsável digite as credenciais quando a janela pedir.
2. Destino das sondas `poc/frente7-*.js` (manter como evidência / converter em teste / apagar).
