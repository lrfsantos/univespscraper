# Viabilidade — Pearson clássico (Frente 7)

## Fatos observados

- O leitor abre a obra `Teorias da Administração` via `Ler em PDF` (página 5 de 495) e via `Ler em EPUB` (página 5 de 508).
- No modo PDF, o corpo é renderizado em `canvas`/imagens; no EPUB, o DOM expõe interface, títulos e paginação, sem texto do corpo (Frente 6, capturas CAP-F6-PC-01/02).
- O intervalo `p. 4-18 e 42-46` é o pedido no título; **não foi percorrido** na Frente 6.

## Código já existente (hipótese prioritária)

`fetchPaginationPage(p)` em `src/extract/books.js` (~2458): XHR autorizado `GET /Leitor/pagination?code=...&page=n`, lê `#divBookMark[aria-label]`. Já trata HTTP ≠ 200, login, sessão expirada, ausência do elemento e texto vazio, com timeout 15s/fallback 30s e motivos sanitizados.

`extractPearsonViaDriver` usa essa fonte para o leitor clássico e valida cobertura com `evaluatePageSequence` (páginas ausentes/duplicadas/ordem). Teste A4 valida o fluxo com XHR simulado.

## Desconhecidos

- Se a rota `/Leitor/pagination` ainda responde com `#divBookMark[aria-label]` na sessão autenticada atual.
- Se o `code` da URL do leitor é suficiente e a sessão permanece válida durante a extração do intervalo.
- Se o `aria-label` contém o texto completo da página ou apenas marcadores/cabeçalhos.
- Qualidade real para tabelas, fórmulas e notas de rodapé.

## Vias legítimas e descartadas

- **Manter/testar:** XHR de paginação do próprio leitor (já implementado) — via primária.
- **Fallback condicional:** OCR local sobre páginas legitimamente exibidas, se a via primária falhar e houver autorização e motor instalado.
- **Não usar:** endpoints não documentados fora da interface, downloads de livro, burla de DRM/autenticação, serviços externos de OCR.

## Teste mínimo proposto (etapa 7.3)

1. Abrir o recurso pelo AVA, logado manualmente.
2. No leitor clássico, obter o `code` da URL corrente e chamar a rotina existente `fetchPaginationPage` para **uma página pequena e fixa do intervalo** (ex.: primeira página do intervalo solicitado).
3. Registrar: `ok`, tamanho do texto, primeiras/last linhas curtas, presença de `#page-canvas`, motivo de falha se houver, horário e ID de captura.
4. Comparar com o que aparece visualmente na página exibida (sem reproduzir conteúdo protegido no relatório).
5. Só avançar para o intervalo completo se a página isolada produzir texto real e verificável.

## Critério de aceite

Texto real de páginas (não metadados), origem identificada, ordem preservada, 100% do pequeno intervalo de prova de conceito coberto e comparação com transcrição de referência independente. Meta inicial proposta pelo auditor: CER ≤ 2% em páginas de boa qualidade, com avaliação separada de tabelas/fórmulas — meta, não garantia.

## Classificação atual

**Não extraível nas condições testadas (Frente 6); hipótese de extração via vendor OCR ainda não testada.** Nenhum código alterado.
