# Relatório de reconhecimento e investigação local — Frente 7 (Etapas 7.0 e 7.1)

Somente leitura e documentação. Nenhum código de extração foi alterado, nenhuma dependência instalada, nenhum teste no AVA executado nesta entrega, nenhum commit/push realizado.

## Parte A — Verificação de integridade

| Item | Valor observado |
|---|---|
| Branch | `integration/pearson-ocr-master` |
| HEAD | `d037592077869bf3d7373c2db160c66493cf5c3e` |
| Commit da Frente 6 | `d037592` — confere |
| Master local | `9b2b6aaa521cdeddccb4a898dbfb1846f8db9b13` |
| Referência histórica citada pelo auditor | `eb1985e` |
| `eb1985e` é ancestral do HEAD | sim (`git merge-base --is-ancestor eb1985e HEAD` = 0) |
| `eb1985e` é ancestral do master atual | **não** (= 1) — divergência a esclarecer, sem alteração da nossa parte |
| Merge-base(master, HEAD) | `9b2b6aa` — master é ancestral do branch; 167 commits à frente |
| Modificações em `src/`, `poc/`, `scripts/`, `docs/` | nenhuma antes deste relatório |
| Resultados de teste registrados | 40 suítes / 581 casos / 0 falhas; matriz 25/25 (não reexecutados nesta etapa) |

**Ponto de atenção:** a referência `eb1985e` usada nas auditorias anteriores não é mais ancestral do `master` local, embora seja ancestral do nosso branch. Não modificamos master, não fizemos merge nem reescrita; solicitamos ao auditor que determine como tratar essa divergência antes de qualquer conclusão sobre a base.

## Parte B — Mapeamento técnico

| Responsabilidade | Arquivo | Funções/contratos |
|---|---|---|
| Orquestração de livros | `src/extract/books.js` | `extractBookWithReader`, `extractBook`, `classifyReader`, `observeReader`, `detectFormat`, `deveFazerGotoInicial`, `deveFazerRelaunch` |
| EPUB (Minha Biblioteca/BVirtual) | `src/extract/books.js`, `src/extract/epub-structure.js` | `extractEpubViaAdapter`, `createEpubReaderAdapter`, `readEpubActiveDocument`, `navigateEpubViaToc`, `applyEpubStructuralValidation` |
| Pageid / leitores de página | `src/extract/books.js` | `extractPageidViaSync`, `createPageidDriver`, `readPageidFrames`, `getCurrentPrintedPage`, `clickNextPage` |
| VitalSource | `src/extract/books.js` | `extractVitalsourceViaDriver`, `createVitalsourceDriver` |
| Pearson Beta/clássico (sumário e vendor OCR) | `src/extract/pearson.js`, `src/extract/books.js` | `detectReaderChoices`, `tryPearsonAutomation`, `readPageAlts`, `fetchPaginationPage`, `readPearsonTocFromPage` |
| Decisão/qualidade de OCR | `src/extract/ocr.js` | `classifyPageText`, `planOcr`, validação de qualidade — **camada de decisão, sem motor de OCR acoplado** |
| PDFs | `src/extract/pdfs.js` | `extractPdf`, `analyzePdf`, `detectPrintedPagination`, `validarRespostaPdf` |
| Runner/PoC | `poc/full-course-extract.js` | ramo `book`, integração com `books.extractBook`, validação de leitores (Frentes 4–5) |
| Testes | `poc/test-books-m3.js`, `poc/test-pearson-*.js`, `poc/test-vitalsource-m3.js`, `poc/test-ocr-m3.js`, `poc/test-reader-matrix-m3.js` | suítes existentes; matriz da Frente 6 em `poc/lib/reader-extraction-matrix.js` |
| Fixtures | `poc/fixtures/generated-output/`, `poc/fixtures/synthetic/` | saídas sintéticas; preservar intactas |

**Dependências atuais (`package.json`):** `pdf-parse`, `playwright-core`, `youtube-transcript`; dev: `electron`, `electron-builder`. **Não há motor de OCR instalado.** `ocr.js` documenta explicitamente que a execução real de OCR é pluggable e pendente.

## Parte C — Investigação de alternativas por leitor

Fatos observados na validação autenticada anterior: abertura e paginação visíveis; nenhum texto do corpo obtido no DOM consultado.

### Pearson clássico

- **Método tentado:** leitura do DOM do leitor PDF/EPUB (Frente 6); PDF em canvas, EPUB sem camada textual.
- **Desconhecido:** se as rotas internas já implementadas no projeto (`/Leitor/pagination`, `#divBookMark[aria-label]`) continuam disponíveis e autorizadas na sessão atual.
- **Alternativas legítimas:** (1) usar o próprio "vendor OCR" do leitor via XHR de paginação já mapeado no código; (2) OCR local sobre páginas legitimamente exibidas, se permitido; (3) alternativa oficial de texto, se existir.
- **Bibliotecas:** já há decisão de OCR em `ocr.js`; motor local (ex.: Tesseract) **não instalado** — exigiria autorização e verificação de compatibilidade Windows.
- **Teste mínimo:** em intervalo curto de páginas, confirmar se `fetchPaginationPage(n)` devolve `#divBookMark[aria-label]` com texto real e comparar com a página exibida; só então considerar OCR para páginas sem vendor OCR.

### Pearson Beta

- **Método tentado:** DOM e navegação (`/pdf/1` → `/pdf/2`); texto do corpo ausente.
- **Desconhecido:** se `img[class^="PdfImageView_pageImage"]` com `alt` (vendor OCR documentado em `ocr.js`/`books.js`) está presente e preenchido na sessão atual.
- **Alternativas legítimas:** ler o `alt` das imagens de página exibidas ao estudante; verificar árvore de acessibilidade; OCR local apenas se a via de texto falhar e for permitido.
- **Bibliotecas:** mesmo motor de decisão; nenhum motor externo instalado.
- **Teste mínimo:** em uma página exibida, coletar `readPageAlts()` e comparar com o texto visível; registrar confiança/qualidade e limitações (fórmulas/tabelas).

### Minha Biblioteca

- **Método tentado:** DOM do leitor com metadados/índice e mudança para `epubcfi`; iframes `jigsaw` sem texto.
- **Desconhecido:** se o conteúdo do EPUB é exposto por um documento acessível via mecanismo normal do leitor e se a associação CFI→página é estável.
- **Alternativas legítimas:** leitura do documento ativo do EPUB pelo adaptador existente; verificação de acessibilidade; alternativa oficial de texto.
- **Bibliotecas:** `epub-structure.js` e adaptadores EPUB já presentes; sem dependência nova prevista nesta hipótese.
- **Teste mínimo:** em uma página/capítulo pequeno, verificar se `readEpubActiveDocument` obtém texto real (não índice/metadados) e se a paginação CFI é preservada.

## Parte D — Proposta de arquitetura (NÃO executada)

Novos documentos: `docs/INVESTIGACAO_LOCAL_FRENTE_7.md`, `docs/VIABILIDADE_PEARSON_CLASSICO.md`, `docs/VIABILIDADE_PEARSON_BETA.md`, `docs/VIABILIDADE_MINHA_BIBLIOTECA.md`, `docs/VALIDACAO_FRENTE_7.md`.

Arquivos de código que **poderiam** ser modificados após aprovação das etapas 7.2/7.3 (lista proposta, nenhuma alteração feita):

| Arquivo | Motivo |
|---|---|
| `src/extract/books.js` | conectar a via de texto aprovada ao fluxo `extractBookWithReader`/`tryPearsonAutomation` |
| `src/extract/pearson.js` | ajustar coleta de `alt`/XHR se o teste autenticado confirmar disponibilidade |
| `src/extract/ocr.js` | manter decisão/qualidade; acoplar motor somente se aprovado |
| `src/extract/epub-structure.js` | validação de cobertura/ordem do EPUB, se aprovado |
| `poc/full-course-extract.js` | integração final com o pipeline, se aprovado |
| novos testes `poc/test-frente7-*.js` | um por leitor, registrados em `scripts/test-all.js` |

Riscos/dúvidas que dependem de validação autenticada: disponibilidade atual das rotas internas do Pearson, presença/preenchimento do `alt` vendor OCR, acesso ao documento EPUB ativo, estabilidade CFI→página, permissibilidade de OCR local e qualidade do texto reconhecido.

## Fatos, hipóteses e propostas

- **Fato:** testes automatizados e inventário estão verdes; leitores abrem com estrutura, sem texto do corpo no DOM consultado; projeto já contém adaptadores Pearson/EPUB não revalidados nesta frente; master divergiu da referência histórica.
- **Hipótese:** as vias internas já implementadas (vendor OCR do leitor) podem entregar texto legítimo sem OCR externo; precisa de teste autenticado pequeno.
- **Proposta:** investigar primeiro essas vias, um leitor por vez; OCR local apenas como fallback autorizado; nenhuma alteração de código antes da aprovação da etapa 7.2.
