# Pré-triagem das sondas `poc/frente7-*.js` (para a avaliação individual do auditor)

Data: 2026-12-02 · Prepara a decisão pendente: "commit próprio das sondas deverá ser avaliado individualmente" (auditor). Nada commitado/excluído — apenas triagem. **Faltam para a decisão final: as duas sondas de execução autenticada só devem ser avaliadas/aproveitadas após o encerramento das validações reais que as usam.**

## Critérios aplicados

(1) sem credenciais no código (somente env); (2) sem texto integral de livro em saída/relatório (trechos ≤120 chars, hashes); (3) sem URLs assinadas/code em saída; (4) papel claro e único; (5) reutilização realista.

## Resultado da triagem

| Sonda | Categoria | Credenciais | Texto integral? | Sanitização | Observações / recomendação |
|---|---|---|---|---|---|
| `poc/frente7-beta-alts.js` | Diagnóstico | env-only ✔ | Não — slices ≤120 ✔ | ✔ | Prova do canal de texto do Beta (alts vendor-OCR). Evidência da 7.3. **Elegível ao commit próprio.** |
| `poc/frente7-diag-fronteira.js` | Diagnóstico | env-only ✔ | Não — sem extração de conteúdo ✔ | ✔ | Mecanismo de fronteira (reabertura, retorno do clique). Base dos mocks 7.4. **Elegível ao commit próprio.** |
| `poc/frente7-beta-intervalo.js` | Execução autenticada | env-only ✔; login AUTOMATIZADO (divergência registrada) | Não — evidência ≤120 por página ✔ | ✔ | Usada no re-teste 1–5 aprovado tecnicamente. Recomendação: avaliar só após a Frente 7 inteira; manter não rastreada até lá. Se commit vier a ser autorizado, o comentário de cabeçalho já declara a divergência de protocolo. |
| `poc/frente7-reteste-manual.js` | Execução autenticada | **não lê credenciais** ✔ (login manual) | Não — evidência ≤120 ✔ | ✔ | Pronta, não usada (protocolo trocado pelo responsável no re-teste). Mantida por decisão do auditor. Mesma recomendação da linha acima. |
| `poc/frente7-classico-pagination.js` | Execução autenticada (nova) | **não lê credenciais** ✔ (login manual; `bringToFront` para visibilidade) | Não — hashes + slices ≤120 + basename de imagem ✔ | ✔ | Validação do `fetchPaginationPage` em curso (plano aprovado). Avaliar após o relatório. |

## Síntese para o auditor

- Sondas de diagnóstico (2): sanitizadas, papel único, **candidatas naturais ao commit próprio** quando o auditor autorizar.
- Sondas de execução autenticada (3): **permanecem não rastreadas** por enquanto (decisão vigente); nenhuma contém credenciais nem persiste conteúdo integral; as duas novas usam login manual exclusivamente.
- Nenhuma exclusão recomendada; nenhuma alteração proposta nelas nesta triagem.
