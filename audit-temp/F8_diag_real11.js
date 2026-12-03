// DIAGNÓSTICO REAL F8 v11 — replica o fluxo do poc (aguardarPopupFinal 8s +
// loop #pdf-novo/#pdf 30s + extractBook jaAberto) e loga o DOM da tela
// bvirtual (texto + botões) ANTES e DEPOIS do extractBook.
const path = require('path');
const { _electron } = require('playwright-core');
const books = require('../src/extract/books');

const USERNAME = process.env.UNIVESP_USERNAME;
const PASSWORD = process.env.UNIVESP_PASSWORD;
if (!USERNAME || !PASSWORD) throw new Error('variaveis de ambiente ausentes');
const BASE = 'https://ava.univesp.br';
const COURSE = `${BASE}/course/view.php?id=19942`;
const RECURSOS = (process.argv.slice(2).length ? process.argv.slice(2) : ['263475', '263486']);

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
    const dumpTela = async (tag, w) => {
      try {
        const d = await w.evaluate(() => ({
          url: location.href,
          texto: (document.body.innerText || '').slice(0, 400),
          botoes: Array.from(document.querySelectorAll('button, a')).map((e) => (e.id ? '#' + e.id : '') + (e.innerText || '').trim().slice(0, 40)).filter(Boolean).slice(0, 15),
          iframes: Array.from(document.querySelectorAll('iframe')).map((f) => f.src).slice(0, 5),
        }));
        log(`TELA[${tag}] url=${urlPath(d.url)}`);
        log(`TELA[${tag}] texto=${JSON.stringify(d.texto)}`);
        log(`TELA[${tag}] botoes=${JSON.stringify(d.botoes)}`);
        log(`TELA[${tag}] iframes=${JSON.stringify(d.iframes.map(urlPath))}`);
      } catch (e) { log(`TELA[${tag}] falha-ler-dom ${String(e && e.message || e).slice(0, 100)}`); }
    };

    for (const RECURSO_ID of RECURSOS) {
      log('=== RECURSO ' + RECURSO_ID + ' ===');
      if (!(await gotoSafe(win, COURSE))) continue;
      await win.waitForTimeout(2000);
      const locator = win.locator(`a[href*="id=${RECURSO_ID}"]:not(.courseindex-link):not(.courseindex-chevron)`).first();
      const baseline = new Set(app.windows());
      const popupPromise = win.waitForEvent('popup', { timeout: 2000 }).catch(() => null);
      const t0 = Date.now();
      await locator.click({ timeout: 10000 }).catch(async () => { await locator.click({ timeout: 5000, force: true }).catch(() => {}); });
      const popup = await popupPromise;
      const alvo = popup || app.windows().filter((w) => !baseline.has(w))[0] || win;
      // fluxo do poc: aguardarPopupFinal ~8s (externa + domcontentloaded)
      const prazo = Date.now() + 8000;
      while (Date.now() < prazo) {
        const u = alvo.url();
        if (!/ava\.univesp\.br/.test(u)) break;
        await alvo.waitForTimeout(250).catch(() => {});
      }
      try { await alvo.waitForLoadState('domcontentloaded', { timeout: 3000 }); } catch {}
      log('POS-POPUP ' + Math.round((Date.now() - t0) / 1000) + 's url=' + urlPath(alvo.url()));
      // fluxo do poc: loop #pdf-novo/#pdf até 30s
      const dl2 = Date.now() + 30000;
      let tem = false;
      while (Date.now() < dl2) {
        tem = await alvo.evaluate(() => !!(document.getElementById('pdf-novo') || document.getElementById('pdf'))).catch(() => false);
        if (tem) break;
        await alvo.waitForTimeout(1500);
      }
      log('LOOP-PDF ' + (tem ? 'achou em ' + Math.round((Date.now() - t0) / 1000) + 's' : 'NAO achou em 30s'));
      await dumpTela('antes', alvo);
      const res = await books.extractBook({ app, win: alvo, launchUrl: `${BASE}/mod/lti/view.php?id=${RECURSO_ID}`, expected: { chapter: 1, hasChapter: true, chapterKind: 'unidade', book: 'Empreendedorismo' }, opts: { jaAberto: true, observeTimeoutMs: 30000, waitTimeoutMs: 8000, pageWaitMs: 6000 } });
      log('RESULT status=' + res.status + ' formato=' + res.format + ' chars=' + ((res.text || '').length) + ' failureType=' + (res.failureType || '-'));
      log('ATTEMPTS=' + JSON.stringify(san(res.attempts)));
      await dumpTela('depois', alvo);
      for (const w of app.windows()) { if (w !== win) await w.close().catch(() => {}); }
    }
  } finally { await app.close().catch(() => {}); }
})().catch((e) => { console.error('FATAL', String(e && e.message || e).slice(0, 200)); process.exit(1); });
