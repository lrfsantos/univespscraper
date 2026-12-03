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
