# VALIDAÇÃO FRENTE 8 — PRECISÃO DE CAPTAÇÃO (corrida de captura do Pearson Beta)

**Data:** 2026-12-03 · **Autorização:** responsável do projeto ("autorizo tudo e siga com o plano"), após encerramento documental da Frente 7.5 pelo auditor.
**Escopo:** portar para produção (`src/extract/books.js`) o padrão validado na sonda `poc/frente7-beta-expansao.js` (confirmação por aria-label + assentamento) e fechar a corrida de captura — defeito aberto registrado na auditoria da expansão Beta.
**HEAD base:** `849114a` (fechamento 7.5) · **Produção:** apenas `src/extract/books.js`; nenhum adaptador, UI ou contrato de mocks alterado.

## 1. O defeito (corrida de captura)

O driver de produção confirmava a navegação pelo ESTADO (input/`#ExibicaoAtual`) e capturava o texto imediatamente. No leitor Beta real, o `aria-label`/input mudam **antes** do conteúdo (`alt` das imagens) — a captura na janela de transição pega o texto da **página anterior** (evidência primária: expansão Beta, `docs/VALIDACAO_FRENTE7_BETA_EXPANSAO.md`; 2/15 páginas da 2ª execução).

**Achado adicional desta frente (debug com mock instrumentado):** a referência de conteúdo antigo da 1ª página (`beforeFirstSig`) era capturada **antes do clique no sumário**, mas o walk começa **depois da navegação de fronteira** (o adaptador navega ao primeiro item do próximo capítulo para derivar `endPage`). Consequências:
1. O conteúdo da **página da fronteira** passava pelo stale-check da 1ª página (≠ `beforeFirstSig`) e podia ser capturado como conteúdo do capítulo (a corrida existia TAMBÉM na 1ª página);
2. O fallback §5 (leitores sem aria/`ExibicaoAtual`) confirmava a 1ª página com **qualquer mudança de conteúdo** — inclusive o próprio render da fronteira.

## 2. Correções em produção (`src/extract/books.js`)

| # | Mudança | Motivo |
|---|---|---|
| 1 | `readNavState` expõe `ariaPage` (regex `/p[aá]gina\s+(\d+)/i` sobre o `aria-label` do input) | o leitor Beta novo não tem `#ExibicaoAtual`; a aria é declaração do próprio leitor |
| 2 | Confirmação de navegação aceita `ariaPage === p` como evidência independente (§5) | input programático sozinho nunca é prova |
| 3 | **Assentamento pré-walk**: após a navegação de fronteira, o conteúdo é lido até ficar estável por ≥2 leituras após ≥3 polls (~1,2 s) → `walkStartSig` | a referência de stale da 1ª página passa a ser o estado real de partida (não o pré-clique) |
| 4 | `walkFromOtherPage` (página física de partida ≠ `startPage`): walk que parte de OUTRA página nunca aceita conteúdo igual ao do início; leitor já na página inicial (nav no-op) mantém o comportamento anterior | distingue stale-legítimo de no-op |
| 5 | **Assentamento por página**: captura só quando 2 leituras consecutivas do `alt` são IGUAIS **e** ≠ referência (`walkStartSig` na 1ª página; assinatura da página anterior nas seguintes) | fecha a janela de corrida da captura |
| 6 | Guarda `conteudo-repetido` estendida (`sig === staleRef && (prevAltsSig !== null || walkFromOtherPage)`) | esgotado o assentamento, conteúdo velho **nunca** entra na saída (fail-closed) |
| 7 | Regex do sumário da coleção: `(?:capítulo|unidade)\s*N` (era só `capítulo`) | achado da Frente 7: itens "Unidade N" não casavam |

## 3. Suíte nova — `poc/test-frente8-assentamento-m3.js` (9 casos, 9 PASS)

Mocks stateful com **relógio virtual** (o `alt` muda `Trender` ms após a navegação — modela a janela de corrida; confirmação por estado é imediata, é aí que a corrida ocorre):

| Caso | Cenário | Resultado exigido |
|---|---|---|
| F8-1 | corrida (aria imediato, conteúdo +700 ms) | 3 páginas com o texto FINAL de cada uma, nunca stale/parcial |
| F8-2 | spread de 2 imagens (2ª metade atrasa +400 ms) | captura só com as duas metades assentadas |
| F8-3 | aria como evidência independente (sem `ExibicaoAtual`) | extração completa e correta |
| F8-3b | §5 negativo: sem aria, conteúdo que nunca muda | `pagina-nao-confirmada`, 0 páginas |
| F8-3c | fallback §5 positivo (sem aria, lag finito) | o conteúdo da janela de corrida IGUALA a captura anterior e é rejeitado |
| F8-4 | conteúdo nunca sai da página da fronteira | guarda para na 1ª página, 0 páginas, texto vazio (fail-closed) |
| F8-4b | conteúdo congela no meio do walk | guarda `conteudo-repetido` para; 1 página correta |
| F8-5 | leitor com `#ExibicaoAtual` (clássico-style) | caminho `shown` preservado + assentamento |
| F8-6 | regex do sumário: "Unidade N" / "Capítulo N" / sem match | navega / navega / `false` |

## 4. Atualização da suíte 7.4 (`poc/test-frente7-fronteira-m3.js`)

A NOTA da 7.4 declarava limitação: com o leitor já na página inicial, a 1ª página do walk não confirmava (0 páginas, partial) — "fora do escopo autorizado". A F8 **resolve** essa limitação (a 1ª página é provada por mudança real vs `walkStartSig`). Os testes F1/F3/F7 foram atualizados para o comportamento novo (extração correta, texto verificado página a página); o fail-closed da FRONTEIRA (F4/F4b/F5/F6/F6b — página stale nunca vira `endPage`) permanece intacto e verde. A mudança está declarada no cabeçalho da suíte.

## 5. Bateria completa

`npm test`: **42 suítes, 599 casos, 0 falhas** (era 41/590/0 antes da F8: +1 suíte, +9 casos, 7.4 ajustada conforme §4).

## 6. Limites declarados (honestidade)

- **Fidelidade XHR↔alt do Beta novo** segue sem validação (`sem-code` — o XHR `/Leitor/pagination` não é invocável no leitor novo); a F8 não a altera.
- A corrida foi fechada **em mocks** (latência de render modelada). A comprovação em leitor REAL (15/15 como na sonda) exige sessão autenticada — **login MANUAL** (exigência vigente; a divergência de login automatizado da expansão não é precedente).
- `endOk`/fronteira final do livro: walk por página não exercita a última página do livro (inalterado da 7.x).

## 7. Verificação de sanitização

Nenhum arquivo desta frente contém credenciais, token, URL assinada ou texto integral de livro. Os textos de mock são fictícios; os `attempts` registram apenas razões/marcadores estruturais.

## 8. Correções exigidas pela auditoria (implementadas — commit `0261145`)

| Ponto | Exigência | Implementação |
|---|---|---|
| **A** | Timeout de assentamento ≠ aprovação | O assentamento pré-walk AGORA TEM que concluir: esgotadas as 8 tentativas sem estabilidade → `assentamento-fronteira-nao-concluido`, `stoppedBy='assentamento-fronteira'`, o walk **não começa** (`fronteiraAssentada=false` condiciona todo o loop) |
| **B** | Assentamento POSICIONAL por imagem | `sigOf` mantém posição (alt vazio = `<vazio>`); captura exige `alts.length === refAlts.length`, todas as posições presentes e ≠ às referências posicionais (`walkStartAlts` na 1ª página; `prevAlts` nas seguintes), estáveis por 2 leituras. Spread incompleto **nunca** parece estável (o `filter(Boolean)` antigo escondia a metade pendente). `walkFromOtherPage` foi removido — subsumido pela regra posicional |
| B-derivado | Página genuinamente vazia | TODAS as posições vazias e estáveis (2 leituras) → capturada como sem-texto (a sequência vira partial, **nunca** integral); spread PENDENTE (só algumas posições vazias) tem assinatura posicional ≠ `<vazio>` e não entra nesse caminho |
| B-derivado | Timeout de página | sem assentamento: `assentamento-incompleto-pagina=` (nada capturado) ou `conteudo-repetido-pagina=` (stale) — fail-closed preservado; rótulo `conteudo-repetido` mantido (assertado por pearson-production e vitalsource) |

Mocks da suíte pearson-production corrigidos (2 artefatos): `readPageAlts` agora reflete a página renderizada pelo clique no sumário (como no leitor real) — o artefato `[]` ocultava o walkStart real e mascarava a regra de contagem. Suíte F8: 9/9; pearson-production: 26/26; **npm test: 42 suítes, 599 casos, 0 falhas**.

## 9. Amostra de qualidade da saída real (pedido do responsável — commit `52051ad`)

`audit-temp/amostra-qualidade/` (temporário, REMOVER após avaliação): saída REAL da execução de 2026-11-15 — 2 leituras longas de ADM270 (47 KB cada), 1 de SOC200, estudo consolidado ADM290, relatório com statuses honestos. Encoding verificado byte a byte (UTF-8 correto).

**Achados da amostra:**

1. **`not_found` com conteúdo do capítulo ERRADO** (r6: cap. 2 pedido, `chapter01.xhtml` capturado): o markdown escrevia o corpo sem aviso no corpo. **Corrigido** (`2a8a8fd`): corpo preservado como evidência com rótulo "capítulo solicitado NÃO confirmado — o texto pode não ser o capítulo pedido"; teste B-12.
2. **Classificador do poc bloqueava o Pearson** (`86ee0ed`): leitores Beta/Clássico rodam DENTRO da janela institucional (sem host externo) — o classificador de hosts externos (Frente 5) retornava `inconclusivo`/`dominio-desconhecido` e os 25 texto-base da execução real de 2026-12-03 falharam ANTES de chamar `extractBook`. Corrigido no poc: sem host externo → decisão passa ao `extractBook` (produção, fail-closed por si só); espera de carregamento LTI (30s); timeout de book 30s→300s.
3. ENOENT (60 das 91 inacessíveis da execução antiga): causa raiz já corrigida anteriormente.

## 10. Validação em leitor real (autorizada pelo responsável — login automatizado via `login.env`, 2026-12-03)

Execuções reais do curso ADM270 (id 19942) com `poc/full-course-extract.js`. Diagnóstico em 7 sondas reais (`audit-temp/F8_diag_real*.js`) — achados:

1. **Os livros-texto da ADM270 são bvirtual, não Pearson** (`plataforma.bvirtual.com.br/Leitor/Experimente`) — mas a tela de seleção é a MESMA automatizada pela F7/F8 (`#pdf-novo`/`#pdf`, sumário `summary-item-N`).
2. **O re-goto destrutivo** (`extractBook` fazia `goto(launchUrl)` com o leitor já aberto pelo clique) matava o estado do leitor — corrigido com `opts.jaAberto: true` no `electron/flow.js` e no poc (commit `bb27ffc`).
3. **O sumário real do Beta divide unidades em PARTES**: rótulos IDÊNTICOS com destinos distintos, medidos por clique ("Unidade 2" → p.29 e p.41; "Unidade 3" → p.67 e p.79). O item atual carrega o sufixo `", seção atual"` na aria. `locateInToc` classificava como `unidade-duplicada-no-sumario (ambiguo:2)` → **0 livros extraídos**. Corrigido (`f29a94f`): rótulos idênticos = mesma unidade → primeira parte; rótulos diferentes segue ambíguo (fail-closed); sufixo de posição removido do rótulo.
4. **Ramo sem fronteira navegável (última unidade)**: o walk parte da própria página de pouso — a referência de diferença da 1ª página passou a ser o conteúdo PRÉ-salto (`3668cc1`); o ramo com fronteira confirmada mantém a regra aprovada (walkStart = página da fronteira; F8-4 fail-closed preservado).

**Resultado end-to-end no leitor real** (sonda v8, recurso 263486 "Leia a Unidade 2"): **status=integral, 83.893 chars, 38 páginas (29–66), fronteira p.67 navegada e confirmada, sequência completa, 0 warnings** — de 0 chars antes dos fixes. Attempts reais: `selecionar-beta → diálogo página-atual → sumário 22 entradas → unidade-dividida inicio=primeira (partes=2) → fronteira=67 navegacao-confirmada → fim-do-capitulo`.

Bateria pós-fix: **42 suítes, 602 casos, 0 falhas** (`audit-temp/npmtest_posfix2.log`). Corrida completa do curso (57 recursos) em andamento — números finais a complementar.


## 11. Ressalva da auditoria implementada (commit `63716c0`, 2026-12-03)

O auditor exigiu que os três cenários de fronteira fossem TESTADAMENTE distintos (antes, (i) e (ii) caíam no mesmo estado `endPage=null`):

- **(i) Fronteira AUSENTE no sumário** (última unidade): tag `fronteira-ausente-no-sumario=ultima-unidade`; walk permitido com referência pré-salto.
- **(ii) Fronteira EXISTENTE, navegação FALHOU**: com janela declarada do AVA (pageRange) → walk limitado ao intervalo com referência pré-salto; SEM janela → **fail-closed** (`walk-bloqueado-fronteira-existente-nao-navegada`, 0 páginas — o walk não pode invadir a unidade seguinte).
- **(iii) Navegada mas NÃO assentada**: walk não começa (`assentamento-fronteira`) — já existente.

Testes novos: F8-7 (fail-closed), F8-7b (limitado com pageRange), F8-8 (última unidade, tag distinta). Bateria: **42 suítes, 605 casos, 0 falhas** (`audit-temp/npmtest_final.log`). P15/P25 do pearson-production tiveram mocks atualizados (fronteira confirma como no real; a falha §5 fica no walk).

## 12. Causa raiz adicional do caminho curso (run7/run8) e corrida completa final (run9)

**Defeito do poc (run7)**: o clique do poc seguia o popup com `seguirDestinoUrl`, que tentava clicar links na página de REDIRECT do LTI (middleware-bv.bvirtual) e desistia (`alvo=null`) → `goto` na janela PRINCIPAL errada → tela de seleção nunca reconhecida (`reader-selection-required`/`hint-sem-botoes` das runs 3-6). **Correção**: esperar o popup SAIR do AVA (redirect próprio do leitor, prova v11) antes de decidir o destino. Suíte urlflow 22/22.

**Run8 (validação semana 1, 8 recursos)**: 5 integral / 1 partial / 2 failed — livro "Leia a Unidade 1" **INTEGRAL 56.358 chars** (nunca antes extraído em corrida).

**Run9 (corrida completa, 57 recursos, `univesp-f8-run9`)**:

| | run3 (antes) | run9 (pós-fix) |
|---|---|---|
| integral | 29 | **31** |
| partial | 5 | 5 |
| inaccessible | 23 | **21** |

- Melhorias: S1 "Leia a Unidade 1" e S2 "Leia a Unidade 2" inaccessible→**integral** (leitor novo `leitor.bvirtual`); S3 "Unidade 4" e S5 "unidade 3" inaccessible→partial (leitor clássico `plataforma.bvirtual`).
- Diferenças restantes são honestas: S4/S6 vídeo YouTube e S6 book Minha Biblioteca eram `partial`-junk (12-14 chars) em run3 → `inaccessible` (classificação correta).
- **21 falhas, todas com attempts logados** (poc): 12 `pageid|no-text` + 6 `reader-auth` (Minha Biblioteca — canal externo, limitação declarada) + 3 `destino-sem-texto-consultavel` (YouTube sem texto consultável).
- **Limpeza de janelas não interfere no recurso seguinte**: `janelas=2` constante em TODAS as 57 extrações (sem acúmulo); S1 integral 56.358 chars seguido de S2 integral na mesma corrida (sem contaminação cruzada).
- Partials Pearson S3 (3.545 chars) e S5 (29.097 chars): pousaram no leitor clássico (`ExibicaoAtual`); walk limitado por design fail-closed — attempts agora logados também em partial (run10 de verificação semana 1-3).

## 13. Providências da auditoria final (2026-12-03, tarde)

**Auditoria final do auditor: todas as correções APROVADAS** (63716c0 aprovado, run9 aprovada como validação operacional). Três providências pedidas — status:

### Providência 1 — Duplicação S1/S2 da amostra: ESCLARECIDA E CORRIGIDA
Os dois arquivos vieram de uma corrida de produção ANTERIOR à F8 (15/11/2026, extrator 1.0.0, EPUB). Ambos contêm EXATAMENTE os mesmos **45.326 chars** começando em `[DOC Text/chapter01.xhtml]` (Capítulo 1 de EPUB) gravados nos arquivos dos recursos posteriores (263483 "Live com facilitador" — sessão ao vivo, não tem capítulo — e 263487 Chiavenato Cap 2). É a corrida de captura pré-F8 (buffer stale do livro anterior) que a F8 eliminou (assinatura posicional, assentamento fail-closed, limpeza de janelas). Arquivos removidos da amostra (`26a6907`); substituídos por amostras Beta pós-F8.

### Providência 2 — Partials S3/S5 do run9: VERIFICADOS
- **S3 "Leia a Unidade 4"** (partial, 3.545 chars): `pagina-inicial=126 | fronteira=128 | paginas-extraidas=2 | parada=fim-do-capitulo | sequencia=ausentes=0,duplicadas=false | fronteira=alcancada | fronteira-ambigua-item-sem-numeracao` — walk completo na PRÓPRIA unidade, partial só pela fronteira sem numeração inequívoca no sumário do leitor clássico (fail-closed honesto).
- **S5 "unidade 3, páginas 79-110"** (partial, 29.097 chars): `pagina-inicial=78 | fronteira=94 | janela-intervalo-ava=79..93 | paginas-extraidas=15 | parada=fim-do-capitulo | fronteira=alcancada | fronteira-ambigua-item-sem-numeracao` — as 15 páginas da janela declarada pelo AVA (79..93) extraídas na íntegra, parada na fronteira confirmada 94.
- Em ambos: nenhum texto de outra unidade incorporado; conteúdo conferido (S3: Quadro 3.15, texto coerente da unidade). A limitação do leitor clássico está registrada na tag.

### Providência 3 — Amostra nova do texto Beta pós-F8: ENTREGUE
`audit-temp/amostra-qualidade/amostra-beta-adm270-s1-unidade1.md` (integral 56.358 chars) e `amostra-beta-adm270-s2-unidade2.md` (integral 83.893 chars) — captura PDF walk F8, leitor Beta novo, extrator commit 136a356, corrida run12, rastreabilidade completa nos cabeçalhos.

### Defeitos encontrados e corrigidos durante as verificações
- **Persistência de livro integral vetoada** (run8/run9): a heurística F5 de iframes (`deveGravarConteudo`) bloqueava a gravação do livro integral 56.358 chars (leitor novo sem iframes) — o texto validado pelo extractBook não era escrito em disco. Corrigido (`136a356`): conteúdo validado pelo extractBook não pode ser vetoado pela F5; run11 prova (livro gravado, 58.351 bytes).
- **Flake de leitura de página** (run13 S3 "Em síntese" 0 chars): leitura 3ms pós-navegação, sem esperar render Moodle. Corrigido (`4c37d3f`): espera por texto não-vazio (até 6s).

Runs de verificação: run10/12 (semanas 1-3), run13 (semanas 1-5), run14 (demonstração do fix da flake).

## 14. ACEITE FINAL DA F8 (2026-12-03)

Veredicto final do auditor: **"F8 tecnicamente aprovada e a qualidade textual do Beta
suficientemente validada para o escopo do projeto"** — "As limitações remanescentes
estão identificadas e classificadas honestamente; não justificam prolongar a frente
nem exigir outra corrida. **Pode encerrar.**"

Todas as pendências resolvidas e aprovadas: duplicação S1/S2 (resolvida — corrida de
captura pré-F8), partials S3/S5 (verificados, conteúdo confinado à janela), janela S2
29-66 (justificada por evidências independentes: sumário do livro + pouso do LTI),
persistência vetoada (corrigida `136a356`), flake de renderização (corrigida
`4c37d3f`), repetibilidade entre sessões (run12/run14 confirmada). Bateria final:
42 suítes, 605 casos, 0 falhas (`audit-temp/npmtest_final2.log`).

Após o aceite, os arquivos com conteúdo acadêmico foram removidos de
`audit-temp/amostra-qualidade/` conforme autorização do auditor, preservando os
relatórios sanitizados e a rastreabilidade. Commits de fechamento: `3364724`
(reconciliação documental) e o commit de limpeza.
