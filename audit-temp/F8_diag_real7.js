// DIAGNÓSTICO REAL F8 v7 — entradas duplicadas do sumário Beta: itens 3/4
// ("Unidade 2") e 5/6 ("Unidade 3"). Clica cada um e lê a página destino
// (input#input-navigate-read) → mostra se duplicatas têm o MESMO destino
// (render duplicado) ou destinos diferentes (unidade dividida).
const path = require('path');
const { _electron } = require('playwright-core');

const USERNAME = process.env.UNIVESP_USERNAME;
const PASSWORD = process.env.UNIVESP_PASSWORD;
if (!USERNAME || !PASSWORD) throw new Error('variaveis de ambiente ausentes');
const BASE = 'https://ava.univesp.br';
const COURSE = `${BASE}/course/view.php?id=19942`;
const RECURSO_ID = process.argv[2] || '263486';
const ITENS = (process.argv[3] || '3,4,5,6').split(',').map(Number);

function log(l) { console.log(`[${new Date().toISOString()}] ${l}`); }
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
    const alvo = popup || app.windows().filter((w) => !baseline.has(w))[0] || win;
    await alvo.waitForTimeout(8000);
    await alvo.evaluate(() => { const b = document.getElementById('pdf-novo'); if (b) b.click(); }).catch(() => {});
    await alvo.waitForTimeout(6000);
    await alvo.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const cont = btns.find((b) => /p[áa]gina atual/i.test(b.textContent || ''));
      if (cont) cont.click();
    }).catch(() => {});
    await alvo.waitForTimeout(3000);
    const lerPag = () => alvo.evaluate(() => {
      const inp = document.querySelector('input#input-navigate-read, input[type="number"]');
      return inp ? inp.value : null;
    }).catch(() => null);
    for (const n of ITENS) {
      // (re)abre o sumário, clica o item N, lê a página destino
      await alvo.evaluate(() => { const b = document.getElementById('summary-btn'); if (b) b.click(); }).catch(() => {});
      await alvo.waitForTimeout(2000);
      const ok = await alvo.evaluate((idx) => {
        const b = document.getElementById('summary-item-' + idx);
        if (!b) return false;
        b.click();
        return true;
      }, n).catch(() => false);
      await alvo.waitForTimeout(3500);
      const pag = await lerPag();
      log('ITEM ' + n + ' clicado=' + ok + ' pagina-destino=' + pag);
    }
  } finally { await app.close().catch(() => {}); }
})().catch((e) => { console.error('FATAL', String(e && e.message || e).slice(0, 200)); process.exit(1); });
