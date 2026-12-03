// DIAGNÓSTICO REAL F8 v4 — (A) bvirtual via clique na UI com espera de
// estabilidade real; (B) Pearson Beta via launch.php. Sanitizado (host+path).
const path = require('path');
const { _electron } = require('playwright-core');
const books = require('../src/extract/books');

const USERNAME = process.env.UNIVESP_USERNAME;
const PASSWORD = process.env.UNIVESP_PASSWORD;
if (!USERNAME || !PASSWORD) throw new Error('variaveis de ambiente ausentes');
const BASE = 'https://ava.univesp.br';
const COURSE = `${BASE}/course/view.php?id=19942`;

function log(l) { console.log(`[${new Date().toISOString()}] ${l}`); }
const urlPath = (u) => { try { const x = new URL(u); return x.host + x.pathname; } catch { return String(u || '').slice(0, 60); } };
async function gotoSafe(win, url) {
  try { await win.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }); return true; }
  catch { return false; }
}
const san = (a) => (a || []).map((x) => String(x)).filter((x) => !/(code=|token|senha|password|wantsurl|login_hint)/i.test(x));
async function dumpJanelas(app, tag) {
  for (const w of app.windows()) {
    const u = typeof w.url === 'function' ? w.url() : '';
    let ti = '';
    try { ti = await w.title(); } catch {}
    log(tag + ' JANELA url=' + urlPath(u) + ' titulo=' + String(ti).slice(0, 50).replace(/[\r\n]+/g, ' '));
  }
}
async function esperarEstavel(app, alvo, ms) {
  // estável: mesma qtd de janelas E mesma URL por ms, e página sem navegar
  let last = app.windows().length + '|' + (typeof alvo.url === 'function' ? alvo.url() : '');
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    await alvo.waitForTimeout(2500).catch(() => {});
    let now;
    try { now = app.windows().length + '|' + alvo.url(); } catch { continue; }
    if (now === last) return true;
    last = now;
  }
  return false;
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

    // (A) bvirtual via clique na UI (id=263486)
    log('=== A: CLIQUE 263486 (bvirtual) ===');
    if (await gotoSafe(win, COURSE)) {
      await win.waitForTimeout(2000);
      const locator = win.locator('a[href*="id=263486"]:not(.courseindex-link):not(.courseindex-chevron)').first();
      const baseline = new Set(app.windows());
      const popupPromise = win.waitForEvent('popup', { timeout: 2000 }).catch(() => null);
      await locator.click({ timeout: 10000 }).catch(async () => { await locator.click({ timeout: 5000, force: true }).catch(() => {}); });
      const popup = await popupPromise;
      const alvoA = popup || app.windows().filter((w) => !baseline.has(w))[0] || win;
      await esperarEstavel(app, alvoA, 40000);
      await dumpJanelas(app, 'A');
      const reconA = await alvoA.evaluate(() => ({
        urls: location.host + location.pathname,
        ids: ['pdf-novo', 'pdf', 'input-navigate-read', 'ExibicaoAtual', 'divBookMark'].filter((x) => document.getElementById(x)),
        imgs: Array.from(document.querySelectorAll('img')).length,
        alts: Array.from(document.querySelectorAll('img')).map((i) => (i.getAttribute('alt') || '').trim().length).filter((n) => n > 0).slice(0, 10),
        iframes: Array.from(document.querySelectorAll('iframe')).length,
        temTexto: (document.body.innerText || '').trim().length,
      })).catch((e) => ({ erro: String(e && e.message || e).slice(0, 100) }));
      log('A RECON=' + JSON.stringify(reconA));
      log('A EXTRACT-START');
      const resA = await books.extractBook({ app, win: alvoA, launchUrl: `${BASE}/mod/lti/view.php?id=263486`, expected: { chapter: 2, hasChapter: true, book: 'Empreendedorismo' } });
      log('A RESULT status=' + resA.status + ' formato=' + resA.format + ' chars=' + ((resA.text || '').length) + ' failureType=' + (resA.failureType || '-'));
      log('A ATTEMPTS=' + JSON.stringify(san(resA.attempts)));
    }

    // (B) Pearson Beta via launch.php (caminho da F7)
    log('=== B: LAUNCH 263475 (Pearson Beta) ===');
    if (await gotoSafe(win, `${BASE}/mod/lti/launch.php?id=263475`)) {
      const alvoB = win;
      const t0 = Date.now();
      let temLeitor = false;
      while (Date.now() - t0 < 45000) {
        temLeitor = await alvoB.evaluate(() => !!(document.getElementById('pdf-novo') || document.getElementById('pdf') || document.querySelector('input#input-navigate-read'))).catch(() => false);
        if (temLeitor) break;
        await alvoB.waitForTimeout(2000);
      }
      log('B LEITOR-NA-TELA=' + temLeitor + ' em ' + Math.round((Date.now() - t0) / 1000) + 's');
      await dumpJanelas(app, 'B');
      const reconB = await alvoB.evaluate(() => ({
        urls: location.host + location.pathname,
        ids: ['pdf-novo', 'pdf', 'input-navigate-read', 'ExibicaoAtual', 'divBookMark'].filter((x) => document.getElementById(x)),
        imgs: Array.from(document.querySelectorAll('img')).length,
        alts: Array.from(document.querySelectorAll('img')).map((i) => (i.getAttribute('alt') || '').trim().length).filter((n) => n > 0).slice(0, 10),
        iframes: Array.from(document.querySelectorAll('iframe')).length,
      })).catch((e) => ({ erro: String(e && e.message || e).slice(0, 100) }));
      log('B RECON=' + JSON.stringify(reconB));
    }
  } finally { await app.close().catch(() => {}); }
})().catch((e) => { console.error('FATAL', String(e && e.message || e).slice(0, 200)); process.exit(1); });
