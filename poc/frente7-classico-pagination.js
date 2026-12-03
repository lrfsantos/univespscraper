// Frente 7 — Pearson Clássico: validação do fetchPaginationPage (plano APROVADO
// pelo auditor). Recurso ADM270, leitor Clássico preferido explicitamente,
// páginas 1–5, maxPages 5.
// LOGIN: por padrão, EXCLUSIVAMENTE MANUAL (aguarda o responsável; não lê
// credenciais). Com F7_AUTOLOGIN=1, o login é AUTOMATIZADO — DIVERGÊNCIA DE
// PROTOCOLO EXPRESSAMENTE ORDENADA PELO RESPONSÁVEL nesta etapa ("faça login
// você mesmo pois estou saindo de casa e não poderei ajudar"), a registrar
// destacada no relatório; credenciais vêm de UNIVESP_USERNAME/UNIVESP_PASSWORD
// (ambiente) e nunca são exibidas ou persistidas.
//
// FATOS DE ESTRUTURA (reconhecimento frente7-classico-recon.js, 2026-12-02):
// o Clássico abre na MESMA janela em plataforma.bvirtual.com.br/Leitor/
// Publicacao/<id>/pdf/<N> (navegação por página = URL); NÃO há
// input#input-navigate-read (template diferente do que a produção assume —
// achado a reportar); existem #divBookMark[aria-label], #page-canvas[data-src],
// #paginaAtual e o code na URL.
//
// Protocolo por página N: (1) navegar o leitor pela URL até /pdf/N; (2) capturar
// evidência VISÍVEL independente (#divBookMark[aria-label] + #page-canvas do DOM
// renderizado); (3) XHR /Leitor/pagination (mesmo mecanismo da produção) e
// comparar por hash normalizado + trechos ≤120 chars; (4) determinismo: re-fetch
// de N depois de consultar N+1; (5) páginas consecutivas devem diferir.
// Sanitizado: NUNCA texto integral, NUNCA URL assinada (só basename), NUNCA
// credencial/code. Divergência é ACHADO — não máscara.
const path = require('path');
const { _electron } = require('playwright-core');
const books = require('../src/extract/books');

const BASE = 'https://ava.univesp.br';
const LTI = process.env.F7_LTI || '263475';
const PAGES = [1, 2, 3, 4, 5];

function hashNorm(s) { let h = 5381; for (const c of String(s || '').toLowerCase().replace(/\s+/g, '')) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return String(h); }
const basenome = (u) => { try { return decodeURIComponent(String(u || '').split('?')[0].split('/').pop() || '') || null; } catch { return null; } };

const urlLeitor = (u) => { try { const x = new URL(u); return /Leitor\/Publicacao\/\d+\/pdf\/\d+/.test(x.pathname) ? x : null; } catch { return null; } };

async function aguardaLoginManual(win) {
  console.log(JSON.stringify({ passo: 'login-manual-aguardando', quando: new Date().toISOString() }));
  const dl = Date.now() + 15 * 60 * 1000;
  while (Date.now() < dl) {
    const u = win.url();
    const semForm = await win.evaluate(() => !document.querySelector('form[name="f"]')).catch(() => false);
    if (u.includes('ava.univesp.br') && !/login|saml/.test(u) && semForm) return true;
    await win.waitForTimeout(1500);
  }
  return false;
}

// Navega o leitor (MESMA janela) até /pdf/N e captura evidência sanitizada.
async function protocoloPagina(win, n) {
  try {
    const u = urlLeitor(win.url());
    if (!u) return { N: n, etapa: 'navegacao', motivo: 'sem-url-leitor' };
    u.pathname = u.pathname.replace(/\/pdf\/\d+$/, '/pdf/' + n);
    await win.goto(u.href, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
    await win.waitForTimeout(3500);
    const ev = await win.evaluate(async (N) => {
      const hash = (s) => { let h = 5381; for (const c of String(s || '').toLowerCase().replace(/\s+/g, '')) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return String(h); };
      const basenome = (u) => { try { return decodeURIComponent(String(u || '').split('?')[0].split('/').pop() || '') || null; } catch { return null; } };
      const fig = document.querySelector('#divBookMark');
      const domText = fig ? (fig.getAttribute('aria-label') || '').trim() : '';
      const canvas = document.querySelector('#page-canvas');
      const domImg = canvas ? canvas.getAttribute('data-src') : null;
      const pagAtual = document.getElementById('paginaAtual');
      const code = new URL(location.href).searchParams.get('code');
      const xhr = await new Promise((resolve) => {
        if (!code) { resolve({ ok: false, reason: 'sem-code' }); return; }
        const xh = new XMLHttpRequest();
        let done = false; const fin = (v) => { if (!done) { done = true; resolve(v); } };
        xh.open('GET', '/Leitor/pagination?code=' + encodeURIComponent(code) + '&page=' + N + '&paginaAnteriorId=0', true);
        xh.withCredentials = true; xh.timeout = 15000;
        xh.onload = () => { try {
          if (xh.status !== 200) { fin({ ok: false, reason: 'http-' + xh.status }); return; }
          const doc = new DOMParser().parseFromString(String(xh.responseText || ''), 'text/html');
          const f2 = doc.querySelector('#divBookMark');
          const c2 = doc.querySelector('#page-canvas');
          const t = f2 ? (f2.getAttribute('aria-label') || '').trim() : '';
          fin(f2 ? { ok: true, text: t, imageUrl: c2 ? c2.getAttribute('data-src') : null } : { ok: false, reason: 'resposta-sem-divbookmark' });
        } catch (e) { fin({ ok: false, reason: 'parse' }); } };
        xh.ontimeout = () => fin({ ok: false, reason: 'timeout' });
        xh.onerror = () => fin({ ok: false, reason: 'rede' });
        xh.send();
      });
      return {
        leitorPaginaAtual: pagAtual ? (pagAtual.textContent || '').trim().slice(0, 20) : null,
        xhr: { ok: xhr.ok, motivo: xhr.reason || null, len: (xhr.text || '').length, hash: hash(xhr.text), inicio: (xhr.text || '').slice(0, 120), fim: (xhr.text || '').slice(-60), imagem: basenome(xhr.imageUrl) },
        dom: { textLen: domText.length, hash: domText ? hash(domText) : null, inicio: domText.slice(0, 120), imagem: basenome(domImg) },
      };
    }, n).catch((e) => ({ etapa: 'erro', motivo: String((e && e.message) || e).slice(0, 100) }));
    const corr = ev && ev.xhr && ev.xhr.ok
      ? (ev.xhr.hash && ev.xhr.hash === ev.dom.hash ? 'texto-confirmado'
        : (ev.xhr.imagem && ev.xhr.imagem === ev.dom.imagem ? 'imagem-confirmada' : 'inconclusivo'))
      : 'xhr-falhou';
    return { N: n, ...ev, correspondencia: corr };
  } catch (e) {
    return { N: n, etapa: 'erro', motivo: String((e && e.message) || e).slice(0, 100) };
  }
}

(async () => {
  const electronPath = require('electron');
  const app = await _electron.launch({ args: [path.join(__dirname, '..', 'electron', 'browser.js')], executablePath: typeof electronPath === 'string' ? electronPath : process.execPath });
  try {
    const win = await app.firstWindow();
    await win.waitForSelector('body', { timeout: 30000 });
    let loginAutomatizado = false;
    if (process.env.F7_AUTOLOGIN === '1') {
      const USERNAME = process.env.UNIVESP_USERNAME;
      const PASSWORD = process.env.UNIVESP_PASSWORD;
      if (!USERNAME || !PASSWORD) throw new Error('variaveis de ambiente ausentes');
      await win.goto(`${BASE}/custom/univesp_saml.php?wantsurl=${encodeURIComponent(BASE + '/')}&login_hint=${encodeURIComponent(USERNAME)}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await win.waitForSelector('form[name="f"]', { timeout: 30000 });
      await win.fill('input#password', PASSWORD);
      await Promise.all([win.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {}), win.click('button[type="submit"]')]);
      loginAutomatizado = await aguardaLoginManual(win);
      if (!loginAutomatizado) throw new Error('login-nao-concluido');
    } else {
      await win.goto(`${BASE}/login/index.php`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await win.bringToFront().catch(() => {});
      if (!(await aguardaLoginManual(win))) throw new Error('login-manual-nao-concluido');
    }
    console.log(JSON.stringify({ passo: 'login-ok', loginAutomatizado, quando: new Date().toISOString() }));

    await win.goto(`${BASE}/mod/lti/launch.php?id=${LTI}&triggerview=0`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await win.waitForTimeout(4000);

    // 1) Adaptador REAL de ponta a ponta (preferred classic; Beta descartado se ocorrer)
    const expected = { chapter: 'Unidade 1', chapterKind: 'unidade', hasPageRange: true, pageRange: { start: 1, end: 5 } };
    const res = await books.tryPearsonAutomation({
      app, win, expected,
      opts: { pearsonMaxPages: 5, pearsonPageWaitMs: 8000, preferred: 'classic' },
    });
    const r = res || {};
    const adaptador = {
      leitor: r.reader || null, leitorAutorizado: r.reader === 'classic',
      ok: r.ok, status: r.status, pagesExtracted: r.pagesExtracted, chars: r.chars,
      stoppedBy: r.stoppedBy, pageStart: r.pageStart, pageEnd: r.pageEnd,
      layer: r.layer, validation: r.validation ? { status: r.validation.status, sequenceOk: r.validation.sequenceOk, missingPages: r.validation.missingPages, duplicatePages: r.validation.duplicatePages, startOk: r.validation.startOk, midOk: r.validation.midOk, endOk: r.validation.endOk } : null,
      tentativas: r.attempts,
    };

    // 2) Protocolo independente de correspondência — o Clássico fica na MESMA
    // janela (fato do reconhecimento); se win não estiver no leitor, reabre.
    let protocolo = { janelaLeitor: false, reaberto: false, paginas: [], determinismo: null, consecutivosDiferem: null };
    if (!urlLeitor(win.url())) {
      protocolo.reaberto = true;
      await win.evaluate(() => { const b = document.getElementById('pdf'); if (b) b.click(); }).catch(() => {});
      await win.waitForTimeout(10000);
    }
    protocolo.janelaLeitor = !!urlLeitor(win.url());
    if (protocolo.janelaLeitor) {
      for (const n of PAGES) {
        const ev = await protocoloPagina(win, n);
        protocolo.paginas.push(ev);
        console.log(JSON.stringify({ passo: 'pagina', N: n, correspondencia: ev.correspondencia, leitorPaginaAtual: ev.leitorPaginaAtual, xhrLen: ev.xhr && ev.xhr.len, xhrInicio: ev.xhr && ev.xhr.inicio, domLen: ev.dom && ev.dom.textLen, imagemIgual: !!(ev.xhr && ev.xhr.imagem && ev.xhr.imagem === ev.dom.imagem) }));
      }
      // determinismo: re-fetch de N DEPOIS de ter consultado N+1 (2ª passada, XHR)
      const seg = [];
      for (const n of PAGES) {
        const s = await win.evaluate(async (N) => {
          const hash = (s2) => { let h = 5381; for (const c of String(s2 || '').toLowerCase().replace(/\s+/g, '')) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return String(h); };
          const code = new URL(location.href).searchParams.get('code');
          if (!code) return { ok: false, motivo: 'sem-code' };
          return await new Promise((resolve) => {
            const xh = new XMLHttpRequest();
            xh.open('GET', '/Leitor/pagination?code=' + encodeURIComponent(code) + '&page=' + N + '&paginaAnteriorId=0', true);
            xh.withCredentials = true; xh.timeout = 15000;
            xh.onload = () => { try { const doc = new DOMParser().parseFromString(String(xh.responseText || ''), 'text/html'); const f2 = doc.querySelector('#divBookMark'); const t = f2 ? (f2.getAttribute('aria-label') || '').trim() : ''; resolve({ ok: !!t, hash: hash(t), len: t.length, motivo: t ? null : 'texto-vazio' }); } catch (e) { resolve({ ok: false, motivo: 'parse' }); } };
            xh.ontimeout = () => resolve({ ok: false, motivo: 'timeout' });
            xh.onerror = () => resolve({ ok: false, motivo: 'rede' });
            xh.send();
          });
        }, n).catch(() => ({ ok: false, motivo: 'erro' }));
        seg.push({ N: n, ...s });
      }
      const p1 = protocolo.paginas.filter((p) => p.xhr && p.xhr.hash);
      const det = seg.map((s) => {
        const a = p1.find((p) => p.N === s.N);
        return { N: s.N, ok: !!(s.ok && a), igual: !!(s.ok && a && s.hash === a.xhr.hash) };
      });
      protocolo.determinismo = { passadas: 2, paginas: det, todasIguais: det.every((d) => d.igual) };
      const xs = protocolo.paginas.filter((p) => p.xhr && p.xhr.ok);
      protocolo.consecutivosDiferem = xs.length >= 2 ? PAGES.slice(0, -1).map((n, i) => {
        const a = xs.find((p) => p.N === n); const b = xs.find((p) => p.N === PAGES[i + 1]);
        return { par: `${n}->${PAGES[i + 1]}`, diferentes: !!(a && b && a.xhr.hash !== b.xhr.hash) };
      }) : null;
    }

    console.log(JSON.stringify({ passo: 'resultado-final', quando: new Date().toISOString(), adaptador, protocolo }, null, 1));
  } finally {
    await app.close().catch(() => {});
  }
})().catch((e) => { console.error('FATAL', String(e && e.message || e)); process.exit(1); });
