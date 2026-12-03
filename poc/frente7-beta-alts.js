// Frente 7.3 — Sonda autorizada: Pearson Beta, UMA página fixa + avanço de 1 página.
// Usa as rotinas existentes do driver (mesmos seletores de books.js):
// readPageAlts / readNavState / navigateToPage. Sanitizado: nenhum texto integral
// do livro (apenas trecho inicial de 160 chars como evidência), nenhuma URL com
// code/token, nenhuma credencial. Login automatizado conforme autorização
// expressa do responsável (divergência de protocolo registrada no relatório).
const path = require('path');
const { _electron } = require('playwright-core');
const books = require('../src/extract/books');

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

// Mesmos seletores do driver de books.js (readNavState/readPageAlts).
const readState = (page) => page.evaluate(() => {
  const inp = document.querySelector('input#input-navigate-read, input[type="number"]');
  const ex = document.getElementById('ExibicaoAtual');
  const imgs = Array.from(document.querySelectorAll('img[class^="PdfImageView_pageImage"]'));
  const alts = imgs.map((i) => i.getAttribute('alt') || '');
  const nonEmpty = alts.filter((t) => t.trim());
  return {
    input: inp ? inp.value : null,
    shown: ex ? (ex.textContent || '').replace(/\D+/g, '') : null,
    imgs: imgs.length,
    altsNaoVazios: nonEmpty.length,
    totalAltChars: alts.reduce((a, t) => a + t.length, 0),
    primeiroAltInicio: (nonEmpty[0] || '').slice(0, 160),
    primeiroAltFim: (nonEmpty[0] || '').slice(-80),
  };
}).catch(() => null);

async function findReader(app) {
  const found = [];
  for (const w of books.allWindows(app)) {
    const st = await readState(w);
    if (st && (st.imgs > 0 || st.shown !== null)) found.push({ kind: 'janela', page: w, st });
  }
  for (const f of await books.collectFrames(app)) {
    const st = await readState(f.frame);
    if (st && (st.imgs > 0 || st.shown !== null)) found.push({ kind: 'frame', page: f.frame, st });
  }
  return found;
}

(async () => {
  const t0 = new Date().toISOString();
  const electronPath = require('electron');
  const app = await _electron.launch({ args: [path.join(__dirname, '..', 'electron', 'browser.js')], executablePath: typeof electronPath === 'string' ? electronPath : process.execPath });
  try {
    const win = await app.firstWindow();
    await win.waitForSelector('body', { timeout: 30000 });
    if (!(await login(win))) throw new Error('login-nao-concluido');
    console.log(JSON.stringify({ passo: 'login-ok', quando: new Date().toISOString() }));

    await win.goto(`${BASE}/mod/lti/launch.php?id=${LTI}&triggerview=0`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await win.waitForTimeout(4000);

    // Seleção do leitor Beta (#pdf-novo), como no fluxo de produção.
    const clicked = await win.evaluate(() => { const b = document.getElementById('pdf-novo'); if (!b) return false; b.click(); return true; }).catch(() => false);
    console.log(JSON.stringify({ passo: 'selecao-beta', clicado: clicked, quando: new Date().toISOString() }));

    // Localiza o leitor: varre janelas E frames; dispensa o diálogo "continuar
    // de onde parou" em qualquer janela (mesmos seletores do handleDialog).
    let ctx = null;
    const dl = Date.now() + 60000;
    while (Date.now() < dl && !ctx) {
      for (const w of books.allWindows(app)) {
        const d = await w.evaluate(() => {
          const btns = Array.from(document.querySelectorAll('button, [role="button"], a'));
          const label = (b) => ((b.textContent || '') + ' ' + (b.getAttribute('aria-label') || ''));
          const current = btns.find((b) => /p[aá]gina\s+atual|current\s+page/i.test(label(b)));
          if (current) { current.click(); return 'pagina-atual'; }
          return btns.some((b) => /[uú]ltima\s+p[aá]gina|last\s+page/i.test(label(b))) ? 'dialogo-sem-botao-seguro' : 'sem-dialogo';
        }).catch(() => 'erro');
        if (d === 'pagina-atual') console.log(JSON.stringify({ passo: 'dialogo', url: books.sanitizeUrlForReport(w.url()), resultado: d, quando: new Date().toISOString() }));
      }
      for (const f of await books.collectFrames(app)) {
        const st = await readState(f.frame);
        if (st && (st.imgs > 0 || st.shown !== null || st.input !== null)) { ctx = { kind: 'frame', page: f.frame, url: f.url }; break; }
      }
      if (!ctx) {
        for (const w of books.allWindows(app)) {
          const st = await readState(w);
          if (st && (st.imgs > 0 || st.shown !== null || st.input !== null)) { ctx = { kind: 'janela', page: w, url: w.url() }; break; }
        }
      }
      if (!ctx) await win.waitForTimeout(2500);
    }
    if (!ctx) {
      const dump = [];
      for (const w of books.allWindows(app)) {
        const wurl = books.sanitizeUrlForReport(w.url());
        for (const f of w.frames()) {
          const d = await f.evaluate(() => ({
            ready: document.readyState,
            ids: Array.from(document.querySelectorAll('[id]')).map((e) => e.id).filter((x) => /^(pdf|summary|input-navigate|ExibicaoAtual|divBookMark|page-canvas|btn)/i.test(x)).slice(0, 15),
            imgsTotais: document.querySelectorAll('img').length,
            imgsPdfView: document.querySelectorAll('img[class^="PdfImageView"]').length,
            iframes: document.querySelectorAll('iframe').length,
            body0: ((document.body && document.body.innerText) || '').replace(/\s+/g, ' ').slice(0, 90),
          })).catch((e) => ({ erro: String(e && e.message || e).slice(0, 80) }));
          dump.push({ wurl, furl: books.sanitizeUrlForReport(f.url()), ...d });
        }
      }
      console.log(JSON.stringify({ passo: 'diagnostico-sem-leitor', quando: new Date().toISOString(), dump }));
      throw new Error('leitor-beta-nao-encontrado');
    }
    const readerUrl = books.sanitizeUrlForReport(ctx.url || ctx.page.url());
    console.log(JSON.stringify({ passo: 'leitor-encontrado', tipo: ctx.kind, url: readerUrl, quando: new Date().toISOString() }));

    const p0 = Date.now();
    let st0 = ctx.st || null;
    // Confirma que o leitor estabilizou (página corrente visível + imagens).
    for (let i = 0; i < 15; i++) {
      if (st0 && (st0.imgs > 0 || st0.shown !== null || st0.input !== null)) break;
      await win.waitForTimeout(2500);
      // o frame ativo pode trocar durante o boot; revarre se o atual não responder
      const again = ctx.kind === 'frame' ? await readState(ctx.page) : null;
      st0 = (again && (again.imgs > 0 || again.shown !== null || again.input !== null)) ? again : st0;
      if (!st0 || (st0.imgs === 0 && st0.shown === null && st0.input === null)) {
        for (const f of await books.collectFrames(app)) {
          const st = await readState(f.frame);
          if (st && (st.imgs > 0 || st.shown !== null || st.input !== null)) { ctx = { kind: 'frame', page: f.frame, url: f.url }; st0 = st; break; }
        }
      }
    }
    const pagina = st0.shown !== null ? Number(st0.shown) : (st0.input !== null ? Number(st0.input) : null);
    console.log(JSON.stringify({ passo: 'pagina-base', estabilizouMs: Date.now() - p0, pagina, estado: { ...st0, primeiroAltInicio: st0.primeiroAltInicio, primeiroAltFim: st0.primeiroAltFim }, quando: new Date().toISOString() }));

    // Avança UMA página (mesma técnica de navigateToPage em books.js).
    const alvo = pagina !== null ? pagina + 1 : null;
    if (alvo === null) throw new Error('pagina-corrente-indeterminada');
    const nav = await ctx.page.evaluate((n) => {
      const inp = document.querySelector('input#input-navigate-read, input[type="number"]');
      if (!inp) return false;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(inp, String(n));
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }, alvo).catch(() => false);
    console.log(JSON.stringify({ passo: 'navegacao', alvo, disparada: nav, quando: new Date().toISOString() }));

    // Aguarda o estado refletir a nova página (até ~20s).
    let st1 = null;
    const dl2 = Date.now() + 20000;
    while (Date.now() < dl2) {
      await win.waitForTimeout(2000);
      st1 = await readState(ctx.page);
      if (st1 && ((st1.shown !== null && Number(st1.shown) === alvo) || (st1.input !== null && Number(st1.input) === alvo))) break;
    }
    const mesmoInicio = !!(st0 && st1 && st0.primeiroAltInicio && st0.primeiroAltInicio === st1.primeiroAltInicio && st1.primeiroAltInicio.length > 0);
    console.log(JSON.stringify({
      passo: 'pagina-avancada',
      pagina: st1 ? (st1.shown !== null ? st1.shown : st1.input) : null,
      estado: st1,
      assinaturaPrimeiroAltMudou: !mesmoInicio,
      quando: new Date().toISOString(),
    }));

    console.log(JSON.stringify({
      passo: 'resumo',
      lti: LTI,
      urlLeitor: readerUrl,
      janelas: books.allWindows(app).length,
      altPaginaBase: { imgs: st0.imgs, naoVazios: st0.altsNaoVazios, totalChars: st0.totalAltChars },
      altPaginaSeguinte: st1 ? { imgs: st1.imgs, naoVazios: st1.altsNaoVazios, totalChars: st1.totalAltChars } : null,
      conclusaoPrevia: st0.altsNaoVazios > 0 ? 'alt-presente' : 'alt-ausente',
      quando: new Date().toISOString(),
    }));
  } finally {
    await app.close().catch(() => {});
  }
})().catch((e) => { console.error('FATAL', String(e && e.message || e)); process.exit(1); });
