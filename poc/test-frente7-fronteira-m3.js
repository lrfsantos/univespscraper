const fs = require('fs');
const path = require('path');
const books = require('../src/extract/books');

// FRENTE 7.4 — Regressão da correção da FRONTEIRA no leitor Pearson Beta
// (escopo autorizado: reabrir sumário, verificar retorno do clique, confirmação
// por polling input/URL, nunca usar página stale como fronteira).
// Comportamento real observado (docs/VALIDACAO_FRENTE7_BETA_INTERVALO.md): o
// overlay do sumário DESAPARECE após a primeira navegação por sumário; não há
// #ExibicaoAtual na UI atual. Mocks stateful reproduzem isso.
//
// NOTA (atualizada pela FRENTE 8): a limitação abaixo foi RESOLVIDA pela F8 —
// com a referência walkStartSig (conteúdo assentado NO INÍCIO DO WALK, pós-
// navegação de fronteira), a 1ª página do walk passa a ser provada por
// mudança real (TXT(1) ≠ TXT(45) da fronteira) e o walk EXTRAI. Os testes
// F1/F3/F7 foram atualizados para o comportamento novo (extração correta);
// o fail-closed da FRONTEIRA (F4/F4b/F5/F6/F6b — stale nunca vira endPage)
// permanece intacto.
//
// NOTA ORIGINAL (7.4): o WALK de páginas tinha a regra §5 (1ª página exige
// mudança real de assinatura) — com o leitor já na página inicial da unidade,
// a navegação do alvo era no-op e a 1ª página do walk não confirmava (0
// páginas, partial).

const OUT = path.join(__dirname, '..', 'audit-temp', 'FRENTE7_FRONTEIRA_RESULTS.json');
const results = [];
function record(entry) {
  results.push(entry);
  console.log(`[${entry.status}] ${entry.id}: ${entry.title}`);
  if (entry.detail) console.log('    ', entry.detail);
}
const ok = (c) => (c ? 'PASS' : 'FAIL');
const TXT = (n) => `Pagina ${n}: empreendedorismo e gestão sustentável exigem planejamento cuidadoso do ciclo de inovação nas organizações contemporâneas, com foco no empreendedor social e local.`;

// ---- DOM simulado mínimo (mesmo shim da suíte do adaptador) ----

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

// Leitor Beta STATEFUL — reproduz o comportamento real observado.
// knobs:
//   closeOverlayAfterNav       (real) item do sumário navega e FECHA o overlay
//   reopenGlitchFirst          1ª reabertura abre o overlay VAZIO (recuperação na 2ª)
//   boundaryNeverPresent       entrada de fronteira nunca volta nas REABERTURAS
//   boundaryNavBroken          clique na fronteira "funciona" mas não navega
//   openerUnavailableAfterNav  (bug real pior) reabertura impossível
function betaDomStateful(knobs = {}) {
  const entryPages = { 0: 1, 1: 45 };
  const state = { page: 1, overlayOpen: true, openerClicks: 0, boundaryHideConsumed: false, boundaryClicks: 0 };
  const input = mkEl('input', { id: 'input-navigate-read' });
  input._value = '1';
  Object.defineProperty(input, 'value', {
    configurable: true,
    get() { return this._value || ''; },
    set(v) { this._value = String(v); },
  });
  const img = mkEl('img', { className: 'PdfImageView_pageImage__x', attrs: { alt: TXT(1) } });

  const navigate = (p) => {
    state.page = p;
    input._value = String(p);
    img.attrs.alt = TXT(p);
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
      state.overlayOpen = false; // (real) navegação por sumário fecha o overlay
      attachItems();
      if (i === 1) {
        state.boundaryClicks++;
        if (knobs.boundaryNavBroken) return; // clique sem efeito de navegação
      }
      navigate(entryPages[i]);
    };
    items.push(it);
    return it;
  };
  mkItem(0);
  mkItem(1);

  const opener = mkEl('button', { id: 'summary-btn', text: 'Sumário' });
  opener.click = function () {
    this.clicked = true;
    state.openerClicks++;
    state.overlayOpen = true;
    // knob: a 1ª reabertura abre o overlay VAZIO (glitch do leitor); a 2ª traz tudo
    if (knobs.reopenGlitchFirst && state.openerClicks === 1) {
      body.children = body.children.filter((c) => !/^summary-item-/.test(c.id || ''));
      return;
    }
    attachItems();
  };

  // Overlay aberto = itens presentes no corpo. Knobs de fronteira valem só em
  // REABERTURAS (o sumário inicial tem todas as entradas — comportamento real).
  function attachItems() {
    const rest = body.children.filter((c) => !/^summary-item-/.test(c.id || ''));
    const visible = [];
    if (state.overlayOpen) {
      for (const it of items) {
        if (it === items[1] && state.openerClicks > 0) {
          if (knobs.boundaryNeverPresent) continue;
          if (knobs.hideBoundaryOnFirstReopen && !state.boundaryHideConsumed) { state.boundaryHideConsumed = true; continue; }
        }
        visible.push(it);
      }
    }
    body.children = [...rest, ...visible];
  }

  // Navegar pelo input também atualiza o leitor (mock do comportamento real).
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
      img,
    ],
  });
  // (bug real pior) a 1ª navegação por sumário remove também o opener
  if (knobs.openerUnavailableAfterNav) {
    const origClick = items[0].click.bind(items[0]);
    items[0].click = function () { body.children = body.children.filter((c) => c !== opener); origClick(); };
  }
  attachItems();
  return { body, input, img, items, opener, state, navigate };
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

const RANGE = { chapter: 'Unidade 1: Fundamentos', hasPageRange: true, pageRange: { start: 1, end: 5 } };

async function runFlow(knobs, expected, opts = {}) {
  const dom = betaDomStateful(knobs);
  installDom(dom.body);
  const attempts = [];
  const r = await books.tryPearsonAutomation({
    app: { windows: () => [] },
    win: {
      evaluate: (fn, arg) => Promise.resolve(fn(arg)),
      // espera real limitada: evita loop quente no polling e mantém o teste rápido
      waitForTimeout: (ms) => new Promise((res) => setTimeout(res, Math.min(ms || 0, 100))),
    },
    expected,
    opts: { attempts, ...opts },
  });
  return { r, dom, attempts };
}

const has = (attempts, pfx) => attempts.some((a) => String(a).startsWith(pfx));
const hasIn = (attempts, frag) => attempts.some((a) => String(a).includes(frag));
const CONFIRMED = 'fronteira=45 navegacao-confirmada';
const JANELA = 'janela-intervalo-ava=1..5';

(async () => {
  // F1 — Sumário fecha após a primeira navegação → adaptador REABRE e confirma.
  {
    const { r, dom } = await runFlow({}, RANGE, {});
    const good = r && r.ok === true
      && dom.state.openerClicks >= 1
      && has(r.attempts, CONFIRMED)
      && has(r.attempts, JANELA)
      && hasIn(r.attempts, 'parada=fim-do-capitulo');
    record({ id: 'F1', title: 'Overlay fecha apos 1a navegacao: adaptador reabre o sumario e confirma fronteira (F8: walk extrai)', status: ok(good), detail: `openerClicks=${dom.state.openerClicks} confirmada=${has(r.attempts, CONFIRMED)} janela=${has(r.attempts, JANELA)} walk=${(r.attempts.find((a) => a.startsWith('paginas-extraidas=')) || '')}` });
  }

  // F2 — Primeiro acesso/clique da fronteira falha → UMA tentativa de recuperação.
  {
    const { r, dom } = await runFlow({ reopenGlitchFirst: true }, RANGE, {});
    const good = r && has(r.attempts, 'fronteira-1a-tentativa-falhou motivo=clique-falhou')
      && has(r.attempts, CONFIRMED)
      && dom.state.boundaryClicks === 1
      && dom.state.openerClicks === 2;
    record({ id: 'F2', title: '1o acesso da fronteira falha: recuperacao unica reabre e confirma', status: ok(good), detail: `openerClicks=${dom.state.openerClicks} boundaryClicks=${dom.state.boundaryClicks} confirmada=${has(r.attempts, CONFIRMED)}` });
  }

  // F3 — Segundo clique funciona → navegação CONFIRMADA (não presumida).
  // (O estado final do mock volta a 1 porque o walk re-navega à página inicial
  // — por design; a confirmação da fronteira fica registrada em attempts.)
  {
    const { r, dom } = await runFlow({ reopenGlitchFirst: true }, RANGE, {});
    const good = r && has(r.attempts, CONFIRMED)
      && dom.state.boundaryClicks === 1
      && dom.state.openerClicks === 2
      && hasIn(r.attempts, 'parada=fim-do-capitulo');
    record({ id: 'F3', title: '2o clique funciona: navegacao confirmada (fronteira=45 confirmada; F8: walk extrai)', status: ok(good), detail: `boundaryClicks=${dom.state.boundaryClicks} confirmada=${has(r.attempts, CONFIRMED)} walk=${(r.attempts.find((a) => a.startsWith('paginas-extraidas=')) || '')}` });
  }

  // F4 — Segundo acesso também falha → 'fronteira-nao-navegavel'; com pageRange
  // do AVA a janela vem dele (§2), NUNCA da página stale.
  {
    const { r } = await runFlow({ boundaryNeverPresent: true }, RANGE, {});
    const good = r && has(r.attempts, 'fronteira-1a-tentativa-falhou motivo=clique-falhou')
      && has(r.attempts, 'fronteira-nao-navegavel motivo=clique-falhou')
      && has(r.attempts, JANELA)
      && !has(r.attempts, 'fronteira=1 ');
    record({ id: 'F4', title: '2o acesso tambem falha: fronteira-nao-navegavel; janela vem do AVA', status: ok(good), detail: `attempts=${JSON.stringify(r && r.attempts)}` });
  }

  // F4b — Sem pageRange: fronteira não confirmada → janela indefinida →
  // 'sem-fronteira' (fail-closed; nunca integral).
  {
    const { r } = await runFlow({ boundaryNeverPresent: true }, { chapter: 'Unidade 1: Fundamentos' }, { pearsonMaxPages: 5 });
    const good = r && has(r.attempts, 'fronteira-nao-navegavel')
      && hasIn(r.attempts, 'parada=sem-fronteira')
      && !has(r.attempts, 'fronteira=')
      && !has(r.attempts, 'janela-intervalo-ava');
    record({ id: 'F4b', title: 'Sem AVA range e sem fronteira: sem-fronteira, nunca integral', status: ok(good), detail: `parada=${(r.attempts.find((a) => a.includes('parada=')) || '')}` });
  }

  // F5 — Clique ok mas input/URL não mudam → timeout e interrupção honesta.
  {
    const { r } = await runFlow({ boundaryNavBroken: true }, RANGE, {});
    const good = r && has(r.attempts, 'fronteira-1a-tentativa-falhou motivo=timeout-sem-mudanca')
      && has(r.attempts, 'fronteira-nao-navegavel motivo=timeout-sem-mudanca')
      && has(r.attempts, JANELA)
      && !has(r.attempts, 'fronteira=1 ');
    record({ id: 'F5', title: 'Clique sem navegacao (input/URL imutaveis): timeout e fronteira-nao-navegavel', status: ok(good), detail: `attempts=${JSON.stringify(r && r.attempts)}` });
  }

  // F6 — Bug original reproduzido (reabertura impossível): a página stale
  // (1) NUNCA é usada como fronteira.
  {
    const { r } = await runFlow({ openerUnavailableAfterNav: true }, RANGE, {});
    const good = r && has(r.attempts, 'fronteira-1a-tentativa-falhou motivo=clique-falhou')
      && has(r.attempts, 'fronteira-nao-navegavel motivo=clique-falhou')
      && has(r.attempts, JANELA)
      && !has(r.attempts, 'fronteira=1 ');
    record({ id: 'F6', title: 'Reabertura impossivel: pagina stale nunca vira endPage (bug original)', status: ok(good), detail: `attempts=${JSON.stringify(r && r.attempts)}` });
  }

  // F6b — Bug original sem pageRange: endPage fica nulo (nunca stale), fail-closed.
  {
    const { r } = await runFlow({ openerUnavailableAfterNav: true }, { chapter: 'Unidade 1: Fundamentos' }, { pearsonMaxPages: 5 });
    const good = r && has(r.attempts, 'fronteira-nao-navegavel')
      && hasIn(r.attempts, 'parada=sem-fronteira')
      && !has(r.attempts, 'fronteira=');
    record({ id: 'F6b', title: 'Bug original sem AVA range: endPage nulo (nunca stale), fail-closed', status: ok(good), detail: `parada=${(r.attempts.find((a) => a.includes('parada=')) || '')}` });
  }

  // F7 — Fronteira confirmada → janela [1,6) do AVA preservada na derivação
  // (a janela é computada de fronteira-confirmada + reqEnd; com a F8 o walk
  // EXTRAI as 5 páginas com o texto correto de cada uma).
  {
    const { r } = await runFlow({}, RANGE, {});
    const good = r && has(r.attempts, CONFIRMED)
      && has(r.attempts, JANELA)
      && hasIn(r.attempts, 'paginas-extraidas=5')
      && hasIn(r.attempts, 'parada=fim-do-capitulo')
      && r.text === [TXT(1), TXT(2), TXT(3), TXT(4), TXT(5)].join('\n\n')
      && !has(r.attempts, 'fronteira=1 ');
    record({ id: 'F7', title: 'Fronteira confirmada: janela [1,6) derivada do AVA; walk extrai 5 paginas (F8)', status: ok(good), detail: `confirmada=${has(r.attempts, CONFIRMED)} janela=${has(r.attempts, JANELA)} walk=${(r.attempts.find((a) => a.startsWith('paginas-extraidas=')) || '')} texto-ok=${r && r.text === [TXT(1), TXT(2), TXT(3), TXT(4), TXT(5)].join('\n\n')}` });
  }

  const fails = results.filter((x) => x.status !== 'PASS').length;
  fs.writeFileSync(OUT, JSON.stringify({ date: new Date().toISOString(), summary: { total: results.length, passed: results.length - fails, failed: fails }, results }, null, 2));
  console.log(`\ntotal: ${results.length} | PASS: ${results.length - fails} | FAIL: ${fails}`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
