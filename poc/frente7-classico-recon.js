// Frente 7 — reconhecimento estrutural do leitor Clássico (sanitizado):
// login automatizado (divergência ordenada pelo responsável), abre o recurso
// ADM270, seleciona o Clássico (#pdf) e mapeia janelas/frames — APENAS
// estrutura: hosts, presença de seletores, ids de elementos (sem texto de
// conteúdo, sem credenciais, sem URLs assinadas completas).
const path = require('path');
const { _electron } = require('playwright-core');

const BASE = 'https://ava.univesp.br';
const LTI = process.env.F7_LTI || '263475';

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
    const dl = Date.now() + 120000;
    let ok = false;
    while (Date.now() < dl) {
      const u = win.url();
      if (u.includes('ava.univesp.br') && !/login|saml/.test(u) && await win.evaluate(() => !document.querySelector('form[name="f"]')).catch(() => false)) { ok = true; break; }
      await win.waitForTimeout(1500);
    }
    if (!ok) throw new Error('login-nao-concluido');
    console.log(JSON.stringify({ passo: 'login-ok', quando: new Date().toISOString() }));

    await win.goto(`${BASE}/mod/lti/launch.php?id=${LTI}&triggerview=0`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await win.waitForTimeout(5000);
    console.log(JSON.stringify({ passo: 'tela-selecao', urlHost: new URL(win.url()).host }));

    const antes = new Set(app.windows().map((w) => w));
    const clicou = await win.evaluate(() => { const b = document.getElementById('pdf'); if (b) { b.click(); return true; } return false; }).catch(() => false);
    await win.waitForTimeout(10000);
    console.log(JSON.stringify({ passo: 'selecao-classic', clicou, janelasNovas: app.windows().filter((w) => !antes.has(w)).length }));

    for (const [wi, w] of app.windows().entries()) {
      const wurl = (() => { try { const u = new URL(w.url()); return { host: u.host, temCode: /[?&]code=/.test(u.search), caminho: u.pathname.slice(0, 60) }; } catch { return { host: null, temCode: false, caminho: null }; } })();
      const frames = [w.mainFrame(), ...w.frames().filter((f) => f !== w.mainFrame())];
      for (const [fi, fr] of frames.entries()) {
        const info = await fr.evaluate(() => {
          const sel = (s) => !!document.querySelector(s);
          const ids = [...document.querySelectorAll('[id]')].map((e) => e.id).filter(Boolean).slice(0, 60);
          return {
            host: location.host, caminho: location.pathname.slice(0, 60), temCode: /[?&]code=/.test(location.href),
            inputNav: sel('input#input-navigate-read'), inputNumber: sel('input[type="number"]'),
            divBookMark: sel('#divBookMark'), pageCanvas: sel('#page-canvas'), sumario: sel('section.sumario'),
            imgs: document.querySelectorAll('img').length, canvas: document.querySelectorAll('canvas').length,
            iframes: document.querySelectorAll('iframe').length, ids,
          };
        }).catch(() => null);
        if (info) console.log(JSON.stringify({ passo: 'estrutura', janela: wi, frame: fi, ehPrincipal: w === win, ...info }));
      }
    }
  } finally {
    await app.close().catch(() => {});
  }
})().catch((e) => { console.error('FATAL', String(e && e.message || e)); process.exit(1); });
