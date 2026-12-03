# Validação autenticada — Frente 7, etapa 3: Expansão controlada do Pearson Beta (meio e fim do livro)

Data: 2026-12-02 · Plano `docs/PLANO_EXPANSAO_BETA.md` (ajustes do auditor aplicados) **CONFIRMADO — EXECUÇÃO AUTORIZADA** pelo auditor · Sonda: `poc/frente7-beta-expansao.js` (não rastreada).

## Recurso (fixado — o MESMO das frentes 7.x)

| Item | Valor |
|---|---|
| Recurso | **ADM270 — Texto-base Empreendedorismo** (`mod/lti/launch.php?id=263475`), leitor **Beta preferido** (`#pdf-novo`), fallback ao Clássico não invocado (protocolo direto, sem adaptador) |
| Controle de comparabilidade | Re-teste real 1–5 (5/5 páginas com texto real, 11987 chars, `fronteira=29 navegacao-confirmada`) — referência, **não garantia universal** |

## Condições de execução (obrigatórias, impostas pelo auditor)

| Item | Valor |
|---|---|
| Login | **exclusivamente MANUAL pelo responsável** — a sonda NÃO lê, não preenche nem armazena credenciais; abre o login do AVA e aguarda (janela de 60 min); **nenhuma extração antes da autenticação** |
| Amostra | ≤ **15 páginas DISTINTAS** (~5% do livro): A=1–5 (controle contemporâneo REEXECUTADO), B=`⌊N/2⌋−2..⌊N/2⌋+2`, C=**N−4..N** (fronteira real de fim); N lido do DOM (`FinalPage`); se indisponível: janelas fixas A=1–5, B=143–147, C=287–291 e N tratado como desconhecido |
| Rodadas | **2 rodadas completas A/B/C** + 2ªs passadas de determinismo nas MESMAS páginas (não ampliam a amostra) |
| Fail-closed NEGATIVO | 2 casos, isolados, núcleo puro `evaluatePageSequence` (o MESMO núcleo a que o walk delega com `pages=[]` quando o range degenera — loop nunca itera): (i) range invertido (9..2); (ii) início > N. Esperado: **0 páginas, `status=partial`, nenhuma afirmação de integral**; não autoriza correção de produção |
| Fidelidade | por página: hash(XHR) × hash(visível) — **divergência = ACHADO** (não máscara); em divergência: registrar, classificar como achado, **completar as janelas restantes** (mapear extensão), NÃO alterar o adaptador; interrupção imediata só ante violação de protocolo/escopo/segurança |
| Endpoints | nenhum endpoint interno novo; XHR `/Leitor/pagination` = MESMO mecanismo da produção (proteções §4: timeout 15s, HTTP≠200, sem pendência) |
| OCR/DRM | nenhum OCR; nada de contorno de DRM |
| Produção | **nenhuma alteração** (`src/` intocado); defeitos = achados; correção só com autorização posterior |
| Proibições | sem commit/push/PR/merge; sem excluir sondas/arquivos; sanitização (hashes djb2 + trechos ≤120 chars + basename de imagem; nunca texto integral/credenciais/URL assinada em log/relatório/git) |

## Protocolo por página (independente do walk de produção)

1. **Navegação confirmada** (mecanismo §5 de produção): campo de página (`input#input-navigate-read`/`input[type=number]`, setter nativo + eventos) com confirmação pelo ESTADO do leitor (poll ≤8s: `#ExibicaoAtual` mostrando P, ou mudança REAL de assinatura de conteúdo — input programático sozinho nunca é prova).
2. **Visível**: alt de `img[class^="PdfImageView_pageImage"]` (canal Beta de produção) — hash normalizado + slice ≤120 + basename.
3. **XHR**: `/Leitor/pagination?code=…&page=P&paginaAnteriorId=0` (mesmo mecanismo da produção, proteções §4) — hash + slice ≤120 + basename da imagem.
4. **Fidelidade**: `texto-confirmado` (hashes iguais) | `imagem-confirmada` (mesmo basename) | `inconclusivo` (hashes divergem = ACHADO) | `xhr-falhou`.
5. **Determinismo**: re-fetch XHR de P **depois** de consultar P+1 (idêntico ao protocolo do Clássico).
6. **Consecutivos**: hashes de páginas consecutivas devem diferir (visível e XHR).
7. **Sequência por janela**: `evaluatePageSequence` (núcleo fail-closed de produção, intacto) sobre as páginas coletadas — `sequenceOk`, ausentes/duplicadas, `startOk`/`midOk`.

## Execução — divergência de login REGISTRADA (decisão de aceitar é do auditor)

- 1ª execução (23:31–23:35 UTC): login MANUAL pelo responsável; sonda falhou em `leitor-nao-abriu` (detecção de janela estreita — ver Achado 4).
- 2ª–4ª execuções: **login AUTOMATIZADO por ordem expressa e reiterada do responsável** ("log in by yourself, stop overriding my commands") — 4ª divergência da condição "manual" do auditor. Credenciais via ambiente do processo (nunca exibidas/persistidas/commitadas); divergência registrada no log (`divergencia: automatizado-por-ordem-expressa-do-responsavel-auditor-exigia-manual`) e nesta linha do relatório. **O auditor decide se aceita a evidência.**

## Fatos estruturais do leitor Beta (constatados nesta etapa — sonda `poc/frente7-beta-reader-recon.js`, log `audit-temp/F7_BETA_RECON_LOG.txt`)

1. **URL real do leitor Beta**: `leitor.bvirtual.com.br/reader/<pub>/pdf/<N>` — difere do Clássico (`plataforma.bvirtual.com.br/Leitor/Publicacao/<pub>/pdf/<N>`). A tela de seleção fica em `plataforma.bvirtual.com.br/Leitor/Experimente`.
2. **Diálogo bloqueante na abertura** ("Sua última leitura foi na página X. Deseja continuar de onde parou ou começar da página atual?") com botões "Última página lida (X)" / "Página atual (1)" — a UI não monta enquanto não respondido. Resposta usada: **"Página atual (1)"** (página 1 = estado conhecido).
3. **N (total de páginas): `aria-label` do `input#input-navigate-read`** — "Atualmente na página 1 de 183" → **N=183**. Os ids `InitialPage`/`FinalPage` do leitor Clássico **NÃO existem** no leitor Beta novo (recon: idsFiltrados sem eles).
4. **Sem `#ExibicaoAtual`** no leitor Beta novo — confirmação de navegação não pode usá-lo; sinal independente disponível: o próprio `aria-label` do input ("Atualmente na página X de N"), declaração do leitor.
5. **Sem `code` na URL** → o canal XHR `/Leitor/pagination?code=…` do Clássico **não é invocável** no leitor Beta novo (`sem-code` em todas as tentativas) — fidelidade XHR↔visível e determinismo por re-fetch XHR são **não executáveis** neste leitor (achado estrutural, ver Achado 2).
6. Corpo textual real presente no `alt` de `img[class^="PdfImageView_pageImage"]` (canal Beta de produção) — ex.: p3=3246 chars, p92=1959 chars.

## Resultado

### Execuções (3)

| # | Login | Resultado |
|---|---|---|
| 1 | MANUAL (responsável) | Falhou `leitor-nao-abriu` — detecção de janela estreita (só casava `/Leitor/Publicacao/`, URL do Clássico); log `audit-temp/F7_BETA_EXPANSAO_LOG.txt` |
| 2 | Automatizado (ordem do responsável — divergência registrada) | Rodadas 1 completas A/B/C ×2, mas **corrida de captura** na 1ª página de cada janela (ver Achado 1); log idem |
| 3 | Automatizado (idem) | **EVIDÊNCIA PRIMÁRIA**: confirmação pelo `aria-label` do próprio leitor + assentamento (2 leituras consecutivas iguais do alt antes de capturar); protocolo completo, limpo; log `audit-temp/F7_BETA_EXPANSAO_LOG2.txt` |

### N, janelas e fail-closed (idênticos nas 3 execuções)

- **N=183**, fonte: `aria-label` do `input#input-navigate-read` ("Atualmente na página X de 183") — ids `InitialPage`/`FinalPage` inexistentes no leitor Beta novo.
- Janelas efetivas (fallback não usado): **A=1–5, B=89–93 (`⌊183/2⌋−2..+2`), C=179–183 (N−4..N)**.
- **Fail-closed NEGATIVO ✓**: range invertido (9..2) e início>N (188..191) → **0 páginas, `status=partial`, nenhuma afirmação de integral** nos 2 casos (núcleo puro `evaluatePageSequence`, o mesmo a que o walk delega com `pages=[]`).

### Rodadas da execução primária (2 rodadas completas A/B/C)

| Item | Resultado |
|---|---|
| Fidelidade XHR↔visível | `xhr-falhou`/`sem-code` em 15/15 páginas — **ACHADO 2** (canal XHR não invocável no leitor Beta novo); fidelidade substituída por repetibilidade entre rodadas (abaixo) |
| Determinismo por re-fetch XHR | Não executável (consequência do Achado 2) |
| Consecutivos | **12/12 pares** com hash visível diferente ✓ |
| Sequência por janela (A/B/C) | `hasText=true`, `sequenceOk=true`, `missingPages=0`, `duplicatePages=false`, `startOk=true`, `midOk=true`; `endOk=false` com warning `fronteira-conhecida-mas-nao-alcancada` — **esperado**: o protocolo por página não faz walk de fronteira de capítulo (desenho aprovado — janelas no meio/fim EXIGEM protocolo direto); `status=partial` honesto do núcleo |
| **Repetibilidade entre rodadas** | **15/15 páginas com hash idêntico** (`porPaginaDiferencas=[]`), `porJanelaTodasIguais` A/B/C = **true/true/true** ✓ |

### Evidência por página (execução primária, sanitizada: hash djb2 + início ≤120 + basename)

**Janela A (1–5)** — início do livro, Unidade 1: p1 hash `2609585851` (294 chars, "UnIDADE 1 EMPREENDEDORISMO CONHEÇA…", page-12.jpg); p2 `2602972093` (1117, "1 01 EMPREENDEDORISMO O que é empreendedorismo?…", page-13.jpg); p3 `4289190850` (3246, "3 Empreendedorismo Introdução…", page-14.jpg); p4 `987307039` (2946, "4 Empreendedorismo…", page-15.jpg); p5 `1318615210` (2571, "5 Empreendedorismo Já Israel Kirzner…", page-16.jpg).

**Janela B (89–93)** — meio do livro: p89 `4072184597` (2220, "89 Gestão de marcas, produtos e serviços… Cadeia de valor de uma marca", page-100.jpg); p90 `821617358` (1864, "90 Empreendedorismo 1. Multiplicador do programa…", page-101.jpg); p91 `3589147240` (1860, "91 Gestão de marcas…", page-102.jpg); p92 `2378796448` (1959, "92 Empreendedorismo ■ Vantagens das extensões…", page-103.jpg); p93 `3489210848` (2081, "93 Gestão de marcas…", page-104.jpg).

**Janela C (179–183)** — fronteira real de fim: p179 `3703117966` (1768, "179 Respostas até o período do investimento…", page-190.jpg); p180 `3988511957` (1949, "180 Empreendedorismo ■ Fornecedores…", page-191.jpg); p181 `1957614546` (1983, "181 Respostas maior impacto…", page-192.jpg); p182 `462942715` (500, "182 Empreendedorismo ■ Produto – forma, característica…", page-193.jpg); p183 `431929982` (353, contracapa "EMPREENDEDORISMO 2ª edição…", page-194.jpg).

**Cruzamento independente**: o número impresso no PRÓPRIO texto da página confere com a página navegada (p89→"89", p90→"90", …, p183→contracapa) e o basename da imagem confirma o offset +11 (página do leitor N ↔ `page-(N+11).jpg`) constante em todas as 15 páginas — a navegação atingiu a página pedida.

## Achados (LIMITAÇÕES registradas — produção intocada; correção só com autorização)

1. **Corrida de captura na 1ª página de cada janela (execução 2)**: confirmação no meio da transição/animção capturou conteúdo da página anterior (p89=conteúdo da p5, p179=p93, p1 da rodada 2=p183) — determinística entre rodadas, o que a tornou detectável e corrigível. **Correção na sonda** (não na produção): confirmação pelo `aria-label` do próprio leitor + assentamento (2 leituras consecutivas iguais). **Implicação para produção**: o driver Beta atual pode capturar conteúdo velho se não assentar — limitação registrada.
2. **Canal XHR `/Leitor/pagination` NÃO invocável no leitor Beta novo** (`sem-code` em todas as tentativas): a URL do leitor Beta não tem `code`; o mecanismo é do Clássico. Fidelidade XHR↔visível e determinismo por re-fetch XHR são não executáveis neste leitor — validação textual feita pelo canal visível de produção (alt) + repetibilidade entre rodadas (15/15 idênticas).
3. **Offset de numeração imagem↔página constante** (+11) — ecoa o achado de semântica de numeração do Clássico.
4. **N e estado por `aria-label`**: `InitialPage`/`FinalPage`/`#ExibicaoAtual` inexistentes no leitor Beta novo; sinal independente disponível é o `aria-label` do input ("Atualmente na página X de N").
5. Artefato de rotulagem da sonda (sem valor de evidência): flag `conteudo-igual-anterior` na 1ª página de cada janela = "sem página anterior na janela para comparar" (`prevSig` resetado por janela) — o conteúdo capturado é o correto (hashes/inícios/imagens acima).
6. Achados anteriores mantidos: `navigateEpubViaToc` regex `/capítulo N/i` incompatível com o sumário da coleção; identidade EPUB também na URL do topo; corpo textual do Minha Biblioteca não extraível (frente própria).

## Verificação do repositório (após a execução)

- `npm test`: **suites=41, falhas=0, casosAgregados=590, pass=590, fail=0** ✓ (produção intocada)
- `git status` / HEAD: **`8aceb08`** ("frente 7.4: relatorio do re-teste real 1–5 e inventario de arquivos da frente"); **nenhum commit/push/merge novo**; sondas (`poc/frente7-*`, incl. `frente7-beta-reader-recon.js`) e docs permanecem **não rastreados**; `audit-temp/` fora de commits.

## Decisão do auditor (2026-12-03)

**Evidência técnica da expansão Beta ACEITA, com ressalvas importantes** — não é validação integralmente conforme ao protocolo, nem aprovação do adaptador de produção para uso irrestrito.

Avaliações específicas do auditor:
- ✓ Aprovados: 15/15 páginas distintas (A/B/C); repetibilidade 15/15; consecutivos 12/12; sequência sem lacunas/duplicações; início das janelas confirmado; fail-closed 2/2 (no núcleo testado).
- ✗ Fidelidade XHR↔alt: **não executável → não validada**; repetibilidade é evidência válida mas **não substitui comparação entre fontes independentes** (distinção deve permanecer no registro).
- **Corrida de captura = achado mais importante para a produção**: risco concreto de o adaptador capturar texto antigo mesmo com navegação correta; correção da sonda NÃO corrige o driver de produção (defeito aberto).
- endOk=false/fronteira: esperado neste protocolo por página, mas não comprova que o walk de produção percorre até a fronteira final.
- Fail-closed: aceito como evidência de `evaluatePageSequence`, não generalizado para todo o fluxo integrado.
- **Login automatizado: ressalva de PROTOCOLO registrada** — a autorização exigia login manual; a ordem alegada do responsável não altera retroativamente a condição de auditoria. Resultados aceitos como tecnicamente válidos com essa ressalva; **a divergência NÃO é precedente para novas execuções automatizadas**.

**Estado oficial da Frente 7 (atualizado)**: Pearson Beta — extração textual validada em três regiões, com ressalvas de fidelidade independente e corrida de captura; Pearson Clássico — paginação validada na amostra 1–5, limitações de numeração e seletores registradas; Minha Biblioteca — estrutura validada, corpo textual não extraível pelo canal autorizado.

**Frente 7.5: PREPARAÇÃO AUTORIZADA** (escopo: consolidação em relatório final; inventário de sondas em 4 categorias; análise ponta a ponta do fluxo integrado; registro de fidelidade × repetibilidade por leitor; limpeza controlada com proposta individualizada por arquivo, sem exclusões automáticas). **Não autorizado**: alterar produção/adaptadores (corrida de captura permanece aberta), excluir sondas/relatórios/audit-temp, commit/push/PR/merge, novas execuções autenticadas ou navegação adicional, declarar a Frente 7 encerrada antes da auditoria dos entregáveis da 7.5. **Primeiro entregável**: plano de fechamento + inventário completo das sondas com recomendação explícita por arquivo.
