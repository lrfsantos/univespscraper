# AMOSTRA DE QUALIDADE — SAÍDA REAL DO EXTRATOR (TEMPORÁRIO)

**Finalidade:** avaliação da QUALIDADE DO TEXTO EXTRAÍDO pelo auditor (F8+). Upload
temporário autorizado pelo responsável do projeto (2026-12-03). **Remover após a
avaliação** — conteúdo acadêmico UNIVESP (direitos das editoras/autores); o repositório
é público.

**Procedência:** execução REAL de 2026-11-15 (sessão autenticada, worktree antigo
`univespscraper`), saída integral copiada de `UNIVESP_materiais_20261115/saida/` e
`univespscraper/output/`. Nenhum arquivo foi editado — bytes originais (UTF-8).

**Contexto honesto:** esta execução é anterior a várias correções do extrator — os
status do `EXTRACTION_REPORT.md` (ex.: falhas ENOENT em vídeos) refletem o código de
então (causa raiz corrigida depois; ver branch). A amostra serve para julgar o TEXTO
extraído (integridade, encoding, estrutura, metadados), não o estado atual de cobertura.

## Arquivos

| Arquivo | Origem | O que mostra |
|---|---|---|
| `amostra-leitura-adm270-s2-r6.md` | ADM270 S2, leitura (livro digital, cap. 2) | texto corrido longo (47 KB), metadados de cabeçalho |
| `amostra-leitura-adm270-s1-r13.md` | ADM270 S1, leitura | segundo livro de leitura (46,9 KB) |
| `amostra-leitura-soc200-s2-r3.md` | SOC200 S2 | disciplina diferente (8,3 KB) |
| `amostra-estudo-adm290.md` | ADM290 (produto final "estudo") | material consolidado gerado a partir das extrações |
| `EXTRACTION_REPORT.md` | ADM270 (raiz) | statuses honestos por recurso (integral/partial/inaccessible/unsupported) |
| `EXTRACTION_QA.md`, `INDEX.md` | raiz da saída | auto-QA e índice da execução |

**Sanitização:** verificação prévia por `code=|token|password|senha|login=` — nenhum
achado real (única ocorrência é a palavra "senha" dentro de exercício didático, arquivo
não incluído por precaução). Sem credenciais, sem URL assinada.
