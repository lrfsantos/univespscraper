// Frente 7.3 — DIAGNÓSTICO da falha de fronteira no Beta (pedido do auditor:
// "quero o diagnóstico da falha antes de qualquer correção"). Replica os passos
// exatos do adaptador (mesmos seletores de books.js/pearson.js) e registra a
// linha do tempo da navegação após o clique na ENTRADA DE FRONTEIRA do sumário.
// NÃO extrai páginas de conteúdo; sanitizado (sem texto de livro, sem code/token).
const path = require('path');
const { _electron } = require('playwright-core');
const books = require('../src/extract/books');
const pearson = require('../src/extract/pearson');

const USERNAME = process.env.UNIVESP_USERNAME;
const PASSWORD = process.env.UNIVESP_PASSWORD;
if (!USERNAME || !PASSWORD) throw new Error('variaveis de ambiente ausentes');
const BASE = 'https://ava.univesp.br';
const LTI = process.env.F7_LTI || '263475';

async function login(win) {
  await win.goto(`${BASE}/custom/univesp_saml.php?wantsurl=${encodeURIComponent(BASE + '/')}&login_hint=${encodeURIComponent(USERNAME)}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await win.waitForSelector('form[name="f"]', { timeout: 30000 });
  await win.fill('input#password', PASSWORD);
  await Promise.all([win.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {}), win.click('button[type="submit"]')]);
  const dl = Date.now() + 120000;
  while (Date.now() < dl) {
    const u = win.url();
    if (u.includes('ava.univesp.br') && !/login|saml/.test(u) && await win.evaluate(() => !document.querySelector('form[name="f"]')).catch(() => false)) return true;
    await win.waitForTimeout(1500);
  }
  return false;
}

const readTocBeta = (page) => page.evaluate(() => {
  const read = () => Array.from(document.querySelectorAll('button[id^="summary-item-"]')).map((b) => ({ id: b.id, text: (b.textContent || '').trim(), aria: b.getAttribute('aria-label') || '', active: /active/i.test(b.className || '') }));
  const items = read();
  if (items.length) return items;
  const opener = document.querySelector('#summary-btn') || document.querySelector('button[aria-label="Sumário" i]');
  if (opener) opener.click();
  return [];
}).catch(() => []);

const readNav = (page) => page.evaluate(() => {
  const inp = document.querySelector('input#input-navigate-read, input[type="number"]');
  const ex = document.getElementById('ExibicaoAtual');
  const m = (location.pathname || '').match(/\/pdf\/(\d+)/);
  return { input: inp ? inp.value : null, shown: ex ? (ex.textContent || '').replace(/\D+/g, '') : null, urlN: m ? m[1] : null };
}).catch(() => null);

(async () => {
  const electronPath = require('electron');
  const app = await _electron.launch({ args: [path.join(__dirname, '..', 'electron', 'browser.js')], executablePath: typeof electronPath === 'string' ? electronPath : process.execPath });
  try {
    const win = await app.firstWindow();
    await win.waitForSelector('body', { timeout: 30000 });
    if (!(await login(win))) throw new Error('login-nao-concluido');
    console.log(JSON.stringify({ passo: 'login-ok', quando: new Date().toISOString() }));
    await win.goto(`${BASE}/mod/lti/launch.php?id=${LTI}&triggerview=0`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await win.waitForTimeout(4000);

    // Leitor = frame com sumário (o Beta vive em iframe leitor.bvirtual; o
    // Loader plataforma.bvirtual é transitório). Diálogo tratado em todos os
    // frames a cada varredura (mesmos seletores do handleDialog).
    let pop = null;
    let items = [];
    const dl = Date.now() + 45000;
    while (Date.now() < dl && !pop) {
      for (const w of books.allWindows(app)) {
        const d = await w.evaluate(() => {
          const btns = Array.from(document.querySelectorAll('button, [role="button"], a'));
          const label = (b) => ((b.textContent || '') + ' ' + (b.getAttribute('aria-label') || ''));
          const current = btns.find((b) => /p[aá]gina\s+atual|current\s+page/i.test(label(b)));
          if (current) { current.click(); return 'pagina-atual'; }
          return 'sem-dialogo';
        }).catch(() => 'erro');
        if (d === 'pagina-atual') console.log(JSON.stringify({ passo: 'dialogo', url: books.sanitizeUrlForReport(w.url()), resultado: d }));
      }
      for (const f of await books.collectFrames(app)) {
        const it = await readTocBeta(f.frame);
        if (it.length) { pop = f.frame; items = it; break; }
      }
      if (!pop) {
        await win.evaluate(() => { const b = document.getElementById('pdf-novo'); if (b) b.click(); }).catch(() => {});
        await win.waitForTimeout(2500);
      }
    }
    if (!pop) throw new Error('leitor-nao-encontrado');
    console.log(JSON.stringify({ passo: 'leitor-encontrado', url: books.sanitizeUrlForReport(pop.url()), quando: new Date().toISOString() }));
    if (!items.length) { await win.waitForTimeout(1500); items = await readTocBeta(pop); }
    const toc = pearson.parseTocFromSummaryItems(items);
    console.log(JSON.stringify({ passo: 'sumario', entradas: toc.map((t, i) => ({ i: t.summaryItemIndex, nivel: pearson.classifyTocLevel(t.label).level, rotulo: t.label.slice(0, 60), ativo: !!t.active })) }));

    const expected = { chapter: 'Unidade 1', chapterKind: 'unidade', hasPageRange: true, pageRange: { start: 1, end: 5 } };
    const loc = pearson.locateInToc(toc, expected);
    console.log(JSON.stringify({ passo: 'localizar', reason: loc.reason, entrada: loc.entry ? { i: loc.entry.summaryItemIndex, rotulo: loc.entry.label.slice(0, 60) } : null }));
    if (!loc.found) throw new Error('nao-localizado');

    // Clique na entrada-alvo (como extractPearsonRange) e estado após 2s.
    const clickedTarget = await pop.evaluate((n) => { const el = document.getElementById('summary-item-' + n); if (!el) return false; el.click(); return true; }, loc.entry.summaryItemIndex).catch(() => false);
    await win.waitForTimeout(2000);
    const navAfterTarget = await readNav(pop);
    console.log(JSON.stringify({ passo: 'clique-alvo', clicado: clickedTarget, nav: navAfterTarget, url: books.sanitizeUrlForReport(pop.url()) }));

    // FrONTEIRA: mesma computação de chapterEndBoundary; clique + linha do tempo.
    const boundary = pearson.chapterEndBoundary(toc, loc.entry);
    const bItem = toc[boundary.index];
    console.log(JSON.stringify({ passo: 'fronteira', index: boundary.index, item: bItem ? { i: bItem.summaryItemIndex, nivel: pearson.classifyTocLevel(bItem.label).level, rotulo: bItem.label.slice(0, 60) } : null, endPage: boundary.endPage, ambiguous: boundary.ambiguous, reason: boundary.reason || null }));
    if (bItem && bItem.summaryItemIndex != null) {
      const clickedB = await pop.evaluate((n) => { const el = document.getElementById('summary-item-' + n); if (!el) return false; el.click(); return true; }, bItem.summaryItemIndex).catch(() => false);
      const timeline = [];
      const t0 = Date.now();
      while (Date.now() - t0 < 12000) {
        await win.waitForTimeout(500);
        const nav = await readNav(pop);
        timeline.push({ ms: Date.now() - t0, input: nav && nav.input, shown: nav && nav.shown, urlN: nav && nav.urlN });
        // para cedo quando estabilizar em valor != 1 (navegação evidente)
        const last = timeline[timeline.length - 1];
        if (last.input !== null && Number(last.input) !== 1 && timeline.length > 4) break;
      }
      console.log(JSON.stringify({ passo: 'clique-fronteira', clicado: clickedB, timeline }));
    } else {
      console.log(JSON.stringify({ passo: 'clique-fronteira', clicado: false, motivo: 'item-sem-summaryItemIndex' }));
    }
  } finally {
    await app.close().catch(() => {});
  }
})().catch((e) => { console.error('FATAL', String(e && e.message || e)); process.exit(1); });
