const fs = require('fs');
const path = require('path');
const books = require('../src/extract/books');

// FRENTE 8 — Precisão de captura do Pearson Beta (autorização do responsável,
// 2026-12-03): correção da CORRIDA DE CAPTURA (defeito aberto registrado na
// auditoria — captura pós-salto pode pegar conteúdo da página anterior) e
// confirmação pelo ARIA-LABEL do próprio leitor (leitor Beta novo não tem
// #ExibicaoAtual; ver docs/VALIDACAO_FRENTE7_BETA_EXPANSAO.md).
//
// Mecanismo F8 em produção (src/extract/books.js):
//   1. readNavState expõe ariaPage (aria "Atualmente na página X de N").
//   2. Confirmação de navegação aceita ariaPage === p como evidência
//      independente (§5 — input programático sozinho nunca é prova).
//   3. ASSENTAMENTO: captura só quando 2 leituras consecutivas do alt são
//      IGUAIS e ≠ assinatura de referência — na 1ª página, walkStartSig
//      (conteúdo NO INÍCIO DO WALK, pós-navegação de fronteira: a página da
//      fronteira nunca vira conteúdo do capítulo); nas seguintes, o da página
//      anterior. O walk que parte de outra página física nunca aceita conteúdo
//      igual ao do início (stale); com leitor já na página inicial (nav
//      no-op), conteúdo igual é legítimo. Ao esgotar, a guarda
//      conteudo-repetido segue fail-closed — conteúdo velho nunca entra.
//
// Mocks: relógio virtual (vClock) — o alt muda de conteúdo Trender ms APÓS a
// navegação (latência de render), modelando a janela de corrida real.

const OUT = path.join(__dirname, '..', 'audit-temp', 'FRENTE8_ASSENTAMENTO_RESULTS.json');
const results = [];
function record(entry) {
  results.push(entry);
  console.log(`[${entry.status}] ${entry.id}: ${entry.title}`);
  if (entry.detail) console.log('    ', entry.detail);
}
const ok = (c) => (c ? 'PASS' : 'FAIL');
const TXT = (n, half) => `Pagina ${n} ${half || 'A'}: conteudo unico da pagina ${n} com substancia suficiente para uma assinatura estavel e verificavel.`;

// ---- DOM simulado mínimo (mesmo shim das suítes m3) ----

function simpleMatch(el, s) {
  s = s.trim();
  const ci = / i$/i.test(s);
  if (ci) s = s.slice(0, -2);
  const m = s.match(/^([a-zA-Z][a-zA-Z0-9-]*)?(?:#([\w-]+))?(?:\.([\w.-]+))?(?:\[(.+?)\])?$/);
  if (!m) return false;
  const [, tag, id, cls, attr] = m;
  if (tag && el.tagName !== tag.toUpperCase()) return false;
  if (id && el.id !== id) return false;
  if (cls) {
    const c = String(el.className || '').split(/\s+/);
    for (const want of cls.split('.')) if (!c.includes(want)) return false;
  }
  if (attr) {
    const am = attr.match(/^([\w-]+)(?:([~^]?=)(.*))?$/);
    if (!am) return false;
    const [, name, op, raw] = am;
    const val = el.getAttribute(name);
    if (val == null) return false;
    if (op) {
      const v = String(raw || '').replace(/^"|"$/g, '');
      if (op === '=' && (ci ? String(val).toLowerCase() !== v.toLowerCase() : val !== v)) return false;
      if (op === '^=' && !String(val).startsWith(v)) return false;
    }
  }
  return true;
}

function matchAll(root, sel) {
  const out = [];
  const chains = String(sel || '').split(',').map((c) => c.trim().split(/\s+/)).filter(Boolean);
  const walk = (el, chain, idx) => {
    for (const c of el.children || []) {
      if (simpleMatch(c, chain[idx])) {
        if (idx === chain.length - 1) out.push(c);
        else walk(c, chain, idx + 1);
      } else {
        walk(c, chain, idx);
      }
    }
  };
  for (const chain of chains) walk(root, chain, 0);
  return out;
}

function mkEl(tag, props = {}) {
  const el = {
    tagName: tag.toUpperCase(),
    id: props.id || '',
    className: props.className || '',
    attrs: props.attrs || {},
    children: props.children || [],
    textContent: props.text || '',
    innerText: props.text || '',
    clicked: false,
    getAttribute(n) {
      if (n === 'id') return this.id || null;
      if (n === 'class') return this.className || null;
      return this.attrs[n] != null ? this.attrs[n] : null;
    },
    querySelector(sel) { return matchAll(this, sel)[0] || null; },
    querySelectorAll(sel) { return matchAll(this, sel); },
    click() { this.clicked = true; },
  };
  return el;
}

// Leitor Beta stateful com janela de corrida real (alt atrasa Trender ms após
// a navegação; aria confirma IMEDIATAMENTE — é aí que a corrida ocorre).
function betaF8Dom(knobs = {}) {
  const Trender = knobs.renderMs != null ? knobs.renderMs : 700;
  const spread = !!knobs.spread;
  const entryPages = knobs.entryPages || { 0: 1, 1: 45 };
  const state = { page: 1, prevPage: 1, overlayOpen: true, openerClicks: 0, boundaryClicks: 0 };
  let vClock = 0;
  let navClock = -1e9;
  const input = mkEl('input', { id: 'input-navigate-read' });
  input._value = '1';
  Object.defineProperty(input, 'value', {
    configurable: true,
    get() { return this._value || ''; },
    set(v) { this._value = String(v); },
  });
  const exib = knobs.useExibicaoAtual ? mkEl('div', { id: 'ExibicaoAtual', text: '1' }) : null;
  const altOf = (half) => {
    if (knobs.frozenContent != null) return TXT(knobs.frozenContent, half ? 'B' : 'A');
    if (state.freezeNow) return TXT(knobs.freezeOn - 1, half ? 'B' : 'A');
    const src = (vClock - navClock) >= Trender + (half ? 400 : 0) ? state.page : state.prevPage;
    return TXT(src, half ? 'B' : 'A');
  };
  const imgA = mkEl('img', { className: 'PdfImageView_pageImage__x' });
  imgA.getAttribute = function (n) { return n === 'alt' ? altOf(0) : (n === 'class' ? this.className : null); };
  const imgB = mkEl('img', { className: 'PdfImageView_pageImage__y' });
  imgB.getAttribute = function (n) { return n === 'alt' ? altOf(1) : (n === 'class' ? this.className : null); };

  const navigate = (p) => {
    state.prevPage = state.page;
    state.page = p;
    if (knobs.freezeOn != null && p === knobs.freezeOn) state.freezeNow = true;
    navClock = vClock;
    input._value = String(p);
    if (!knobs.ariaNeverConfirms) input.attrs['aria-label'] = `Atualmente na página ${p} de 183`;
    if (exib) exib.textContent = String(p);
    global.location.pathname = '/reader/173412/pdf/' + p;
    global.location.href = 'https://leitor.exemplo' + global.location.pathname;
  };

  const items = [];
  const mkItem = (i) => {
    const it = mkEl('button', {
      id: 'summary-item-' + i,
      text: 'item ' + i,
      attrs: { 'aria-label': i === 0 ? 'Unidade 1: Fundamentos' : 'Unidade 2: Prática' },
    });
    it.click = function () {
      this.clicked = true;
      state.overlayOpen = false;
      attachItems();
      // knob: a fronteira EXISTE no sumário, mas a navegação falha (sem
      // mudança de página — navFronteira esgota e confirma false).
      if (knobs.fronteiraNaoNavega && i === 1) return;
      navigate(entryPages[i]);
    };
    items.push(it);
    return it;
  };
  mkItem(0);
  if (!knobs.semFronteira) mkItem(1);

  const opener = mkEl('button', { id: 'summary-btn', text: 'Sumário' });
  opener.click = function () {
    this.clicked = true;
    state.openerClicks++;
    state.overlayOpen = true;
    attachItems();
  };

  function attachItems() {
    const rest = body.children.filter((c) => !/^summary-item-/.test(c.id || ''));
    body.children = [...rest, ...(state.overlayOpen ? items : [])];
  }

  input.dispatchEvent = function (ev) {
    if (ev && ev.type === 'change') navigate(parseInt(this._value, 10) || 1);
  };

  const body = mkEl('body', {
    text: 'Escolha o leitor. Unidade 1: Fundamentos. Página 1',
    children: [
      mkEl('button', { id: 'pdf-novo', text: 'Leitor Beta' }),
      opener,
      ...items,
      input,
      imgA,
      ...(spread ? [imgB] : []),
      ...(exib ? [exib] : []),
    ],
  });
  return { body, input, items, opener, state, navigate, advance: (ms) => { vClock += ms; } };
}

function installDom(body) {
  global.document = {
    body,
    querySelector(s) { return matchAll(document.body, s)[0] || null; },
    querySelectorAll(s) { return matchAll(document.body, s); },
    getElementById(id) { return matchAll(document.body, '#' + id)[0] || null; },
  };
  global.HTMLInputElement = { prototype: {} };
  Object.defineProperty(global.HTMLInputElement.prototype, 'value', {
    get() { return this._value || ''; },
    set(v) { this._value = String(v); },
  });
  global.window = { HTMLInputElement: global.HTMLInputElement };
  global.Event = class { constructor(type, o) { this.type = type; this.bubbles = !!(o && o && o.bubbles); } };
  global.location = { href: 'https://leitor.exemplo/reader/173412/pdf/1', pathname: '/reader/173412/pdf/1' };
}

const RANGE = { chapter: 'Unidade 1: Fundamentos', hasPageRange: true, pageRange: { start: 1, end: 3 } };

async function runFlow(knobs, expected, opts = {}) {
  const dom = betaF8Dom(knobs);
  installDom(dom.body);
  const attempts = [];
  const r = await books.tryPearsonAutomation({
    app: { windows: () => [] },
    win: {
      evaluate: (fn, arg) => Promise.resolve(fn(arg)),
      // espera virtual: o vClock avança o ms pedido (determinístico, sem sono)
      waitForTimeout: (ms) => { dom.advance(ms || 0); return Promise.resolve(); },
    },
    expected,
    opts: { attempts, ...opts },
  });
  return { r, dom, attempts };
}

const has = (attempts, pfx) => attempts.some((a) => String(a).startsWith(pfx));
const hasIn = (attempts, frag) => attempts.some((a) => String(a).includes(frag));
const textOf = (r) => String((r && r.text) || '');
const joined = (arr) => arr.join('\n\n');

(async () => {
  // F8-1 — CORRIDA DE CAPTURA: aria confirma na hora, o conteúdo atrasa 700ms;
  // a captura deve trazer o texto da página PEDIDA (não o stale nem o parcial).
  {
    const { r } = await runFlow({ renderMs: 700 }, RANGE, {});
    const good = r && r.ok === true && r.pagesExtracted === 3
      && textOf(r) === joined([TXT(1), TXT(2), TXT(3)])
      && hasIn(r.attempts, 'parada=fim-do-capitulo');
    record({ id: 'F8-1', title: 'Corrida de captura: assentamento captura o texto FINAL (nunca stale/parcial)', status: ok(good), detail: `paginas=${r && r.pagesExtracted} texto-ok=${r && textOf(r) === joined([TXT(1), TXT(2), TXT(3)])} parada=${(r.attempts.find((a) => a.includes('parada=')) || '')}` });
  }

  // F8-2 — SPREAD (2 imgs): a 2ª metade atrasa mais; a captura só sai quando as
  // DUAS metades forem o conteúdo da página pedida (nunca mistura A-novo+B-velho).
  {
    const { r } = await runFlow({ renderMs: 700, spread: true }, RANGE, {});
    const expect = joined([TXT(1, 'A') + '\n' + TXT(1, 'B'), TXT(2, 'A') + '\n' + TXT(2, 'B'), TXT(3, 'A') + '\n' + TXT(3, 'B')]);
    const good = r && r.pagesExtracted === 3 && textOf(r) === expect;
    record({ id: 'F8-2', title: 'Spread de 2 imgs: captura só com as duas metades assentadas', status: ok(good), detail: `paginas=${r && r.pagesExtracted} texto-ok=${r && textOf(r) === expect}` });
  }

  // F8-3 — Aria como evidência independente (leitor sem #ExibicaoAtual):
  // confirmação por ariaPage; extração completa e correta.
  {
    const { r } = await runFlow({}, RANGE, {});
    const good = r && r.ok === true && r.pagesExtracted === 3
      && textOf(r) === joined([TXT(1), TXT(2), TXT(3)]);
    record({ id: 'F8-3', title: 'Aria-label confirma a navegação (leitor Beta novo, sem ExibicaoAtual)', status: ok(good), detail: `paginas=${r && r.pagesExtracted} ok=${r && r.ok} parada=${(r.attempts.find((a) => a.includes('parada=')) || '')}` });
  }

  // F8-3b — §5 preservado: input sozinho NUNCA confirma (aria ausente, conteúdo
  // que nunca muda) → pagina-nao-confirmada, 0 páginas, fail-closed.
  {
    const { r } = await runFlow({ ariaNeverConfirms: true, frozenContent: 1 }, { chapter: 'Unidade 1: Fundamentos' }, { pearsonMaxPages: 5 });
    const good = r && r.ok === false
      && hasIn(r.attempts, 'parada=pagina-nao-confirmada')
      && has(r.attempts, 'pagina-nao-confirmada-solicitada=1')
      && hasIn(r.attempts, 'paginas-extraidas=0');
    record({ id: 'F8-3b', title: 'Input sozinho nunca confirma (§5): sem aria e sem mudanca de conteudo', status: ok(good), detail: `parada=${(r.attempts.find((a) => a.includes('parada=')) || '')} falha=${r.failureType || ''}` });
  }

  // F8-3c — Fallback §5 (sem aria e sem ExibicaoAtual): confirmação por mudança
  // REAL de conteúdo — o conteúdo da janela de corrida (lag finito) IGUALA a
  // captura anterior e é rejeitado; a captura só sai com o texto da página nova.
  {
    const { r } = await runFlow({ ariaNeverConfirms: true, renderMs: 700 }, RANGE, {});
    const good = r && r.ok === true && r.pagesExtracted === 3
      && textOf(r) === joined([TXT(1), TXT(2), TXT(3)]);
    record({ id: 'F8-3c', title: 'Fallback §5: mudanca real de conteudo confirma (lag finito rejeitado)', status: ok(good), detail: `paginas=${r && r.pagesExtracted} ok=${r && r.ok} parada=${(r.attempts.find((a) => a.includes('parada=')) || '')}` });
  }

  // F8-4 — FAIL-CLOSED na 1ª página: conteúdo nunca sai da página da fronteira
  // (walk parte dela — walkFromOtherPage); assentamento esgota, a guarda
  // conteudo-repetido PARA antes de capturar (nenhum texto alheio na saída).
  // A extração falha → fallback único para o outro leitor (também falha no
  // mock) → retorno de falha com attempts preservados.
  {
    const { r } = await runFlow({ frozenContent: 45 }, RANGE, {});
    const good = r && r.ok === false
      && hasIn(r.attempts, 'conteudo-repetido-pagina=1')
      && hasIn(r.attempts, 'paginas-extraidas=0')
      && textOf(r) === '';
    record({ id: 'F8-4', title: 'Conteudo nunca sai da pagina da fronteira: walk para na 1a pagina (fail-closed)', status: ok(good), detail: `parada=${(r.attempts.find((a) => a.includes('parada=')) || '')} falha=${r.failureType || ''}` });
  }

  // F8-4b — FAIL-CLOSED no meio do walk: página 1 capturada correta, conteúdo
  // congela na página 2 → assentamento esgota, guarda conteudo-repetido PARA
  // (nenhum texto errado na saída; página 2 ausente do resultado).
  {
    const { r } = await runFlow({ freezeOn: 2 }, RANGE, {});
    const good = r && r.ok === false
      && hasIn(r.attempts, 'conteudo-repetido-pagina=2')
      && r.pagesExtracted === 1
      && textOf(r) === TXT(1);
    record({ id: 'F8-4b', title: 'Conteudo congela no meio do walk: guarda conteudo-repetido para (fail-closed)', status: ok(good), detail: `paginas=${r && r.pagesExtracted} parada=${(r.attempts.find((a) => a.includes('parada=')) || '')}` });
  }

  // F8-5 — Leitor com #ExibicaoAtual (clássico-style): caminho shown preservado
  // e assentamento também aplicado.
  {
    const { r } = await runFlow({ useExibicaoAtual: true, renderMs: 700 }, RANGE, {});
    const good = r && r.pagesExtracted === 3
      && textOf(r) === joined([TXT(1), TXT(2), TXT(3)]);
    record({ id: 'F8-5', title: 'ExibicaoAtual (leitor classico-style): caminho shown preservado', status: ok(good), detail: `paginas=${r && r.pagesExtracted} parada=${(r.attempts.find((a) => a.includes('parada=')) || '')}` });
  }

  // F8-7 — Ressalva do auditor: fronteira EXISTE no sumário, navegação FALHA,
  // SEM janela do AVA → fim desconhecido, walk NÃO começa (fail-closed; não
  // invadiria a unidade seguinte). Cenário distinto da última unidade.
  {
    const { r } = await runFlow({ fronteiraNaoNavega: true }, { chapter: 'Unidade 1: Fundamentos' }, {});
    const good = r && r.ok === false
      && hasIn(r.attempts, 'walk-bloqueado-fronteira-existente-nao-navegada')
      && hasIn(r.attempts, 'fronteira-nao-navegavel')
      && hasIn(r.attempts, 'paginas-extraidas=0');
    record({ id: 'F8-7', title: 'Fronteira existe, navegacao falhou, sem janela AVA: walk nao comeca (fail-closed)', status: ok(good), detail: `parada=${(r.attempts.find((a) => a.includes('parada=')) || '')} falha=${r.failureType || ''}` });
  }

  // F8-7b — Mesmo cenário COM janela do AVA (pageRange): walk limitado ao
  // intervalo declarado com referência pré-salto (o pouso é a 1ª página).
  {
    const { r } = await runFlow({ fronteiraNaoNavega: true, entryPages: { 0: 2, 1: 45 } }, { chapter: 'Unidade 1: Fundamentos', hasPageRange: true, pageRange: { start: 1, end: 3 } }, {});
    const expect = joined([TXT(2), TXT(3)]);
    const good = r && r.pagesExtracted === 2 && textOf(r) === expect
      && hasIn(r.attempts, 'fronteira-nao-navegavel')
      && hasIn(r.attempts, 'referencia-pre-salto=ok');
    record({ id: 'F8-7b', title: 'Fronteira existe, navegacao falhou, COM janela AVA: extrai limitado com ref pre-salto', status: ok(good), detail: `paginas=${r && r.pagesExtracted} texto-ok=${r && textOf(r) === expect} ok=${r && r.ok}` });
  }

  // F8-8 — Fronteira AUSENTE no sumário (última unidade): cenário DISTINTO —
  // walk permitido com referência pré-salto e tag explícita.
  {
    const { r } = await runFlow({ semFronteira: true, entryPages: { 0: 2, 1: 45 } }, { chapter: 'Unidade 1: Fundamentos' }, { pearsonMaxPages: 3 });
    const expect = joined([TXT(2), TXT(3), TXT(4)]);
    const good = r && r.pagesExtracted === 3 && textOf(r) === expect
      && hasIn(r.attempts, 'fronteira-ausente-no-sumario=ultima-unidade')
      && hasIn(r.attempts, 'referencia-pre-salto=ok');
    record({ id: 'F8-8', title: 'Fronteira ausente (ultima unidade): tag distinta e walk com ref pre-salto', status: ok(good), detail: `paginas=${r && r.pagesExtracted} texto-ok=${r && textOf(r) === expect} ok=${r && r.ok}` });
  }

  // F8-6 — Regex do sumário da COLEÇÃO: "Unidade N" agora navega (achado Frente
  // 7: /capítulo N/i não casava); "Capítulo N" segue funcionando; sem match → false.
  {
    const win = { evaluate: (fn, arg) => Promise.resolve(fn(arg)) };
    const mk = (texto) => {
      const b = mkEl('body', { text: texto, children: [mkEl('button', { text: texto })] });
      global.document = { body: b, querySelectorAll: (s) => matchAll(b, s), querySelector: (s) => matchAll(b, s)[0] || null, getElementById: (id) => matchAll(b, '#' + id)[0] || null };
      return b;
    };
    const b3 = mk('Sumário. Acesse Unidade 3: Prática');
    const r3 = await books.navigateEpubViaToc({ windows: () => [{ evaluate: win.evaluate }] }, 3);
    const b4 = mk('Sumário. Acesse Unidade 4: Prática');
    const r9 = await books.navigateEpubViaToc({ windows: () => [{ evaluate: win.evaluate }] }, 9);
    const bc = mk('Sumário. Acesse Capítulo 2: Fundamentos');
    const rc = await books.navigateEpubViaToc({ windows: () => [{ evaluate: win.evaluate }] }, 2);
    const good = r3 === true && b3.children[0].clicked === true
      && r9 === false && b4.children[0].clicked === false
      && rc === true && bc.children[0].clicked === true;
    record({ id: 'F8-6', title: 'Regex do sumario: Unidade N navega, Capitulo N preservado, sem-match=false', status: ok(good), detail: `unidade3=${r3} semmatch9=${r9} capitulo2=${rc}` });
  }

  const fails = results.filter((x) => x.status !== 'PASS').length;
  fs.writeFileSync(OUT, JSON.stringify({ date: new Date().toISOString(), summary: { total: results.length, passed: results.length - fails, failed: fails }, results }, null, 2));
  console.log(`\ntotal: ${results.length} | PASS: ${results.length - fails} | FAIL: ${fails}`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
