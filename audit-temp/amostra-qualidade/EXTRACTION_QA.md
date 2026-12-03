# Qualidade das extrações

Confira o relatório EXTRACTION_REPORT.md e os documentos individuais de cada recurso (status e pendências por item). Nenhum documento é apresentado como integral sem evidência.

## Atualização 2026-12-03 (pós-F8)

- Os arquivos `amostra-leitura-adm270-s1-r13.md` e `amostra-leitura-adm270-s2-r6.md` foram
  REMOVIDOS: duplicação integral (45.326 chars idênticos, conteúdo do Capítulo 1 de EPUB
  gravado nos arquivos de recursos posteriores) — defeito pré-F8 de corrida de captura,
  corrigido pela F8. Detalhes em [GERACAO_AMOSTRAS.md](./GERACAO_AMOSTRAS.md).
- Amostras NOVAS do texto Beta (extrator atual, commit 136a356, corrida run12):
  `amostra-beta-adm270-s1-unidade1.md` (integral 56.358 chars) e
  `amostra-beta-adm270-s2-unidade2.md` (integral 83.893 chars).
- S3 "Leia a Unidade 4" (run9/run12, partial 3.545 chars): verificado — walk completo nas
  páginas 126-127 (sequência íntegra, ausentes=0, duplicadas=false), parada na fronteira
  128 com tag `fronteira-ambigua-item-sem-numeracao` → fail-closed → partial honesto;
  nenhum texto de outra unidade incorporado.

## ENCERRAMENTO FINAL (2026-12-03)

F8 aprovada pelo auditor: qualidade textual do Beta validada; limitações de formatação
(tabelas linearizadas, marcadores, capitalização visual) registradas como limitações
conhecidas da conversão PDF→texto, não motivo de reabertura. Amostras com conteúdo
acadêmico removidas após o aceite, conforme autorização.
