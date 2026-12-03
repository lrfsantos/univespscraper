// DIAGNÓSTICO REAL F8 — UM recurso texto-base Pearson (LTI id=263475, S1 Unidade 1).
// Igual ao full-course-extract (login automatizado autorizado pelo responsável),
// mas imprime attempts SANITIZADOS do extractBook + recon do DOM do leitor.
// Sanitização: SENSITIVE_REPORT_RE (mesma regex da produção) + sem readerUrl/URLs.
const fs = require('fs');
const path = require('path');
const { _electron } = require('playwright-core');
const books = require('../src/extract/books');

const USERNAME = process.env.UNIVESP_USERNAME;
const PASSWORD = process.env.UNIVESP_PASSWORD;
if (!USERNAME || !PASSWORD) throw new Error('variaveis de ambiente ausentes');
const BASE = 'https://ava.univesp.br';
const LTI = process.argv[2] || `${BASE}/mod/lti/view.php?id=263475`;
const CHAPTER = Number(process.argv[3] || 1);
const SENSITIVE = /(password|senha|token|access_token|refresh_token|code=|authorization|cookie|session|login_hint|wantsurl)=/i;
const san = (s) => String(s || '').split(/\s*[,;]\s*/).filter((a) => a && !SENSITIVE.test(a));

function log(l) { console.log(`[${new Date().toISOString()}] ${l}`); }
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
    // login (igual ao full-course-extract)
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
    if (!(await gotoSafe(win, LTI))) throw new Error('goto-lti-falhou');
    // espera o leitor/tela existir
    const t0 = Date.now();
    let temLeitor = false;
    while (Date.now() - t0 < 45000) {
      temLeitor = await win.evaluate(() => !!(document.getElementById('pdf-novo') || document.getElementById('pdf'))).catch(() => false);
      if (temLeitor) break;
      await win.waitForTimeout(1500);
    }
    log('LEITOR-NA-TELA=' + temLeitor);
    // recon do DOM (sem URLs)
    const recon = await win.evaluate(() => {
      const ids = ['pdf-novo', 'pdf', 'input-navigate-read', 'ExibicaoAtual', 'divBookMark'];
      const img = document.querySelectorAll('img');
      const alts = Array.from(img).map((i) => (i.getAttribute('alt') || '').trim().length).filter((n) => n > 0);
      return {
        ids: ids.filter((x) => document.getElementById(x)),
        input: (document.querySelector('input#input-navigate-read') || {}).value || null,
        aria: ((document.querySelector('input#input-navigate-read') || {}).getAttribute && document.querySelector('input#input-navigate-read').getAttribute('aria-label')) || null,
        imgs: img.length, altsComTexto: alts.length, altExemplo: alts.length ? 'len=' + alts[0] : null,
        iframes: Array.from(document.querySelectorAll('iframe')).length,
      };
    }).catch((e) => ({ erro: String(e && e.message || e).slice(0, 100) }));
    log('RECON=' + JSON.stringify(recon));
    const expected = { chapter: CHAPTER, hasChapter: true, book: 'Empreendedorismo' };
    log('EXTRACT-START');
    const res = await books.extractBook({ app, win, launchUrl: LTI, expected });
    log('RESULT status=' + res.status + ' formato=' + res.format + ' chars=' + (res.chars || (res.text || '').length) + ' failureType=' + (res.failureType || '-'));
    log('ATTEMPTS=' + JSON.stringify(san(res.attempts)));
    if (res.validation) log('VALID=' + JSON.stringify({ hasText: res.validation.hasText, startOk: res.validation.startOk, midOk: res.validation.midOk, endOk: res.validation.endOk, warnings: san(res.validation.warnings) }));
    if (res.structural) log('STRUCT=' + JSON.stringify({ epubBoundaryConfirmed: res.structural.epubBoundaryConfirmed, epubChapterConfirmed: res.structural.epubChapterConfirmed, packageUsed: res.structural.packageUsed, packageUnavailableReason: res.structural.packageUnavailableReason || null }));
  } finally { await app.close().catch(() => {}); }
})().catch((e) => { console.error('FATAL', String(e && e.message || e).slice(0, 200)); process.exit(1); });
