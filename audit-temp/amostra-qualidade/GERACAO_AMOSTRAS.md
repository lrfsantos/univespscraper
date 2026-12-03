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

| Arquivo | Recurso | Leitor | Status | Páginas |
|---|---|---|---|---|
| `amostra-beta-adm270-s1-unidade1.md` | 263475 (mod/lti) | Beta (leitor.bvirtual) | integral | ver cabeçalho |
| `amostra-beta-adm270-s2-unidade2.md` | 263486 (mod/lti) | Beta (leitor.bvirtual) | integral | ver cabeçalho |

Cada arquivo traz no cabeçalho: commit do extrator, corrida (UNIVESP_OUT), URL de
origem, intervalo declarado pelo AVA, attempts sanitizados do walk e status. São
as primeiras amostras do texto Beta capturado pelo pipeline F8.
