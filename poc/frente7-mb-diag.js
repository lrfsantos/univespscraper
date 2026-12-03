// Diagnóstico (sanitizado): o que acontece ao CLICAR o recurso na página
// intermediária mod/url?id=86090 — href do âncora, popup/navegação, URL final.
const path = require('path');
const { _electron } = require('playwright-core');
const BASE = 'https://ava.univesp.br';

const hostP = (u) => { try { const x = new URL(u); return { host: x.host, p: x.pathname.slice(0, 70), hash: (x.hash || '').slice(0, 40) }; } catch { return { host: null, p: String(u || '').slice(0, 50), hash: null }; } };

(async () => {
  const electronPath = require('electron');
  const app = await _electron.launch({ args: [path.join(__dirname, '..', 'electron', 'browser.js')], executablePath: typeof electronPath === 'string' ? electronPath : process.execPath });
  try {
    const win = await app.firstWindow();
    await win.waitForSelector('body', { timeout: 30000 });
    const USERNAME = process.env.UNIVESP_USERNAME;
    const PASSWORD = process.env.UNIVESP_PASSWORD;
    if (!USERNAME || !PASSWORD) throw new Error('variaveis de ambiente ausentes');
    await win.goto(`${BASE}/custom/univesp_saml.php?wantsurl=${encodeURIComponent(BASE + '/')}&login_hint=${encodeURIComponent(USERNAME)}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await win.waitForSelector('form[name="f"]', { timeout: 30000 });
    await win.fill('input#password', PASSWORD);
    await Promise.all([win.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {}), win.click('button[type="submit"]')]);
    await win.waitForTimeout(3000);
    await win.goto(`${BASE}/mod/url/view.php?id=86090`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await win.waitForTimeout(5000);
    const anchor = await win.evaluate(() => {
      const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
      const sanit = (h) => String(h || '').replace(/([?&][^=]+)=[^&]*/g, '$1=***');
      const html = document.documentElement.outerHTML;
      const alvo = /minhabiblioteca|bvirtual|jigsaw|vitalsource/i;
      const idx = html.search(alvo);
      const contexto = idx >= 0 ? sanit(html.slice(Math.max(0, idx - 150), idx + 150)) : null;
      const tbAnchors = [...document.querySelectorAll('a')].filter((a) => /texto-base/i.test(a.textContent || '')).map((a) => ({ t: norm(a.textContent).slice(0, 45), target: a.getAttribute('target'), href: sanit(a.getAttribute('href') || '').slice(0, 110) }));
      return { achouNoHtml: idx >= 0, contexto, tbAnchors };
    }).catch((e) => ({ erro: String(e).slice(0, 100) }));
    console.log(JSON.stringify({ passo: 'anchor', anchor }, null, 1));

    const baseline = new Set(app.windows());
    const popupPromise = win.waitForEvent('popup', { timeout: 30000 }).catch(() => null);
    await win.evaluate(() => { const a = [...document.querySelectorAll('a')].find((x) => /texto-base/i.test(x.textContent || '') && /[ée]tica profissional/i.test(x.textContent || '')); if (a) { a.scrollIntoView(); a.click(); } }).catch(() => {});
    const popup = await popupPromise;
    console.log(JSON.stringify({ passo: 'popup', nasceu: !!popup, url: popup ? hostP(popup.url()) : null }));

    for (let t = 0; t < 10; t++) {
      await win.waitForTimeout(2000);
      const nov = app.windows().filter((w) => !baseline.has(w));
      const estado = {
        t: (t + 1) * 2,
        win: hostP(win.url()),
        janelasNovas: nov.length,
        nov: nov.map((w) => hostP(w.url())),
        framesWin: win.frames().map((f) => hostP(f.url())).filter((x) => x.host && !/ava\.univesp\.br$/.test(x.host)).slice(0, 5),
      };
      console.log(JSON.stringify({ passo: 'estado', ...estado }));
      if (estado.janelasNovas.length || (estado.win.host && !/ava\.univesp\.br$/.test(estado.win.host))) break;
    }
  } finally {
    await app.close().catch(() => {});
  }
})().catch((e) => { console.error('FATAL', String(e && e.message || e)); process.exit(1); });
