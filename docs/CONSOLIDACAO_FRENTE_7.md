# Consolidação — Frente 7 (entregável 2 da Frente 7.5)

Data: 2026-12-03 · HEAD: `8aceb08` · branch `integration/pearson-ocr-master` (worktree `univespscraper-pearson-ocr`)
Autorização: consolidação **AUTORIZADA** pelo auditor (2026-12-03) após aceite do entregável 1 (plano + inventário, com ajustes aplicados). **Documento consolidativo: não implica aprovação de código nem encerramento automático da Frente 7.**

Recurso de referência das validações: **ADM270 — Texto-base Empreendedorismo** (`mod/lti/launch.php?id=263475`), o MESMO recurso em todas as etapas.

## 1) Matriz por leitor: evidência comprovada × limitações e defeitos abertos

| Leitor | Evidência comprovada | Limitações e defeitos abertos |
|---|---|---|
| **Pearson Beta** | Texto real em 15 páginas de três regiões (A=1–5, B=89–93, C=179–183 de N=183); repetibilidade 15/15 entre rodadas; consecutivos 12/12; sequência sem lacunas/duplicações por janela; fail-closed negativo 2/2 (núcleo `evaluatePageSequence`); cruzamento independente (número impresso no texto e offset +11 em 15/15) | **Fidelidade XHR não validada** (canal `/Leitor/pagination` não invocável no leitor novo — `sem-code`); **corrida de captura em produção** (driver pode capturar texto velho sem assentamento — defeito aberto); **fronteira de walk não comprovada** até o fim (protocolo por página não a exercita) |
| **Pearson Clássico** | Paginação e correspondência visual/XHR em 5 páginas; determinismo 5/5; fronteira de capítulo confirmada por navegação (página 29, Unidade 1) | Numeração divergente entre leitores (semântica de página/arquivo); seletores de produção incompatíveis com o template testado (ex.: regex `/capítulo N/i` do sumário) |
| **Minha Biblioteca** | Estrutura, identidade do recurso (D18491 S5, ISBN), documento EPUB ativo, navegação e CFI observados | **Corpo textual não observável no canal autorizado** (mantém `inaccessible`); determinismo textual não demonstrado (medido sobre o Chrome do leitor, não sobre o conteúdo) |

## 2) Histórico das validações e respectivos protocolos

| Etapa | Validação | Protocolo | Relatório |
|---|---|---|---|
| Pré-7.1 | Reconhecimento dos leitores (estrutura real: seleção, ids, canais) | local, sem autenticação | `docs/RELATORIO_RECONHECIMENTO_FRENTE7.md` |
| 7.1–7.2 | Viabilidades Beta / Clássico / Minha Biblioteca | local + diagnóstico | `docs/VIABILIDADE_*.md` |
| 7.3 | Beta: extração real 2 páginas; intervalo 1–5 falho (causa raiz aprovada) | autenticada (automatizada — divergência registrada) | `docs/VALIDACAO_FRENTE7_BETA_ETAPA73.md`, `…_INTERVALO.md` |
| 7.4 | Correção da fronteira Beta (bloco de produção, aprovado) + mocks + re-teste real 1–5 (5/5, fronteira=29) | autenticada (automatizada — divergência registrada) | `docs/VALIDACAO_FRENTE7_BETA_CORRECAO74.md`, `…_RETESTE_1_5.md` |
| Prioridade 1 | Clássico: paginação XHR `/Leitor/pagination` (proteções §4), fidelidade XHR↔visível, determinismo, consecutivos, sequência, fail-closed | **autenticada com login MANUAL (conforme)** | `docs/VALIDACAO_FRENTE7_CLASSICO_PAGINACAO.md` |
| Prioridade 2 | Minha Biblioteca: estrutura, EPUB ativo, navegação/CFI; corpo não extraível | autenticada — **login divergente (ressalva)** | `docs/VALIDACAO_FRENTE7_MINHA_BIBLIOTECA.md` |
| Expansão Beta | 15 páginas distintas A/B/C ×2 rodadas; N=183 via aria; diálogo "última leitura"; assentamento na sonda; fail-closed negativo | autenticada — **login automatizado por ordem expressa do responsável (4ª divergência; ressalva de protocolo, não precedente)** | `docs/VALIDACAO_FRENTE7_BETA_EXPANSAO.md` |

## 3) Separação: evidência técnica × conformidade de protocolo

- **Evidência técnica**: todos os resultados acima (textos reais, hashes, repetibilidade, fail-closed) foram produzidos sobre o recurso real ADM270 com sessão autenticada e sanitização vigente (hashes djb2, trechos ≤120, basename de imagem).
- **Conformidade de protocolo**: apenas a frente do **Clássico** executou o protocolo de login **conforme** (manual). Minha Biblioteca e a expansão Beta registraram **divergências de login** (automatizado); o auditor aceitou os resultados como tecnicamente válidos **com ressalva de protocolo** e vedou o precedente para futuras execuções. **Futuras validações autenticadas exigem login manual.**

## 4) Matriz de fidelidade × repetibilidade × sequência × cobertura por leitor

| Leitor | Fidelidade independente (fontes distintas) | Repetibilidade | Sequência | Cobertura |
|---|---|---|---|---|
| Clássico | **✓** XHR↔visível 5/5 | ✓ determinismo 5/5 (re-fetch após consultar P+1) | ✓ integral (núcleo) | 5 páginas (1–5) + fronteira 29 |
| Beta | **✗ não executável** (`sem-code` — canal XHR do Clássico não invocável no leitor novo) | ✓ 15/15 hashes idênticos entre 2 rodadas (por página e por janela) | ✓ por janela (`sequenceOk`, sem lacunas/duplicadas; `endOk=false` esperado — walk de fronteira não exercitado) | 15 páginas distintas (1–5, 89–93, 179–183) |
| Minha Biblioteca | n/a (corpo não observável) | n/a (determinismo textual **não demonstrado**) | n/a (estrutural) | estrutura/identidade/navegação |

## 5) Defeitos e limitações de produção identificados (sem correção — nada está aprovado aqui)

1. **Corrida de captura no driver Beta** (defeito aberto): a 1ª captura de cada salto pode obter conteúdo da página anterior; a correção de assentamento existe **apenas na sonda** (`poc/frente7-beta-expansao.js`) — não copiar para produção sem autorização.
2. **`navigateEpubViaToc`**: regex `/capítulo N/i` incompatível com o sumário da coleção (falha 7.3; contornada na 7.4 pelo bloco de fronteira aprovado).
3. **Canal XHR `/Leitor/pagination`** não invocável no leitor Beta novo (URL sem `code`) — fidelidade XHR↔visível e determinismo por re-fetch não executáveis nele.
4. **Numeração divergente entre leitores**: página do leitor ↔ arquivo com offset (+11 no ADM270) e semânticas distintas por leitor.
5. **Seletores de produção incompatíveis com o template testado** (Clássico — regex de sumário; N/estado via ids ausentes no leitor novo).
6. **Corpo textual de Minha Biblioteca não extraível** pelos canais autorizados (mantém `inaccessible`).
7. **Identidade EPUB também na URL do topo** (Minha Biblioteca — redundância de identificação).

## 6) Testes automatizados e estado do repositório

- `npm test`: **41 suítes / 590 casos / 0 falhas** (`suites=41 falhas=0 casosAgregados=590 pass=590 fail=0`), sem alteração de produção nesta etapa.
- HEAD: **`8aceb08`** ("frente 7.4: relatorio do re-teste real 1–5 e inventario de arquivos da frente"); **nenhum commit/push/PR/merge** na 7.5; produção sem modificações pendentes.
- Sondas, docs e logs: não rastreados — ver `docs/INVENTARIO_SONDAS_FRENTE7.md` (estado Git por arquivo, recomendação individual; **nenhuma limpeza executada nesta etapa**).

## 7) Critérios objetivos para declarar a Frente 7 concluída ou mantê-la aberta

**Pode ser declarada concluída (evidencialmente) quando**:
- (a) os três leitores tiverem classificação individual com evidências e limitações registradas ✓ (esta consolidação + inventário);
- (b) o estado oficial for o do auditor: Beta — extração textual validada em três regiões com ressalvas; Clássico — paginação validada na amostra 1–5; Minha Biblioteca — estrutura validada, corpo não extraível ✓;
- (c) `npm test` verde sem alteração de produção pendente ✓;
- (d) destinos dos arquivos acordados individualmente pelo auditor (pendente — inventário aguarda decisão por arquivo).

**Permanece aberta enquanto**:
- (e) a corrida de captura do driver Beta não for corrigida e validada em produção (defeito aberto — exige autorização);
- (f) a fidelidade XHR↔visível do Beta não puder ser demonstrada com fonte independente (canal ausente no leitor novo — pode mudar se o leitor regredir ao formato com `code`);
- (g) o corpo textual de Minha Biblioteca não tiver canal autorizado para extração;
- (h) o walk de fronteira do Beta não for comprovado até a fronteira final do livro (endOk=false esperado no protocolo por página, mas o walk de produção não foi exercitado até lá);
- (i) futuras validações autenticadas forem necessárias — exigem login manual (condição vigente do auditor).

## Estado final (aguardando decisão do auditor)

- Entregável 1 (plano + inventário): **APROVADO com ajustes aplicados**.
- Entregável 2 (esta consolidação): **pendente de auditoria**.
- Nenhuma limpeza, exclusão, commit ou execução autenticada nesta etapa.
