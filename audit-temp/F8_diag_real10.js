// DIAGNÓSTICO REAL F8 v10 — replica o run4 (limpeza de janelas órfãs + opts do
// poc) para 2 recursos em sequência, com attempts sanitizados.
const path = require('path');
const { _electron } = require('playwright-core');
const books = require('../src/extract/books');

const USERNAME = process.env.UNIVESP_USERNAME;
const PASSWORD = process.env.UNIVESP_PASSWORD;
if (!USERNAME || !PASSWORD) throw new Error('variaveis de ambiente ausentes');
const BASE = 'https://ava.univesp.br';
const COURSE = `${BASE}/course/view.php?id=19942`;
const RECURSOS = (process.argv.slice(2).length ? process.argv.slice(2) : ['263486', '263475']);

function log(l) { console.log(`[${new Date().toISOString()}] ${l}`); }
const urlPath = (u) => { try { const x = new URL(u); return x.host + x.pathname; } catch { return String(u || '').slice(0, 60); } };
async function gotoSafe(win, url) {
  try { await win.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }); return true; }
  catch { return false; }
}

(async () => {
  const electronPath = require('electron');
  const app = await _electron.launch({ args: [path.join(__dirname, '..', 'electron', 'browser.js')], executablePath: typeof electronPath === 'string' ? electronPath : process.execPath });
  try {
    const win = await app.firstWindow();
    await win.waitForSelector('body', { timeout: 30000 });
    if (!(await gotoSafe(win, `${BASE}/custom/univesp_saml.php?wantsurl=${encodeURIComponent(BASE + '/')}&login_hint=${encodeURIComponent(USERNAME)}`))) throw new Error('goto-login-falhou');
    await win.waitForSelector('form[name="f"]', { timeout: 30000 });
    await win.fill('input#password', PASSWORD);
    await Promise.all([win.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {}), win.click('button[type="submit"]')]);
    const dl = Date.now() + 120000;
    let logged = false;
    while (Date.now() < dl) {
      const u = win.url();
      if (u.includes('ava.univesp.br') && !/login|saml/.test(u) && await win.evaluate(() => !document.querySelector('form[name="f"]')).catch(() => false)) { logged = true; break; }
      await win.waitForTimeout(1500);
    }
    if (!logged) throw new Error('login-nao-concluido');
    log('LOGIN=OK');
    const san = (a) => (a || []).map((x) => String(x)).filter((x) => !/(code=|token|senha|password|wantsurl|login_hint)/i.test(x));

    for (const RECURSO_ID of RECURSOS) {
      log('=== RECURSO ' + RECURSO_ID + ' ===');
      if (!(await gotoSafe(win, COURSE))) continue;
      await win.waitForTimeout(2000);
      const locator = win.locator(`a[href*="id=${RECURSO_ID}"]:not(.courseindex-link):not(.courseindex-chevron)`).first();
      const baseline = new Set(app.windows());
      const popupPromise = win.waitForEvent('popup', { timeout: 2000 }).catch(() => null);
      await locator.click({ timeout: 10000 }).catch(async () => { await locator.click({ timeout: 5000, force: true }).catch(() => {}); });
      const popup = await popupPromise;
      const alvo = popup || app.windows().filter((w) => !baseline.has(w))[0] || win;
      let last = app.windows().length + '|' + (typeof alvo.url === 'function' ? alvo.url() : '');
      const t0 = Date.now();
      while (Date.now() - t0 < 40000) {
        await alvo.waitForTimeout(2500).catch(() => {});
        let now;
        try { now = app.windows().length + '|' + alvo.url(); } catch { continue; }
        if (now === last) break;
        last = now;
      }
      log('ESTAVEL em ' + Math.round((Date.now() - t0) / 1000) + 's url=' + urlPath(alvo.url()));
      for (const w of app.windows()) log('  JANELA ' + urlPath(w.url()));
      const res = await books.extractBook({ app, win: alvo, launchUrl: `${BASE}/mod/lti/view.php?id=${RECURSO_ID}`, expected: { chapter: 2, hasChapter: true, chapterKind: 'unidade', book: 'Empreendedorismo' }, opts: { jaAberto: true, observeTimeoutMs: 5000, waitTimeoutMs: 8000, pageWaitMs: 6000 } });
      log('RESULT status=' + res.status + ' formato=' + res.format + ' chars=' + ((res.text || '').length) + ' failureType=' + (res.failureType || '-'));
      log('ATTEMPTS=' + JSON.stringify(san(res.attempts)));
      // limpeza de janelas órfãs (como o poc)
      for (const w of app.windows()) { if (w !== win) await w.close().catch(() => {}); }
      log('LIMPEZA ok');
    }
  } finally { await app.close().catch(() => {}); }
})().catch((e) => { console.error('FATAL', String(e && e.message || e).slice(0, 200)); process.exit(1); });
