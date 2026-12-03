// DIAGNÓSTICO REAL F8 v3 — fluxo do run2: clique na UI da disciplina (popup),
// URLs host+path de TODAS as janelas + títulos (explica a classificação bvpdf),
// e extractBook com attempts sanitizados.
const path = require('path');
const { _electron } = require('playwright-core');
const books = require('../src/extract/books');

const USERNAME = process.env.UNIVESP_USERNAME;
const PASSWORD = process.env.UNIVESP_PASSWORD;
if (!USERNAME || !PASSWORD) throw new Error('variaveis de ambiente ausentes');
const BASE = 'https://ava.univesp.br';
const COURSE = `${BASE}/course/view.php?id=19942`;
const RECURSO_ID = process.argv[2] || '263486';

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
    if (!(await gotoSafe(win, COURSE))) throw new Error('goto-curso-falhou');
    await win.waitForTimeout(2000);
    const locator = win.locator(`a[href*="id=${RECURSO_ID}"]:not(.courseindex-link):not(.courseindex-chevron)`).first();
    const baseline = new Set(app.windows());
    const popupPromise = win.waitForEvent('popup', { timeout: 2000 }).catch(() => null);
    await locator.click({ timeout: 10000 }).catch(async () => { await locator.click({ timeout: 5000, force: true }).catch(() => {}); });
    const popup = await popupPromise;
    log('POPUP=' + (popup ? 'sim' : 'nao'));
    // espera a janela final acalmar
    const t0 = Date.now();
    while (Date.now() - t0 < 20000) {
      const estavel = app.windows().length;
      await win.waitForTimeout(2000);
      if (app.windows().length === estavel && (popup || app.windows().length > baseline.size)) break;
    }
    const janelas = app.windows();
    for (const w of janelas) {
      const u = typeof w.url === 'function' ? w.url() : '';
      let ti = '';
      try { ti = await w.title(); } catch {}
      log('JANELA url=' + urlPath(u) + ' titulo=' + String(ti).slice(0, 60).replace(/[\r\n]+/g, ' '));
    }
    const alvo = popup || janelas[janelas.length - 1];
    // recon do alvo
    const recon = await alvo.evaluate(() => ({
      urls: location.host + location.pathname,
      ids: ['pdf-novo', 'pdf', 'input-navigate-read', 'ExibicaoAtual', 'divBookMark'].filter((x) => document.getElementById(x)),
      imgs: Array.from(document.querySelectorAll('img')).length,
      alts: Array.from(document.querySelectorAll('img')).map((i) => (i.getAttribute('alt') || '').trim().length).filter((n) => n > 0).slice(0, 12),
      iframes: Array.from(document.querySelectorAll('iframe')).length,
    })).catch((e) => ({ erro: String(e && e.message || e).slice(0, 100) }));
    log('RECON=' + JSON.stringify(recon));
    const expected = { chapter: 1, hasChapter: true, book: 'Empreendedorismo' };
    log('EXTRACT-START');
    const res = await books.extractBook({ app, win: alvo, launchUrl: `https://ava.univesp.br/mod/lti/view.php?id=${RECURSO_ID}`, expected });
    const san = (a) => (a || []).map((x) => String(x)).filter((x) => !/(code=|token|senha|password|wantsurl|login_hint)/i.test(x));
    log('RESULT status=' + res.status + ' formato=' + res.format + ' chars=' + ((res.text || '').length) + ' failureType=' + (res.failureType || '-'));
    log('ATTEMPTS=' + JSON.stringify(san(res.attempts)));
    if (res.validation) log('VALID=' + JSON.stringify({ hasText: res.validation.hasText, endOk: res.validation.endOk, warnings: san(res.validation.warnings) }));
  } finally { await app.close().catch(() => {}); }
})().catch((e) => { console.error('FATAL', String(e && e.message || e).slice(0, 200)); process.exit(1); });
