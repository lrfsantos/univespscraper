// Frente 7 — Minha Biblioteca: diagnóstico de NAVEGAÇÃO no leitor (sanitizado).
// O adaptador de produção ficou 'inaccessible' (readEpubActiveDocument acha a
// identidade cover.xhtml reliable, mas o corpo vem vazio e o TOC não é achado).
// Este diagnóstico mapeia a UI REAL do leitor (buttons/aria-labels), abre o
// sumário se existir, navega ao cap. 1 (contagem/hashes apenas) e ao cap. 2
// (identidade + heading ≤120) — MESMO escopo aprovado, clicando links reais.
// NUNCA: texto integral, credenciais, URLs assinadas. Produção intocada.
const path = require('path');
const { _electron } = require('playwright-core');

const BASE = 'https://ava.univesp.br';
const hash = (s) => { let h = 5381; for (const c of String(s || '').toLowerCase().replace(/\s+/g, '')) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return String(h); };
const slice = (s, n = 120) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const hostP = (u) => { try { const x = new URL(u); return { host: x.host, p: x.pathname.slice(0, 80) }; } catch { return { host: null, p: null }; } };

async function main() {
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
    await win.goto(`${BASE}/course/view.php?id=18491`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await win.waitForTimeout(5000);
    const recurso = await win.evaluate(() => {
      const alvos = [...document.querySelectorAll('a[href*="/mod/url/view.php"]')];
      const a = alvos.find((x) => /texto-base/i.test(x.textContent || '') && /[ée]tica profissional/i.test(x.textContent || ''));
      return a ? a.getAttribute('href') : null;
    }).catch(() => null);
    if (!recurso) throw new Error('recurso-nao-encontrado');
    await win.goto(recurso, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await win.waitForTimeout(3000);
    await win.evaluate(() => { const a = [...document.querySelectorAll('a')].find((x) => /texto-base/i.test(x.textContent || '') && /[ée]tica profissional/i.test(x.textContent || '') && /login_mb|minhabiblioteca|bvirtual/.test(x.getAttribute('href') || '')); if (a) { a.scrollIntoView(); a.click(); } }).catch(() => {});
    const dl0 = Date.now() + 90000;
    let readerWin = null;
    while (Date.now() < dl0 && !readerWin) {
      readerWin = app.windows().find((w) => { try { return /minhabiblioteca/.test(w.url()); } catch { return false; } });
      if (!readerWin) await win.waitForTimeout(2000);
    }
    if (!readerWin) throw new Error('leitor-nao-carregou');
    console.log(JSON.stringify({ passo: 'leitor', ...hostP(readerWin.url()) }));
    await readerWin.waitForTimeout(15000).catch(() => {}); // leitor monta devagar

    // 1) mapa de frames: EPUB frames com contagem de texto (sem conteúdo)
    const frames = [];
    for (const w of app.windows()) {
      for (const f of w.frames()) {
        const u = (() => { try { return f.url(); } catch { return ''; } })();
        if (!/epub\/OEBPS\/Text\/|pageid|reader/i.test(u)) continue;
        const n = await f.evaluate(() => (document.body ? (document.body.innerText || '').trim().length : -1)).catch(() => -2);
        frames.push({ ...hostP(u), ehXhtml: /Text\/.*xhtml/i.test(u), charsTexto: n, doc: (u.match(/Text\/([^\/?#]+)\.xhtml/i) || [])[1] || null });
      }
    }
    console.log(JSON.stringify({ passo: 'frames', frames }));

    // 2) mapa da UI do leitor (labels ≤40, ids/aria de sumário)
    const ui = await readerWin.evaluate(() => {
      const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
      const bts = [...document.querySelectorAll('button, [role="button"]')].map((b) => ({ t: norm(b.innerText || b.getAttribute('aria-label')).slice(0, 40), aria: (b.getAttribute('aria-label') || '').slice(0, 40) || null, id: b.id || null }));
      const sumarioCands = [...document.querySelectorAll('[id*="umario" i], [class*="umario" i], [id*="indice" i], [class*="toc" i], [aria-label*="sumário" i], [aria-label*="índice" i]')].length;
      const drawer = [...document.querySelectorAll('[class*="drawer" i], [class*="sidebar" i], [class*="panel" i], nav')].length;
      return { botoes: bts.slice(0, 30), totalBotoes: bts.length, sumarioCands, drawer };
    }).catch((e) => ({ erro: String(e).slice(0, 80) }));
    console.log(JSON.stringify({ passo: 'ui', ui }));

    // 3) abrir o sumário (clicar candidato com label sumário/índice/toc/contents) e listar entradas
    const abriu = await readerWin.evaluate(() => {
      const norm = (el) => (el.innerText || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
      const bts = [...document.querySelectorAll('button, [role="button"], a')];
      const b = bts.find((x) => /sum[áa]rio|[íi]ndice|contents|\btoc\b/i.test(norm(x)));
      if (b) { b.click(); return norm(b).slice(0, 40); }
      return null;
    }).catch(() => null);
    await readerWin.waitForTimeout(4000);
    console.log(JSON.stringify({ passo: 'sumario', abriu }));
    const entradas = await readerWin.evaluate(() => {
      const norm = (el) => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      const itens = [...document.querySelectorAll('a, [role="button"], button, li')].map((el) => norm(el)).filter((t) => t && t.length > 3 && t.length < 120);
      return [...new Set(itens)].slice(0, 40);
    }).catch(() => []);
    console.log(JSON.stringify({ passo: 'entradas', entradas }));

    // 4) navegar ao cap 1 via entrada real (se existir) e medir o doc ativo
    const clicou1 = await readerWin.evaluate(() => {
      const norm = (el) => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      const a = [...document.querySelectorAll('a, [role="button"], button, li')].find((el) => /^cap[ií]tulo\s*1\b|^1\s*[-–—.]\s|unidade\s*1\b/i.test(norm(el)) && norm(el).length < 120);
      if (a) { a.click(); return norm(a).slice(0, 60); }
      return null;
    }).catch(() => null);
    await readerWin.waitForTimeout(8000);
    console.log(JSON.stringify({ passo: 'nav-cap1', clicou1 }));

    // re-ler frames após navegação
    const frames2 = [];
    for (const w of app.windows()) {
      for (const f of w.frames()) {
        const u = (() => { try { return f.url(); } catch { return ''; } })();
        if (!/epub\/OEBPS\/Text\//i.test(u)) continue;
        const ev = await f.evaluate(() => {
          const t = (document.body ? (document.body.innerText || '') : '').trim();
          const blocos = t.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
          const hash = (s) => { let h = 5381; for (const c of s.toLowerCase().replace(/\s+/g, '')) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return String(h); };
          return { chars: t.length, blocos: blocos.length, longos: blocos.filter((b) => b.length >= 200).length, hash: hash(t), inicio: t.slice(0, 120), htmlLen: (document.documentElement.innerHTML || '').length, textLayer: !!document.querySelector('.textLayer') };
        }).catch(() => null);
        frames2.push({ ...hostP(u), doc: (u.match(/Text\/([^\/?#]+)\.xhtml/i) || [])[1] || null, ev });
      }
    }
    console.log(JSON.stringify({ passo: 'frames-pos-cap1', frames2 }));

    // 5) cap 2: identidade + heading apenas
    const clicou2 = await readerWin.evaluate(() => {
      const norm = (el) => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      const a = [...document.querySelectorAll('a, [role="button"], button, li')].find((el) => /^cap[ií]tulo\s*2\b|^2\s*[-–—.]\s|unidade\s*2\b/i.test(norm(el)) && norm(el).length < 120);
      if (a) { a.click(); return norm(a).slice(0, 60); }
      return null;
    }).catch(() => null);
    await readerWin.waitForTimeout(8000);
    const doc2 = [];
    for (const w of app.windows()) {
      for (const f of w.frames()) {
        const u = (() => { try { return f.url(); } catch { return ''; } })();
        if (!/epub\/OEBPS\/Text\//i.test(u)) continue;
        const ev = await f.evaluate(() => { const t = (document.body ? (document.body.innerText || '') : '').trim(); return { chars: t.length, heading: t.slice(0, 120) }; }).catch(() => null);
        doc2.push({ doc: (u.match(/Text\/([^\/?#]+)\.xhtml/i) || [])[1] || null, ev });
      }
    }
    console.log(JSON.stringify({ passo: 'cap2-identidade', clicou2, doc2 }));
  } finally {
    await app.close().catch(() => {});
  }
}

main().catch((e) => { console.error('FATAL', String(e && e.message || e)); process.exit(1); });
