# Plano de fechamento e consolidação — Frente 7.5

Data: 2026-12-03 · HEAD: `8aceb08` · branch `integration/pearson-ocr-master` (worktree `univespscraper-pearson-ocr`)
Autorização: **PREPARAÇÃO AUTORIZADA** pelo auditor (2026-12-03, chat da auditoria) após aceite da evidência da expansão Beta.

## Escopo autorizado (transcrito da decisão do auditor)

1. **Consolidação**: reunir os resultados de Beta, Clássico e Minha Biblioteca em um relatório final da Frente 7, mantendo separadas **evidências, limitações e ressalvas de protocolo**.
2. **Inventário**: classificar todas as sondas e arquivos em: (a) testes permanentes candidatos a manutenção; (b) sondas diagnósticas reutilizáveis; (c) sondas autenticadas; (d) temporários e artefatos regeneráveis.
3. **Ponta a ponta**: analisar o que já foi efetivamente demonstrado pelo fluxo integrado e o que ainda depende de validação.
4. **Fidelidade e repetibilidade**: registrar claramente quais leitores possuem evidência independente de fidelidade, quais possuem somente repetibilidade e quais não permitem verificar o corpo textual.
5. **Limpeza controlada**: proposta individualizada de destino para cada arquivo, **sem exclusões automáticas**.

## Não autorizado (vigente)

- Alterar código de produção para corrigir a corrida de captura (defeito aberto, registrado).
- Alterar qualquer adaptador dos leitores.
- Excluir sondas, relatórios ou `audit-temp`.
- Commit, push, PR ou merge.
- Novas execuções autenticadas ou navegação adicional.
- Declarar a Frente 7 **encerrada** antes da auditoria dos entregáveis da 7.5.

Ressala de protocolo vigente (auditor): a divergência de login automatizado da expansão Beta **não é precedente** para novas execuções automatizadas.

## Natureza documental da consolidação (ajuste do auditor, 2026-12-03)

- A consolidação é **documental**: não implica aprovação de código nem encerramento automático da Frente 7.
- O critério de encerramento exige que **todos os leitores tenham classificação individual**, com evidências e limitações registradas.
- A **corrida de captura do Beta permanece como defeito aberto de produção**.
- A conclusão sobre Minha Biblioteca continua sendo: **estrutura validada, corpo textual não extraível pelo canal autorizado**.
- **Nenhuma limpeza será executada nesta etapa** — exclusão é decisão individual e posterior.

## Entregáveis e ordem

| # | Entregável | Documento | Estado |
|---|---|---|---|
| 1 | Plano de fechamento + inventário completo de sondas com recomendação explícita por arquivo (manter / arquivar / propor exclusão) | este documento + `docs/INVENTARIO_SONDAS_FRENTE7.md` | **pendente de auditoria** (primeiro entregável esperado) |
| 2 | Relatório final consolidado da Frente 7 (evidências × limitações × ressalvas; fidelidade × repetibilidade por leitor; ponta a ponta do fluxo integrado) | `docs/CONSOLIDACAO_FRENTE_7.md` | após aceite do entregável 1 |
| 3 | Proposta de limpeza individualizada (destino por arquivo; nada excluído automaticamente) | seção final do relatório consolidado | junto do entregável 2 |

## Critérios de encerramento da Frente 7 (a confirmar pelo auditor)

- Relatório final consolidado com as três frentes (Beta, Clássico, Minha Biblioteca), separando evidência técnica, limitação de produção e ressalva de protocolo.
- Inventário auditado com destino acordado por arquivo (commit/documento de referência/não rastreado permanente).
- Distinção registrada por leitor: fidelidade independente (Clássico: XHR↔visível ✓) / somente repetibilidade (Beta) / corpo não verificável (Minha Biblioteca).
- `npm test` verde (41 suítes / 590 casos / 0 falhas) sem alteração de produção nesta etapa.
- Nenhuma execução autenticada nova nesta etapa de consolidação.

## Critérios de sanitização (herdados, vigentes)

Hashes djb2 + trechos ≤120 chars + basename de imagem em toda evidência; nunca texto integral, credenciais, `code` ou URL assinada em log/relatório/git; `audit-temp/` fora de commits.
