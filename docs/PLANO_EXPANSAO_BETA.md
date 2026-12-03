# Plano — Frente 7, etapa 3: Expansão controlada do Pearson Beta (amostra por partes do livro)

Status: **APROVADO PARA PREPARAÇÃO pelo auditor (2026-12-02) — EXECUÇÃO AGUARDA APROVAÇÃO DESTA PROPOSTA.**

## 1. Objetivo

Verificar se a extração do **Pearson Beta** permanece correta em **diferentes partes do mesmo livro** — não apenas nas primeiras páginas (o resultado 5/5 das páginas 1–5 é **referência, não garantia universal**).

## 2. Referência (frente anterior)

- Recurso **ADM270** (`mod/lti/launch.php?id=263475`), leitor **Beta preferido** explicitamente, fallback ao Clássico **proibido** nesta etapa.
- Re-teste real 1–5: 5/5 páginas com texto real (11987 chars), `fronteira=29 navegacao-confirmada`, `evaluatePageSequence` integral — usado como **controle de comparabilidade** (mesma sonda, mesmo protocolo, outro ponto do livro).
- Mecanismos de produção (intocados): walk Beta via `readPageAlts` (texto visível em `img[class^="PdfImageView_pageImage"]` alt) + `fetchPaginationPage` (XHR `/Leitor/pagination`, com proteções §4) + `evaluatePageSequence`.

## 3. Amostra controlada — mais de um intervalo, com justificativa (AJUSTES DO AUDITOR APLICADOS)

**Descoberta do total de páginas N**: lido do DOM do leitor (`InitialPage`/`FinalPage`, campos presentes no leitor — reconhecimento Frente 7). Se indisponível, fallback: N=291 documentado (não é do recurso em teste — tratar como desconhecido e usar janelas fixas).

| Janela | Páginas | Justificativa |
|---|---|---|
| **A — controle (REEXECUTADA)** | 1–5 | **Controle contemporâneo** das janelas B e C — o auditor determinou re-execução: a evidência anterior não substitui esta execução (mesmo protocolo, mesmas condições da expansão) |
| **B — meio** | `⌊N/2⌋−2 … ⌊N/2⌋+2` (5 páginas) | Meio do livro: exercuta a numeração/OCR/template em outra região; captura de índice/folha ≠ início |
| **C — fim (AJUSTADA)** | **`N−4 … N`** (5 páginas) | Últimas páginas + **fronteira REAL de fim** do livro (ajuste do auditor: N−6..N−2 deixaria as últimas duas páginas de fora) |

- Total: **15 páginas DISTINTAS ≈ 5% do livro** — amostra suficiente para a pergunta (dependência de posição) sem extração integral. **Precisão (auditor)**: o teto de 15 refere-se às **páginas distintas**; as segundas passadas de determinismo e as duas execuções completas são **observações adicionais das MESMAS páginas**, não autorização para ampliar a amostra.
- **Validação de limites**: se as janelas se sobrepuserem em livros pequenos, evitar páginas repetidas; **se N não permitir três janelas distintas de 5 páginas, registrar a limitação e NÃO inventar intervalos**.
- **Amostra fixa se N indisponível**: A=1–5, B=143–147, C=287–291 (assumindo N≈291 do histórico; revalidado no início da execução).

## 4. Protocolo por janela (por página P, independente do walk de produção)

1. **Visível**: navegar o leitor até P (mecanismo de navegação já validado na frente 7.4); capturar `alt` da imagem de página visível (texto renderizado) — hash normalizado + slice ≤120.
2. **XHR**: `fetchPaginationPage(P)` (mesmo mecanismo da produção, proteções §4) — hash + slice ≤120.
3. **Fidelidade**: comparar hash(XHR) × hash(alt visível) — divergência = ACHADO (não máscara); classificação por página: `texto-confirmado` | `inconclusivo` | `xhr-falhou`. **Conduta em divergência (auditor)**: registrar página/janela/hashes/trechos sanitizados, classificar como achado **sem forçar sucesso**, **completar as janelas restantes** (mapear se o problema é localizado ou recorrente) — desde que não haja violação de limites/escopo; **NÃO alterar o adaptador durante a execução**; interromper IMEDIATAMENTE apenas ante: navegação fora das janelas, risco de exposição de dados, comportamento inesperado de autenticação, ou qualquer violação do protocolo.
4. **Determinismo**: 2ª passada de re-fetch de P **depois** de consultar P+1 (idêntico ao protocolo do Clássico) — observação adicional da MESMA página.
5. **Consecutivos**: hashes de páginas consecutivas devem diferir (sem resíduo repetido).
6. **Sequência**: `evaluatePageSequence` por janela — ausentes/duplicadas/fronteira.
7. **Fronteira + fail-closed**: início da janela deve bater com a página esperada; o walk deve parar no limite da janela (`maxPages`). **Teste NEGATIVO (auditor — DOIS casos, isolado, só comportamento existente, não autoriza correção de produção)**: (i) **range invertido** (início > fim); (ii) **range fora do total** (início > N). Resultado esperado: **zero páginas extraídas, `status=partial`, nenhuma afirmação de extração integral**.
8. **Repetibilidade (precisão do auditor)**: comparar hashes **entre as duas execuções, por página E por janela** — **qualquer diferença deve ser relatada**, mesmo que a janela pareça correta no conjunto.

## 5. Limites rígidos (impostos)

- **maxPages = 5 por janela; total ≤ 15 páginas DISTINTAS** em toda a execução (as 2 execuções completas e as 2ªs passadas de determinismo são observações das MESMAS páginas — não ampliam a amostra).
- **Nenhuma extração integral**; nenhuma navegação além das janelas; timeouts por janela.
- **Login exclusivamente MANUAL pelo responsável** (condição vigente do auditor; **login automatizado EXPLICITAMENTE PROIBIDO nesta etapa** — a sonda aguarda a sessão autenticada; não lê, não preenche, não armazena credenciais).
- **Nenhum endpoint interno novo**; nenhum OCR; nada de contorno de DRM.
- **Produção intocada** — defeitos = achados; **não corrigir defeitos durante a expansão**; correção só com autorização posterior.
- **Proibido**: commit, push, PR, merge; excluir sondas ou arquivos existentes; alterar `src/`.
- Sanitização: trechos ≤120 chars + hashes + basename de imagem; **nunca** texto integral/credenciais/URL assinada em log, relatório ou git.
- Sonda `poc/frente7-beta-expansao.js` **não rastreada**; relatório `docs/VALIDACAO_FRENTE7_BETA_EXPANSAO.md` **não rastreado** até aprovação.

## 5a. Decisões do auditor sobre as 3 perguntas (2026-12-02)

1. **Janela A**: REEXECUTAR (controle contemporâneo; evidência anterior não substitui).
2. **Fail-closed**: INCLUIR teste negativo — dois casos: range invertido (início > fim) E range fora do total (início > N); esperado: 0 páginas, `status=partial`, nenhuma afirmação de integral; isolado, só comportamento existente.
3. **Divergência de fidelidade**: COMPLETAR as janelas restantes (sem violação de limites), registrar como achado, não forçar sucesso; interromper de imediato apenas ante violação de protocolo/escopo/segurança.

## 6. Entregáveis esperados

- `docs/VALIDACAO_FRENTE7_BETA_EXPANSAO.md`: N descoberto; janelas efetivas; por página (fidelidade XHR↔visível, determinismo, consecutivos); sequência por janela (ausentes/duplicadas/fronteira); fail-closed; repetibilidade entre execuções; falhas/limitações; `npm test` + `git status` + HEAD.
- **Repetibilidade**: 2 execuções completas (mesmo dia) — hashes estáveis entre execuções por janela.

## 7. Perguntas em aberto ao auditor (RESPONDIDAS em 2026-12-02 — ver §5a)

1. **Janela A (controle 1–5)**: re-executá-la para comparabilidade ou considerá-la já validada e gastar as execuções apenas em B e C?
2. **Fail-closed**: incluir um teste NEGATIVO (range invertido, como o achado do Clássico) dentro desta etapa, ou registrá-lo apenas como verificação do comportamento existente?
3. **Se a fidelidade XHR↔alt divergir em alguma região** (meio/fim): parar a execução imediatamente (fail-fast) e relatar, ou completar as janelas restantes para mapear a extensão do problema?
