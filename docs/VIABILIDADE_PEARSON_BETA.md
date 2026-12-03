# Viabilidade — Pearson Beta (Frente 7)

## Fatos observados

- O recurso ADM270 `Texto-base - Empreendedorismo (Unidade 1)` abriu a tela BETA, mostrou capítulo `Unidade 1: Empreendedorismo`, total `/183`, e a navegação foi confirmada de `/pdf/1` para `/pdf/2` (CAP-F6-PB-01).
- O texto do corpo não apareceu no DOM inspecionado na Frente 6.

## Código já existente (hipótese prioritária)

`readPageAlts()` em `src/extract/books.js` (~2453) lê `alt` de `img[class^="PdfImageView_pageImage"]`. `src/extract/ocr.js` documenta que esse `alt` é o **vendor OCR** do leitor Beta e contém texto comum e tabelas (fórmulas podem sair corrompidas — limitação do próprio leitor).

`extractPearsonViaDriver` para Beta:
- navega pelo sumário (`clickTocEntry`), não por "próxima página";
- confirma a página por `#ExibicaoAtual` (`readNavState`) ou por mudança real da assinatura do `alt`;
- rejeita conteúdo repetido e registra parada por falha de navegação;
- valida sequência/cobertura com `evaluatePageSequence`.

Teste A3 (`poc/test-pearson-adapter-m3.js`) valida o fluxo Beta completo com mocks.

## Desconhecidos

- Se `img[class^="PdfImageView_pageImage"]` existe e tem `alt` preenchido na sessão autenticada atual.
- Se o `alt` contém texto integral da página ou apenas trechos.
- Estabilidade da confirmação por `#ExibicaoAtual` no leitor Beta atual.

## Vias legítimas e descartadas

- **Manter/testar:** `alt` das imagens de página exibidas ao estudante (já implementado).
- **Fallback condicional:** OCR local, apenas se páginas legitimamente visíveis e autorização específica.
- **Não usar:** interceptação de rede externa ao leitor, downloads, serviços de OCR na nuvem, burla de DRM.

## Teste mínimo proposto (etapa 7.3)

1. Abrir o recurso BETA pelo AVA com login manual.
2. Em uma única página fixa, executar `readPageAlts()` e `readNavState()` pela rotina existente.
3. Registrar quantidade de imagens, tamanho/ trecho curto do `alt`, página confirmada, horário, ID de captura e motivos de falha.
4. Confirmar que a assinatura muda ao avançar uma página (sem repetir conteúdo antigo).
5. Só então propor teste do intervalo.

## Critério de aceite

Texto efetivo do corpo do capítulo, não título/índice; sequência e origem identificadas; cobertura do intervalo solicitado; comparação com o conteúdo exibido; falhas declaradas. OCR apenas se justificado e autorizado.

## Classificação atual

**Extração estrutural demonstrada; conteúdo não extraído (Frente 6). Hipótese de vendor OCR por `alt` ainda não testada.** Nenhum código alterado.
