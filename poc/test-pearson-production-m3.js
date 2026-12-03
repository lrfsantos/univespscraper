const fs = require('fs');
const path = require('path');
const books = require('../src/extract/books');

// Testes de PRODUÇÃO §9: orquestrador REAL extractPearsonViaDriver (o mesmo do
// tryPearsonAutomation) com drivers falsos determinísticos — fronteira alcançada,
// sequência completa, limites -> partial, confirmação de página (§5), XHR
// protegido (§4, motivos), fallback único (§3), ambiguidade (§6).

const OUT = path.join(__dirname, '..', 'audit-temp', 'PEARSON_PRODUCTION_RESULTS.json');
const results = [];
function record(entry) {
  results.push(entry);
  console.log(`[${entry.status}] ${entry.id}: ${entry.title}`);
  if (entry.detail) console.log('    ', entry.detail);
}
const ok = (c) => (c ? 'PASS' : 'FAIL');
const TXT = (n) => `Pagina ${n}: empreendedorismo e gestão sustentável exigem planejamento cuidadoso do ciclo de inovação nas organizações contemporâneas, com foco no empreendedor social e local.`;

// Driver Beta falso: sumário (ids), páginas por índice, navegação com estado.
// 7.4: como no leitor REAL, o clique no sumário NAVEGA e o leitor atualiza o
// input (estado observável via readNavState) — a fronteira só é aceita com
// mudança confirmada de input/URL.
function betaDriver({ toc, entryPages, failNavFrom, repeatFrom, blankFrom, unconfirmedFrom }) {
  let currentIdx = null;
  let requested = null;
  let readerInput = null; // input do leitor (atualizado por clique no sumário e pelo walk)
  return {
    selectReader: async (name) => (name === 'beta' ? 'id:pdf-novo' : false),
    waitFor: async () => {},
    handleDialog: async () => 'pagina-atual',
    readToc: async () => toc.map((label, i) => ({ id: 'summary-item-' + i, text: label, aria: label, active: false })),
    clickTocEntry: async (reader, n) => { currentIdx = entryPages[n] != null ? n : null; requested = null; readerInput = currentIdx != null ? entryPages[currentIdx] : null; return true; },
    readCurrentPage: async () => (currentIdx != null ? { page: entryPages[currentIdx], source: 'input' } : null),
    navigateToPage: async (p) => { if (failNavFrom != null && p >= failNavFrom) return false; requested = p; readerInput = p; return true; },
    readNavState: async () => {
      if (unconfirmedFrom != null && requested >= unconfirmedFrom) return { input: requested + 1, shown: requested + 1 };
      return readerInput != null ? { input: readerInput, shown: readerInput } : null;
    },
    readPageAlts: async () => {
      // F8: como no leitor REAL, o clique no sumário RENDERIZA a página —
      // alts refletem a página atual (entry/TOC), não só o navigate programático.
      if (requested == null) return currentIdx != null ? [TXT(entryPages[currentIdx])] : [];
      if (repeatFrom != null && requested >= repeatFrom) return [TXT(repeatFrom - 1)];
      if (blankFrom != null && requested >= blankFrom) return [''];
      return [TXT(requested)];
    },
  };
}

// Driver Clássico falso: páginas via fetchPaginationPage (§4).
function classicDriver({ toc, entryPages, failFrom, failReason }) {
  return {
    selectReader: async (name) => (name === 'classic' ? 'id:pdf' : false),
    waitFor: async () => {},
    handleDialog: async () => 'pagina-atual',
    readToc: async () => toc.map((label, i) => ({ dataPagina: entryPages[i], label })),
    clickTocEntry: async () => true,
    readCurrentPage: async () => null,
    navigateToPage: async () => false,
    readNavState: async () => null,
    readPageAlts: async () => [],
    fetchPaginationPage: async (p) => {
      if (failFrom != null && p >= failFrom) return { ok: false, reason: failReason };
      const hit = toc.some((_, i) => i === 0 || true) && p >= entryPages[0] && (entryPages[1] == null || p < entryPages[1]);
      if (!hit) return { ok: false, reason: 'resposta-sem-divbookmark' };
      return { ok: true, text: TXT(p), hasImageUrl: true };
    },
  };
}

(async () => {
  // P1 — Beta integral: fronteira do próximo item ALCANÇADA, sequência completa.
  {
    const toc = ['Unidade 1: Fundamentos', 'Unidade 2: Prática'];
    const r = await books.extractPearsonViaDriver(betaDriver({
      toc,
      entryPages: { 0: 3, 1: 8 },
    }), { chapter: 'Unidade 1: Fundamentos' }, { maxPages: 20, format: 'pdf', readerUrl: 'https://x/y?code=abc' });
    const good = r.ok === true && r.status === 'integral' && r.stoppedBy === 'fim-do-capitulo'
      && r.validation.endOk === true && r.validation.sequenceOk === true
      && r.pagesExtracted === 5 && r.pageStart === 3 && r.pageEnd === 8
      && (r.text || '').includes('Pagina 3:') && (r.text || '').includes('Pagina 7:');
    record({ id: 'P1', title: 'Beta integral: fronteira alcançada + sequência completa', status: ok(good), detail: `status=${r.status} stoppedBy=${r.stoppedBy} pages=${r.pagesExtracted} endOk=${r.validation.endOk}` });
  }

  // P2 — Beta: limite de páginas -> partial, texto útil preservado.
  {
    const toc = ['Unidade 1: Fundamentos', 'Unidade 2: Prática'];
    const r = await books.extractPearsonViaDriver(betaDriver({ toc, entryPages: { 0: 3, 1: 40 } }), { chapter: 1 }, { maxPages: 4, format: 'pdf' });
    const good = r.ok === false && r.status === 'partial' && r.stoppedBy === 'limite-de-paginas'
      && r.pagesExtracted === 4 && (r.text || '').length > 0 && r.validation.endOk === false;
    record({ id: 'P2', title: 'Beta limite de paginas -> partial com texto preservado', status: ok(good), detail: `status=${r.status} stoppedBy=${r.stoppedBy} chars=${r.chars}` });
  }

  // P3 — Beta §5: página não confirmada pelo ESTADO do leitor -> partial.
  {
    const toc = ['Unidade 1: Fundamentos', 'Unidade 2: Prática'];
    const r = await books.extractPearsonViaDriver(betaDriver({ toc, entryPages: { 0: 3, 1: 40 }, unconfirmedFrom: 5 }), { chapter: 1 }, { maxPages: 20, format: 'pdf' });
    const good = r.ok === false && r.status === 'partial' && r.stoppedBy === 'pagina-nao-confirmada'
      && r.attempts.some((a) => a.startsWith('pagina-nao-confirmada-solicitada=5'));
    record({ id: 'P3', title: 'Beta pagina nao confirmada pelo estado -> partial', status: ok(good), detail: `stoppedBy=${r.stoppedBy}` });
  }

  // P4 — Beta §5: conteúdo repetido (assinatura idêntica à página anterior).
  {
    const toc = ['Unidade 1: Fundamentos', 'Unidade 2: Prática'];
    const r = await books.extractPearsonViaDriver(betaDriver({ toc, entryPages: { 0: 3, 1: 40 }, repeatFrom: 6 }), { chapter: 1 }, { maxPages: 20, format: 'pdf' });
    const good = r.ok === false && r.status === 'partial' && r.stoppedBy === 'conteudo-repetido'
      && r.attempts.some((a) => a === 'conteudo-repetido-pagina=6') && r.pagesExtracted === 3;
    record({ id: 'P4', title: 'Beta conteudo repetido interrompe', status: ok(good), detail: `stoppedBy=${r.stoppedBy} pages=${r.pagesExtracted}` });
  }

  // P5 — Beta: página vazia no meio -> partial (nunca integral).
  {
    const toc = ['Unidade 1: Fundamentos', 'Unidade 2: Prática'];
    const r = await books.extractPearsonViaDriver(betaDriver({ toc, entryPages: { 0: 3, 1: 40 }, blankFrom: 5 }), { chapter: 1 }, { maxPages: 20, format: 'pdf' });
    const good = r.ok === false && r.status === 'partial' && r.pagesWithoutText >= 1
      && !r.attempts.some((a) => a.startsWith('pagina-nao-confirmada'))
      && !r.attempts.some((a) => a.startsWith('navegacao-falhou'));
    record({ id: 'P5', title: 'Beta pagina vazia -> partial', status: ok(good), detail: `status=${r.status} sem-texto=${r.pagesWithoutText}` });
  }

  // P6 — Clássico integral: páginas via XHR, fronteira alcançada.
  {
    const toc = ['Unidade 1: Fundamentos', 'Unidade 2: Prática'];
    const r = await books.extractPearsonViaDriver(classicDriver({ toc, entryPages: { 0: 3, 1: 8 } }), { chapter: 'Unidade 1: Fundamentos' }, { maxPages: 20, format: 'pdf' });
    const good = r.ok === true && r.status === 'integral' && r.stoppedBy === 'fim-do-capitulo'
      && r.reader === 'classic' && r.pagesExtracted === 5
      && r.attempts.some((a) => a.startsWith('camada='));
    record({ id: 'P6', title: 'Classico integral via paginacao', status: ok(good), detail: `status=${r.status} pages=${r.pagesExtracted}` });
  }

  // P7 — Clássico §4: falha de paginação por página registrada, partial com texto.
  {
    const toc = ['Unidade 1: Fundamentos', 'Unidade 2: Prática'];
    const r = await books.extractPearsonViaDriver(classicDriver({ toc, entryPages: { 0: 3, 1: 40 }, failFrom: 5, failReason: 'http-500' }), { chapter: 1 }, { maxPages: 20, format: 'pdf' });
    const good = r.ok === false && r.status === 'partial' && r.stoppedBy === 'falha-de-paginacao'
      && r.attempts.some((a) => a.includes('paginacao-falhou-pagina=5') && a.includes('http-500'))
      && (r.text || '').includes('Pagina 4:');
    record({ id: 'P7', title: 'Classico falha de paginacao -> partial com texto', status: ok(good), detail: `stoppedBy=${r.stoppedBy} attempts=${r.attempts.filter((a) => a.includes('paginacao-falhou')).join(' | ')}` });
  }

  // P8 — Clássico §4: sessão expirada nunca deixa pendente (resolve imediato).
  {
    const toc = ['Unidade 1: Fundamentos', 'Unidade 2: Prática'];
    const t0 = Date.now();
    const r = await books.extractPearsonViaDriver(classicDriver({ toc, entryPages: { 0: 3, 1: 40 }, failFrom: 3, failReason: 'sessao-expirada' }), { chapter: 1, preferred: 'classic' }, { maxPages: 20, format: 'pdf', preferred: 'classic' });
    const good = r.ok === false && (Date.now() - t0) < 2000
      && r.attempts.some((a) => a.includes('sessao-expirada'))
      && r.attempts.some((a) => a.startsWith('paginacao-falhou-pagina=3'));
    record({ id: 'P8', title: 'Classico sessao expirada resolve sem pendencia', status: ok(good), detail: `stoppedBy=${r.stoppedBy} ms=${Date.now() - t0}` });
  }

  // P9 — §3: seleção inicial falhou -> tenta o OUTRO leitor (não é fallback).
  {
    const toc = ['Unidade 1: Fundamentos', 'Unidade 2: Prática'];
    const d = classicDriver({ toc, entryPages: { 0: 3, 1: 8 } });
    d.selectReader = async (name) => (name === 'beta' ? false : 'id:pdf');
    const r = await books.extractPearsonViaDriver(d, { chapter: 1 }, { preferred: 'beta', format: 'pdf' });
    const good = r.ok === true && r.status === 'integral' && r.reader === 'classic'
      && r.attempts.some((a) => a === 'selecao-inicial-falhou-tentar=classic')
      && !r.attempts.some((a) => a.startsWith('fallback-unico='));
    record({ id: 'P9', title: 'Selecao inicial falhou -> outro leitor (nao e fallback)', status: ok(good), detail: `reader=${r.reader} attempts=${r.attempts.filter((a) => a.startsWith('selecao')).join(' | ')}` });
  }

  // P10 — §3: Beta sem sumário -> fallback ÚNICO para Clássico.
  {
    const d = betaDriver({ toc: [], entryPages: {} });
    const cd = classicDriver({ toc: ['Unidade 1: Fundamentos', 'Unidade 2: Prática'], entryPages: { 0: 3, 1: 8 } });
    const hybrid = {
      selectReader: async (n) => (n === 'beta' ? 'id:pdf-novo' : 'id:pdf'),
      waitFor: async () => {}, handleDialog: async () => 'pagina-atual',
      readToc: async (isBeta) => (isBeta ? await d.readToc() : await cd.readToc()),
      clickTocEntry: async (n) => cd.clickTocEntry(n),
      readCurrentPage: async () => cd.readCurrentPage(),
      navigateToPage: async (p) => cd.navigateToPage(p),
      readNavState: async () => cd.readNavState(),
      readPageAlts: async () => cd.readPageAlts(),
      fetchPaginationPage: (p) => cd.fetchPaginationPage(p),
    };
    const r = await books.extractPearsonViaDriver(hybrid, { chapter: 1 }, { preferred: 'beta', format: 'pdf' });
    const good = r.ok === true && r.reader === 'classic'
      && r.attempts.some((a) => a.startsWith('fallback-unico=classic') && a.includes('toc-falhou'));
    record({ id: 'P10', title: 'Fallback unico Beta->Classico apos sumario vazio', status: ok(good), detail: `reader=${r.reader}` });
  }

  // P11 — §3: ambos os leitores falham -> causa real, chapterLocated false.
  {
    const d = betaDriver({ toc: [], entryPages: {} });
    d.selectReader = async () => 'id:falso';
    const r = await books.extractPearsonViaDriver(d, { chapter: 1 }, { preferred: 'beta', format: 'pdf' });
    const good = r.ok === false && r.failureType === 'pearson-falhou-toc'
      && r.chapterLocated === false && r.attempts.some((a) => a === 'pearson-sem-extracao-causa=toc');
    record({ id: 'P11', title: 'Ambos leitores falham -> causa real registrada', status: ok(good), detail: `failureType=${r.failureType}` });
  }

  // P12 — §6: TOC com mesmo NÚMERO mas rótulos DIFERENTES -> ambíguo, nunca a
  // primeira silenciosa. (Rótulos IDÊNTICOS não são ambiguidade: o leitor real
  // divide unidades em partes — evidência 2026-12-03, caso P27.)
  {
    const toc12 = ['Unidade 2: Prática', 'Unidade 2: Teoria'];
    const d = betaDriver({ toc: toc12, entryPages: {} });
    d.selectReader = async () => 'id:falso';
    d.readToc = async (isBeta) => toc12.map((label, i) => (isBeta
      ? { id: 'summary-item-' + i, text: label, aria: label, active: false }
      : { dataPagina: 5 + i, label }));
    const r = await books.extractPearsonViaDriver(d, { chapter: 2 }, { preferred: 'beta', format: 'pdf' });
    const good = r.ok === false && r.failureType === 'pearson-falhou-locate'
      && r.locAmbiguous === true && r.tocEntries === 2;
    record({ id: 'P12', title: 'TOC mesmo numero, rotulos diferentes -> ambiguo, sem escolha arbitraria', status: ok(good), detail: `failureType=${r.failureType} ambiguo=${r.locAmbiguous}` });
  }

  // P13 — Beta: navegação falha -> 'falha-de-navegacao' (não 'limite-de-paginas').
  {
    const toc = ['Unidade 1: Fundamentos', 'Unidade 2: Prática'];
    const r = await books.extractPearsonViaDriver(betaDriver({ toc, entryPages: { 0: 3, 1: 40 }, failNavFrom: 4 }), { chapter: 1 }, { maxPages: 20, format: 'pdf' });
    const good = r.ok === false && r.status === 'partial' && r.stoppedBy === 'falha-de-navegacao'
      && r.attempts.some((a) => a === 'navegacao-falhou-pagina=4');
    record({ id: 'P13', title: 'Beta navegacao falhou -> stoppedBy correto', status: ok(good), detail: `stoppedBy=${r.stoppedBy}` });
  }

  // P14 — §2: intervalo do AVA delimita a janela (nunca o capítulo inteiro).
  {
    const toc = ['Unidade 1: Fundamentos', 'Unidade 2: Prática'];
    const r = await books.extractPearsonViaDriver(betaDriver({ toc, entryPages: { 0: 3, 1: 40 } }), { chapter: 1, hasPageRange: true, pageRange: { start: 5, end: 8 } }, { maxPages: 20, format: 'pdf' });
    const good = r.status === 'integral' && r.pageStart === 5 && r.pageEnd === 9 && r.pagesExtracted === 4
      && (r.text || '').includes('Pagina 5:') && (r.text || '').includes('Pagina 8:') && !(r.text || '').includes('Pagina 4:')
      && r.attempts.some((a) => a === 'janela-intervalo-ava=5..8');
    record({ id: 'P14', title: 'pageRange do AVA delimita a janela de extracao', status: ok(good), detail: `status=${r.status} janela=${r.pageStart}..${r.pageEnd - 1} pages=${r.pagesExtracted}` });
  }

  // P15 — §5: input programático SOZINHO não confirma (sem #ExibicaoAtual e
  // sem mudança de conteúdo → página não confirmada).
  {
    const toc = ['Unidade 1: Fundamentos', 'Unidade 2: Prática'];
    const ep15 = { 0: 3, 1: 40 };
    const d = betaDriver({ toc, entryPages: ep15 });
    // Fronteira CONFIRMA (como no real, o clique muda o estado); o walk que
    // falha na confirmação da página (conteúdo travado, §5).
    let inputNow15 = 3;
    const origClick15 = d.clickTocEntry;
    d.clickTocEntry = async (reader, n) => { const okR = await origClick15(reader, n); if (okR && n != null) inputNow15 = ep15[n]; return okR; };
    d.readNavState = async () => ({ input: inputNow15, shown: null });
    const origNav = d.navigateToPage;
    d.navigateToPage = async (p) => { inputNow15 = p; return origNav(p); };
    d.readPageAlts = async () => [TXT(3)]; // conteúdo TRAVADO: leitor não navegou
    const r = await books.extractPearsonViaDriver(d, { chapter: 1 }, { maxPages: 20, format: 'pdf' });
    const good = r.ok === false
      && r.attempts.some((a) => a.startsWith('pagina-nao-confirmada-solicitada=3'));
    record({ id: 'P15', title: 'Input programatico sozinho nao confirma navegacao', status: ok(good), detail: `failure=${r.failureType} attempts=${r.attempts.filter((a) => a.includes('nao-confirmada')).join(' | ')}` });
  }

  // P16 — §6-B: fronteira "Referências" (item sem numeração) é AMBÍGUA →
  // texto preservado, mas nunca integral.
  {
    const toc = ['Capítulo 1: X', 'Referências'];
    const r = await books.extractPearsonViaDriver(betaDriver({ toc, entryPages: { 0: 3, 1: 10 } }), { chapter: 1 }, { maxPages: 20, format: 'pdf' });
    const good = r.status === 'partial' && r.stoppedBy === 'fim-do-capitulo'
      && r.validation.boundaryAmbiguous === true
      && r.validation.warnings.some((w) => w === 'fronteira-ambigua-item-sem-numeracao')
      && (r.text || '').includes('Pagina 3:');
    record({ id: 'P16', title: 'Fronteira sem numeracao (Referencias) -> partial fail-closed', status: ok(good), detail: `status=${r.status} stoppedBy=${r.stoppedBy} ambigua=${r.validation.boundaryAmbiguous}` });
  }

  // P17 — §6-A: chapterKind 'unidade' do AVA NÃO casa "Capítulo N".
  {
    const toc = ['Capítulo 2: Errado', 'Unidade 2: Correto', 'Unidade 3: Z'];
    const r = await books.extractPearsonViaDriver(betaDriver({ toc, entryPages: { 1: 5, 2: 9 } }), { chapter: 2, chapterKind: 'unidade' }, { maxPages: 20, format: 'pdf' });
    const good = r.status === 'integral' && r.attempts.some((a) => a === 'localizar=unidade-numerica')
      && (r.text || '').includes('Pagina 5:') && (r.text || '').includes('Pagina 8:');
    record({ id: 'P17', title: 'chapterKind unidade nao casa Capitulo N (§6-A)', status: ok(good), detail: `status=${r.status} loc=${(r.attempts.find((a) => a.startsWith('localizar=')) || '')}` });
  }

  // P18 — §6-A: sem chapterKind declarado, comportamento anterior preservado
  // (Capítulo N tem prioridade sobre Unidade N).
  {
    const toc = ['Capítulo 2: Errado', 'Unidade 2: Correto', 'Unidade 3: Z'];
    const r = await books.extractPearsonViaDriver(betaDriver({ toc, entryPages: { 0: 3, 1: 7 } }), { chapter: 2 }, { maxPages: 20, format: 'pdf' });
    const good = r.status === 'integral' && r.attempts.some((a) => a === 'localizar=capitulo-numerico')
      && (r.text || '').includes('Pagina 3:') && (r.text || '').includes('Pagina 6:');
    record({ id: 'P18', title: 'Sem chapterKind, Capitulo N tem prioridade (compat.)', status: ok(good), detail: `status=${r.status}` });
  }

  // P19 — §2: intervalo SEM capítulo (Clássico): fronteira pela paginação real.
  {
    const toc = ['Seção A', 'Seção B'];
    const r = await books.extractPearsonViaDriver(classicDriver({ toc, entryPages: { 0: 5, 1: 12 } }), { hasPageRange: true, pageRange: { start: 5, end: 8 } }, { maxPages: 20, format: 'pdf' });
    const good = r.status === 'integral' && r.pageStart === 5 && r.pageEnd === 9 && r.pagesExtracted === 4
      && r.attempts.some((a) => a.startsWith('localizar=paginas-data-pagina'));
    record({ id: 'P19', title: 'Intervalo sem capitulo -> extrai exatamente o intervalo', status: ok(good), detail: `status=${r.status} janela=${r.pageStart}..${r.pageEnd - 1}` });
  }

  // P20 — §5: #ExibicaoAtual DESATUALIZADO (mostra página anterior) não é
  // confirmado nem pelo input nem pelo conteúdo — fail-closed.
  {
    const toc = ['Unidade 1: Fundamentos', 'Unidade 2: Prática'];
    const d = betaDriver({ toc, entryPages: { 0: 3, 1: 40 } });
    let lastReq = null;
    const baseNav = d.readNavState;
    const origNav = d.navigateToPage;
    d.navigateToPage = async (p) => { lastReq = p; return origNav(p); };
    d.readNavState = async () => (lastReq != null
      ? { input: lastReq, shown: lastReq > 3 ? lastReq - 1 : null } // shown defasado no walk
      : baseNav()); // fronteira: comportamento real (clique no sumário atualiza o input)
    d.readPageAlts = async () => (lastReq != null ? [TXT(lastReq)] : [TXT(40)]); // conteúdo REAL atualizou (fronteira: clique no sumário renderizou a pág. 40)
    const r = await books.extractPearsonViaDriver(d, { chapter: 1 }, { maxPages: 20, format: 'pdf' });
    const good = r.status === 'partial' && r.stoppedBy === 'pagina-nao-confirmada'
      && r.attempts.some((a) => a.startsWith('pagina-nao-confirmada-solicitada=4'));
    record({ id: 'P20', title: 'Estado desatualizado (shown antigo) -> partial mesmo com conteudo novo', status: ok(good), detail: `stoppedBy=${r.stoppedBy} pages=${r.pagesExtracted}` });
  }

  // P21 — §3: fallback fecha janelas abertas pela tentativa anterior (adaptador).
  {
    const d = betaDriver({ toc: [], entryPages: {} });
    const cd = classicDriver({ toc: ['Unidade 1: Fundamentos', 'Unidade 2: Prática'], entryPages: { 0: 3, 1: 8 } });
    let closedCount = 0;
    const hybrid = {
      selectReader: async (n) => (n === 'beta' ? 'id:pdf-novo' : 'id:pdf'),
      waitFor: async () => {}, handleDialog: async () => 'pagina-atual',
      readToc: async (isBeta) => (isBeta ? await d.readToc() : await cd.readToc()),
      clickTocEntry: async (n) => cd.clickTocEntry(n),
      readCurrentPage: async () => cd.readCurrentPage(),
      navigateToPage: async (p) => cd.navigateToPage(p),
      readNavState: async () => cd.readNavState(),
      readPageAlts: async () => cd.readPageAlts(),
      fetchPaginationPage: (p) => cd.fetchPaginationPage(p),
      closeNewWindows: async () => { closedCount++; return 1; },
    };
    const r = await books.extractPearsonViaDriver(hybrid, { chapter: 1 }, { preferred: 'beta', format: 'pdf' });
    const good = r.status === 'integral' && closedCount === 1
      && r.attempts.some((a) => a === 'janelas-fechadas-antes-fallback=1')
      && r.attempts.some((a) => a.startsWith('fallback-unico=classic'));
    record({ id: 'P21', title: 'Fallback fecha janelas da tentativa anterior antes de trocar de leitor', status: ok(good), detail: `closed=${closedCount} reader=${r.reader}` });
  }

  // P22 — §6-A: kind declarado 'capitulo' mas o sumário só tem Unidade 2 ->
  // NÃO encontra (conservador; nunca converte Unidade em Capítulo).
  {
    const toc = ['Unidade 2: Correto'];
    const d = betaDriver({ toc, entryPages: {} });
    d.selectReader = async () => 'id:falso';
    const r = await books.extractPearsonViaDriver(d, { chapter: 2, chapterKind: 'capitulo' }, { preferred: 'beta', format: 'pdf' });
    const good = r.ok === false
      && r.attempts.some((a) => a.startsWith('localizar=capitulo-nao-localizado-no-sumario'));
    record({ id: 'P22', title: 'Kind capitulo nao encontra Unidade no sumario (conservador)', status: ok(good), detail: `failureType=${r.failureType} attempts=${r.attempts.filter((a) => a.startsWith('localizar')).join(' | ')}` });
  }

  // P23 — §6-B: numeração multinível (1.1, 1.1.1, 1.2) NÃO encerra o Capítulo 1;
  // "Referências" (sem numeração) como fronteira -> partial, nunca integral.
  {
    const toc = ['Capítulo 1: X', '1.1 Introdução', '1.1.1 Objetivos', '1.2 Planejamento', 'Referências', 'Unidade 2: Y'];
    const r = await books.extractPearsonViaDriver(betaDriver({ toc, entryPages: { 0: 3, 4: 30 } }), { chapter: 1 }, { maxPages: 40, format: 'pdf' });
    const good = r.status === 'partial' && r.stoppedBy === 'fim-do-capitulo'
      && r.validation.boundaryAmbiguous === true && r.pagesExtracted === 27
      && !(r.text || '').includes('Pagina 30:');
    record({ id: 'P23', title: 'Multinivel nao encerra capitulo; Referencias -> partial', status: ok(good), detail: `status=${r.status} pages=${r.pagesExtracted} ambigua=${r.validation.boundaryAmbiguous}` });
  }

  // P24 — §6-B: títulos livres DENTRO do capítulo ("Introdução", "Desenvolvimento",
  // "Conclusão") NUNCA encerram o capítulo silenciosamente -> partial.
  {
    const toc = ['Capítulo 1: X', 'Introdução', 'Desenvolvimento', 'Conclusão', 'Capítulo 2: Y'];
    const r = await books.extractPearsonViaDriver(betaDriver({ toc, entryPages: { 0: 3, 1: 5 } }), { chapter: 1 }, { maxPages: 40, format: 'pdf' });
    const good = r.status === 'partial' && r.validation.boundaryAmbiguous === true
      && r.pagesExtracted === 2 && (r.text || '').includes('Pagina 3:') && (r.text || '').includes('Pagina 4:');
    record({ id: 'P24', title: 'Titulos livres no capitulo -> fronteira ambigua (partial)', status: ok(good), detail: `status=${r.status} pages=${r.pagesExtracted}` });
  }

  // P25 — rodada final: PRIMEIRA página, input muda, sem #ExibicaoAtual e
  // conteúdo antigo (não vazio) permanece → partial (pagina não confirmada).
  {
    const toc = ['Unidade 1: Fundamentos', 'Unidade 2: Prática'];
    const ep25 = { 0: 3, 1: 8 };
    const d = betaDriver({ toc, entryPages: ep25 });
    // Fronteira CONFIRMA (clique muda o estado); o walk falha: conteúdo
    // antigo, não vazio, permanece (§5 — nunca confirmar por input sozinho).
    let inputNow25 = 3;
    const origClick25 = d.clickTocEntry;
    d.clickTocEntry = async (reader, n) => { const okR = await origClick25(reader, n); if (okR && n != null) inputNow25 = ep25[n]; return okR; };
    d.readNavState = async () => ({ input: inputNow25, shown: null });
    d.readPageAlts = async () => [TXT(2)]; // conteúdo antigo, não vazio, travado
    const r = await books.extractPearsonViaDriver(d, { chapter: 'Unidade 1: Fundamentos' }, { maxPages: 20, format: 'pdf' });
    const good = r.ok === false
      && r.attempts.some((a) => a === 'pagina-nao-confirmada-solicitada=3');
    record({ id: 'P25', title: 'Primeira pagina: conteudo antigo nao confirmado -> partial', status: ok(good), detail: `failure=${r.failureType} pages=${r.pagesExtracted}` });
  }

  // P26 — rodada final: PRIMEIRA página com mudança REAL de conteúdo (sem
  // #ExibicaoAtual) → aceita (prova independente da assinatura anterior).
  {
    const toc = ['Unidade 1: Fundamentos', 'Unidade 2: Prática'];
    const d = betaDriver({ toc, entryPages: { 0: 3, 1: 8 } });
    let beforeClick = true;
    let req = null;
    const baseNav26 = d.readNavState;
    const origToc = d.clickTocEntry;
    d.clickTocEntry = async (reader, n) => { beforeClick = false; return origToc(reader, n); };
    d.readNavState = async () => (req != null ? { input: req, shown: null } : baseNav26()); // walk: input programático; fronteira: real
    // Depois da 1ª página, o conteúdo precisa acompanhar a página solicitada.
    const origNav = d.navigateToPage;
    d.navigateToPage = async (p) => { req = p; return origNav(p); };
    d.readPageAlts = async () => [beforeClick ? TXT(2) : TXT(req)];
    const r = await books.extractPearsonViaDriver(d, { chapter: 'Unidade 1: Fundamentos' }, { maxPages: 20, format: 'pdf' });
    const good = r.status === 'integral' && r.pagesExtracted === 5
      && (r.text || '').includes('Pagina 3:') && (r.text || '').includes('Pagina 7:');
    record({ id: 'P26', title: 'Primeira pagina com conteudo realmente atualizado -> aceita', status: ok(good), detail: `status=${r.status} pages=${r.pagesExtracted}` });
  }

  // P27 — EVIDÊNCIA REAL (2026-12-03, cliques medidos no leitor bvirtual Beta):
  // unidades divididas em partes repetem o rótulo IDÊNTICO com destinos
  // distintos ("Unidade 2" → p.29 e p.41; "Unidade 3" → p.67 e p.79) e o item
  // atual carrega o sufixo ", seção atual" na aria. Rótulos idênticos = mesma
  // unidade → começa na PRIMEIRA parte (o walk segue página a página); NÃO é
  // ambiguidade de conteúdo.
  {
    const toc = [
      'Unidade 2: Identificar e Validar o Futuro Empreendimento',
      'Unidade 2: Identificar e Validar o Futuro Empreendimento, seção atual',
      'Unidade 3: Gestão de Marcas, Produtos e Serviços',
    ];
    const d = betaDriver({ toc, entryPages: { 0: 29, 1: 41, 2: 67 } });
    const r = await books.extractPearsonViaDriver(d, { chapter: 2, chapterKind: 'unidade' }, { maxPages: 4, format: 'pdf' });
    const good = r.pageStart === 29
      && r.attempts.some((a) => a.startsWith('localizar=unidade-dividida-no-sumario inicio=primeira (partes=2)'))
      && (r.text || '').includes('Pagina 29:') && (r.text || '').includes('Pagina 32:');
    record({ id: 'P27', title: 'Unidade dividida (rotulos identicos + secao atual) -> primeira parte', status: ok(good), detail: `loc=${(r.attempts.find((a) => a.startsWith('localizar=unidade-dividida')) || '')} start=${r.pageStart} status=${r.status}` });
  }

  // P28 — o sufixo de posição ", seção atual" NÃO faz parte do rótulo: única
  // entrada restante é reconhecida normalmente (unidade-numerica). Sem
  // fronteira navegável (última unidade), a referência da 1ª página é o
  // conteúdo PRÉ-salto — o pouso (41) é capturado, não rejeitado.
  {
    const toc = ['Unidade 2: Identificar e Validar o Futuro Empreendimento, seção atual'];
    const d = betaDriver({ toc, entryPages: { 0: 41 } });
    let clicou = false;
    const origToc28 = d.clickTocEntry;
    d.clickTocEntry = async (reader, n) => { clicou = true; return origToc28(reader, n); };
    d.readPageAlts = async () => (clicou ? [TXT(41)] : [TXT(2)]); // pré-salto: leitor estava na pág. 2
    const r = await books.extractPearsonViaDriver(d, { chapter: 2, chapterKind: 'unidade' }, { maxPages: 3, format: 'pdf' });
    const good = r.pageStart === 41 && r.pagesExtracted >= 1
      && r.attempts.some((a) => a === 'localizar=unidade-numerica')
      && r.attempts.some((a) => a === 'referencia-pre-salto=ok')
      && (r.text || '').includes('Pagina 41:');
    record({ id: 'P28', title: 'Sufixo "seção atual" na aria não impede; 1ª página usa referência pré-salto', status: ok(good), detail: `loc=${(r.attempts.find((a) => a.startsWith('localizar=')) || '')} start=${r.pageStart} pages=${r.pagesExtracted} stoppedBy=${r.stoppedBy}` });
  }

  const fails = results.filter((r) => r.status !== 'PASS').length;
  fs.writeFileSync(OUT, JSON.stringify({ date: new Date().toISOString(), summary: { total: results.length, passed: results.length - fails, failed: fails }, results }, null, 2));
  console.log(`\ntotal: ${results.length} | PASS: ${results.length - fails} | FAIL: ${fails}`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
