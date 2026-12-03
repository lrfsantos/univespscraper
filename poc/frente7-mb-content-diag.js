// Frente 7 — Minha Biblioteca: diagnóstico FINAL de conteúdo (sanitizado).
// Sem filtro de URL: TODOS os frames do app no estado cap-1 (após clique real
// no sumário), contagem de texto por frame, iframes do app (src sanitizado),
// somas de texto em shadow roots. Objetivo: decidir honestamente entre
// corpo inacessível vs. corpo em canal não observado.
const path = require('path');
const { _electron } = require('playwright-core');
const BASE = 'https://ava.univesp.br';
const hash = (s) => { let h = 5381; for (const c of String(s || '').toLowerCase().replace(/\s+/g, '')) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return String(h); };
const slice = (s, n = 100) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const hostP = (u) => { try { const x = new URL(u); return { host: x.host, p: x.pathname.slice(0, 60) }; } catch { return { host: String(u || 'about:blank').slice(0, 30), p: null }; } };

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
    await win.goto(`${BASE}/course/view.php?id=18491`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await win.waitForTimeout(5000);
    const recurso = await win.evaluate(() => { const a = [...document.querySelectorAll('a[href*="/mod/url/view.php"]')].find((x) => /texto-base/i.test(x.textContent || '') && /[ée]tica profissional/i.test(x.textContent || '')); return a ? a.getAttribute('href') : null; }).catch(() => null);
    await win.goto(recurso, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await win.waitForTimeout(3000);
    await win.evaluate(() => { const a = [...document.querySelectorAll('a')].find((x) => /texto-base/i.test(x.textContent || '') && /[ée]tica profissional/i.test(x.textContent || '') && /login_mb|minhabiblioteca|bvirtual/.test(x.getAttribute('href') || '')); if (a) { a.scrollIntoView(); a.click(); } }).catch(() => {});
    let readerWin = null;
    const dl0 = Date.now() + 90000;
    while (Date.now() < dl0 && !readerWin) {
      readerWin = app.windows().find((w) => { try { return /minhabiblioteca/.test(w.url()); } catch { return false; } });
      if (!readerWin) await win.waitForTimeout(2000);
    }
    if (!readerWin) throw new Error('leitor-nao-carregou');
    await readerWin.waitForTimeout(15000).catch(() => {});

    // navega ao cap 1 equivalente (clique real no sumário)
    await readerWin.evaluate(() => { const b = [...document.querySelectorAll('button, [role="button"]')].find((x) => /^(sum[áa]rio)$/i.test(((x.innerText || '') + ' ' + (x.getAttribute('aria-label') || '')).trim())); if (b) b.click(); }).catch(() => {});
    await readerWin.waitForTimeout(2500);
    await readerWin.evaluate(() => { const norm = (el) => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim(); const a = [...document.querySelectorAll('a, [role="button"], button, li')].find((el) => norm(el).toLowerCase().includes('introdução geral e primeira concepção de ética') && norm(el).length < 140); if (a) a.click(); }).catch(() => {});
    await readerWin.waitForTimeout(10000).catch(() => {});

    // TODOS os frames (sem filtro): texto, shadow, iframes filhos
    const relatorio = [];
    for (const w of app.windows()) {
      for (const f of w.frames()) {
        const u = (() => { try { return f.url(); } catch { return ''; } })();
        const ev = await f.evaluate(() => {
          const hash = (s) => { let h = 5381; for (const c of String(s || '').toLowerCase().replace(/\s+/g, '')) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return String(h); };
          const t = (document.body ? (document.body.innerText || '') : '').trim();
          // soma de texto em shadow roots (varredura rasa, sem conteúdo)
          let shadowChars = 0, shadowHosts = 0;
          const walk = (root, depth) => {
            if (depth > 6) return;
            for (const el of root.querySelectorAll('*')) {
              if (el.shadowRoot) { shadowHosts++; shadowChars += (el.shadowRoot.textContent || '').trim().length; walk(el.shadowRoot, depth + 1); }
            }
          };
          walk(document, 0);
          const ifs = [...document.querySelectorAll('iframe')].map((fr) => { const s = fr.src || ''; return { host: (() => { try { return new URL(s, location.href).host; } catch { return String(s).slice(0, 20); } })(), p: (() => { try { return new URL(s, location.href).pathname.slice(0, 50); } catch { return null; } })(), visivel: fr.getBoundingClientRect().width > 0, w: Math.round(fr.getBoundingClientRect().width), h: Math.round(fr.getBoundingClientRect().height) }; });
          return { chars: t.length, blocos: t.split(/\n{2,}/).filter((b) => b.trim()).length, hash: hash(t), inicio: t.slice(0, 100).replace(/\s+/g, ' '), filhosIframe: ifs.length, iframes: ifs.slice(0, 6), shadowHosts, shadowChars, totalTextContent: (document.textContent || '').trim().length };
        }).catch(() => null);
        if (ev) relatorio.push({ janela: app.windows().indexOf(w), ...hostP(u), ...ev });
      }
    }
    console.log(JSON.stringify({ passo: 'frames-todos', total: relatorio.length, relatorio }, null, 1));
  } finally {
    await app.close().catch(() => {});
  }
})().catch((e) => { console.error('FATAL', String(e && e.message || e)); process.exit(1); });
