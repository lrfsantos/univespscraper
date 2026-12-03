# Inventário completo das sondas e arquivos da Frente 7 — recomendação por arquivo (Frente 7.5, entregável 1)

Data: 2026-12-03 · HEAD: `8aceb08` · branch `integration/pearson-ocr-master`
Supersede: `docs/INVENTARIO_ARQUIVOS_FRENTE7.md` (7.4, rastreado) e `docs/AVALIACAO_SONDAS_FRENTE7.md` (pré-triagem) — este inventário cobre a frente INTEIRA (7.1–7.5) com recomendação explícita por arquivo. **Nada foi excluído nem commitado** — apenas classificação.

Categorias do auditor: **(P)** testes permanentes candidatos a manutenção · **(D)** sondas diagnósticas reutilizáveis · **(A)** sondas autenticadas · **(T)** temporários e artefatos regeneráveis.
Recomendações: **manter** (commit quando autorizado) · **arquivar** (não rastreado permanente ou migrar para docs) · **propor exclusão** (**somente recomendação — não autoriza apagar arquivos, nem os regeneráveis; a decisão de exclusão será individual e posterior**, auditor 2026-12-03).

Diferenciação exigida pelo auditor (2026-12-03), aplicada por arquivo na coluna **Git** e resumida no fim: (i) arquivos já rastreados no Git; (ii) não rastreados que se recomenda manter; (iii) não rastreados que se recomenda arquivar; (iv) arquivos cuja exclusão está sendo proposta.

## 1) Sondas `poc/frente7-*.js`

| Arquivo | Git | Cat. | Sanitização | Recomendação | Justificativa |
|---|---|---|---|---|---|
| `poc/frente7-beta-alts.js` | não rastreado | D | env-only; slices ≤120 | **manter** | Prova do canal de texto do Beta (alts). Evidência das etapas 7.1–7.3; reutilizável para diagnóstico futuro do canal alt. |
| `poc/frente7-diag-fronteira.js` | não rastreado | D | sem extração de conteúdo | **manter** | Mecanismo de fronteira (reabertura do sumário, retorno do clique). Base dos mocks da 7.4; reutilizável. |
| `poc/frente7-classico-recon.js` | não rastreado | D | host+path, ids; sem conteúdo | **manter** | Recon do leitor Clássico (ids `InitialPage`/`FinalPage`/`ExibicaoAtual`). Referência estrutural; reutilizável. |
| `poc/frente7-beta-reader-recon.js` | não rastreado | D | host+path, ids, contagens; sem conteúdo | **manter** | Recon do leitor Beta NOVO (`leitor.bvirtual.com.br/reader/…`, diálogo "última leitura", N via aria). Estrutura real em que a expansão rodou; reutilizável. |
| `poc/frente7-mb-diag.js` | não rastreado | D | sem conteúdo; urls sanitizadas | **manter** | Diagnóstico inicial de Minha Biblioteca (módulos/canais). |
| `poc/frente7-mb-nav-diag.js` | não rastreado | D | sem conteúdo | **manter** | Diagnóstico de navegação/epubcfi de Minha Biblioteca. |
| `poc/frente7-mb-content-diag.js` | não rastreado | D | sem conteúdo integral | **manter** | Diagnóstico do corpo textual de Minha Biblioteca (base do achado "não extraível"). |
| `poc/frente7-beta-intervalo.js` | não rastreado | A | env-only; login AUTOMATIZADO (divergência registrada) | **arquivar** (não rastreado permanente) | Usada no re-teste 1–5 (aceite técnico). Sessão real; precedente de login automatizado vedado pelo auditor — não reexecutar sem nova autorização. |
| `poc/frente7-reteste-manual.js` | não rastreado | A | não lê credenciais (login manual) | **arquivar** (não rastreado permanente) | Pronta mas não usada (protocolo trocado). Template de login manual — referência para futuras validações autenticadas. |
| `poc/frente7-classico-pagination.js` | não rastreado | A | login manual; hashes + slices ≤120 | **arquivar** (não rastreado permanente) | Validação da paginação do Clássico (ACEITA). Sessão real; preservar como evidência do protocolo aprovado. |
| `poc/frente7-minha-biblioteca.js` | não rastreado | A | login automatizado (divergência registrada) | **arquivar** (não rastreado permanente) | Validação estrutural de Minha Biblioteca (ACEITA COM RESSALVA). Sessão real; não reexecutar sem autorização. |
| `poc/frente7-beta-expansao.js` | não rastreado | A | login automatizado (divergência registrada); hashes + slices ≤120 + basename | **arquivar** (não rastreado permanente) — **preservar como evidência de diagnóstico** | Evidência primária da expansão Beta (ACEITA com ressalvas). **Contém o assentamento que resolveu a corrida na própria sonda** — não copiar automaticamente para produção nem descartar como teste descartável (auditor). Executa em sessão real. |
| `poc/test-frente7-fronteira-m3.js` | **rastreado** (commit 7.4) | **P** | mocks; sem credenciais | **manter** — já rastreada | Suíte permanente da correção 7.4 (9/9 PASS); registrada no `npm test`. |

## 2) Documentos `docs/*.md`

| Arquivo | Git | Recomendação | Justificativa |
|---|---|---|---|
| `docs/PLANO_FRENTE_7.md` | não rastreado | **manter** | Plano original da frente (documento vivo). |
| `docs/RELATORIO_RECONHECIMENTO_FRENTE7.md` | não rastreado | **manter** | Reconhecimento inicial (evidência pré-7.1). |
| `docs/INVESTIGACAO_LOCAL_FRENTE_7.md` | não rastreado | **manter** | Registro da investigação local. |
| `docs/VIABILIDADE_PEARSON_BETA.md` | não rastreado | **manter** | Estudo de viabilidade do Beta. |
| `docs/VIABILIDADE_PEARSON_CLASSICO.md` | não rastreado | **manter** | Estudo de viabilidade do Clássico. |
| `docs/VIABILIDADE_MINHA_BIBLIOTECA.md` | não rastreado | **manter** | Estudo de viabilidade de Minha Biblioteca. |
| `docs/PLANO_PEARSON_CLASSICO.md` | não rastreado | **manter** | Plano aprovado e executado (Prioridade 1). |
| `docs/PLANO_MINHA_BIBLIOTECA.md` | não rastreado | **manter** | Plano aprovado e executado (Prioridade 2). |
| `docs/PLANO_EXPANSAO_BETA.md` | não rastreado | **manter** | Plano CONFIRMADO pelo auditor (§5a registradas). |
| `docs/VALIDACAO_FRENTE7_BETA_ETAPA73.md` | não rastreado | **manter** | Relatório 7.3 — evidência formal. |
| `docs/VALIDACAO_FRENTE7_BETA_INTERVALO.md` | não rastreado | **manter** | Causa raiz aprovada da falha do intervalo. |
| `docs/VALIDACAO_FRENTE7_BETA_CORRECAO74.md` | não rastreado | **manter** | Relatório da correção 7.4. |
| `docs/VALIDACAO_FRENTE7_BETA_RETESTE_1_5.md` | **rastreado** (commit 7.4) | **manter** | Re-teste 1–5 (evidência do aceite técnico). |
| `docs/VALIDACAO_FRENTE7_CLASSICO_PAGINACAO.md` | não rastreado | **manter** | Validação do Clássico (ACEITA). |
| `docs/VALIDACAO_FRENTE7_MINHA_BIBLIOTECA.md` | não rastreado | **manter** | Validação de Minha Biblioteca (ACEITA COM RESSALVA). |
| `docs/VALIDACAO_FRENTE7_BETA_EXPANSAO.md` | não rastreado | **manter** | Expansão Beta (ACEITA com ressalvas; decisão integral do auditor registrada). |
| `docs/INVENTARIO_ARQUIVOS_FRENTE7.md` | **rastreado** (commit 7.4) | **manter** (histórico) | Inventário 7.4; mantido como histórico — este o supersede. |
| `docs/PLANO_FRENTE_7_5.md` | não rastreado | **manter** | Plano de fechamento (entregável 1, APROVADO com ajustes). |
| `docs/INVENTARIO_SONDAS_FRENTE7.md` (este) | não rastreado | **manter** | Este inventário — omitido da própria tabela na 1ª versão (constatado e corrigido na reconciliação). |
| `docs/AVALIACAO_SONDAS_FRENTE7.md` | não rastreado | **propor exclusão** (absorvida) | Pré-triagem parcial (5 sondas) totalmente absorvida por este inventário. Exclusão só com autorização individual. |
| `docs/CONSOLIDACAO_FRENTE_7.md` (novo) | não rastreado | **manter** | Relatório final consolidado (entregável 2). |

## 3) Logs `audit-temp/F7_*.txt` — todos **não rastreados** (fora de commits, por regra vigente)

| Arquivo | Recomendação | Justificativa |
|---|---|---|
| `F7_BETA_EXPANSAO_LOG.txt` | **arquivar** (ou migrar para `docs/` se o auditor quiser versionar) | Execução 2 — corrida de captura (evidência do ACHADO). |
| `F7_BETA_EXPANSAO_LOG2.txt` | **arquivar** (idem) | Execução 3 — evidência PRIMÁRIA da expansão. |
| `F7_CLASSICO_LOG.txt` | **arquivar** (idem) | Execução autenticada do Clássico (evidência do aceite). |
| `F7_CLASSICO_RECON_LOG.txt` | **arquivar** (idem) | Estrutura REAL do leitor Clássico (referência citada em relatórios). |
| `F7_MINHABIB_LOG.txt` | **arquivar** (idem) | Execução autenticada de Minha Biblioteca (evidência). |
| `F7_RETESTE_LOG.txt` | **arquivar** (idem) | Re-teste 1–5 (evidência do aceite). |
| `F7_BETA_RECON_LOG.txt` | **propor exclusão** após consolidação | Recon transitório; fatos já registrados no relatório da expansão. |
| `F7_MB_DIAG_LOG.txt` | **propor exclusão** após consolidação | Diagnóstico transitório; conclusões já nos relatórios. |
| `F7_MB_NAV_DIAG_LOG.txt` | **propor exclusão** após consolidação | Idem. |
| `F7_MB_CONTENT_DIAG_LOG.txt` | **propor exclusão** após consolidação | Idem. |
| `F7_RETESTE_MANUAL_LOG.txt` | **propor exclusão** | Tentativa encerrada em `login-manual-nao-concluido`; sem valor de evidência. |

## 4) Artefatos `audit-temp/*_RESULTS.json` — todos **não rastreados**, regenerados a cada `npm test`

- Recomendação única: **propor exclusão** (regeneráveis por construção; fora de commits). Exceção documentada na 7.4: `BVIRTUAL_RESULTS.json` já removido pela reorganização de suítes. **Exclusão só com autorização individual** — não autoriza apagar nem os regeneráveis.

## Resumo — diferenciação por estado Git (identificação individual)

**(i) Já rastreados no Git (3):** `poc/test-frente7-fronteira-m3.js`, `docs/VALIDACAO_FRENTE7_BETA_RETESTE_1_5.md`, `docs/INVENTARIO_ARQUIVOS_FRENTE7.md`. (Rastreados e comprometidos na 7.4 em HEAD `8aceb08`, incl. produção `src/extract/books.js`, `poc/test-pearson-production-m3.js` e `scripts/test-all.js` — sem modificação pendente.)

**(ii) Não rastreados que se recomenda MANTER (25):** sondas de diagnóstico `poc/frente7-beta-alts.js`, `poc/frente7-diag-fronteira.js`, `poc/frente7-classico-recon.js`, `poc/frente7-beta-reader-recon.js`, `poc/frente7-mb-diag.js`, `poc/frente7-mb-nav-diag.js`, `poc/frente7-mb-content-diag.js`; documentos `docs/PLANO_FRENTE_7.md`, `docs/RELATORIO_RECONHECIMENTO_FRENTE7.md`, `docs/INVESTIGACAO_LOCAL_FRENTE_7.md`, `docs/VIABILIDADE_PEARSON_BETA.md`, `docs/VIABILIDADE_PEARSON_CLASSICO.md`, `docs/VIABILIDADE_MINHA_BIBLIOTECA.md`, `docs/PLANO_PEARSON_CLASSICO.md`, `docs/PLANO_MINHA_BIBLIOTECA.md`, `docs/PLANO_EXPANSAO_BETA.md`, `docs/VALIDACAO_FRENTE7_BETA_ETAPA73.md`, `docs/VALIDACAO_FRENTE7_BETA_INTERVALO.md`, `docs/VALIDACAO_FRENTE7_BETA_CORRECAO74.md`, `docs/VALIDACAO_FRENTE7_CLASSICO_PAGINACAO.md`, `docs/VALIDACAO_FRENTE7_MINHA_BIBLIOTECA.md`, `docs/VALIDACAO_FRENTE7_BETA_EXPANSAO.md`, `docs/PLANO_FRENTE_7_5.md`, `docs/INVENTARIO_SONDAS_FRENTE7.md` (este), `docs/CONSOLIDACAO_FRENTE_7.md`.

**(iii) Não rastreados que se recomenda ARQUIVAR (11):** sondas autenticadas `poc/frente7-beta-intervalo.js`, `poc/frente7-reteste-manual.js`, `poc/frente7-classico-pagination.js`, `poc/frente7-minha-biblioteca.js`, `poc/frente7-beta-expansao.js`; logs de evidência `audit-temp/F7_BETA_EXPANSAO_LOG.txt`, `audit-temp/F7_BETA_EXPANSAO_LOG2.txt`, `audit-temp/F7_CLASSICO_LOG.txt`, `audit-temp/F7_CLASSICO_RECON_LOG.txt`, `audit-temp/F7_MINHABIB_LOG.txt`, `audit-temp/F7_RETESTE_LOG.txt`.

**(iv) Exclusão proposta (nada excluído sem autorização individual — 6 arquivos nomeados + regeneráveis):** `docs/AVALIACAO_SONDAS_FRENTE7.md` (absorvida); `audit-temp/F7_BETA_RECON_LOG.txt`, `audit-temp/F7_MB_DIAG_LOG.txt`, `audit-temp/F7_MB_NAV_DIAG_LOG.txt`, `audit-temp/F7_MB_CONTENT_DIAG_LOG.txt`, `audit-temp/F7_RETESTE_MANUAL_LOG.txt`; e os artefatos regeneráveis `audit-temp/*_RESULTS.json` (categoria, não nomes individuais — regenerados a cada `npm test`).

**Verificação:** nenhum arquivo classificado contém credenciais, token, URL assinada ou texto integral de livro (critérios da pré-triagem herdados; logs sanitizados — hashes djb2, trechos ≤120 chars, basename de imagem).

## Reconciliação quantitativa (auditada contra `git status --porcelain`, 2026-12-03)

Contagem verificável do estado real do repositório (nenhum arquivo em duas categorias; cada caminho aparece uma única vez):

| Origem | Não rastreados (git) | Rastreados (git) | Total |
|---|---|---|---|
| Sondas `poc/frente7-*.js` | 12 (7 manter-D + 5 arquivar-A) | 1 (`test-frente7-fronteira-m3.js`) | 13 |
| Documentos `docs/*.md` da Frente 7 | 19 (18 manter + 1 exclusão proposta) | 2 (`VALIDACAO_FRENTE7_BETA_RETESTE_1_5.md`, `INVENTARIO_ARQUIVOS_FRENTE7.md`) | 21 |
| Logs `audit-temp/F7_*.txt` | 11 (6 arquivar + 5 exclusão proposta) | 0 | 11 |
| **Total Frente 7** | **42** | **3** | **45** |

Cruzamento com as categorias de destino: **manter** = 3 rastreados + 25 não rastreados (7 sondas-D + 18 docs) = **28**; **arquivar** = 5 sondas-A + 6 logs = **11**; **exclusão proposta** = 1 doc + 5 logs = **6** (+ categoria regenerável `*_RESULTS.json`); 28+11+6 = **45** ✓.

**Explicação da divergência 26 × 27 reportada pelo auditor** (nenhum arquivo contabilizado duas vezes no inventário):
1. A mensagem enviada ao auditor dizia "18 documentos" — contagem **desatualizada** de um rascunho anterior: incluía 2 documentos já rastreados e **não incluía** `docs/CONSOLIDACAO_FRENTE_7.md` (criado depois). 7+1+18 = 26.
2. O inventário (arquivo) sempre somou 3 rastreados + 24 não rastreados manter = 27 — os "24" incluíam `CONSOLIDACAO_FRENTE_7.md` (17 docs + 7 sondas).
3. Na conferência contra o `git status`, constatou-se que o inventário **omitia a si mesmo** (`docs/INVENTARIO_SONDAS_FRENTE7.md`, ausente da própria tabela): corrigido — não rastreados manter = **25** (18 docs + 7 sondas), total manter = **28**; total geral 45 (42 não rastreados + 3 rastreados), verificado acima.

## Decisão do auditor sobre o destino (2026-12-03 — vigente até decisão individual posterior)

| Grupo | Decisão |
|---|---|
| 3 arquivos rastreados | **Manter** |
| 7 sondas de diagnóstico | **Preservar**; commit futuro depende de autorização |
| 18 documentos (não rastreados manter, incl. este) | **Preservar**; commit futuro depende de autorização |
| 5 sondas autenticadas | **Arquivar logicamente**, sem mover ou excluir agora |
| 6 logs de evidência autenticada | **Arquivar logicamente**, sem mover ou excluir agora |
| 6 arquivos com exclusão proposta | **Não excluir**; aguardar decisão individual |
| `*_RESULTS.json` (regeneráveis) | **Não excluir**; aguardar decisão individual |

**Nenhum commit, movimento, exclusão, push, PR ou merge autorizado** (auditor, 2026-12-03).
