// DIAGNÓSTICO REAL F8 v2 — forma REAL das URLs do leitor Pearson + resultado do
// extractBook em 2 recursos. Sanitização: só host+path (query descartada).
const path = require('path');
const { _electron } = require('playwright-core');
const books = require('../src/extract/books');

const USERNAME = process.env.UNIVESP_USERNAME;
const PASSWORD = process.env.UNIVESP_PASSWORD;
if (!USERNAME || !PASSWORD) throw new Error('variaveis de ambiente ausentes');
const BASE = 'https://ava.univesp.br';
const LTIS = (process.argv.slice(2).length ? process.argv.slice(2) : ['263475', '263486']).map((id) => `${BASE}/mod/lti/view.php?id=${id}`);

function log(l) { console.log(`[${new Date().toISOString()}] ${l}`); }
const urlPath = (u) => { try { const x = new URL(u); return x.host + x.pathname; } catch { return String(u || '').slice(0, 60); } };
async function gotoSafe(win, url) {
  try { await win.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }); return true; }
  catch (e) { log('goto-falhou ' + String(e && e.message || e).slice(0, 80)); return false; }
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

    for (const lti of LTIS) {
      log('=== LTI ' + lti.split('id=')[1] + ' ===');
      if (!(await gotoSafe(win, lti))) continue;
      // espera conteúdo: img com alt OU ids do leitor
      const t0 = Date.now();
      let pronto = false;
      while (Date.now() - t0 < 45000) {
        pronto = await win.evaluate(() => {
          const ids = !!(document.getElementById('pdf-novo') || document.getElementById('pdf'));
          const alts = Array.from(document.querySelectorAll('img')).filter((i) => (i.getAttribute('alt') || '').trim().length > 0).length;
          return ids || alts >= 5;
        }).catch(() => false);
        if (pronto) break;
        await win.waitForTimeout(2000);
      }
      log('PRONTO=' + pronto + ' em ' + Math.round((Date.now() - t0) / 1000) + 's');
      const recon = await win.evaluate(() => ({
        urls: [location.host + location.pathname].concat(Array.from(document.querySelectorAll('iframe')).map((f) => { try { const u = new URL(f.src); return 'IFRAME ' + u.host + u.pathname; } catch { return ''; } })).filter(Boolean),
        ids: ['pdf-novo', 'pdf', 'input-navigate-read', 'ExibicaoAtual', 'divBookMark', 'reader', 'viewer'].filter((x) => document.getElementById(x)),
        imgs: Array.from(document.querySelectorAll('img')).length,
        alts: Array.from(document.querySelectorAll('img')).map((i) => (i.getAttribute('alt') || '').trim().length).filter((n) => n > 0).slice(0, 12),
        classesImg: [...new Set(Array.from(document.querySelectorAll('img')).flatMap((i) => Array.from(i.classList)).filter((c) => /pdf|page|image/i.test(c)))].slice(0, 6),
      })).catch((e) => ({ erro: String(e && e.message || e).slice(0, 100) }));
      log('RECON=' + JSON.stringify(recon));
      const expected = { chapter: 1, hasChapter: true, book: 'Empreendedorismo' };
      const res = await books.extractBook({ app, win, launchUrl: lti, expected });
      const san = (a) => (a || []).map((x) => String(x)).filter((x) => !/(code=|token|senha|password|wantsurl|login_hint)/i.test(x));
      log('RESULT status=' + res.status + ' formato=' + res.format + ' chars=' + ((res.text || '').length) + ' failureType=' + (res.failureType || '-'));
      log('ATTEMPTS=' + JSON.stringify(san(res.attempts)));
      // volta ao AVA para o próximo recurso
      await gotoSafe(win, BASE + '/my/courses.php');
      await win.waitForTimeout(2000);
    }
  } finally { await app.close().catch(() => {}); }
})().catch((e) => { console.error('FATAL', String(e && e.message || e).slice(0, 200)); process.exit(1); });
