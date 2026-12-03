// Frente 7, etapa 3 — RECON do leitor Beta real (fato para corrigir a sonda da
// expansão). A sonda da expansão falhou: o leitor abre em
// leitor.bvirtual.com.br/reader/<pub>/pdf/<N> (não plataforma/Leitor/Publicacao,
// que é o CLÁSSICO) e o fallback por input/imagem não encontrou elementos em
// 120s. Este recon loga, por 150s, a evolução da janela do leitor: URL
// (host+caminho), texto, ids, inputs, imgs, iframes, botões — TUDO sanitizado
// (host+path, sem query; sem texto integral). Login AUTOMATIZADO por ordem do
// responsável (divergência registrada; ver sonda principal).
const path = require('path');
const { _electron } = require('playwright-core');

const BASE = 'https://ava.univesp.br';
const LTI = process.env.F7_LTI || '263475';

const hp = (u) => { try { const x = new URL(u); return x.host + (x.pathname || '').slice(0, 50); } catch { return String(u || '').slice(0, 40); } };

async function aguardaLoginManual(win) {
  const dl = Date.now() + 10 * 60 * 1000;
  while (Date.now() < dl) {
    const u = win.url();
    const semForm = await win.evaluate(() => !document.querySelector('form[name="f"]')).catch(() => false);
    if (u.includes('ava.univesp.br') && !/login|saml/.test(u) && semForm) return true;
    await win.waitForTimeout(1500);
  }
  return false;
}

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
    if (!(await aguardaLoginManual(win))) throw new Error('login-nao-concluido');
    console.log(JSON.stringify({ passo: 'login-ok', automatizado: true }));

    await win.goto(`${BASE}/mod/lti/launch.php?id=${LTI}&triggerview=0`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await win.waitForTimeout(5000);
    const clicou = await win.evaluate(() => { const b = document.getElementById('pdf-novo'); if (!b) return false; b.click(); return true; }).catch(() => false);
    console.log(JSON.stringify({ passo: 'selecao-beta', clicou, winUrl: hp(win.url()) }));

    // acompanha a(s) janela(s) do leitor por 150s — evolução + estrutura;
    // responde o DIÁLOGO inicial ("Página atual") para observar a UI montada
    const dl = Date.now() + 150000;
    let ultima = '';
    let dialogoRespondido = false;
    while (Date.now() < dl) {
      await win.waitForTimeout(10000);
      const leitor = app.windows().find((w) => { try { return /bvirtual/i.test(String(w.url() || '')) && !/ava\.univesp\.br/.test(String(w.url() || '')); } catch { return false; } });
      if (!leitor) { console.log(JSON.stringify({ t: Math.round((Date.now() - dl + 150000) / 1000), janelas: app.windows().map((w) => hp(w.url())) })); continue; }
      if (!dialogoRespondido) {
        const d = await leitor.evaluate(() => {
          const btns = Array.from(document.querySelectorAll('button, [role="button"], a'));
          const label = (b) => ((b.textContent || '') + ' ' + (b.getAttribute('aria-label') || ''));
          const cur = btns.find((b) => /p[áa]gina\s+atual/i.test(label(b)) && !/[úu]ltima/i.test(label(b)));
          if (cur) { cur.click(); return 'pagina-atual-clicada'; }
          return btns.length ? 'dialogo-sem-botao-seguro' : 'sem-dialogo';
        }).catch(() => 'erro');
        console.log(JSON.stringify({ passo: 'dialogo', resultado: d }));
        dialogoRespondido = true;
      }
      if (!leitor) { console.log(JSON.stringify({ t: Math.round((Date.now() - dl + 150000) / 1000), janelas: app.windows().map((w) => hp(w.url())) })); continue; }
      const u = hp(leitor.url());
      const ev = await leitor.evaluate(() => {
        const ids = Array.from(document.querySelectorAll('[id]')).map((e) => e.id).filter(Boolean);
        const inputs = Array.from(document.querySelectorAll('input')).map((i) => ({ id: i.id || null, type: i.type || null, name: i.name || null, aria: (i.getAttribute('aria-label') || '').slice(0, 30) || null })).slice(0, 12);
        const imgs = Array.from(document.querySelectorAll('img'));
        const iframes = [...document.querySelectorAll('iframe')].map((f) => { try { const x = new URL(f.src, location.href); return x.host + (x.pathname || '').slice(0, 40); } catch { return 'indefinido'; } });
        const btns = Array.from(document.querySelectorAll('button, [role="button"]')).map((b) => ((b.textContent || '') + ' ' + (b.getAttribute('aria-label') || '')).replace(/\s+/g, ' ').trim().slice(0, 30)).filter(Boolean).slice(0, 25);
        const t = (document.body ? (document.body.innerText || '') : '').trim();
        let shadowHosts = 0; const walk = (root, d) => { if (d > 5) return; for (const el of root.querySelectorAll('*')) { if (el.shadowRoot) { shadowHosts++; walk(el.shadowRoot, d + 1); } } };
        walk(document, 0);
        return {
          chars: t.length, inicio: t.slice(0, 150).replace(/\s+/g, ' '),
          temInputNav: !!(document.getElementById('input-navigate-read') || document.querySelector('input[type="number"]')),
          temExibicao: !!document.getElementById('ExibicaoAtual'),
          imgBeta: document.querySelectorAll('img[class^="PdfImageView_pageImage"]').length,
          idsFiltrados: ids.filter((x) => /pag|nav|read|exib|summar|book|page|chapter|toc/i.test(x)).slice(0, 25),
          idsTotais: ids.length, inputs, imgCount: imgs.length, imgClasses: imgs.slice(0, 3).map((i) => String(i.className || '').slice(0, 60)),
          imgAlts: imgs.slice(0, 3).map((i) => (i.getAttribute('alt') || '').length), iframes, btns, shadowHosts,
        };
      }).catch((e) => ({ erro: String((e && e.message) || e).slice(0, 80) }));
      const linha = JSON.stringify({ passo: 'leitor-observado', url: u, ev });
      if (linha !== ultima) { console.log(linha); ultima = linha; }
      if (ev && ev.imgBeta > 0 && ev.chars > 500) { console.log(JSON.stringify({ passo: 'leitor-montado' })); break; }
    }
  } finally {
    await app.close().catch(() => {});
  }
})().catch((e) => { console.error('FATAL', String(e && e.message || e)); process.exit(1); });
