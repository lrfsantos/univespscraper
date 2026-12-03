# Validação autenticada — Frente 7: Minha Biblioteca (EPUB), `readEpubActiveDocument` (plano aprovado com ajustes)

Data: 2026-12-02 · Prioridade 2 autorizada pelo auditor · Sonda: `poc/frente7-minha-biblioteca.js` (não rastreada); diagnósticos: `poc/frente7-mb-diag.js`, `poc/frente7-mb-nav-diag.js`, `poc/frente7-mb-content-diag.js` (não rastreadas).

## Recurso (fixado pelo auditor)

| Item | Valor |
|---|---|
| Recurso | **D18491 S5 — `Texto-base - Ética profissional`** (Antônio Lopes de Sá, ISBN 9788597021653) |
| URL observada (histórico Frente 6, CAP-F6-MB-01) | `app.minhabiblioteca.com.br/reader/books/9788597021653/pageid/42` → mudou para `epubcfi/6/2[...]` |
| Volume | 291 páginas |
| Descoberta do recurso | dinâmica — **achados**: (1) o recurso S5 é **`mod/url` id=86090** no curso **18491 LEGADO_SOC100** (não é LTI); (2) a página intermediária exibe "Clique em X para abrir o recurso" com a frase dividida entre elementos; (3) o link real do recurso é a **ponte SSO `acesso.univesp.br/login_mb?bookUrl=…&pageid=…`** (target=null → mesma janela) — o primeiro `<a>` com o mesmo título é o crumb auto-referente (`/mod/url/view.php?id=86090`); a sonda seleciona o âncora pelo href da ponte e clica (nunca constrói URL) |

## Condições da execução (obrigatórias, impostas pelo auditor)

| Item | Valor |
|---|---|
| Login | **exclusivamente manual** (condição vigente do auditor) — **executado automatizado: DIVERGÊNCIA DE PROTOCOLO REITERADA**, por ordem expressa do responsável ausente ("faça login você mesmo pois estou saindo de casa e não poderei ajudar"); credenciais de `login.env`, nunca exibidas/persistidas; decisão de aceitar é do auditor |
| Endpoints | nenhum endpoint interno novo; nenhum download direto |
| OCR/DRM | nenhum OCR externo; nenhum contorno de DRM ou proteção |
| Produção | **nenhuma alteração** (defeitos = achados; correção só com autorização) |
| Persistência | nenhum texto integral em log/relatório/git — hashes + slices ≤120 chars |
| Limites | capítulo 1 completo; navegação ao capítulo 2 **com limite** (identidade/heading/CFI apenas — para ao obter a evidência estrutural) |
| HEAD | `8aceb08` (nenhum commit novo) |

## Protocolo (aprovado, com ajustes do auditor)

- **(a) Estado inicial do leitor**: identidade EPUB do documento ativo (`readEpubActiveDocument`: doc/idref/docPath), `reliable`/`ambiguous`.
- **(b) Evidência de conteúdo corporal**: texto com estrutura de corpo (blocos longos ≥200 chars, parágrafos médios) — **não** título/autor/índice/posição.
- **(c) Três observações de determinismo**: O1 captura no cap. 1; O2 re-leitura imediata; O3 re-leitura **após navegação controlada** (cap. 2 → retorno ao cap. 1). Comparações: hash normalizado do texto + ordem dos blocos.
- **(d) Ordenação**: hashes por bloco, sequência consistente entre observações.
- **(e) Limite estrutural**: navegação ao capítulo 2 com mudança observável de identidade (doc/idref/CFI) + heading (slice ≤120 chars); **parada imediata** após a evidência — nada do capítulo 2 além disso.
- **Adaptador de produção** (caminho real): `extractEpubViaAdapter` com `expected {chapter: 1}` — multi-documento com dedup, sincronização documental, validação estrutural (manifest/spine/nav quando acessível).
- **Classificação honesta** (sugestão da sonda; decisão final do auditor): `extracao-textual-validada` (corpo real acessível e verificável) | `extracao-estrutural-validada` (só metadados/CFI/índice/limites) | `nao-extraivel` (corpo indisponível no canal autorizado) — **não transformar validação estrutural em sucesso de extração textual**.

## Fatos estruturais do leitor Minha Biblioteca (diagnósticos sanitizados)

- **Cadeia real até o leitor funciona**: curso 18491 → `mod/url` 86090 → página intermediária → ponte SSO `acesso.univesp.br/login_mb` (clique real) → **`app.minhabiblioteca.com.br/reader/books/9788597021653/pageid/42`** — o MESMO caminho da observação manual da Frente 6 (CAP-F6-MB-01).
- **O sumário do leitor é acessível**: botão "Sumário" abre drawer com "Expandir tudo" e as **entradas reais do livro**: "Parte I – ELEMENTOS DE ÉTICA 1", "Introdução geral e primeira concepção de ética 2", "Ética como doutrina da conduta humana 11", … , "Bibliografia 287".
- **Este livro NÃO usa a nomenclatura "Capítulo N"** — o seletor de produção `navigateEpubViaToc` (regex `/capítulo N/i`) não casa com nenhuma entrada (achado; produção intocada).
- **A URL do TOPO do leitor carrega a identidade EPUB** (`/reader/books/9788597021653/epubcfi/6/2[…vnd.vst.idref=html0]!/4/2/2@<pos>`) e muda de POSIÇÃO quando se clica no sumário — mas o canal de produção `readEpubActiveDocument` só casa frames `jigsaw…/epub/OEBPS/Text/*.xhtml` e descarta o frame do app (achado; produção intocada).

## Resultado (sonda principal 19:37/19:45 UTC; diagnóstico de conteúdo 19:53 UTC — EXECUÇÃO COMPLETA)

**Extração ESTRUTURAL validada; corpo NÃO extraível no canal autorizado (DOM/frames) — classificação honesta:**

- **Estado inicial** (canal de produção `readActive`): `cover.xhtml`, `doc=cover`, `idref=html0`, **`reliable=true`, `ambiguous=false`** — a sinalização estrutural C2 funciona no leitor real. (Canal app-frame: 1349 chars = somente chrome do leitor.)
- **Navegação por sumário (cliques reais)**: "Introdução geral e primeira concepção de ética 2" → "Ética como doutrina da conduta humana 11" → retorno; a **posição epubcfi da URL muda** (`!/4/2/2@51:2` ↔ `@52:45`) — o leitor responde à navegação.
- **Determinismo (3 observações)**: O1=O2=O3 (mesmo hash, mesma ordem de blocos) — determinístico, porém tomado sobre o chrome do leitor (o corpo não está no DOM); **não é evidência de conteúdo**.
- **Cap. 2 limitado**: executado (clique real, entrada "Ética como doutrina da conduta humana 11" registrada, posição da URL mudou) porém **sem mudança de idref**; nada além de identidade/heading/posição foi capturado (limite respeitado).
- **Adaptador de produção**: **`inaccessible`** (`retry-navegacao-sem-conteudo`) — causas: seletor TOC `/capítulo N/i` não casa com este livro (nomenclatura por tópicos) + canal de frames não observa o corpo. Registro honesto; produção intocada.

### Diagnóstico final de conteúdo (sem filtro de URL — todos os frames, shadow DOM, iframes filhos)

| Frame | Papel observado | Texto |
|---|---|---|
| `app.minhabiblioteca.com.br/reader/…/epubcfi/…` (janela principal do leitor) | chrome do leitor (botões/labels) | 323 chars, 1 bloco — sem corpo |
| `jigsaw…/mosaic/wrapper.html` (painel de conteúdo, visível 656×409) | wrapper do conteúdo | **0 chars**, 1 shadow root, 0 chars no shadow |
| `jigsaw…/mosaic/provider.html` (oculto 0×0) | bridge/provider | 0 chars |
| `jigsaw…/books/…/epub/OEBPS/Text/cover.xhtml` | único frame de documento | **0 chars** (capa — esperado), shadow 23 chars |
| `app…/reader/…/epubcfi/…` (iframe 1×1 px) | pixel de tracking | 0 chars |

- **Conclusão honesta (b)**: em NENHUM canal autorizado (innerText de janelas/frames, shadow roots, iframes filhos) o corpo do livro foi observável — **reproduz e aprofunda o achado histórico da Frente 6** ("corpo renderizado em iframe, len=0 no DOM; foi possível confirmar a abertura do livro e o pageid, não o texto página a página"). O conteúdo provavelmente renderiza fora do DOM-texto (canvas/imagem/JS privado) — investigar isso exigiria canal não autorizado (endpoint interno novo/OCR), **não feito**.
- **Classificação final sugerida**: **`extracao-estrutural-validada`** (identidade epubcfi/idref, sumário navega, limites observáveis) + **`nao-extraivel` para o corpo** no canal autorizado — **não transformar a validação estrutural em sucesso de extração textual** (decisão final do auditor).

### Achados técnicos (produção intocada — correção só com autorização)

1. **Recurso S5 é `mod/url` (id=86090), não LTI**, aberto via ponte SSO `acesso.univesp.br/login_mb` — o link real está numa frase com texto dividido entre elementos (o helper da Frente 1 casa a frase inteira dentro do `<a>`).
2. **`navigateEpubViaToc` (produção) usa regex `/capítulo N/i`** — este livro (e provavelmente a coleção) não usa "Capítulo N" (usa Partes/tópicos com numeração de página); navegação de produção impossível para este livro.
3. **`readEpubActiveDocument` (produção) só casa frames `/epub/OEBPS/Text/`** do jigsaw; a identidade do documento ativo também vive na URL do TOPO (`epubcfi/…[vnd.vst.idref=…]`) e o texto nunca chega ao DOM-texto — o canal de produção observa identidade da capa apenas.
4. Nenhuma alteração de produção foi feita; `npm test` verde (abaixo).

## Decisão do auditor (2026-12-02, após submissão)

- **Evidência técnica: ACEITA, COM RESSALVA** — a execução não cumpriu a exigência de login exclusivamente manual (ordem expressa do responsável ausente, divergência declarada); aceita como resultado da investigação, **não como validação conforme ao protocolo**; não será exigida repetição integral por essa divergência; **próximas validações autenticadas voltam a exigir login manual**.
- **Classificação: APROVADA** — navegação/identidade estrutural validadas; corpo não extraível pelos canais autorizados. **Ressalva que deve permanecer explícita**: as três observações de "determinismo" produziram hashes idênticos **sobre o chrome do leitor** — aceita-se a estabilidade do chrome, mas **o determinismo do conteúdo textual NÃO está validado**.
- **Achados de produção: REGISTRAR COMO LIMITAÇÕES** (sem correção nesta etapa): (1) regex `/capítulo N/i` incompatível com o sumário da coleção; (2) identidade EPUB também presente na URL do topo; (3) corpo textual ausente nos canais examinados → manter `inaccessible`. Correções não resolvem a ausência do corpo; não criar aparência de progresso. **Não autorizado**: endpoints internos adicionais, mecanismos privados do leitor, contorno de DRM.
- **Próxima frente: plano da expansão controlada do Beta AUTORIZADO para preparação** (execução aguarda aprovação) — `docs/PLANO_EXPANSAO_BETA.md`.
- **Sondas/diagnósticos: sem commit** — três categorias (regressão = candidatos; diagnósticas reutilizáveis = avaliação posterior; autenticadas/temporários = fora do Git); nada excluído automaticamente; inventário conjunto na consolidação da Frente 7.
- **Estado oficial da Frente 7**: Pearson Beta — extração textual validada (amostra 1–5); Pearson Clássico — paginação validada (amostra 1–5); Minha Biblioteca — estrutura validada, corpo não extraível. HEAD permanece `8aceb08`; nenhum novo commit/push/merge autorizado.

## Verificação do repositório (após a execução)

- `npm test` completo: **41 suítes / 590 casos / 0 falhas**.
- HEAD: `8aceb08` — **nenhum commit novo; nenhum arquivo de produção alterado** (`git status`: apenas docs e sondas não rastreados + `audit-temp/` regenerado).
- Sondas/diagnósticos desta frente (não rastreados): `poc/frente7-minha-biblioteca.js`, `poc/frente7-mb-diag.js`, `poc/frente7-mb-nav-diag.js`, `poc/frente7-mb-content-diag.js`.
- Relatório permanece **não rastreado** até aprovação do auditor.
