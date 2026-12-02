# Inventário de arquivos não rastreados e modificados — Frente 7 (solicitado pelo auditor)

Data: 2026-12-02 · HEAD: `d037592` (nenhum commit da Frente 7) · branches: `integration/pearson-ocr-master` (worktree `univespscraper-pearson-ocr`)

Diferenciação solicitada pelo auditor antes de qualquer decisão de commit/limpeza: **(1) testes automatizados permanentes; (2) sondas de diagnóstico; (3) sondas de execução autenticada; (4) arquivos temporários e artefatos gerados.** Nenhuma limpeza ou exclusão autorizada — este inventário apenas classifica.

## 1) Testes automatizados permanentes (partem do `npm test`)

| Arquivo | Estado | Papel |
|---|---|---|
| `src/extract/books.js` | **modificado** (+54/−11) | Único arquivo de PRODUÇÃO alterado: sinal opcional `readPagePath` + bloco de fronteira Beta 7.4 (reabrir sumário → clique → polling input/URL; recuperação única; fail-closed `fronteira-nao-navegavel`). Aprovado pelo auditor. |
| `poc/test-frente7-fronteira-m3.js` | **novo** | Suíte permanente da correção 7.4: DOM stateful (overlay fecha após 1ª navegação, sem `#ExibicaoAtual`), 9 casos F1–F7/F4b/F6b, 9/9 PASS. Registrada em `scripts/test-all.js` (`FRENTE7_FRONTEIRA_RESULTS.json`). |
| `poc/test-pearson-production-m3.js` | **modificado** (+20/−?) | Fake do driver Beta realinhado ao contrato REAL (clique no sumário navega e atualiza o input; `readPagePath` ausente prova o contrato opcional). 26 casos com os mesmos enunciados, 26/26 PASS. |
| `scripts/test-all.js` | **modificado** (+1) | Registro da suíte nova no agregador `npm test` (41 suítes / 590 casos / 0 falhas). |

## 2) Sondas de diagnóstico (execução pontual, sem AVA autenticado ou com mocks; manter como evidência)

| Arquivo | Estado | Papel |
|---|---|---|
| `poc/frente7-beta-alts.js` | novo | Sonda de diagnóstico do canal de texto do leitor Beta (alts do vendor-OCR). |
| `poc/frente7-diag-fronteira.js` | novo | Sonda do mecanismo de fronteira (reabertura do sumário, retorno do clique, estados observáveis). Reutilizável para futura validação real. |
| `docs/INVESTIGACAO_LOCAL_FRENTE_7.md` | novo | Registro da investigação local (ambiente, leitores, caminhos técnicos). |
| `docs/PLANO_FRENTE_7.md` | novo | Plano original da Frente 7 (documento vivo de planejamento). |
| `docs/RELATORIO_RECONHECIMENTO_FRENTE7.md` | novo | Relatório de reconhecimento inicial (etapa pré-7.1). |
| `docs/VIABILIDADE_PEARSON_BETA.md` | novo | Estudo de viabilidade do leitor Beta. |
| `docs/VIABILIDADE_PEARSON_CLASSICO.md` | novo | Estudo de viabilidade do leitor Clássico (pendente de validação autenticada — `fetchPaginationPage`). |
| `docs/VIABILIDADE_MINHA_BIBLIOTECA.md` | novo | Estudo de viabilidade de Minha Biblioteca (pendente — `readEpubActiveDocument`). |

## 3) Sondas de execução autenticada (exigem sessão real no AVA; usar somente com autorização do auditor)

| Arquivo | Estado | Papel |
|---|---|---|
| `poc/frente7-beta-intervalo.js` | novo | Sonda do intervalo de páginas 1–5 via `tryPearsonAutomation` (usada no re-teste autorizado; login automatizado por instrução expressa do responsável — divergência registrada). Credenciais vindas de `login.env`, nunca no código. |
| `poc/frente7-reteste-manual.js` | novo | Sonda de re-teste com **login manual** (não lê credenciais; aguarda o responsável autenticar na janela do Electron). Pronta mas não usada após a troca de protocolo decidida pelo responsável. Auditor mandou manter temporariamente. |

## 4) Arquivos temporários e artefatos gerados (regeneráveis; candidatos naturais à limpeza futura)

| Caminho | Estado | Papel |
|---|---|---|
| `audit-temp/*.json` (35 modificados, 8 novos, 1 excluído) | gerado a cada `npm test` | Resumos por suíte do agregador (`scripts/test-all.js` + `scripts/test-summary.js`). Exclusão de `BVIRTUAL_RESULTS.json` decorre da reorganização de suítes. |
| `audit-temp/F7_RETESTE_LOG.txt` | novo | Log do re-teste real 1–5 (evidência autenticada; sanitizado — trechos ≤120 chars, sem credenciais/URL assinada). **Evidência — não tratar como descartável antes do fim da frente.** |
| `audit-temp/F7_RETESTE_MANUAL_LOG.txt` | novo | Log da tentativa com sonda manual (encerrada por `login-manual-nao-concluido` antes da troca de protocolo). |
| `docs/VALIDACAO_FRENTE7_BETA_ETAPA73.md` | novo | Relatório 7.3 (validação real 2 páginas + intervalo falho) — **evidência formal**, não temporário: sugerir promover a permanente. |
| `docs/VALIDACAO_FRENTE7_BETA_INTERVALO.md` | novo | Relatório do diagnóstico da falha do intervalo 1–5 (causa raiz aprovada pelo auditor) — evidência formal. |
| `docs/VALIDACAO_FRENTE7_BETA_CORRECAO74.md` | novo | Relatório da correção 7.4 (escopo A–D, mocks, verificação completa) — evidência formal. |
| `docs/VALIDACAO_FRENTE7_BETA_RETESTE_1_5.md` | novo | Relatório do re-teste real 1–5 (5/5 páginas, fronteira=29 confirmada, `evaluatePageSequence` integral; decisão do auditor registrada) — evidência formal. |

## Resumo para decisão

- **Proposta natural de commit (quando autorizado), separada conforme sugerido pelo auditor:**
  1. *Implementação*: `src/extract/books.js` + `poc/test-frente7-fronteira-m3.js` + `poc/test-pearson-production-m3.js` + `scripts/test-all.js`.
  2. *Documental*: `docs/*.md` (planejamento, viabilidades, validações — evidência da frente).
  3. Sondas `poc/frente7-*.js`: manter (decisão atual do auditor) — commits separados ou não-rastreados, a decidir.
- `audit-temp/` (incl. logs F7): fora do commit de implementação; os logs de evidência F7 podem migrar para `docs/` se o auditor preferir preservá-los versionados.
- Nenhum arquivo contém credenciais, token, URL assinada ou texto integral de livro (verificado antes deste relatório).
