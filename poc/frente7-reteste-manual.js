// Frente 7.4 (re-teste AUTORIZADO pelo auditor) — Pearson Beta, intervalo de
// PÁGINAS 1–5 (inclusivo) do recurso ADM270 Texto-base Empreendedorismo (Unidade 1),
// com o adaptador CORRIGIDO (books.js 7.4) e LOGIN MANUAL pelo responsável:
// esta sonda NÃO lê nem preenche credenciais — abre a página de login do AVA e
// aguarda o responsável autenticar na janela do Electron (polling de URL/form).
// Usa EXCLUSIVAMENTE o adaptador existente: books.tryPearsonAutomation
// (orchestra extractPearsonViaDriver + evaluatePageSequence, sem modificação).
// Fallback interno ao Clássico, se ocorrer, é DESCARTADO (escopo só Beta).
// Sanitizado: nenhum texto integral no console (trechos ≤120 chars/página),
// nenhuma URL com code/token, nenhuma credencial.
const path = require('path');
const { _electron } = require('playwright-core');
const books = require('../src/extract/books');

const BASE = 'https://ava.univesp.br';
const LTI = process.env.F7_LTI || '263475';
const LOGIN_TIMEOUT_MS = 10 * 60 * 1000; // 10 min para o login manual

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

// Evidência por página a partir do texto composto (páginas juntas com '\n\n';
// alts dentro da página com '\n'). Se o número de blocos não bater com
// pagesExtracted, usa apenas evidência agregada (fail-closed na exibição).
function perPageEvidence(text, n, len = 120) {
  const parts = String(text || '').split('\n\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (n != null && parts.length !== n) {
    return { blocos: parts.length, esperado: n, correspondenciaPorBloco: false, inicio: parts[0] ? parts[0].slice(0, len) : '', fim: parts.length ? parts[parts.length - 1].slice(-len) : '' };
  }
  return { blocos: parts.length, correspondenciaPorBloco: true, paginas: parts.map((s, i) => ({ idx: i + 1, chars: s.length, inicio: s.slice(0, len), fim: s.slice(-60) })) };
}

(async () => {
  const electronPath = require('electron');
  const app = await _electron.launch({ args: [path.join(__dirname, '..', 'electron', 'browser.js')], executablePath: typeof electronPath === 'string' ? electronPath : process.execPath });
  try {
    const win = await app.firstWindow();
    await win.waitForSelector('body', { timeout: 30000 });
    await win.goto(`${BASE}/login/index.php`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    if (!(await aguardaLoginManual(win))) throw new Error('login-manual-nao-concluido');
    console.log(JSON.stringify({ passo: 'login-manual-ok', quando: new Date().toISOString() }));

    await win.goto(`${BASE}/mod/lti/launch.php?id=${LTI}&triggerview=0`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await win.waitForTimeout(4000);

    const expected = { chapter: 'Unidade 1', chapterKind: 'unidade', hasPageRange: true, pageRange: { start: 1, end: 5 } };
    const res = await books.tryPearsonAutomation({
      app, win, expected,
      opts: { pearsonMaxPages: 5, pearsonPageWaitMs: 8000, preferred: 'beta' },
    });

    // O teste autorizado é EXCLUSIVAMENTE no Beta: se o fluxo interno cair no
    // Clássico (fallback único do adaptador), o resultado é DESCARTADO e a
    // tentativa registrada — nada do Clássico é usado nesta autorização.
    const leitorAutorizado = res && res.reader === 'beta';
    const r = res || {};
    const evid = r.text ? perPageEvidence(r.text, r.pagesExtracted) : { blocos: 0, correspondenciaPorBloco: false };
    console.log(JSON.stringify({
      passo: 'resultado-adaptador',
      modo: 'login-manual',
      leitor: r.reader || null,
      leitorAutorizado,
      ok: r.ok,
      status: r.status,
      chapterLocated: r.chapterLocated,
      tocEntries: r.tocEntries,
      pageStart: r.pageStart,
      pageEnd: r.pageEnd,
      pagesExtracted: r.pagesExtracted,
      pagesWithoutText: r.pagesWithoutText,
      pagesMissing: r.pagesMissing,
      duplicatePages: r.duplicatePages,
      repetitions: r.repetitions,
      chars: r.chars,
      stoppedBy: r.stoppedBy,
      boundaryKnown: r.boundaryKnown,
      boundaryReached: r.boundaryReached,
      layer: r.layer,
      validation: r.validation,
      locateReason: r.locateReason,
      evidenciaPorPagina: evid,
      tentativas: r.attempts,
      quando: new Date().toISOString(),
    }, null, 1));
  } finally {
    await app.close().catch(() => {});
  }
})().catch((e) => { console.error('FATAL', String(e && e.message || e)); process.exit(1); });
