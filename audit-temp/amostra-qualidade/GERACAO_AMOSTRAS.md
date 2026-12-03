# Geração e rastreabilidade das amostras

## 1. Amostras antigas (15/11/2026) — DUPLICAÇÃO EXPLICADA

`amostra-leitura-adm270-s1-r13.md` e `amostra-leitura-adm270-s2-r6.md` vieram de uma
corrida de PRODUÇÃO ANTERIOR à F8 (extrator 1.0.0, commit "desconhecido", data de
extração 15/11/2026, formato EPUB — não o leitor Beta em PDF da F8).

**Duplicação encontrada pela auditoria (idêntica em 100%):** os dois arquivos contêm
EXATAMENTE os mesmos **45.326 caracteres** de conteúdo acadêmico, começando em
`[DOC Text/chapter01.xhtml]` — **o Capítulo 1** de um EPUB (referências KOFMAN no fim).

**Causa (defeito pré-F8, corrida de captura):** nenhum dos dois recursos poderia
produzir esse corpo:

- `s1-r13` — recurso 263483 = "Live com facilitador" (sessão ao vivo; não tem capítulo de livro);
- `s2-r6` — recurso 263487 = Chiavenato **Capítulo 2** (o corpo é o Capítulo **1**).

O extrator antigo carregava um **buffer stale do livro anterior** e o gravou nos
arquivos dos recursos seguintes — a "corrida de captura" que a F8 atacou. Os status
honestos da corrida antiga (`partial` / `not_found`) já sinalizavam que aqueles arquivos
não eram extração confiável dos recursos correspondentes.

**Correção:** os dois arquivos foram REMOVIDOS da amostra. Eles são artefatos do
extrator antigo (com o defeito que a F8 corrigiu) e não podem validar nem a F8 nem a
qualidade atual. As amostras `soc200` e `adm290` permanecem (páginas HTML/EPUB de
qualidade aprovada, com as ressalvas já registradas).

## 2. Amostras novas — texto Beta pós-F8 (esta entrega)

Geradas pela corrida completa do curso no extrator ATUAL (pós commits `63716c0`/`136a356`,
leitor Beta novo `leitor.bvirtual.com.br`, captura PDF com walk F8, assentamento
posicional e fail-closed):

| Arquivo | Recurso | Leitor | Status | Janela extraída |
|---|---|---|---|---|
| `amostra-beta-adm270-s1-unidade1.md` | 263475 (mod/lti) | Beta (leitor.bvirtual) | integral | p.1-28 (fronteira 29 confirmada) |
| `amostra-beta-adm270-s2-unidade2.md` | 263486 (mod/lti) | Beta (leitor.bvirtual) | integral | p.29-66 (fronteira 67 confirmada) |

Cada arquivo traz no cabeçalho: commit do extrator, corrida (UNIVESP_OUT/runId), URL de
origem, status, **intervalo extraído (pouso do LTI + fronteira confirmada no sumário),
attempts sanitizados do walk** e observação de conteúdo. Nota registrada: a janela 29-66
da amostra S2 é a que o sumário do PRÓPRIO livro atribui à entrada "Unidade 2"
(unidade dividida em 2 partes, 1ª parte começa na p.29, que é também o pouso do LTI);
as páginas 29-~41 contêm o fechamento editorial da Unidade 1 — a janela segue a
divisão do livro, não o rótulo do recurso no AVA. Os attempts completos por recurso
estão nos logs das corridas (`audit-temp/diag8_out.txt`, `diag11_out.txt`) e nos
RECORDS.json das corridas em `C:\Users\luiza\Documents\univesp-f8-run{9,11,12,13,14}`.

## 4. ENCERRAMENTO (2026-12-03, final)

F8 ENCERRADA com ACEITE FINAL do auditor: "F8 tecnicamente aprovada e a qualidade
textual do Beta suficientemente validada para o escopo do projeto... As limitações
remanescentes estão identificadas e classificadas honestamente; não justificam
prolongar a frente nem exigir outra corrida. Pode encerrar."

Todas as pendências resolvidas: duplicação S1/S2 (resolvida), partials S3/S5
(verificados, conteúdo confinado à janela), janela S2 29-66 (justificada por
evidências independentes — TOC do livro + pouso LTI), persistência vetoada
(corrigida 136a356), flake de renderização (corrigida 4c37d3f), repetibilidade
run12/run14 (confirmada). Bateria final: 42 suítes, 605 casos, 0 falhas.

Após o aceite, os arquivos com conteúdo acadêmico foram removidos deste diretório
conforme autorização (preservando os relatórios sanitizados e a rastreabilidade).
