# Frente 7 — Minha Biblioteca (EPUB): plano de validação de `readEpubActiveDocument` (rascunho para aprovação do auditor)

Data: 2026-12-02 · Prioridade 2 na ordem do auditor (após Pearson Clássico) · **Rascunho — nada executado; aguarda a aprovação do plano e a conclusão da frente do Clássico.**

## Objetivo (definido pelo auditor)

"Verificar se a implementação consegue extrair **texto efetivo do documento** — e não apenas título, autor, índice ou posição EPUB."

## O mecanismo atual (sem alterações)

`src/extract/books.js`:
- `readEpubActiveDocument(app)` (~L376): varre frames cuja URL casa com `EPUB_CONTENT_RE`; exige **identidade confiável** (doc/idref/caminho EPUB); lê `document.body.innerText`; desambiguação por identidade única → URL da janela do leitor → único frame com ≥500 chars; **ambíguo ⇒ `reliable:false`** (consumidor não pode tratar como ativo único).
- `navigateEpubViaToc(app, chapter)` (~L419): navega pelo sumário acessível ("Acesse Capítulo N …").
- `confirmEpubBoundaryDecision` (~L443): limite estrutural do capítulo = **mudança de identidade** do documento ativo (doc/idref) ao navegar para N+1; heading é confiança extra, não exigência.
- Validação estrutural do pacote: `applyEpubStructuralValidation` + `src/extract/epub-structure.js`.

## Riscos conhecidos (histórico da Frente 6 / auditoria 2026-11-05)

1. Carregamento do frame **não-determinístico** (às vezes o frame não carrega a tempo).
2. UA obrigatório de Chrome (já configurado em `electron/browser.js` — rejeição "navegador não compatível").
3. Associação CFI→página ainda sem prova (investigação).
4. Resultado histórico (Chiavenato integral 45.267 chars) registrado mas **não reproduzível no estado atual** — este teste reconstitui a prova.

## Protocolo proposto (login manual; escopo mínimo)

1. **Sonda autenticada com LOGIN EXCLUSIVAMENTE MANUAL** (padrão das sondas atuais; não lê credenciais; `bringToFront`).
2. **Recurso**: um único EPUB da disciplina — proposto **Chiavenato, Capítulo 1** (o mesmo do resultado histórico; id do recurso a fixar antes da execução — em aberto para o auditor). **Sem livro inteiro; sem outros recursos.**
3. **Prova de texto efetivo** (núcleo): após `navigateEpubViaToc('1')` + `readEpubActiveDocument`:
   - (a) texto presente (`reliable:true`, `ambiguous:false`), tamanho plausível;
   - (b) **corpo, não front-matter**: presença do heading do Capítulo 1 + heurística `noNonsense` + ausência de padrões de índice/autor/posição;
   - (c) **evidência independente**: navegar de novo ao capítulo pelo sumário e re-ler — texto idêntico (hash normalizado) ⇒ carregamento determinístico (risco 1 testado com N repetições);
   - (d) **limite estrutural**: navegar ao Capítulo 2 e confirmar a mudança de identidade do documento — SEM extrair o texto do Capítulo 2 (escopo: identidade/heading apenas);
   - (e) comparação com o histórico (45.267 chars): tamanho e início/fim plausíveis (trechos ≤120 chars).
4. **Sanitização**: hashes + trechos ≤120 chars; nenhum texto integral em log/relatório; nenhuma credencial/code/URL assinada.
5. **Sem alterações de produção** (defeitos encontrados → achado + correção só com autorização, como no Clássico).
6. **Relatório**: `docs/VALIDACAO_FRENTE7_MINHA_BIBLIOTECA.md` (novo; não rastreado até autorização).

## Em aberto para o auditor

1. Confirma o recurso (Chiavenato Cap. 1) e o id do LTI a usar?
2. Quantas repetições da re-leitura para o teste de determinismo (proposto: 3)?
3. A confirmação do limite (item 3d) pode navegar ao Capítulo 2 **apenas para identidade/heading** (sem ler o corpo), ou prefere validar o limite por outro sinal?
