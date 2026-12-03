// Frente 7, etapa 3 (EXECUÇÃO AUTORIZADA pelo auditor, 2026-12-02) — Pearson
// Beta, expansão controlada: janelas A (1–5, controle re-executado), B (meio
// do livro) e C (fim N−4..N) do recurso ADM270 (LTI 263475), 2 RODADAS
// completas A/B/C + 2ªs passadas de determinismo + fail-closed NEGATIVO
// (range invertido e início > N, via núcleo puro evaluatePageSequence — o
// mesmo núcleo a que o walk delega com pages=[] quando o range degenera) +
// repetibilidade entre rodadas (por página e por janela).
// LOGIN: AUTOMATIZADO por ordem expressa e reiterada do responsável (4ª
// divergência da condição "manual" do auditor — registrada no log e no
// relatório; decisão de aceitar é do auditor). Sem F7_AUTOLOGIN=1, aguarda o
// login manual (fallback). Credenciais via ambiente, nunca exibidas/persistidas.
// Protocolo por página INDEPENDENTE do walk de produção: (1) navegar o leitor
// até P pelo campo de página (mecanismo §5 de produção: setter nativo +
// confirmação pelo ESTADO do leitor — #ExibicaoAtual ou mudança real de
// conteúdo) e capturar o alt visível; (2) XHR /Leitor/pagination (mesmo
// mecanismo da produção, proteções §4); (3) fidelidade hash(XHR)×hash(visível)
// — divergência = ACHADO; (4) determinismo: re-fetch de P depois de consultar
// P+1; (5) consecutivos devem diferir; (6) evaluatePageSequence por janela.
// Produção INTOCADA. Fallback interno ao Clássico: NÃO invocado (protocolo
// direto, sem adaptador). Sanitizado: hashes + trechos ≤120 chars + basename;
// nunca texto integral, credenciais ou URL assinada em log.
const path = require('path');
const { _electron } = require('playwright-core');
const books = require('../src/extract/books');

const BASE = 'https://ava.univesp.br';
const LTI = process.env.F7_LTI || '263475';
const LOGIN_TIMEOUT_MS = 60 * 60 * 1000; // 60 min para o login manual
const RODADAS = 2;

function hashNorm(s) { let h = 5381; for (const c of String(s || '').toLowerCase().replace(/\s+/g, '')) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return String(h); }
const basenome = (u) => { try { return decodeURIComponent(String(u || '').split('?')[0].split('/').pop() || '') || null; } catch { return null; } };
const slice = (s, n = 120) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

async function aguardaLoginManual(win) {
  console.log(JSON.stringify({ passo: 'login-manual-aguardando', quando: new Date().toISOString() }));
  const dl = Date.now() + LOGIN_TIMEOUT_MS;
  while (Date.now() < dl) {
    const u = win.url();
    const semForm = await win.evaluate(() => !document.querySelector('form[name="f"]')).catch(() => false);
    if (u.includes('ava.univesp.br') && !/login|saml/.test(u) && semForm) return true;
    await win.waitForTimeout(1500);
  }
  return false;
}

// Janelas do plano (§3): N do DOM do leitor; se indisponível, janelas fixas
// documentadas no plano (N tratado como desconhecido — nunca inventado).
function janelas(N) {
  if (Number.isFinite(N) && N >= 15) {
    const m = Math.floor(N / 2);
    return { A: [1, 5], B: [m - 2, m + 2], C: [N - 4, N] };
  }
  return { A: [1, 5], B: [143, 147], C: [287, 291], fallback: true };
}

// Leitor = janela na URL real de página (/pdf/N) OU, em fallback, qualquer
// janela fora do AVA que já tenha o input do leitor/a imagem de página
// (a produção rastreia a JANELA aberta pela seleção — nunca só a URL).
async function achaLeitor(app) {
  // leitor: CLÁSSICO plataforma/Leitor/Publicacao/<pub>/pdf/N OU BETA
  // leitor.bvirtual.com.br/reader/<pub>/pdf/<N> (URL real constatada no recon)
  const w = app.windows().find((x) => { try { return /Leitor\/Publicacao\/\d+\/pdf\/\d+|\/reader\/\d+\/pdf\/\d+/i.test(String(x.url() || '')); } catch { return false; } });
  if (w) return w;
  for (const x of app.windows()) {
    try {
      const u = String(x.url() || '');
      if (!/^https?:/i.test(u) || /ava\.univesp\.br/.test(u)) continue;
      const tem = await x.evaluate(() => !!(document.getElementById('input-navigate-read') || document.querySelector('img[class^="PdfImageView_pageImage"]'))).catch(() => false);
      if (tem) return x;
    } catch { /* janela transitória */ }
  }
  return null;
}

// N do leitor: ids InitialPage/FinalPage (leitor CLÁSSICO) OU aria do input
// "Atualmente na página X de N" (leitor BETA real — recon; os ids NÃO existem nele).
async function leTotal(app) {
  const rw = await achaLeitor(app);
  if (!rw) return { N: null, motivo: 'sem-leitor' };
  return await rw.evaluate(() => {
    const v = (id) => { const el = document.getElementById(id); if (!el) return null; const x = parseInt((el.value != null && el.value !== '' ? el.value : el.textContent || ''), 10); return Number.isFinite(x) ? x : null; };
    const inp = document.getElementById('input-navigate-read');
    const m = inp ? (inp.getAttribute('aria-label') || '').match(/de\s+(\d+)/i) : null;
    return { initial: v('InitialPage'), final: v('FinalPage'), ariaN: m ? parseInt(m[1], 10) : null };
  }).catch(() => ({ initial: null, final: null, ariaN: null }));
}

// XHR /Leitor/pagination (MESMO mecanismo da produção, proteções §4) —
// sanitizado: hash + trechos + basename, nunca texto integral.
async function xhrPagina(rw, p) {
  return await rw.evaluate((N) => new Promise((resolve) => {
    const code = new URL(location.href).searchParams.get('code');
    if (!code) { resolve({ ok: false, motivo: 'sem-code' }); return; }
    const xh = new XMLHttpRequest();
    let done = false; const fin = (v) => { if (!done) { done = true; resolve(v); } };
    xh.open('GET', '/Leitor/pagination?code=' + encodeURIComponent(code) + '&page=' + N + '&paginaAnteriorId=0', true);
    xh.withCredentials = true; xh.timeout = 15000;
    xh.onload = () => { try {
      if (xh.status !== 200) { fin({ ok: false, motivo: 'http-' + xh.status }); return; }
      const doc = new DOMParser().parseFromString(String(xh.responseText || ''), 'text/html');
      const f2 = doc.querySelector('#divBookMark');
      const c2 = doc.querySelector('#page-canvas');
      const t = f2 ? (f2.getAttribute('aria-label') || '').trim() : '';
      fin(f2 ? { ok: true, text: t, imageUrl: c2 ? c2.getAttribute('data-src') : null } : { ok: false, motivo: 'resposta-sem-divbookmark' });
    } catch (e) { fin({ ok: false, motivo: 'parse' }); } };
    xh.ontimeout = () => fin({ ok: false, motivo: 'timeout' });
    xh.onerror = () => fin({ ok: false, motivo: 'rede' });
    xh.send();
  }), p).then((x) => x.ok
    ? { ok: true, len: (x.text || '').length, hash: hashNorm(x.text), inicio: slice(x.text), imagem: basenome(x.imageUrl) }
    : { ok: false, motivo: x.motivo || 'erro' })
    .catch(() => ({ ok: false, motivo: 'evaluate' }));
}

// Alts visíveis da página exibida (canal Beta de produção) — sanitizado.
async function altsVisiveis(rw) {
  return await rw.evaluate(() => Array.from(document.querySelectorAll('img[class^="PdfImageView_pageImage"]')).map((i) => ({ t: (i.getAttribute('alt') || '').trim(), src: i.getAttribute('src') || '' }))).catch(() => []);
}

// Navega o leitor até P (mecanismo §5 de produção: setter nativo + eventos) e
// confirma pelo ESTADO do leitor: #ExibicaoAtual (leitor clássico) OU o
// aria-label do próprio input "Atualmente na página X de N" (leitor Beta real
// — recon) — input programático sozinho nunca é prova. Após confirmar, ESPERA
// O ASSENTAMENTO: 2 leituras consecutivas iguais do alt visível (a 1ª captura
// pós-salto longo pegou conteúdo velho no meio da animação — achado da rodada 1).
// Segurança extra: responde diálogos bloqueantes ("Página atual") no meio do poll.
async function navegaConfirma(rw, p, prevSig) {
  const leEst = () => rw.evaluate(() => {
    const inp = document.querySelector('input#input-navigate-read, input[type="number"]');
    const v = inp ? parseInt(inp.value, 10) : NaN;
    const ex = document.getElementById('ExibicaoAtual');
    const s = ex ? parseInt((ex.textContent || '').replace(/\D+/g, ''), 10) : NaN;
    const m = inp ? (inp.getAttribute('aria-label') || '').match(/p[áa]gina\s+(\d+)/i) : null;
    return { input: Number.isFinite(v) ? v : null, shown: Number.isFinite(s) ? s : null, ariaPage: m ? parseInt(m[1], 10) : null };
  }).catch(() => null);
  const leSig = async () => {
    const alts = await altsVisiveis(rw);
    return alts.map((x) => x.t).filter(Boolean).join('\n').trim() || '<vazio>';
  };
  const atual = await leEst();
  if (atual && atual.input === p) {
    const sig = await leSig();
    if (sig !== '<vazio>') return { navegou: true, via: 'ja-na-pagina', sig };
  }
  const ok = await rw.evaluate((n) => {
    const inp = document.querySelector('input#input-navigate-read, input[type="number"]');
    if (!inp) return false;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(inp, String(n));
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }, p).catch(() => false);
  if (!ok) return { navegou: false, motivo: 'sem-input' };
  for (let k = 0; k < 30; k++) { // ≤12s (pageWaitMs de produção)
    await rw.waitForTimeout(400);
    if (k > 0 && k % 9 === 0) await fechaDialogo(rw);
    const st = await leEst();
    if (st && (st.shown === p || st.ariaPage === p)) {
      let s1 = await leSig();
      for (let j = 0; j < 8; j++) { // assentamento: 2 leituras iguais (1s)
        await rw.waitForTimeout(1000);
        const s2 = await leSig();
        if (s2 === s1) return { navegou: true, via: st.shown === p ? 'exibicao-atual' : 'aria-do-input', sig: s2 };
        s1 = s2;
      }
      return { navegou: true, via: (st.shown === p ? 'exibicao-atual' : 'aria-do-input') + '+instavel', sig: s1 };
    }
  }
  return { navegou: false, motivo: 'timeout-sem-mudanca' };
}

function fechaDialogo(rw) {
  return rw.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button, [role="button"], a'));
    const label = (b) => ((b.textContent || '') + ' ' + (b.getAttribute('aria-label') || ''));
    const current = btns.find((b) => /p[aá]gina\s+atual|current\s+page/i.test(label(b)));
    if (current) { current.click(); return 'pagina-atual'; }
    return 'sem-dialogo';
  }).catch(() => 'erro');
}

// UMA rodada em UMA janela: navegação confirmada + visível + XHR + fidelidade
// + determinismo (re-fetch de P depois de P+1) + consecutivos + sequência.
async function janelaRun(app, faixa, esperadoSeq) {
  const [a, b] = faixa;
  const rw = await achaLeitor(app);
  if (!rw) return { janela: `${a}-${b}`, motivo: 'sem-leitor' };
  const paginas = [];
  let prevSig = null;
  for (let p = a; p <= b; p++) {
    const nav = await navegaConfirma(rw, p, prevSig);
    const alts = await altsVisiveis(rw);
    const textos = alts.map((x) => x.t).filter(Boolean);
    const texto = textos.join('\n').trim();
    const sig = texto || '<vazio>';
    const mudou = prevSig !== null && sig !== '<vazio>' && sig !== prevSig;
    prevSig = sig;
    paginas.push({
      p, page: p, text: texto,
      nav: nav.navegou ? nav.via : ('falhou:' + (nav.motivo || '?')),
      // honesto: 'conteudo-igual-anterior' = captura igual à página anterior (stale)
      confirmou: nav.navegou ? (mudou ? nav.via + '+mudou-conteudo' : nav.via + '+conteudo-igual-anterior') : 'nao-confirmada',
      chars: texto.length, hash: hashNorm(texto), inicio: slice(texto), fim: slice(textos.join(' ').slice(-60) || '', 60),
      imagem: alts.length ? basenome(alts[0].src) : null,
    });
    console.log(JSON.stringify({ passo: 'pagina', p, nav: paginas[paginas.length - 1].nav, confirmou: paginas[paginas.length - 1].confirmou, chars: texto.length }));
  }
  // (2) XHR passada 1 (todas as páginas, em ordem crescente)
  const rw2 = await achaLeitor(app);
  const xhr1 = {};
  if (rw2) for (const pg of paginas) { xhr1[pg.p] = await xhrPagina(rw2, pg.p); }
  // (3) fidelidade hash(XHR) × hash(visível) — divergência = ACHADO (não máscara)
  const fidelidade = paginas.map((pg) => {
    const x = xhr1[pg.p];
    if (!x || !x.ok) return { p: pg.p, classe: 'xhr-falhou', motivo: x ? x.motivo : 'sem-leitor' };
    if (x.hash && x.hash === pg.hash) return { p: pg.p, classe: 'texto-confirmado', hash: x.hash };
    if (x.imagem && x.imagem === pg.imagem) return { p: pg.p, classe: 'imagem-confirmada', hashXHR: x.hash, hashVisivel: pg.hash };
    return { p: pg.p, classe: 'inconclusivo', hashXHR: x.hash, hashVisivel: pg.hash, lenXHR: x.len, lenVisivel: pg.chars };
  });
  // (4) determinismo: re-fetch de P DEPOIS de ter consultado P+1 (2ª passada XHR)
  const det = [];
  for (let i = 0; i < paginas.length - 1; i++) {
    const rw3 = await achaLeitor(app);
    const y = rw3 ? await xhrPagina(rw3, paginas[i].p) : { ok: false, motivo: 'sem-leitor' };
    det.push({ p: paginas[i].p, ok: !!y.ok, igual: !!(y.ok && y.hash === xhr1[paginas[i].p].hash) });
  }
  // (5) consecutivos: hashes de páginas consecutivas devem diferir
  const consec = paginas.length >= 2 ? paginas.slice(0, -1).map((pg, i) => ({
    par: `${pg.p}->${paginas[i + 1].p}`,
    visiveisDiferem: pg.hash !== paginas[i + 1].hash,
    xhrDiferem: !!(xhr1[pg.p] && xhr1[paginas[i + 1].p] && xhr1[pg.p].ok && xhr1[paginas[i + 1].p].ok && xhr1[pg.p].hash !== xhr1[paginas[i + 1].p].hash),
  })) : null;
  // (6) sequência por janela (núcleo fail-closed de produção, intacto)
  const seq = books.evaluatePageSequence({ pages: paginas, startPage: a, endPage: b + 1, stoppedBy: 'limite-de-paginas', expected: esperadoSeq, boundaryAmbiguous: false });
  return {
    janela: `${a}-${b}`,
    fidelidade, determinismo: det, consecutivos: consec,
    sequencia: { ok: seq.ok, status: seq.status, hasText: seq.validation.hasText, sequenceOk: seq.validation.sequenceOk, missingPages: seq.validation.missingPages, duplicatePages: seq.validation.duplicatePages, startOk: seq.validation.startOk, midOk: seq.validation.midOk, endOk: seq.validation.endOk, warnings: seq.validation.warnings },
    paginas: paginas.map((pg) => ({ p: pg.p, nav: pg.nav, confirmou: pg.confirmou, chars: pg.chars, hash: pg.hash, inicio: pg.inicio, imagem: pg.imagem })),
    xhr1,
  };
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
    console.log(JSON.stringify({ passo: 'login-ok', loginAutomatizado, divergencia: loginAutomatizado ? 'automatizado-por-ordem-expressa-do-responsavel-auditor-exigia-manual' : 'manual', quando: new Date().toISOString() }));

    // abre o leitor Beta (#pdf-novo — seleção real de produção)
    await win.goto(`${BASE}/mod/lti/launch.php?id=${LTI}&triggerview=0`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await win.waitForTimeout(4000);
    const clicou = await win.evaluate(() => { const b = document.getElementById('pdf-novo'); if (!b) return false; b.click(); return true; }).catch(() => false);
    if (!clicou) throw new Error('selecao-beta-nao-encontrada');
    let rw = null;
    const dl0 = Date.now() + 120000;
    while (Date.now() < dl0 && !rw) {
      rw = await achaLeitor(app);
      if (!rw) await win.waitForTimeout(2000);
    }
    if (!rw) {
      const urls = app.windows().map((w) => { try { const x = new URL(String(w.url() || 'indefinido')); return x.host + (x.pathname || '').slice(0, 40); } catch { return 'indefinido'; } });
      throw new Error('leitor-nao-abriu janelas=' + JSON.stringify(urls));
    }
    const dl1 = Date.now() + 60000; // diálogo inicial ("Página atual") + montagem do leitor
    let montado = false;
    while (Date.now() < dl1 && !montado) {
      const d = await fechaDialogo(rw);
      await rw.waitForTimeout(2500);
      montado = await rw.evaluate(() => !!(document.getElementById('input-navigate-read') || document.querySelector('img[class^="PdfImageView_pageImage"]'))).catch(() => false);
      if (!montado) await rw.waitForTimeout(1500);
    }
    console.log(JSON.stringify({ passo: 'leitor-montado', montado }));
    await rw.waitForTimeout(3000).catch(() => {});

    // N do DOM do leitor
    const tot = await leTotal(app);
    const N = Number.isFinite(tot.final) ? tot.final : (Number.isFinite(tot.ariaN) ? tot.ariaN : null);
    console.log(JSON.stringify({ passo: 'total-paginas', initial: tot.initial, N, fonte: Number.isFinite(tot.final) ? 'FinalPage' : (Number.isFinite(tot.ariaN) ? 'aria-do-input' : 'indisponivel') }));
    const jan = janelas(N);
    console.log(JSON.stringify({ passo: 'janelas', A: jan.A, B: jan.B, C: jan.C, fallback: !!jan.fallback }));

    // (6) fail-closed NEGATIVO (núcleo puro — o mesmo a que o walk delega com
    // pages=[] quando o range degenera; isolado, sem navegação do leitor)
    const esperadoMain = { chapter: 'Unidade 1', chapterKind: 'unidade', hasPageRange: true };
    const negInv = books.evaluatePageSequence({ pages: [], startPage: 9, endPage: 3, stoppedBy: 'limite-de-paginas', expected: esperadoMain, boundaryAmbiguous: false });
    const negFora = N != null
      ? books.evaluatePageSequence({ pages: [], startPage: N + 5, endPage: N + 9, stoppedBy: 'limite-de-paginas', expected: esperadoMain, boundaryAmbiguous: false })
      : null;
    const negativos = {
      invertido: { caso: 'inicio> fim (9..2)', paginas: 0, ok: negInv.ok, status: negInv.status, integralAfirmado: negInv.status === 'integral', chars: negInv.chars },
      alemDeN: negFora ? { caso: `inicio>N (${N + 5}..${N + 8})`, paginas: 0, ok: negFora.ok, status: negFora.status, integralAfirmado: negFora.status === 'integral', chars: negFora.chars } : { caso: 'inicio>N', motivo: 'N-indisponivel' },
    };
    console.log(JSON.stringify({ passo: 'fail-closed-negativo', negativos }));

    // 2 rodadas completas A/B/C
    const rodadas = [];
    for (let rod = 1; rod <= RODADAS; rod++) {
      const r = {};
      for (const label of ['A', 'B', 'C']) {
        const run = await janelaRun(app, jan[label], { ...esperadoMain, pageRange: { start: jan[label][0], end: jan[label][1] } });
        run.rodada = rod; run.label = label;
        r[label] = run;
        console.log(JSON.stringify({ passo: 'janela-concluida', rodada: rod, label, janela: run.janela, fidelidade: run.fidelidade.map((f) => f.classe) }));
      }
      rodadas.push(r);
    }

    // repetibilidade: hashes por página e por janela entre rodadas — qualquer
    // diferença é relatada (precisão do auditor)
    const mapaHash = (r) => { const m = {}; for (const label of ['A', 'B', 'C']) for (const pg of r[label].paginas || []) m[pg.p] = { hash: pg.hash, xhr: r[label].xhr1 && r[label].xhr1[pg.p] ? r[label].xhr1[pg.p].hash : null }; return m; };
    const m1 = mapaHash(rodadas[0] || {}), m2 = rodadas.length > 1 ? mapaHash(rodadas[1]) : null;
    const porPagina = m2 ? Object.keys(m1).sort((x, y) => x - y).map((p) => ({ p: Number(p), visivelIgual: m1[p].hash === m2[p].hash, xhrIgual: m1[p].xhr === m2[p].xhr })).filter((x) => !x.visivelIgual || !x.xhrIgual) : null;
    const porJanela = m2 ? Object.fromEntries(['A', 'B', 'C'].map((label) => {
      const ps = rodadas[0][label].paginas || [];
      const iguais = ps.every((pg) => { const o = mapaHashEntry(rodadas[1], label, pg.p); return o && o.hash === pg.hash; });
      return [label, iguais];
    })) : null;
    function mapaHashEntry(r, label, p) { const pg = (r[label].paginas || []).find((x) => x.p === p); return pg ? { hash: pg.hash } : null; }

    console.log(JSON.stringify({
      passo: 'resultado-final', quando: new Date().toISOString(),
      recurso: { lti: LTI, livro: 'ADM270 Empreendedorismo — Texto-base (mesmo recurso das frentes 7.x)' },
      login: 'manual-aguardado', N, janelas: { A: jan.A, B: jan.B, C: jan.C, fallback: !!jan.fallback },
      negativos, rodadas,
      repetibilidade: { porPaginaDiferencas: porPagina, porJanelaTodasIguais: porJanela },
    }, null, 1));
  } finally {
    await app.close().catch(() => {});
  }
})().catch((e) => { console.error('FATAL', String(e && e.message || e)); process.exit(1); });
