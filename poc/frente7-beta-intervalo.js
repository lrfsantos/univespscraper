// Frente 7.3 (continuação autorizada) — Pearson Beta, intervalo de PÁGINAS 1–5
// (inclusivo) do recurso ADM270 Texto-base Empreendedorismo (Unidade 1).
// Usa EXCLUSIVAMENTE o adaptador existente: books.tryPearsonAutomation
// (que orquestra extractPearsonViaDriver + evaluatePageSequence, sem modificação).
// expected: chapter 'Unidade 1' + pageRange {start:1,end:5} (inclusivo no AVA;
// internamente vira janela [1,6) — conferido: lastPage = min(endPage-1, start+maxPages-1) = 5).
// Sanitizado: nenhum texto integral no console/relatório (trechos ≤120 chars/página),
// nenhuma URL com code/token, nenhuma credencial. Login automatizado (autorização
// expressa do responsável; divergência de protocolo registrada no relatório).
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
    if (!(await login(win))) throw new Error('login-nao-concluido');
    console.log(JSON.stringify({ passo: 'login-ok', quando: new Date().toISOString() }));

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
