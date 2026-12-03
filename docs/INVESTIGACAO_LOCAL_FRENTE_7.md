# Investigação local — Frente 7 (Etapa 7.1)

Somente leitura. Nenhuma dependência instalada, nenhum código alterado, nenhum acesso ao AVA nesta etapa.

## Descoberta central

O projeto **já contém uma implementação parcial de extração de texto dos leitores Pearson**, documentada como "vendor OCR" (o próprio leitor disponibiliza texto reconhecido):

- `src/extract/books.js`: `extractPearsonViaDriver`, `tryPearsonAutomation`, `createPearsonDriver` (trechos em ~2326–2500).
- Fonte Beta: `img[class^="PdfImageView_pageImage"]` → atributo `alt` (`readPageAlts`).
- Fonte clássica: XHR `GET /Leitor/pagination?code=...&page=n` → `#divBookMark[aria-label]` (`fetchPaginationPage`), com `#page-canvas[data-src]` como imagem.
- `src/extract/ocr.js`: `classifyPageText`, `planOcr`, `validateOcrQuality`, `composeOcrPages` — **camada de decisão/qualidade**, sem motor de OCR acoplado.

A validação autenticada da Frente 6 **não invocou essas rotas**: ela inspecionou o DOM dos leitores (canvas/iframes) e registrou apenas estrutura. Portanto, a conclusão "não extraível nas condições testadas" da Fase 6 **não** prova que o adaptador existente falhe; ele ainda não foi re-testado em sessão autenticada.

## Contratos existentes (mapeados)

| Contrato | Local | Forma |
|---|---|---|
| `readPageAlts()` | books.js ~2453 | `string[]` — `alt` das imagens de página (Beta) |
| `fetchPaginationPage(p)` | books.js ~2458 | `{ok, text, hasImageUrl?, reason?}` — XHR com timeout 15s/fallback 30s, verifica HTTP 200, login, sessão expirada, `#divBookMark`, texto vazio |
| `readNavState()` | books.js ~2446 | `{input, shown}` — confirmação independente por `#ExibicaoAtual` |
| `extractPearsonViaDriver(driver, expected, opts)` | books.js ~2044 | navega por sumário, intervalo do AVA `[start,end)`, valida sequência com `evaluatePageSequence` |
| `evaluatePageSequence` | books.js | detecta páginas ausentes/duplicadas/ordem e define status integral/parcial |
| `validateOcrQuality` | ocr.js ~84 | texto vazio/curto/ilegível, repetição, confiança |
| `detectReaderChoices` / `parseToc` / `chapterEndBoundary` | pearson.js | seleção Beta/clássico, sumário, fronteira de capítulo |

## Testes existentes

- `poc/test-pearson-adapter-m3.js`: A1–A5 cobrem o adaptador **com mocks** (incluindo A3 Beta completo e A4 clássico com XHR simulado).
- `poc/test-pearson-production-m3.js`, `poc/test-ocr-m3.js`, `poc/test-vitalsource-m3.js`: contratos e decisão de OCR.
- Nenhum desses testes prova o comportamento das rotas em um leitor real autenticado.

## Dependências

`package.json`: `pdf-parse`, `playwright-core`, `youtube-transcript`; dev: `electron`, `electron-builder`. **Não há tesseract.js nem outro motor de OCR instalado.** Instalar exige autorização específica; `ocr.js` deixa o motor injetável.

## Hipóteses priorizadas (a validar com a auditoria)

1. Pearson Beta: `alt` vendor OCR contém texto real da página — via mais barata, sem instalação.
2. Pearson clássico: XHR de paginação devolve `#divBookMark[aria-label]` com texto — via já implementada, sem OCR externo.
3. Minha Biblioteca: adaptador EPUB existente (`readEpubActiveDocument`) pode obter texto do documento ativo, mas a associação CFI→página precisa de prova.
4. OCR local (tesseract) é **fallback**, não primeira opção.

## Limitações conhecidas

`ocr.js` registra que fórmulas matemáticas saem corrompidas no `alt` do leitor e que imagens assinadas não devem ser registradas. Restrições de DRM/autenticação e termos de uso precisam ser respeitadas; nada foi testado nesta etapa.
