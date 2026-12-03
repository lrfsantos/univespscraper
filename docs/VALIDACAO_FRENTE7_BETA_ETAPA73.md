# Validação autenticada — Pearson Beta (Frente 7, etapa 7.3)

Teste mínimo autorizado pelo auditor: **uma página fixa + avanço de uma página**, via rotinas existentes do driver (`readPageAlts`/`readNavState`/técnica de `navigateToPage`, mesmos seletores de `src/extract/books.js` ~2437–2453). Nenhum código de produção alterado; nenhum commit/push.

## Condições da execução

| Item | Valor |
|---|---|
| Data/hora (UTC) | 2026-12-02, 05:36–05:37 |
| Branch / HEAD | `integration/pearson-ocr-master` / `d037592` (inalterado) |
| Recurso | ADM270 S1 `Texto-base - Empreendedorismo (Unidade 1)` — LTI `mod/lti/launch.php?id=263475` |
| Leitor | popup `leitor.bvirtual.com.br/reader/173412/pdf/1` (host+path+id; sem `code`/token na URL) |
| Sessão | login AVA **automatizado** (mesmo mecanismo da validação real da Frente 1; autorização expressa do responsável, divergência de protocolo já registrada e reiterada aqui) |
| Mídia | silenciada pelo app (`installUniversalMute`, `electron/browser.js`) |
| Persistência | nenhum texto integral gravado em disco; apenas trechos de evidência no console/relatório |

## Fluxo observado

1. Login SAML concluído; launch LTI; tela de seleção com `#pdf-novo` clicado (Beta).
2. Popup do leitor exibiu diálogo "Sua última leitura foi na página 2. Deseja continuar..."; tratado com o mesmo seletor do `handleDialog` do driver (`página atual`), sem salto de conteúdo.
3. Leitor carregou em frame do popup; `input` de navegação presente; `#ExibicaoAtual` **ausente** nesta versão da UI (confirmação de página apenas pelo `input`).

## Evidências (amostra de 2 páginas)

| Página do leitor | imgs `PdfImageView_pageImage` | alts não vazios | total chars | trecho inicial (evidência, ≤160 chars) |
|---|---|---|---|---|
| 1 | 1 | 1 | 294 | `UnIDADE 1\nEMPREENDEDORISMO\nCONHEÇA\nO significado e a importância de ser um empreendedor.\nREFLITA\nSobre as características e habilidades de um empreendedor.\nDISC…` |
| 2 | 1 | 1 | 1117 | `1\n01\nEMPREENDEDORISMO\nO que é empreendedorismo? Como ele surgiu e que modificações sofreu ao longo da história? \nQual é a diferença entre empreendedorismo e int…` |

- Mudança de assinatura ao avançar: **sim** (início do primeiro `alt` distinto entre as páginas; sem repetição).
- Fim do `alt` da página 2 (evidência, ≤80 chars): `…edor de administrador.\n■\n■Destacar a influência da inovação no empreendedorismo.`
- Texto real do corpo (não metadados): **confirmado** — inclui elementos estruturais do livro (numeração impressa, títulos, marcadores `■`).

## Conclusão da etapa 7.3 (Pearson Beta)

**Hipótese confirmada na amostra**: o atributo `alt` das imagens de página (`readPageAlts`) entrega texto reconhecido pelo próprio leitor (vendor OCR), de forma legítima e já visível ao estudante. A via não exige OCR externo nem instalação de motor.

Isto **não** classifica ainda a leitura como `extraido_integralmente`: a classificação final exige a extração do intervalo solicitado pelo AVA com validação de cobertura/ordem (`extractPearsonViaDriver` + `evaluatePageSequence`), conforme plano aprovado (etapas 7.4/7.5).

## Limitações e riscos registrados

- Amostra de apenas 2 páginas (limite autorizado desta etapa); qualidade em tabelas/fórmulas ainda não medida (`ocr.js` já registra risco de corrupção de fórmulas no `alt`).
- `#ExibicaoAtual` ausente na UI atual: confirmação de página depende do `input` (o driver já aceita `input` como fonte primária e assinatura do `alt` como confirmação secundária).
- Total de páginas do livro não reconfirmado nesta sonda (Frente 6 registrou `/183`).
- Diálogo "continuar de onde parou" precisa ser tratado antes de qualquer varredura (já suportado pelo `handleDialog` do driver).

## Repetibilidade

| Execução (UTC) | Página base | alts p1 (chars) | alts p2 (chars) | assinatura mudou |
|---|---|---|---|---|
| 2026-12-02 05:36 | 1 | 294 | 1117 | sim |
| 2026-12-02 05:55 | 1 | 294 | 1117 | sim |

Duas sessões independentes (login e leitor relançados a cada execução) produziram resultados idênticos na amostra autorizada.

## Arquivo temporário

`poc/frente7-beta-alts.js` (sonda sanitizada desta etapa, **não commitada**): reutiliza exatamente os seletores/técnicas do driver de produção. Decisão de manter (como base de `test-frente7-*`) ou apagar fica com o auditor.
