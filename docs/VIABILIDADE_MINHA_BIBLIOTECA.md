# Viabilidade — Minha Biblioteca (Frente 7)

## Fatos observados

- O recurso D18491 S5 `Texto-base - Ética profissional` (Antônio Lopes de Sá) abriu o leitor `app.minhabiblioteca.com.br/reader/books/9788597021653/pageid/42`, depois mudou para `epubcfi/6/2[...]` (CAP-F6-MB-01).
- O DOM continha título, autor, índice e total de 291 páginas; os iframes `jigsaw.minhabiblioteca.com.br/mosaic/wrapper.html` e `/provider.html` estavam sem texto acessível na inspeção da Frente 6.
- Nenhum texto do corpo da página foi obtido.

## Código já existente

- `src/extract/books.js`: `extractEpubViaAdapter`, `createEpubReaderAdapter`, `readEpubActiveDocument`, `navigateEpubViaToc`, `applyEpubStructuralValidation`.
- `src/extract/epub-structure.js`: estrutura/validação de documento EPUB.
- `extractVitalsourceViaDriver`/`createVitalsourceDriver` cobrem o leitor VitalSource (parentesco técnico, mas não o mesmo provedor).
- `src/extract/pearson.js` **não** cobre Minha Biblioteca — a hipótese vendor OCR do Pearson não se aplica aqui automaticamente.

## Desconhecidos

- Se o documento ativo do EPUB expõe texto legítimo durante a leitura normal.
- Se a associação CFI ↔ página impressa é estável o suficiente para reportar cobertura.
- Se o leitor oferece alternativa oficial de acesso ao texto.
- Se o iframe `jigsaw` precisa de permissão/estado específico para liberar o conteúdo.

## Vias legítimas e descartadas

- **Manter/testar:** leitura do documento EPUB ativo pelo adaptador existente, com validação estrutural (`readEpubActiveDocument`).
- **Fallback condicional:** OCR local apenas sobre páginas legitimamente exibidas, se autorizado e tecnicamente viável.
- **Não usar:** acesso direto a endpoints internos do provedor, download do livro, serviços externos de OCR, burla de autenticação/DRM.

## Teste mínimo proposto (etapa 7.3)

1. Abrir o recurso pelo AVA com login manual.
2. Em uma página/capítulo pequeno, verificar se `readEpubActiveDocument` obtém texto real (não índice/metadados).
3. Registrar: localização CFI/página, tamanho e trecho curto do texto, ordem, horário, ID de captura e limitações.
4. Comparar com o que aparece na interface e decidir se a via é promissora.

## Critério de aceite

Texto do corpo das páginas, ordem preservada, páginas/capítulos identificados, cobertura do intervalo solicitado, conteúdo distinto de metadados e limitações de paginação registradas.

## Classificação atual

**Extração estrutural demonstrada; conteúdo não extraído (Frente 6). Hipótese de documento EPUB ativo ainda não testada.** Nenhum código alterado.
