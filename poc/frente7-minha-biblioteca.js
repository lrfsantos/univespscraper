// Frente 7 — Minha Biblioteca (EPUB): validação de readEpubActiveDocument
// (plano APROVADO com ajustes pelo auditor). Recurso FIXADO: D18491 S5
// "Texto-base - Ética profissional" (Antônio Lopes de Sá, ISBN 9788597021653).
// O id de launch é DESCOBERTO dinamicamente: dashboard → curso de Ética →
// link "Texto-base" da Semana 5 (somente leitura de links, sem extração).
//
// LOGIN: automatizado — DIVERGÊNCIA DE PROTOCOLO EXPRESSAMENTE ORDENADA PELO
// RESPONSÁVEL ("faça login você mesmo pois estou saindo de casa e não poderei
// ajudar"), reiterada nesta etapa; credenciais de ambiente, nunca exibidas/
// persistidas. (Auditor: futuro = manual.)
//
// PROTOCOLO DO AUDITOR:
// (a) estado inicial do leitor (identidade epub: doc/idref/caminho/CFI);
// (b) evidência de CONTEÚDO CORPORAL (não título/autor/índice/posição);
// (c) TRÊS observações de determinismo: 1ª captura, re-leitura imediata e
//     re-leitura APÓS navegação controlada (cap. 2 → retorno ao cap. 1);
// (d) evidência de ordenação (hashes na ordem dos blocos);
// (e) navegação LIMITADA ao capítulo 2: identidade + heading + mudança de CFI,
//     PARANDO assim que a evidência estrutural for obtida (nada de extrair o
//     cap. 2 além do slice de título ≤120 chars).
// Classificação honesta: extração-textual-validada | extração-estrutural-validada
// | nao-extraivel. Sanitizado: hashes + slices ≤120; NUNCA texto integral;
// NUNCA credencial/code/URL assinada. Produção intocada.
const path = require('path');
const { _electron } = require('playwright-core');
const books = require('../src/extract/books');

const BASE = 'https://ava.univesp.br';
// diagnóstico 2026-12-02: o recurso S5 é mod/url id=86090 no curso LEGADO_SOC100 (18491)
const LTI_FIXO = process.env.F7_LTI_MB || null; // se soubermos o id, fixa; senão descobre

const hash = (s) => { let h = 5381; for (const c of String(s || '').toLowerCase().replace(/\s+/g, '')) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return String(h); };
const slice = (s, n = 120) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const hostDe = (u) => { try { return new URL(u).host; } catch { return null; } };
const pathDe = (u) => { try { return new URL(u).pathname.slice(0, 80); } catch { return null; } };

// Evidência sanitizada de uma observação do documento ativo (readEpubActiveDocument).
function evidencia(d) {
  if (!d) return null;
  const text = String(d.text || '').trim();
  const blocos = text.split(/\n{2,}/).map((b) => b.trim()).filter((b) => b.length >= 1);
  return {
    urlHost: hostDe(d.url), urlPath: pathDe(d.url),
    doc: d.doc || null, idref: d.idref || null, docPath: d.docPath || null,
    reliable: !!d.reliable, ambiguous: !!d.ambiguous,
    chars: text.length, blocos: blocos.length,
    hash: hash(text), inicio: slice(text), fim: slice(blocos.length ? blocos[blocos.length - 1] : '', 60),
    ordemBlocos: blocos.map((b) => hash(b)).join(','),
    aspectoCorpo: { blocosLongos: blocos.filter((b) => b.length >= 200).length, paragrafosMedios: Math.round(text.length / Math.max(blocos.length, 1)) },
  };
}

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
    const dl = Date.now() + 120000;
    let ok = false;
    while (Date.now() < dl) {
      const u = win.url();
      if (u.includes('ava.univesp.br') && !/login|saml/.test(u) && await win.evaluate(() => !document.querySelector('form[name="f"]')).catch(() => false)) { ok = true; break; }
      await win.waitForTimeout(1500);
    }
    if (!ok) throw new Error('login-nao-concluido');
    console.log(JSON.stringify({ passo: 'login-ok', divergencia: 'automatizado-por-ordem-do-responsavel', quando: new Date().toISOString() }));

    // Descoberta do recurso D18491 S5 "Texto-base - Ética profissional"
    // (diagnóstico: /my/ não lista cursos — estão em /my/courses.php; e o
    // recurso S5 é mod/url id=86090, NÃO LTI — aberto via página intermediária
    // com link "Clique em X para abrir o recurso", helper existente da Frente 1)
    let cursoId = null;
    const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    for (const url of [`${BASE}/my/courses.php`, `${BASE}/course/index.php`]) {
      await win.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
      await win.waitForTimeout(7000);
      const links = await win.evaluate(() => {
        const as = [...document.querySelectorAll('a[href*="/course/view.php?id="]')];
        return as.map((a) => ({ id: (a.getAttribute('href').match(/id=(\d+)/) || [])[1] || null, t: (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60) })).filter((x) => x.id);
      }).catch(() => []);
      console.log(JSON.stringify({ passo: 'fonte-cursos', fonte: url.replace(BASE, ''), total: links.length, rotulos: [...new Set(links.map((c) => c.t))].slice(0, 12) }));
      const etica = links.find((l) => norm(l.t).includes('etica'));
      if (etica) { cursoId = etica.id; break; }
    }
    if (!cursoId) throw new Error('curso-de-etica-nao-encontrado');
    console.log(JSON.stringify({ passo: 'curso', cursoId }));
    const courseUrl = `${BASE}/course/view.php?id=${cursoId}`;
    await win.goto(courseUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await win.waitForTimeout(5000);
    // recurso: link "Texto-base ... Ética profissional" (mod/url OU mod/lti)
    const recurso = await win.evaluate(() => {
      const alvos = [...document.querySelectorAll('a[href*="/mod/url/view.php"], a[href*="/mod/lti/view.php"], a[href*="/mod/lti/launch.php"]')];
      const a = alvos.find((x) => /texto-base/i.test(x.textContent || '') && /[ée]tica profissional/i.test(x.textContent || ''));
      if (!a) return null;
      return { href: a.getAttribute('href'), tipo: (a.getAttribute('href').match(/mod\/(\w+)\//) || [])[1], titulo: (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60) };
    }).catch(() => null);
    console.log(JSON.stringify({ passo: 'recurso', recurso, quando: new Date().toISOString() }));
    if (!recurso || !recurso.href) throw new Error('recurso-nao-encontrado');

    // Abre o recurso: navega à página intermediária (mod/url) e clica o link
    // real da instrução ("Clique em X para abrir o recurso" — frase dividida
    // entre elementos; o link real é a ponte SSO acesso.univesp.br/login_mb,
    // o <a> de mesmo título que o crumb é auto-referente).
    await win.goto(recurso.href.startsWith('http') ? recurso.href : `${BASE}/${recurso.href.replace(/^\//, '')}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await win.waitForTimeout(3000);
    let readerUrl = null;
    let readerWin = null;
    let estadoSso = false;
    const baseline = new Set(app.windows());
    const popupPromise = win.waitForEvent('popup', { timeout: 20000 }).catch(() => null);
    const clicou = await win.evaluate(() => {
      const as = [...document.querySelectorAll('a')].filter((a) => /texto-base/i.test(a.textContent || '') && /[ée]tica profissional/i.test(a.textContent || ''));
      // achado: o link real é a ponte SSO acesso.univesp.br/login_mb?bookUrl=...&pageid=...
      // (o primeiro <a> com o mesmo título é o crumb auto-referente da página)
      const a = as.find((x) => /login_mb|minhabiblioteca|bvirtual/.test(x.getAttribute('href') || ''));
      if (!a) return false;
      a.scrollIntoView();
      a.click();
      return true;
    }).catch(() => false);
    console.log(JSON.stringify({ passo: 'clique-recurso', clicou, quando: new Date().toISOString() }));
    const dl2 = Date.now() + 90000;
    while (Date.now() < dl2) {
      const cands = [...app.windows().filter((w) => !baseline.has(w)), win];
      for (const w of cands) {
        const u = (() => { try { return String(w.url() || ''); } catch { return ''; } })();
        if (/minhabiblioteca|bvirtual/.test(u)) { readerUrl = u; readerWin = w; break; }
        if (w.frames().some((f) => /minhabiblioteca|bvirtual/.test(f.url()))) { readerUrl = u; readerWin = w; break; }
      }
      if (readerUrl) break;
      const pu = (() => { try { return win.url(); } catch { return ''; } })();
      if (/acesso\.univesp\.br/.test(pu) && !estadoSso) { estadoSso = true; console.log(JSON.stringify({ passo: 'sso-bridge', host: hostDe(pu), caminho: pathDe(pu) })); }
      await win.waitForTimeout(2000);
    }
    if (!readerWin || !readerUrl) throw new Error('leitor-minha-biblioteca-nao-carregou');
    console.log(JSON.stringify({ passo: 'leitor-carregado', host: hostDe(readerUrl), caminho: pathDe(readerUrl), quando: new Date().toISOString() }));
    await readerWin.waitForTimeout(8000).catch(() => {});

    const reader = books.createEpubReaderAdapter(app);
    await readerWin.waitForTimeout(12000).catch(() => {}); // leitor monta devagar

    // Canal B (achado do diagnóstico): o texto do corpo renderiza no frame do
    // APP e a URL do TOPO carrega a identidade (epubcfi + vnd.vst.idref) — o
    // canal de produção (readEpubActiveDocument) só casa frames /epub/OEBPS/
    // Text/ do jigsaw. Evidência: contagens + hashes + slices ≤120.
    async function canalApp() {
      for (const w of app.windows()) {
        const u = (() => { try { return String(w.url() || ''); } catch { return ''; } })();
        if (!/epubcfi/i.test(u)) continue;
        const ev = await w.evaluate(() => {
          const t = (document.body ? (document.body.innerText || '') : '').trim();
          const blocos = t.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
          const hash = (s) => { let h = 5381; for (const c of String(s || '').toLowerCase().replace(/\s+/g, '')) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return String(h); };
          return { chars: t.length, blocos: blocos.length, longos: blocos.filter((b) => b.length >= 200).length, pMedio: Math.round(t.length / Math.max(blocos.length, 1)), hash: hash(t), inicio: t.slice(0, 120), fim: (blocos.length ? blocos[blocos.length - 1] : '').slice(0, 60), ordem: blocos.map(hash).join(',') };
        }).catch(() => null);
        if (!ev) continue;
        const idref = (decodeURIComponent(u).match(/vnd\.vst\.idref[^A-Za-z0-9]*([A-Za-z0-9_.-]+)/i) || [])[1] || null;
        const cfi = (u.match(/epubcfi(\/[^!?]+)/i) || [])[1] || null;
        return { canal: 'app-frame', urlPath: pathDe(u), idref, cfi, ...ev };
      }
      return null;
    }
    async function abreSumario() {
      await readerWin.evaluate(() => { const b = [...document.querySelectorAll('button, [role="button"]')].find((x) => /^(sum[áa]rio)$/i.test(((x.innerText || '') + ' ' + (x.getAttribute('aria-label') || '')).trim())); if (b) b.click(); }).catch(() => {});
      await readerWin.waitForTimeout(2500);
    }
    async function fechaDrawer() {
      await readerWin.evaluate(() => { const b = [...document.querySelectorAll('button, [role="button"]')].find((x) => /^fechar$/i.test(((x.innerText || '') + ' ' + (x.getAttribute('aria-label') || '')).trim())); if (b) b.click(); }).catch(() => {});
      await readerWin.waitForTimeout(1500);
    }
    async function clicaEntrada(nome) {
      return await readerWin.evaluate((n) => {
        const norm = (el) => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
        const a = [...document.querySelectorAll('a, [role="button"], button, li')].find((el) => norm(el).toLowerCase().includes(n) && norm(el).length < 140);
        if (!a) return null;
        a.click();
        return norm(a).slice(0, 60);
      }, nome).catch(() => null);
    }
    async function esperaMudanca(prev) {
      const dl = Date.now() + 25000;
      while (Date.now() < dl) {
        const c = await canalApp();
        if (c && prev && (c.urlPath !== prev.urlPath || c.idref !== prev.idref || c.cfi !== prev.cfi)) return c;
        await readerWin.waitForTimeout(2000);
      }
      return await canalApp();
    }

    // (a) estado inicial (identidade) — canal app + canal de produção
    const estadoInicial = await canalApp();
    const identProd0 = await reader.readActive();
    console.log(JSON.stringify({ passo: 'estado-inicial', estadoInicial, identProd0: { doc: identProd0.doc, idref: identProd0.idref, docPath: identProd0.docPath, reliable: identProd0.reliable, ambiguous: identProd0.ambiguous, chars: (identProd0.text || '').length } }));

    // (b) cap 1 equivalente (achado: este livro NÃO usa "Capítulo N" — produção
    // regex /capítulo N/ não casa; primeira seção de conteúdo = "Introdução
    // geral e primeira concepção de ética", mapeamento documentado)
    await abreSumario();
    const ent1 = await clicaEntrada('introdução geral e primeira concepção de ética');
    await esperaMudanca(estadoInicial);
    await fechaDrawer();
    const O1 = await canalApp();
    const identProd1 = await reader.readActive();
    console.log(JSON.stringify({ passo: 'cap1', entrada: ent1, O1, identProd1: { doc: identProd1.doc, idref: identProd1.idref, docPath: identProd1.docPath, reliable: identProd1.reliable, ambiguous: identProd1.ambiguous, chars: (identProd1.text || '').length } }));

    // (c) O2 = re-leitura imediata
    const O2 = await canalApp();
    console.log(JSON.stringify({ passo: 'O2-releitura-imediata', O2 }));

    // (e) navegação LIMITADA ao cap. 2 — identidade + heading (≤120); para aqui
    await abreSumario();
    const ent2 = await clicaEntrada('ética como doutrina da conduta humana');
    await esperaMudanca(O1);
    const cap2Full = await canalApp();
    await fechaDrawer();
    const cap2 = {
      executado: !!ent2, entrada: ent2,
      idref: cap2Full ? cap2Full.idref : null, cfi: cap2Full ? cap2Full.cfi : null, urlPath: cap2Full ? cap2Full.urlPath : null,
      mudouIdentidade: !!(cap2Full && O1 && (cap2Full.idref !== O1.idref || cap2Full.cfi !== O1.cfi)),
      heading: cap2Full ? cap2Full.inicio : null, charsSomenteParaHeading: cap2Full ? cap2Full.chars : null,
    };
    console.log(JSON.stringify({ passo: 'cap2-limitado', cap2 }));

    // (c) O3 = re-leitura após navegação controlada (cap. 2 → retorno)
    await abreSumario();
    const entVolta = await clicaEntrada('introdução geral e primeira concepção de ética');
    await esperaMudanca(cap2Full);
    await fechaDrawer();
    const O3 = await canalApp();
    console.log(JSON.stringify({ passo: 'O3-retorno-cap1', entrada: entVolta, O3 }));

    // (d) determinismo + ordenação (3 observações)
    const det = {
      observacoes: 3,
      O1_O2_iguais: !!(O1 && O2 && O1.hash === O2.hash), O1_O3_iguais: !!(O1 && O3 && O1.hash === O3.hash), O2_O3_iguais: !!(O2 && O3 && O2.hash === O3.hash),
      ordemConsistente: !!(O1 && O2 && O3 && O1.ordem === O2.ordem && O1.ordem === O3.ordem),
      O1_de_cap1: !!(O1 && cap2Full && O1.idref !== cap2Full.idref),
    };

    // adaptador de PRODUÇÃO (registro honesto; roda por último, não polui o protocolo)
    const resAdaptador = await books.extractEpubViaAdapter(reader, { chapter: 1 }, { waitContentTimeoutMs: 35000, retryWaitContentTimeoutMs: 25000 });
    const adaptador = {
      status: resAdaptador.status, chars: resAdaptador.chars,
      validation: resAdaptador.validation ? { hasText: resAdaptador.validation.hasText, startOk: resAdaptador.validation.startOk, midOk: resAdaptador.validation.midOk, endOk: resAdaptador.validation.endOk } : null,
      tentativas: resAdaptador.attempts,
    };

    // classificação honesta (sugestão; decisão final do auditor)
    const corpoAcessivel = !!(O1 && O1.chars >= 500 && O1.longos >= 2);
    const classificacao = corpoAcessivel ? 'extracao-textual-validada'
      : ((estadoInicial && (estadoInicial.idref || estadoInicial.cfi)) ? 'extracao-estrutural-validada' : 'nao-extraivel');

    console.log(JSON.stringify({
      passo: 'resultado-final', quando: new Date().toISOString(),
      recurso: { curso: 'D18491', semana: 'S5', titulo: 'Texto-base - Ética profissional', isbn: '9788597021653', tipoMod: recurso ? recurso.tipo : null },
      leitor: { host: hostDe(readerUrl), caminhoInicial: pathDe(readerUrl) },
      estadoInicial, observacoes: { O1, O2, O3 }, determinismo: det, cap2Limitado: cap2,
      adaptador, classificacaoSugerida: classificacao,
    }, null, 1));
  } finally {
    await app.close().catch(() => {});
  }
}

main().catch((e) => { console.error('FATAL', String(e && e.message || e)); process.exit(1); });
