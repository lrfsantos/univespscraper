// Módulo 3 — Livros digitais / Minha Biblioteca (Etapa 3).
//
// Opera sobre o app Electron controlado por playwright-core._electron (UM ÚNICO
// Chromium), usando a janela do navegador JÁ autenticada no AVA. Isso evita a
// dependência de um Chromium separado do Playwright e mantém a sessão do login.
//
// Diferencia explicitamente (princípios de fidelidade):
//   - leitor carregado  ≠  livro acessível  ≠  conteúdo efetivamente extraído
//   - quantidade de caracteres  ≠  fidelidade do conteúdo
//   - `integral` exige validação de começo/meio/fim + sem repetições suspeitas
//   - `not_found` quando o recurso existe mas o capítulo/conteúdo esperado não
//     foi localizado; `inaccessible` quando o conteúdo não está exposto (DRM,
//     canvas) ou o leitor não carrega.
// Nunca contorna DRM, canvas ou controles de acesso: registra e segue.

const crypto = require('crypto');
const ep = require('./epub-structure');
const pearson = require('./pearson');

// ---- Constantes / padrões ----

// Mensagens de erro/incompatibilidade que NÃO são conteúdo acadêmico.
const NONSENSE_RE =
  /n[ãa]o \u00e9 mais compat[ií]vel|navegador n[ãa]o compat[ií]vel|ver navegadores compat[ií]veis|baixar bookshelf|use um de nossos navegadores|para uma melhor experi[eê]ncia em nosso site|acesso negado|forbidden|n[ãa]o autorizado|erro (ao|no|de) carregar|n[ãa]o foi poss[ií]vel carregar/i;

// Páginas de abertura (front matter) que não são o conteúdo do capítulo.
const FRONT_RE = /capa|frontisp[ií]cio|p[aá]gina de rosto|cr[eé]ditos|sobre o autor|sum[aá]rio|copyright|direitos reservados/i;

const EPUB_CONTENT_RE = /\/epub\/OEBPS\/Text\//i;
// Frame de conteúdo pageid: URL pages/N/content (forma antiga) OU iframe jigsaw
// com identidade pageid (books/<id>/pageid/N?brand=vitalsource&create=true).
// A JANELA DE TOPO (app.minhabiblioteca.../reader/books/.../pageid/N) NÃO é
// conteúdo — fica excluída por exigir o host jigsaw ou a forma pages/N/content.
const PAGEID_CONTENT_RE = /\/pages\/\d+\/content|jigsaw\.minhabiblioteca\.com\.br\/books\/[^\/]+\/pageid\/\d+/i;
const PAGEID_FRAME_RE = /(?:pageid\/(\d+)|pages\/(\d+)\/content)/i;
const PLATAFORMA_BV_RE = /plataforma\.bvirtual|leitor\.bvirtual|\/Leitor\//i;

// ---- Helpers de espera (evitam depender de tempos fixos) ----

function sha256(s) {
  return crypto.createHash('sha256').update(s || '').digest('hex');
}

function countParas(s) {
  return (s || '').split(/\n{2,}/).filter((p) => p.trim()).length;
}

function waitTimeout(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function allWindows(app) {
  try { return app.windows(); } catch { return []; }
}

// Coleta todas as janelas e frames do app (lida com leitor abrindo em nova janela).
async function collectFrames(app) {
  const out = [];
  for (const w of allWindows(app)) {
    try {
      for (const f of w.frames()) out.push({ win: w, frame: f, url: f.url() });
    } catch { /* janela fechando */ }
  }
  return out;
}

// Espera, sondando a cada `interval` até `deadlineMs`, até `pred` retornar algo
// truthy. Retorna o valor de `pred` ou null se o prazo esgotar.
async function poll(app, pred, { timeoutMs = 30000, interval = 1500 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let value = null;
  while (Date.now() < deadline) {
    try { value = await pred(); } catch { value = null; }
    if (value) return value;
    await waitTimeout(interval);
  }
  try { value = await pred(); } catch { value = null; }
  return value;
}

// ---- Associação PAGEID: frame ativo × página (Issue B) ----

// Sinal observado no leitor Minha Biblioteca (pageid): o frame ATIVO (página do
// livro exibida) tem scrolling="no" e largura fixa (~663px, margin auto); os
// frames de prefetch/cache têm scrolling="yes" e width 100%. Puro e testável.
function isActiveFrameStyle({ scrolling, width }) {
  return scrolling === 'no' && !!width && width !== '100%' && width !== 'auto';
}

// Classifica um conjunto de frames de conteúdo em ativo/prefetch. Puro.
// frames: [{ id, active }] (active = resultado de isActiveFrameStyle).
function classifyContentFrames(frames) {
  const actives = (frames || []).filter((f) => f.active);
  if (actives.length === 1) return { status: 'ok', active: actives[0], count: frames.length };
  if (actives.length === 0) return { status: 'ambiguous', reason: 'sem-frame-ativo-identificavel', count: frames.length };
  return { status: 'ambiguous', reason: 'multiplos-frames-ativos', count: frames.length };
}

// Associa o conteúdo do frame ativo à página exibida, mantendo rastreabilidade.
// Puro e testável. seenHashes: Map<`${printedPage}|${hash}` , printedPage> —
// a deduplicação é POR IDENTIDADE (página + hash): remove repetições dentro da
// mesma página sem apagar a associação quando o MESMO conteúdo ocorre em páginas
// distintas (origem preservada).
function associateActivePage({ frames, printedPage, seenHashes }) {
  const cls = classifyContentFrames(frames);
  if (cls.status !== 'ok') {
    return { accepted: false, ambiguous: true, reason: cls.reason, text: '', audit: { printedPage, status: 'rejected', reason: cls.reason, frameId: null, hash: null, chars: 0 } };
  }
  const t = (cls.active.text || '').trim();
  const hash = sha256(t);
  const key = `${printedPage}|${hash}`;
  const dupOf = seenHashes.get(key);
  seenHashes.set(key, printedPage);
  return {
    accepted: !!t && dupOf === undefined,
    ambiguous: false,
    frameId: cls.active.id,
    hash,
    chars: t.length,
    text: t,
    audit: { printedPage, frameId: cls.active.id, origin: 'active-frame', hash, chars: t.length, status: dupOf === undefined ? 'accepted' : 'duplicate' },
  };
}

// Lê, no leitor real, o frame de conteúdo e seu estilo (para isActiveFrameStyle).
async function readContentFrameStyles(app) {
  const out = [];
  for (const { frame, url } of await collectFrames(app)) {
    const m = url.match(/pages\/(\d+)\/content/);
    if (!m) continue;
    const style = await frame.evaluate(() => {
      const el = window.frameElement;
      if (!el) return null;
      const cs = getComputedStyle(el);
      return { scrolling: el.getAttribute('scrolling'), width: cs.width };
    }).catch(() => null);
    const text = await frame.evaluate(() => (document.body ? document.body.innerText : '')).catch(() => '');
    out.push({ id: m[1], url, text: text || '', active: style ? isActiveFrameStyle(style) : false });
  }
  return out;
}

// ---- Detecção de formato do leitor ----

// Classifica o leitor após abertura do launchUrl. Retorna { format, readerUrl }.
// format: 'epub' | 'pageid' | 'bvpdf' | 'bvleitor' | 'unknown'
// Classifica o leitor JÁ ABERTO a partir de frames e janelas, SEM navegar.
// Retorna { format, readerUrl, failureType? }.
//   format: 'epub' | 'pageid' | 'bvpdf' | 'bvleitor' | 'reader-auth' | 'unknown'
//   failureType (apenas quando NÃO é epub/pageid):
//     'reader-auth' | 'no-frames' | 'unknown' | 'timeout'
// Diferencia falha de AUTENTICAÇÃO (reader-auth) de ausência de frames
// (no-frames) e de formato não reconhecido (unknown) — sem URLs/tokens/cookies.
function classifyReader({ frames, windows }) {
  const urls = (frames || []).map((f) => f.url).filter(Boolean);
  const winInfo = (windows || []).filter(Boolean);
  if (urls.some((u) => EPUB_CONTENT_RE.test(u))) return { format: 'epub', readerUrl: urls.find((u) => EPUB_CONTENT_RE.test(u)) };
  if (urls.some((u) => PAGEID_CONTENT_RE.test(u))) return { format: 'pageid', readerUrl: urls.find((u) => PAGEID_CONTENT_RE.test(u)) };
  const anyUrl = urls.concat(winInfo).join(' ');
  if (PLATAFORMA_BV_RE.test(anyUrl)) {
    const m = anyUrl.match(/plataforma\.bvirtual|leitor\.bvirtual|\/Leitor\//);
    return { format: m && m[0].includes('leitor.') ? 'bvleitor' : 'bvpdf', readerUrl: null };
  }
  if (/(not[- ]?authorized|not authorized|acesso negado|sess[ãa]o expirou|session expired|logout|forbidden|unauthorized)/i.test(anyUrl)) {
    return { format: 'reader-auth', readerUrl: null, failureType: 'reader-auth' };
  }
  if (!urls.length) return { format: 'unknown', readerUrl: null, failureType: 'no-frames' };
  return { format: 'unknown', readerUrl: null, failureType: 'unknown' };
}

// Observa o leitor já aberto até uma classificação definitiva (sem navegar).
// Retorna a última classificação; em timeout, mantém o failureType real
// (no-frames/unknown) ou 'timeout' se nada foi classificado.
async function observeReader(app, timeoutMs = 30000, interval = 1500) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    const frames = await collectFrames(app);
    const windows = [];
    for (const w of allWindows(app)) {
      try { windows.push(w.url()); } catch { /* ignore */ }
      try { windows.push(await w.title()); } catch { /* ignore */ }
    }
    last = classifyReader({ frames, windows });
    if (last.format !== 'unknown') return last;
    await waitTimeout(interval);
  }
  return last || { format: 'unknown', readerUrl: null, failureType: 'timeout' };
}

// Observa/classifica o leitor já aberto (sem goto). A navegação/relaunch é
// responsabilidade de extractBook (um lançamento por livro).
async function detectFormat(app, win, launchUrl) {
  return observeReader(app, 30000, 1500);
}

// ---- Validação de conteúdo (fidelidade) ----

function normalizePara(s) {
  return s.replace(/\s+/g, ' ').trim();
}

// Detecta repetições suspeitas: parágrafo longo (>120 chars) idêntico 2+ vezes.
function detectRepetitions(text) {
  const paras = (text || '').split(/\n{2,}/).map(normalizePara).filter((p) => p.length > 120);
  const seen = new Map();
  for (const p of paras) seen.set(p, (seen.get(p) || 0) + 1);
  const dup = [];
  for (const [p, n] of seen) if (n > 1) dup.push({ length: p.length, count: n, snippet: p.slice(0, 120) });
  return dup;
}

// Verifica se o texto termina em um limite provável de sentença (heurística de truncamento).
function endsAtSentenceBoundary(text) {
  const t = (text || '').trim();
  if (!t) return false;
  return /[.!?…»"'\]”]$/.test(t);
}

// Valida começo/meio/fim e estrutura do conteúdo extraído.
// kind: 'epub' (capítulo inteiro em 1 frame) | 'pageid' (páginas navegadas)
// expected pode conter: reachedChapterEnd, epubBoundaryConfirmed, maxPagesHit,
// chapterPageRangeConfirmed, startChapterPage, nextChapterPage, ambiguousPages,
// unexpectedContent.
function validateContent({ text, expected, kind }) {
  const v = {
    hasText: false,
    noNonsense: true,
    startOk: false,
    midOk: false,
    endOk: false,
    chapterOk: null,
    pageRangeOk: null,
    pageRangeNote: null,
    repetitions: [],
    warnings: [],
    ambiguousPages: 0,
    unexpectedContent: [],
    length: 0,
  };
  if (!text || !text.trim()) return v;
  const t = text.trim();
  v.length = t.length;
  v.hasText = t.length >= 500;

  if (NONSENSE_RE.test(t)) { v.noNonsense = false; v.warnings.push('conteudo-e-mensagem-de-erro/incompatibilidade'); }

  const start = t.slice(0, 400);
  const meaningfulStart = (start.match(/[a-zà-ú]{4,}/gi) || []).length >= 15;
  v.startOk = meaningfulStart && !FRONT_RE.test(start);
  if (!v.startOk) v.warnings.push('inicio-nao-validado');

  const paras = t.split(/\n{2,}/).filter((p) => p.trim());
  v.midOk = v.length >= 3000 && paras.length >= 8;
  if (!v.midOk) v.warnings.push('meio-nao-validado');

  if (kind === 'pageid') {
    // O fim pode ser confirmado pelo limite do CAPÍTULO (reachedChapterEnd) OU,
    // quando o AVA declarou um intervalo de páginas (Seção 4.3), pela confirmação
    // do FIM do intervalo pela paginação impressa (rangeEndConfirmed).
    const rangeEndSatisfies = !!(expected && expected.rangeEnd != null && expected.rangeEndConfirmed === true);
    v.endOk = !!(expected && (expected.reachedChapterEnd || rangeEndSatisfies));
    if (!v.endOk) v.warnings.push(expected && expected.maxPagesHit ? 'fim-nao-confirmado-limite-de-paginas' : 'fim-de-capitulo-nao-confirmado');
  } else {
    // Issue A: fim do capítulo EPUB exige evidência ESTRUTURAL (limite alcançado),
    // nunca apenas pontuação final. Pontuação é registrada apenas como nota.
    v.endOk = !!expected && !!expected.epubBoundaryConfirmed;
    v.endPunctuationNote = endsAtSentenceBoundary(t);
    if (!v.endOk) v.warnings.push('fim-capitulo-nao-confirmado-estruturalmente');
  }

  if (expected && expected.ambiguousPages) {
    v.ambiguousPages = expected.ambiguousPages;
    v.warnings.push(`paginas-com-associacao-ambigua (${expected.ambiguousPages})`);
  }
  if (expected && Array.isArray(expected.unexpectedContent) && expected.unexpectedContent.length) {
    v.unexpectedContent = expected.unexpectedContent.slice(0, 20);
    v.warnings.push(`conteudo-de-outro-capitulo/pagina-incluido (${expected.unexpectedContent.length})`);
  }

    v.repetitions = detectRepetitions(t);
  for (const r of v.repetitions) v.warnings.push(`repeticao-suspeita (${r.count}x, ${r.length} chars)`);

  if (expected && expected.chapter) {
    if (kind === 'pageid' && expected.chapterPageRangeConfirmed) {
      // Capítulo confirmado pela FAIXA de páginas impressas do sumário
      // (navegou da página inicial do capítulo N até o início do capítulo N+1).
      v.chapterOk = true;
      if (expected.startChapterPage && expected.nextChapterPage) {
        v.pageRangeNote = `${expected.startChapterPage}..${expected.nextChapterPage - 1}`;
      }
    } else if (kind === 'epub' && expected.epubChapterConfirmed) {
      // Capítulo EPUB confirmado pela identidade estrutural (idref/documento do
      // capítulo esperado no leitor) — não pelo título do livro.
      v.chapterOk = true;
    } else {
      const capRe = new RegExp(`cap[ií]tulo\\s*${expected.chapter}\\b`, 'i');
      v.chapterOk = capRe.test(t);
      if (!v.chapterOk) v.warnings.push(`capitulo-${expected.chapter}-nao-confirmado-no-texto`);
    }
  }
  // Seção 4.3: intervalo de páginas declarado pelo AVA. Só é confirmado quando o
  // início e o fim foram observados pela paginação impressa, sem páginas ausentes
  // nem conteúdo além do intervalo. Sem confirmação → nunca integral.
  if (expected && expected.rangeStart != null) {
    const startReached = expected.rangeStartConfirmed === true;
    const endReached = expected.rangeEndConfirmed === true;
    const missing = Number(expected.rangeMissingPages) > 0;
    const overshoot = Number(expected.rangeOvershootAfter) > 0;
    v.pageRangeOk = startReached && endReached && !missing && !overshoot;
    if (v.pageRangeOk) {
      v.pageRangeNote = expected.rangeEnd != null ? `${expected.rangeStart}..${expected.rangeEnd}` : `a partir de ${expected.rangeStart}`;
    } else {
      v.warnings.push('intervalo-de-paginas-nao-confirmado');
      if (missing) v.warnings.push(`paginas-ausentes-no-intervalo (${expected.rangeMissingPages})`);
      if (overshoot) { v.unexpectedContent.push('conteudo-fora-do-intervalo-solicitado'); v.warnings.push('conteudo-fora-do-intervalo-solicitado'); }
    }
  }
  // O título do livro pode aparecer no sumário/cabeçalho sem que o capítulo
  // solicitado tenha sido extraído. Nunca use expected.book para aprovar
  // chapterOk; capítulo exige evidência própria (estrutura ou faixa de páginas).

  return v;
}

// ---- Status honesto ----

// `integral` exige EVIDÊNCIA POSITIVA de todas as validações (começo, meio, fim
// estrutural, capítulo quando esperado, sem páginas ambíguas, sem conteúdo de
// outro capítulo, sem repetições e sem avisos). Ausência de validação ou qualquer
// falha comprovada rebaixa o status — nunca `integral` por omissão.
function statusForBook({ format, validation, readerLoaded, chapterNotFound, expected }) {
  if (!readerLoaded) return 'inaccessible';
  if (format === 'bvpdf' || format === 'bvleitor') return 'inaccessible'; // conteúdo em canvas/DRM
  if (chapterNotFound) return 'not_found';
  if (!validation.hasText) return 'not_found';
  if (!validation.noNonsense) return 'inaccessible';

  const chapterRequired = !!(expected && expected.chapter);
  // Seção 4.3: intervalo de páginas declarado pelo AVA exige confirmação própria.
  const rangeRequired = !!(expected && expected.hasPageRange && expected.pageRange && Number.isFinite(Number(expected.pageRange.start)));
  const integral =
    validation.hasText &&
    validation.noNonsense &&
    validation.startOk &&
    validation.midOk &&
    validation.endOk &&
    (!chapterRequired || validation.chapterOk === true) &&
    (!rangeRequired || validation.pageRangeOk === true) &&
    (!validation.ambiguousPages || validation.ambiguousPages === 0) &&
    (!validation.unexpectedContent || validation.unexpectedContent.length === 0) &&
    (!validation.repetitions || validation.repetitions.length === 0) &&
    Array.isArray(validation.warnings) &&
    validation.warnings.length === 0;
  return integral ? 'integral' : 'partial';
}

// ---- Extração EPUB (ex.: Chiavenato) ----

// Extrai identidade estrutural do documento EPUB a partir da URL:
//   doc  = arquivo XHTML (Text/<doc>.xhtml)
//   idref = item do spine (vnd.vst.idref=...)
function parseEpubDocIdentity(url) {
  const doc = (url.match(/epub\/OEBPS\/Text\/([^\/?#]+)\.xhtml/i) || [])[1] || null;
  const idref = (url.match(/idref=([A-Za-z0-9_.-]+)/i) || [])[1] || (url.match(/vnd\.vst\.idref%3D([^\]%]+)/i) || [])[1] || null;
  return { doc, idref };
}

// Lê o documento EPUB ativo. NÃO seleciona apenas o frame com mais texto (C2):
//   - só considera frames de conteúdo com IDENTIDADE confiável (doc/idref/caminho
//     EPUB); conteúdo sem identidade é DESCARTADO;
//   - quando as identidades divergem (múltiplos frames/documentos), tenta casar
//     com a janela do leitor (URL do topo), que indica o documento ativo;
//   - se ainda houver ambiguidade, retorna { ambiguous:true, reliable:false } —
//     quem consome não pode tratar como documento ativo único/integral.
async function readEpubActiveDocument(app) {
  const candidates = [];
  for (const { win, frame, url } of await collectFrames(app)) {
    if (!EPUB_CONTENT_RE.test(url)) continue;
    const ident = parseEpubDocIdentity(url);
    const docPath = epubDocPathFromUrl(url);
    const reliable = !!(ident.doc || ident.idref || docPath);
    if (!reliable) continue; // sem identidade confiável → descartado
    let text = '';
    try { text = await frame.evaluate(() => (document.body ? document.body.innerText : '')).catch(() => ''); } catch {}
    candidates.push({ win, url, doc: ident.doc, idref: ident.idref, docPath, text, reliable: true });
  }
  if (!candidates.length) return { text: '', url: '', doc: null, idref: null, docPath: null, ambiguous: false, reliable: false };

  const identityKey = (c) => c.docPath || c.doc || c.idref || c.url;
  const identities = new Set(candidates.map(identityKey));
  const pick = (c) => ({ text: c.text, url: c.url, doc: c.doc, idref: c.idref, docPath: c.docPath, ambiguous: false, reliable: true });

  // Identidade única e consistente → documento único.
  if (identities.size === 1) {
    const c = candidates.reduce((a, b) => (b.text.length > a.text.length ? b : a));
    return pick(c);
  }

  // Identidades divergentes: casa com a URL da janela do leitor (documento ativo).
  for (const w of allWindows(app)) {
    let wUrl = '';
    try { wUrl = String(w.url ? w.url() : ''); } catch {}
    const match = candidates.filter((c) => (c.docPath && wUrl.includes(c.docPath)) || (c.doc && wUrl.includes(c.doc)));
    if (match.length === 1) return pick(match[0]);
    if (match.length > 1) break;
  }

  // Um único frame com conteúdo significativo → ativo presumido.
  const withContent = candidates.filter((c) => (c.text || '').trim().length >= 500);
  if (withContent.length === 1) return pick(withContent[0]);

  // Ambíguo: nunca integral. Sinaliza reliable=false para o consumidor.
  const c = candidates.reduce((a, b) => (b.text.length > a.text.length ? b : a));
  return { text: c.text, url: c.url, doc: c.doc, idref: c.idref, docPath: c.docPath, ambiguous: true, reliable: false };
}

// Navega para um capítulo via sumário acessível do leitor ("Acesse Capítulo N ...").
// F8: sumário da COLEÇÃO usa "Unidade N" (achado Frente 7 — regex /capítulo N/i
// não casava); aceita ambos.
async function navigateEpubViaToc(app, chapter) {
  const capRe = new RegExp(`(?:cap[ií]tulo|unidade)\\s*${chapter}\\b`, 'i');
  for (const w of allWindows(app)) {
    try {
      const ok = await w.evaluate((re) => {
        const els = [...document.querySelectorAll('button, [role="button"], a')];
        const norm = (el) => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
        let target = els.find((el) => /^acesse\b/i.test(norm(el)) && re.test(norm(el)));
        if (!target) target = els.find((el) => re.test(norm(el)));
        if (target) { target.click(); return true; }
        return false;
      }, capRe).catch(() => false);
      if (ok) return true;
    } catch { /* ignore */ }
  }
  return false;
}

// Decisão pura de confirmação do LIMITE estrutural do capítulo EPUB (Issue A).
// Navegou-se para o capítulo N+1 via sumário do leitor; a evidência estrutural é a
// MUDANÇA DE IDENTIDADE do documento ativo (doc/idref) para o documento do
// capítulo N+1. O texto "Capítulo N+1" no cabeçalho é apenas confiança extra
// (headingMatches) — não é exigido, pois os documentos podem começar com outro
// texto (ex.: "O QUE VEREMOS ADIANTE"). Testável: puro, sem leitor.
function confirmEpubBoundaryDecision({ beforeDoc, beforeUrl, nextDocIdent, nextHead, chapter }) {
  const before = beforeDoc || parseEpubDocIdentity(beforeUrl || '');
  const ident = nextDocIdent || {};
  const nextRe = chapter != null ? new RegExp(`chapter0*${chapter}\\b|cap[ií]tulo\\s*${chapter}\\b`, 'i') : null;
  const docChanged = (ident.doc !== undefined && before.doc !== undefined && ident.doc !== before.doc) ||
    (!!ident.doc && before.doc !== ident.doc) ||
    (!!ident.idref && before.idref !== undefined && ident.idref !== before.idref);
  const nextDocMatches = !!(nextRe && ((ident.doc && nextRe.test(ident.doc)) || (ident.idref && nextRe.test(ident.idref))));
  const headingMatches = !!(nextRe && nextHead && nextRe.test(String(nextHead)));
  const confirmed = docChanged && nextDocMatches;
  const reason = !nextRe ? 'sem-capitulo-esperado' : !docChanged ? 'documento-nao-mudou' : !nextDocMatches ? 'documento-seguinte-nao-identificado' : 'limite-estrutural-confirmado';
  return { confirmed, docChanged, nextDocMatches, headingMatches, nextDoc: ident.doc, nextIdref: ident.idref, beforeDoc: before.doc, beforeIdref: before.idref, reason };
}

// Aplica a validação ESTRUTURAL (Issue A) à extração: dados os documentos
// efetivamente extraídos e o pacote EPUB (manifest/spine/nav), decide se o
// capítulo é integral pela estrutura — não por pontuação nem por tamanho.
// Puro e testável. Resultado:
//   - used: true se o pacote foi usado (boundaryKnown=true) — passa a ser a
//     evidência mais forte; usa=false quando o pacote não permitir decisão.
//   - endOk: todos os documentos esperados do capítulo presentes E nenhum do
//     capítulo seguinte incluído.
function applyEpubStructuralValidation({ pkg, chapter, extractedDocIds }) {
  const st = ep.validateChapterExtraction({ pkg, chapter, extractedDocIds });
  return {
    used: st.boundaryKnown === true,
    boundaryKnown: st.boundaryKnown === true,
    endOk: st.endOk === true,
    allChapterItemsExtracted: st.allChapterItemsExtracted === true,
    nextChapterIncluded: st.nextChapterIncluded === true,
    chapterIds: st.chapterIds || [],
    nextChapterFirstId: st.nextChapterFirstId || null,
    status: st.status,
    reason: st.reason || null,
    label: st.label || null,
    nextLabel: st.nextLabel || null,
  };
}

// Diretório do documento EPUB a partir da URL do frame (ex.: ".../epub/OEBPS/Text/").
// Não presume que o documento esteja sempre diretamente em Text/ — usa o diretório
// real do arquivo.
function epubDocDirFromUrl(url) {
  const u = String(url || '').split('#')[0];
  const m = u.match(/^(.*\/)[^/]+$/);
  return m ? m[1] : '';
}

// Candidatos a diretório do OPF a partir da URL do documento: o próprio diretório
// do documento e seus ascendentes imediatos. Não presume que o OPF esteja sempre na
// raiz de OEBPS.
function candidateOpfDirs(contentUrl) {
  const dirs = [];
  const add = (d) => { if (d && !dirs.includes(d)) dirs.push(d); };
  let dir = epubDocDirFromUrl(contentUrl);
  for (let i = 0; i < 3 && dir; i++) {
    add(dir);
    const parent = dir.replace(/[^/]+\/?$/, '');
    if (parent === dir) break;
    dir = parent;
  }
  return dirs;
}

// NÚCLEO da obtenção do pacote EPUB a partir da URL do frame de conteúdo, com
// injeção de um `fetcher(absUrl) -> { ok, text, status? } | null` — permite testar o
// fluxo REAL sem leitor: URL do frame -> fetch do OPF -> manifest -> localização da
// navegação -> fetch do documento correto -> parser -> pacote estrutural. Regras:
//   - separa SEMPRE ncxXml e navHtml (nunca sobrescreve um pelo outro);
//   - localiza a navegação pelos metadados do manifest (properties="nav", <spine
//     toc>, href real, media-type) — não por nomes fixos;
//   - resolve os caminhos relativamente ao diretório do OPF (baseUrl);
//   - se nenhum sumário for obtido, registra a ausência (navPresent=false) e o
//     pacote fica SEM navegação: limite não confirmável -> fallback; NUNCA trata
//     navegação vazia como evidência positiva de limite;
//   - não declara o pacote completo apenas porque o OPF foi obtido.
async function fetchEpubPackageFromFetcher(contentUrl, fetcher) {
  let opfText = null;
  let opfBase = null;
  const opfAttempts = [];
  for (const base of candidateOpfDirs(contentUrl)) {
    for (const name of ['content.opf', 'package.opf']) {
      const r = await fetcher(base + name);
      opfAttempts.push({ url: base + name, ok: !!(r && r.ok), status: r && !r.ok ? r.status : undefined });
      if (r && r.ok && /<spine/i.test(r.text) && /<manifest/i.test(r.text)) { opfText = r.text; opfBase = base; break; }
    }
    if (opfText) break;
  }
  if (!opfText) return { ok: false, reason: 'opf-indisponivel', opfAttempts };
  const pre = ep.parseOpfFromXml(opfText);
  if (!pre) return { ok: false, reason: 'opf-ausente-ou-invalido', opfAttempts };
  const targets = ep.discoverNavTargets(pre);
  let ncxXml = null;
  let navHtml = null;
  let ncxBase = null;
  let navBase = null;
  const dirOf = (abs) => { const i = String(abs).lastIndexOf('/'); return i > -1 ? String(abs).slice(0, i + 1) : String(abs); };
  const navAttempts = [];
  for (const href of targets.ncxHrefs) {
    const abs = ep.resolveRef(opfBase, href);
    const r = await fetcher(abs);
    navAttempts.push({ href, abs, ok: !!(r && r.ok), status: r && !r.ok ? r.status : undefined });
    if (r && r.ok) { ncxXml = r.text; ncxBase = dirOf(abs); break; }
  }
  for (const href of targets.navHrefs) {
    const abs = ep.resolveRef(opfBase, href);
    const r = await fetcher(abs);
    navAttempts.push({ href, abs, ok: !!(r && r.ok), status: r && !r.ok ? r.status : undefined });
    if (r && r.ok) { navHtml = r.text; navBase = dirOf(abs); break; }
  }
  const parsed = ep.parsePackageFromXml({ opfXml: opfText, ncxXml, navHtml, baseUrl: opfBase, ncxBase, navBase });
  if (!parsed.ok) return { ok: false, reason: parsed.reason, opfAttempts, navAttempts };
  return {
    ok: true,
    pkg: parsed.pkg,
    baseUrl: opfBase,
    opfChars: opfText.length,
    ncxChars: ncxXml ? ncxXml.length : 0,
    navChars: navHtml ? navHtml.length : 0,
    navPresent: !!(ncxXml || navHtml),
    navUsed: ncxXml ? 'ncx' : navHtml ? 'nav3' : 'none',
    opfAttempts,
    navAttempts,
    meta: ep.parseOpfMetadata(opfText),
  };
}

// Busca o pacote EPUB real a partir do frame de conteúdo (mesma origem jigsaw),
// sem contornar DRM: fetch same-origin, com descoberta da navegação pelo manifest.
async function fetchEpubPackageFromReader(app) {
  for (const { frame, url } of await collectFrames(app)) {
    if (!EPUB_CONTENT_RE.test(url)) continue;
    const fetcher = async (absUrl) => {
      try {
        const r = await frame.evaluate(
          (u) => fetch(u, { credentials: 'include' }).then(async (res) => (res.ok ? { ok: true, text: await res.text() } : { ok: false, status: res.status })).catch((e) => ({ ok: false, error: String((e && e.message) || e) })),
          absUrl
        );
        return r || null;
      } catch { return null; }
    };
    const res = await fetchEpubPackageFromFetcher(url, fetcher);
    if (res.ok) return res;
  }
  return { ok: false, reason: 'pacote-epub-indisponivel' };
}

// Caminho do documento EPUB relativo ao pacote a partir da URL do frame de
// conteúdo (ex.: "Text/chapter01.xhtml"). Retorna null se a URL não for de
// conteúdo EPUB.
function epubDocPathFromUrl(url) {
  const m = String(url || '').match(/\/epub\/OEBPS\/([^?#]+\.(?:x?html?))(?:[?#]|$)/i);
  return m ? decodeURIComponent(m[1]) : null;
}

// Navega para o próximo documento dentro do capítulo (multi-XHTML). Considera a
// navegação bem-sucedida SOMENTE se o documento ativo mudou — o comando ter sido
// executado não basta. Corrige a corrida (C1): a identidade/URL do documento é
// capturada ANTES do clique, e o novo documento só é aceito se a identidade
// mudou (nunca se reutiliza uma leitura pós-clique sem referência ao estado
// anterior). Retorna { changed, doc }.
async function navigateEpubNextDoc(app) {
  const before = await readEpubActiveDocument(app);
  for (const w of allWindows(app)) {
    try {
      const ok = await w.locator('button[aria-label="Seguinte"]').first().click({ timeout: 3000 }).then(() => true).catch(() => false);
      if (!ok) continue;
      let lastUrl = null;
      const after = await poll(
        app,
        async () => {
          const d = await readEpubActiveDocument(app);
          const identityChanged = d.url && before.url && d.url !== before.url;
          const hasContent = (d.text || '').trim().length >= 500;
          if (identityChanged && hasContent && d.url !== lastUrl) { lastUrl = d.url; return d; }
          return null;
        },
        { timeoutMs: 12000, interval: 2000 }
      );
      return { changed: !!after, doc: after, beforeUrl: before.url };
    } catch { /* janela indisponível */ }
  }
  return { changed: false, doc: null, beforeUrl: before.url };
}

// Espera o documento ATIVO do leitor mudar (não apenas a página impressa).
async function waitEpubDocChange(reader, prevDoc, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const d = await reader.readActive();
    if (d && d.url && d.url !== prevDoc.url && (d.text || '').trim().length >= 500) return d;
    await waitTimeout(1500);
  }
  return null;
}

// Adaptador do leitor EPUB (real ou simulado) usado pela orquestração de produção.
//   waitContent(timeoutMs)  -> { url, text } ou null
//   readActive()            -> { url, text }
//   navigateChapter(n)      -> boolean
//   navigateNextDoc()       -> { changed, doc }
//   fetchPackage()          -> { ok, pkg, ... }
//   expandToc()             -> boolean
function createEpubReaderAdapter(app) {
  return {
    waitContent: (timeoutMs) => poll(
      app,
      async () => {
        const d = await readEpubActiveDocument(app);
        const t = (d.text || '').trim();
        if (t.length >= 500 && !FRONT_RE.test(t.slice(0, 300))) return d;
        return null;
      },
      { timeoutMs, interval: 2000 }
    ),
    readActive: () => readEpubActiveDocument(app),
    navigateChapter: (chapter) => navigateEpubViaToc(app, chapter),
    navigateNextDoc: () => navigateEpubNextDoc(app),
    fetchPackage: () => fetchEpubPackageFromReader(app),
    expandToc: async () => {
      for (const w of allWindows(app)) {
        try { return await w.locator('button:has-text("Expandir tudo")').first().click({ timeout: 3000 }).then(() => true).catch(() => false); } catch { /* ignore */ }
      }
      return false;
    },
  };
}

// Extrai o capítulo esperado com validação ESTRUTURAL do limite (Issue A):
//   - identifica o documento/idref do capítulo no leitor;
//   - quando o PACOTE EPUB está acessível ao frame, usa manifest/spine/nav
//     (epub-structure) para confirmar capítulo e limite — evidência mais forte;
//   - senão, confirma o limite navegando para o capítulo seguinte e verificando a
//     mudança de identidade do documento (mecanismo complementar);
//   - NUNCA usa pontuação final como prova de integridade.
//
// Orquestração de produção com sincronização documental (3.2/3.3):
//   - cada captura é associada à identidade do documento que a produziu;
//   - após qualquer navegação, identidade E texto são revalidados (nunca se
//     reutiliza ident/texto de antes da navegação);
//   - navegação só é considerada bem-sucedida se o documento ativo mudou;
//   - coleta TODOS os documentos do capítulo (multi-XHTML) com dedup;
//   - a validação estrutural usa TODOS os docs capturados (não só o último);
//   - se faltar documento obrigatório ou o limite não for confirmado → parcial.
async function extractEpubViaAdapter(reader, expected, opts = {}) {
  const maxDocAdvances = opts.maxDocAdvances != null ? opts.maxDocAdvances : 3;
  const attempts = [];
  const audit = [];
  const trace = Array.isArray(opts.trace) ? opts.trace : null;

  // 1) Aguarda o leitor carregar com conteúdo significativo.
  let res = await reader.waitContent(opts.waitContentTimeoutMs != null ? opts.waitContentTimeoutMs : 35000);
  if (!res) {
    await reader.expandToc().catch(() => {});
    if (expected && expected.chapter) await reader.navigateChapter(expected.chapter);
    res = await reader.waitContent(opts.retryWaitContentTimeoutMs != null ? opts.retryWaitContentTimeoutMs : 25000);
    attempts.push(res ? 'retry-navegacao-ok' : 'retry-navegacao-sem-conteudo');
  } else {
    attempts.push('espera-inicial');
  }
  if (!res) {
    return {
      url: null, format: 'epub', status: 'inaccessible', text: '', chars: 0,
      readerLoaded: false, readerUrl: null, attempts, validation: validateContent({ text: '', expected, kind: 'epub' }), error: 'leitor-nao-carregou-conteudo', structural: { audit },
    };
  }

  // 2) Sincronização INICIAL: identidade e texto do documento ATIVO ATUAL.
  let cur = res;
  let ident = parseEpubDocIdentity(cur.url);
  let chapterText = (cur.text || '').trim();
  audit.push({ doc: ident.doc, idref: ident.idref, path: epubDocPathFromUrl(cur.url), status: 'accepted', origin: 'epub-content-frame', hash: sha256(chapterText), chars: chapterText.length });

  // 3) Confirmação do capítulo por identidade estrutural (doc/idref). Se o
  //    documento inicial não for o esperado, navega no sumário e RE-SINCRONIZA
  //    (identidade e texto revalidados — nunca reaproveita a captura anterior).
  const chapterRe = expected.chapter != null ? new RegExp(`chapter0*${expected.chapter}\\b|cap[ií]tulo\\s*${expected.chapter}\\b`, 'i') : null;
  let epubChapterConfirmed = !!(ident && chapterRe && ((ident.doc && chapterRe.test(ident.doc)) || (ident.idref && chapterRe.test(ident.idref))));
  if (!epubChapterConfirmed && expected.chapter) {
    const clicked = await reader.navigateChapter(expected.chapter);
    if (clicked) {
      // Wait curto: salto de capítulo costuma ser rápido; a confirmação definitiva
      // vem da estrutura (passo 5) quando o pacote está disponível.
      const after = await waitEpubDocChange(reader, cur, 5000);
      if (after && after.url !== cur.url) {
        cur = after;
        ident = parseEpubDocIdentity(cur.url);
        chapterText = (cur.text || '').trim();
        epubChapterConfirmed = !!(ident && chapterRe && ((ident.doc && chapterRe.test(ident.doc)) || (ident.idref && chapterRe.test(ident.idref))));
        audit.push({ doc: ident.doc, idref: ident.idref, path: epubDocPathFromUrl(cur.url), status: 'accepted', origin: 'epub-toc-navigation', hash: sha256(chapterText), chars: chapterText.length });
      } else {
        attempts.push('navegacao-capitulo-sem-mudanca-de-documento');
      }
    } else {
      attempts.push('navegacao-capitulo-nao-executada');
    }
  }

  // 4) Pacote estrutural (quando acessível ao frame de conteúdo).
  let structVal = null;
  let packageUsed = false;
  let packageUnavailableReason = null;
  const pkgRes = await reader.fetchPackage();
  if (pkgRes && pkgRes.ok && expected.chapter) {
    packageUsed = true;
    audit.push({ origin: 'epub-structural-package', ok: true, pkgChars: pkgRes.opfChars || 0, navChars: pkgRes.navChars || 0 });
  } else if (expected.chapter) {
    packageUnavailableReason = (pkgRes && pkgRes.reason) || 'pacote-epub-indisponivel';
    attempts.push('pacote-epub-indisponivel: ' + packageUnavailableReason);
  }

  // 5) CAPTURA MULTI-DOCUMENTO: registra cada documento efetivamente capturado,
  //    com dedup por caminho. Se a estrutura espera mais de um documento no
  //    capítulo, navega para coletá-los (limitado) sem incluir outros capítulos.
  const captured = new Map(); // resolvedPath(normalizado) -> { doc, path, text, hash }
  const addCapture = (d) => {
    const p = epubDocPathFromUrl(d.url);
    if (!p) return 'unidentifiable';
    const key = ep.normPath(ep.pkgResolve(pkgRes && pkgRes.pkg, p) || p);
    if (captured.has(key)) return 'duplicate';
    captured.set(key, { doc: d.doc || null, path: p, key, text: (d.text || '').trim(), hash: sha256((d.text || '').trim()) });
    return 'accepted';
  };
  let nextChapterFirstResolved = null;
  let expectedResolved = null;
  // Validação estrutural INICIAL (com o 1º documento) para conhecer os docs
  // esperados do capítulo ANTES da coleta multi-documento.
  if (packageUsed && expected.chapter) {
    const firstIds = [];
    const firstPath = epubDocPathFromUrl(cur.url);
    if (firstPath) firstIds.push(firstPath);
    structVal = applyEpubStructuralValidation({ pkg: pkgRes.pkg, chapter: expected.chapter, extractedDocIds: firstIds });
  }
  if (structVal && structVal.boundaryKnown) {
    expectedResolved = structVal.chapterIds.map((id) => (pkgRes.pkg.manifest[id] && pkgRes.pkg.manifest[id].href ? ep.normPath(ep.pkgResolve(pkgRes.pkg, pkgRes.pkg.manifest[id].href)) : null)).filter(Boolean);
    const nid = structVal.nextChapterFirstId;
    if (nid && pkgRes.pkg.manifest[nid]) nextChapterFirstResolved = ep.normPath(ep.pkgResolve(pkgRes.pkg, pkgRes.pkg.manifest[nid].href));
    // Confirmação de capítulo por EVIDÊNCIA ESTRUTURAL: o documento ativo pertence
    // ao conjunto de documentos do capítulo esperado (não depende do nome do arquivo).
    const firstPath = epubDocPathFromUrl(cur.url);
    if (firstPath && !epubChapterConfirmed) {
      const norm = ep.normPath(ep.pkgResolve(pkgRes.pkg, firstPath));
      if (expectedResolved.includes(norm)) {
        epubChapterConfirmed = true;
        audit.push({ origin: 'epub-structural-chapter', doc: norm, status: 'accepted' });
      }
    }
  }
  addCapture(cur);
  if (expectedResolved && expectedResolved.length > 1) {
    let hitMax = true;
    for (let i = 0; i < maxDocAdvances; i++) {
      const haveAll = expectedResolved.every((p) => captured.has(p));
      if (haveAll) { attempts.push('todos-documentos-do-capitulo-capturados'); hitMax = false; break; }
      const adv = await reader.navigateNextDoc();
      if (!adv || !adv.changed || !adv.doc) { attempts.push('navegacao-proximo-documento-sem-mudanca'); hitMax = false; break; }
      const p = epubDocPathFromUrl(adv.doc.url);
      if (!p) { attempts.push('proximo-documento-sem-caminho-identificavel'); hitMax = false; break; }
      // compara sempre no espaço RESOLVIDO/normalizado (mesmo de expectedResolved)
      const norm = ep.normPath(ep.pkgResolve(pkgRes.pkg, p) || p);
      if (nextChapterFirstResolved && norm === nextChapterFirstResolved) { attempts.push('atingiu-inicio-proximo-capitulo'); hitMax = false; break; }
      if (expectedResolved && !expectedResolved.includes(norm)) { attempts.push('documento-fora-do-capitulo: ' + p); hitMax = false; break; }
      const st = addCapture(adv.doc);
      if (st === 'duplicate') continue;
      if (st === 'accepted') cur = adv.doc;
      else { attempts.push('captura-sem-identidade: ' + st); hitMax = false; break; }
      if (trace) trace.push({ kind: 'doc-capture', path: p, chars: (adv.doc.text || '').length, hash: sha256((adv.doc.text || '').trim()) });
    }
    // C4: limite de avanços atingido sem confirmação independente do fim — o
    // limite artificial NUNCA é tratado como fim natural do capítulo.
    if (hitMax && !expectedResolved.every((p) => captured.has(p))) {
      attempts.push(`limite-maxDocAdvances-atingido:${maxDocAdvances}`);
    }
  }

  // 6) Validação estrutural com TODOS os documentos capturados.
  const extractedDocIds = [...captured.values()].map((c) => c.path);
  let epubBoundaryConfirmed = false;
  let nextDocIdent = null;
  if (packageUsed && expected.chapter) {
    structVal = applyEpubStructuralValidation({ pkg: pkgRes.pkg, chapter: expected.chapter, extractedDocIds });
    if (structVal.boundaryKnown) {
      epubBoundaryConfirmed = structVal.endOk;
      if (!structVal.endOk) attempts.push('estrutura-epub-nao-confirma-integral');
    }
    audit.push({ origin: 'epub-structural-package', boundaryKnown: structVal.boundaryKnown, endOk: structVal.endOk, allChapterItemsExtracted: structVal.allChapterItemsExtracted, nextChapterIncluded: structVal.nextChapterIncluded, chapterIds: structVal.chapterIds, nextChapterFirstId: structVal.nextChapterFirstId, expectedDocCount: (structVal.chapterIds || []).length, capturedDocIds: extractedDocIds, capturedDocCount: extractedDocIds.length });
  }

  // 7) Mecanismo COMPLEMENTAR (limite): só quando o pacote não permitiu decisão
  //    estrutural. Nunca produz falsa confirmação se o pacote estava disponível
  //    mas o limite não era confirmável (packageUsed=true e boundaryKnown=false).
  if (!packageUsed || (structVal && !structVal.boundaryKnown)) {
    const beforeUrl = cur.url;
    const beforeDoc = parseEpubDocIdentity(beforeUrl);
    if (expected && expected.chapter) {
      const nextClicked = await reader.navigateChapter(expected.chapter + 1);
      if (nextClicked) {
        const after = await waitEpubDocChange(reader, cur, 20000);
        if (after && after.url !== cur.url) {
          nextDocIdent = parseEpubDocIdentity(after.url);
          const nextHead = (after.text || '').trim().slice(0, 200);
          const decision = confirmEpubBoundaryDecision({ beforeDoc, beforeUrl, nextDocIdent, nextHead, chapter: expected.chapter + 1 });
          if (!packageUsed) epubBoundaryConfirmed = decision.confirmed;
          audit.push({ doc: nextDocIdent.doc, idref: nextDocIdent.idref, status: epubBoundaryConfirmed ? 'boundary-next-chapter' : 'boundary-not-confirmed', origin: 'epub-next-chapter-navigation', docChanged: decision.docChanged, nextDocMatches: decision.nextDocMatches, headingMatches: decision.headingMatches, reason: decision.reason });
        } else {
          attempts.push('navegacao-limite-sem-mudanca-de-documento');
        }
      } else {
        attempts.push('navegacao-limite-nao-executada');
      }
    }
  }

  // 8) Texto final: concatenação dos documentos capturados (dedup; ordem de captura).
  const capturedList = [...captured.values()];
  const chapterTextFinal = capturedList.map((c) => `\n[DOC ${c.path}]\n${c.text}`).join('\n\n');
  const chapterNotFound = !!(expected && expected.chapter && !epubChapterConfirmed);
  const unexpectedContent = [];
  if (expected && expected.chapter) {
    const nextHeadingRe = new RegExp(`cap[ií]tulo\\s*${expected.chapter + 1}\\b`, 'i');
    if (nextHeadingRe.test(chapterTextFinal.slice(0, 400))) unexpectedContent.push('cabecalho-do-proximo-capitulo-no-extraido');
  }

  const validation = validateContent({
    text: chapterTextFinal,
    expected: { ...expected, epubBoundaryConfirmed, epubChapterConfirmed, ambiguousPages: 0, unexpectedContent },
    kind: 'epub',
  });

  return {
    url: null,
    format: 'epub',
    status: statusForBook({ format: 'epub', validation, readerLoaded: true, chapterNotFound, expected }),
    text: chapterTextFinal,
    chars: chapterTextFinal.trim().length,
    source: 'epub',
    readerUrl: cur.url,
    readerLoaded: true,
    attempts,
    validation,
    chapterNotFound,
    meta: (pkgRes && pkgRes.meta) || null, // metadados REAIS do OPF (nunca inventados)
    structural: { ident, nextDocIdent, epubBoundaryConfirmed, epubChapterConfirmed, packageUsed, packageUnavailableReason, structVal, capturedDocIds: extractedDocIds, expectedDocCount: (structVal && structVal.boundaryKnown ? structVal.chapterIds.length : null), audit },
    error: null,
  };
}

// Extrai o capítulo esperado no leitor real (EPUB) com a orquestração de produção.
// Reutiliza o leitor JÁ ABERTO (não faz goto) — o lançamento é de extractBook.
async function extractEpub(app, win, launchUrl, expected, opts = {}) {
  const reader = createEpubReaderAdapter(app);
  const r = await extractEpubViaAdapter(reader, expected, opts);
  return { ...r, url: launchUrl };
}
// ---- Extração pageid (ex.: Hisrich) ----

// Estado VERIFICÁVEL da página: pageid (URL principal, 0-based) e página impressa
// (rótulo do chrome). Ambos avançam deterministicamente na navegação.
async function getCurrentPageState(app) {
  let pageid = null;
  for (const w of allWindows(app)) {
    try {
      const m = w.url().match(/pageid\/(\d+)/);
      if (m) { pageid = parseInt(m[1], 10); break; }
    } catch { /* ignore */ }
  }
  const printed = await getCurrentPrintedPage(app);
  return { pageid, printed };
}

// Aguarda uma mudança VERIFICÁVEL do estado da página (pageid/label) — não um
// tempo fixo. Retorna true se mudou dentro do prazo.
async function waitPageChange(app, prevState, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const s = await getCurrentPageState(app);
    if (s.pageid != null && prevState.pageid != null && s.pageid !== prevState.pageid) return true;
    if (s.printed != null && prevState.printed != null && s.printed !== prevState.printed) return true;
    await waitTimeout(400);
  }
  return false;
}

// Lê o número da PÁGINA IMPRESSA atual do leitor (chrome: "Página N [/ M]").
async function getCurrentPrintedPage(app) {
  for (const w of allWindows(app)) {
    try {
      const m = await w.evaluate(() => {
        const t = document.body ? document.body.innerText : '';
        const mm = t.match(/P[áa]gina\s+(\d+)\s*\/\s*(\d+)/) || t.match(/P[áa]gina\s+(\d+)/);
        return mm ? parseInt(mm[1], 10) : null;
      }).catch(() => null);
      if (m != null) return m;
    } catch { /* ignore */ }
  }
  return null;
}

// Extrai do sumário do leitor a página impressa de início de cada capítulo
// (formato observado: "Capítulo N - título" + linha seguinte com o número).
async function getTocChapterPages(app) {
  for (const w of allWindows(app)) {
    try {
      const map = await w.evaluate(() => {
        const t = document.body ? document.body.innerText : '';
        const out = {};
        const re = /Cap[ií]tulo\s+(\d+)\s+[-–—]?[^\n]*\n+\s*(\d{1,4})\b/gm;
        let m;
        while ((m = re.exec(t))) out[parseInt(m[1], 10)] = parseInt(m[2], 10);
        return out;
      }).catch(() => null);
      if (map && Object.keys(map).length) return map;
    } catch { /* ignore */ }
  }
  return {};
}

async function clickNextPage(app) {
  for (const w of allWindows(app)) {
    try {
      const ok = await w.locator('button[aria-label="Seguinte"]').first().click({ timeout: 3000 }).then(() => true).catch(() => false);
      if (ok) return true;
    } catch { /* ignore */ }
  }
  return false;
}

// ---- Sincronização PAGEID: página exibida × frame de conteúdo (Issue B) ----

// Identidade de página de um frame pageid a partir da URL do frame e do src do
// iframe. Sinais observados no leitor real (VitalSource / Minha Biblioteca):
//   - topo:        .../reader/books/<id>/pageid/<N>          (NÃO é conteúdo)
//   - frame:       jigsaw.../books/<id>/pageid/<N>?brand=vitalsource&create=true
//   - (variante)   .../pages/<N>/content
// O `pageid` (0-based, igual ao do topo) é a identidade VERIFICÁVEL do frame; o
// número da PÁGINA IMPRESSA (chrome "Página N") NÃO é igual ao pageid.
function parsePageidFrameIdentity(url, src) {
  const hay = `${url || ''} ${src || ''}`;
  const m = PAGEID_FRAME_RE.exec(hay);
  if (!m) return { pageid: null, pages: null };
  const toNum = (s) => {
    if (s == null) return null;
    const n = parseInt(s, 10);
    return Number.isNaN(n) || n < 0 ? null : n;
  };
  return { pageid: toNum(m[1]), pages: toNum(m[2]) };
}

// Decide se um frame é frame de CONTEÚDO pageid (e não o topo/shell). Puro.
function isPageidContentFrame(url, src) {
  const hay = `${url || ''} ${src || ''}`;
  return /\/pages\/\d+\/content/i.test(hay) || /jigsaw\.minhabiblioteca\.com\.br\/books\/[^\/]+\/pageid\/\d+/i.test(hay);
}

// Normaliza a URL de um frame para comparação de identidade (ignora fragmento).
function normFrameUrl(u) {
  try {
    const x = new URL(u);
    x.hash = '';
    return x.href;
  } catch { return String(u || '').split('#')[0]; }
}

// Lê, no leitor real, os frames de conteúdo pageid com identidade, estilo e texto.
// SEGURANÇA DA IDENTIDADE (auditoria):
//   - identidade (location.href + src do iframe pai) e TEXTO são capturados no
//     MESMO snapshot (um único frame.evaluate) — evita atribuir a página A o
//     texto de B quando o frame navega entre operações separadas;
//   - depois do snapshot, a URL capturada é REVALIDADa contra a URL do frame
//     observada pelo driver (frame.url()); divergência ⇒ frame navegou durante a
//     leitura ⇒ a captura é DESCARTADA por inteiro (não vira página válida e não
//     reutiliza texto anterior);
//   - a estabilidade geral do leitor NÃO substitui a validação da identidade
//     individual do frame.
async function readPageidFrames(app) {
  const out = [];
  for (const { frame, url: frameUrl } of await collectFrames(app)) {
    const snap = await frame.evaluate(() => {
      const el = window.frameElement;
      let style = null;
      if (el) {
        try { const cs = getComputedStyle(el); style = { scrolling: el.getAttribute('scrolling'), width: cs.width }; } catch { style = null; }
      }
      return {
        url: location.href || '',
        src: el ? el.getAttribute('src') || '' : '',
        style,
        text: document.body ? document.body.innerText : '',
      };
    }).catch(() => null);
    if (!snap) continue;
    // Revalidação: a URL capturada no snapshot precisa coincidir com a URL do
    // frame observada pelo driver. Divergência ⇒ navegação durante a leitura.
    if (frameUrl && snap.url && normFrameUrl(frameUrl) !== normFrameUrl(snap.url)) continue;
    if (!isPageidContentFrame(snap.url, snap.src) && !isPageidContentFrame(frameUrl, snap.src)) continue;
    const identity = parsePageidFrameIdentity(snap.url, snap.src);
    // Verificação explícita de AUSÊNCIA (null/undefined): pageid/pages ZERO são
    // identidades válidas e NUNCA devem ser descartadas por truthiness.
    if (identity.pageid == null && identity.pages == null) continue;
    const text = snap.text || '';
    out.push({
      url: snap.url, src: snap.src, identity,
      style: snap.style,
      active: snap.style ? isActiveFrameStyle(snap.style) : false,
      text,
      chars: text.length,
      hash: sha256(text.trim()),
      frameId: identity.pages != null ? identity.pages : identity.pageid,
    });
  }
  return out;
}

// Aguarda uma mudança VERIFICÁVEL do estado da página (pageid/label) no driver —
// não um tempo fixo. Retorna true se mudou dentro do prazo.
async function waitDriverChange(driver, prevState, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const s = await driver.state();
    if (s.pageid != null && prevState.pageid != null && s.pageid !== prevState.pageid) return true;
    if (s.printed != null && prevState.printed != null && s.printed !== prevState.printed) return true;
    await waitTimeout(400);
  }
  return false;
}

// NÚCLEO da sincronização (Issue B): captura o conteúdo do frame da página EXIBIDA
// seguindo o contrato:
//   1. obtém o estado atual do leitor (st1);
//   2. identifica a página/PAGEID ESPERADA a partir de expectedState (a página que
//      o laço de extração quer capturar) — não apenas o estado "ao vivo";
//   3. obtém os frames disponíveis;
//   4. re-verifica o estado (st2): se mudou entre as leituras (CASO C), descarta a
//      tentativa inconsistente e sincroniza de novo;
//   5. identifica o frame cuja identidade (pageid da URL/src) corresponde à página
//      esperada — exatamente um candidato;
//   6. o conteúdo do frame NÃO pode ser o da página anterior (hash != prevHash) —
//      as corridas "interface mostra N+1, frame ainda tem N" (CASO A) e inversa
//      (CASO B) NUNCA atribuem conteúdo errado à página;
//   7. re-verifica a identidade APÓS escolher o frame (st3): se a página esperada
//      mudou durante a captura (CASO D), descarta a captura e sincroniza de novo;
//   8. dois frames com a mesma identidade (CASO E) → falha conservadora (ambíguo).
// Não usa setTimeout como garantia: espera o estado VERIFICÁVEL do frame atualizar.
// Testável: opera sobre um driver (leitor real ou simulado).
async function syncCaptureFrame(driver, expectedState, prevHash, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  let lastStable = null;
  let discards = 0;
  while (Date.now() < deadline) {
    const st1 = await driver.state();
    const hasExpected = !!(expectedState && expectedState.pageid != null);
    const pageTarget = hasExpected ? expectedState.pageid : (st1 && st1.pageid != null ? st1.pageid : null);
    const frames = await driver.frames();
    const st2 = await driver.state();
    const sameAs = (a, b) => a != null && b != null && a !== b;
    const p1 = st1 && st1.pageid != null ? st1.pageid : null;
    const p2 = st2 && st2.pageid != null ? st2.pageid : null;
    // O estado do leitor precisa ser EXPLÍCITO e ESTÁVEL:
    //   - com página esperada (hasExpected): st1 e st2 DEVEM ser iguais a ela.
    //     Ausência (null/undefined) NÃO é aceita como confirmação — um frame com o
    //     pageid esperado NÃO autoriza captura se o estado do leitor não confirmar;
    //   - sem página esperada: st1 e st2 precisam coincidir entre si e estar presentes.
    const stateMatches = hasExpected ? (p1 === pageTarget && p2 === pageTarget) : (p1 != null && p1 === p2);
    const printedStable = !sameAs(st1 && st1.printed, st2 && st2.printed);
    if (!stateMatches || !printedStable) {
      discards++; last = { inconsistent: true }; await waitTimeout(300); continue;
    }
    const content = frames.filter((f) => f.text && f.text.trim().length > 0);
    // C3: aceita a identidade `pages/N/content` (identity.pages) mesmo quando
    // identity.pageid não está disponível — o frameId já prioriza pages.
    const byIdentity = content.filter((f) => {
      const id = f.identity;
      if (!id) return false;
      const p = id.pageid != null ? id.pageid : null;
      const g = id.pages != null ? id.pages : null;
      return (p != null && p === pageTarget) || (g != null && g === pageTarget);
    });
    last = { st: st2, byIdentity: byIdentity.length };
    lastStable = st2;
    if (byIdentity.length === 0) { await waitTimeout(400); continue; }
    if (byIdentity.length > 1) {
      return { status: 'ambiguous', pageid: st2.pageid, printed: st2.printed, reason: 'multiplos-frames-mesma-identidade', text: null, chars: 0, hash: null, discards, audit: { pageid: st2.pageid, printed: st2.printed, status: 'ambiguous', reason: 'multiplos-frames-mesma-identidade', discards, frames: byIdentity.map((f) => ({ identity: f.identity.pageid, hash: f.hash })) } };
    }
    const f = byIdentity[0];
    if (prevHash != null && f.hash === prevHash) { await waitTimeout(400); continue; }
    const st3 = await driver.state();
    const p3 = st3 && st3.pageid != null ? st3.pageid : null;
    // Revalidação PÓS-escolha: a identidade precisa continuar confirmada no estado.
    const st3Matches = hasExpected ? (p3 === pageTarget) : (p3 != null && p3 === p2);
    const printedStable3 = !sameAs(st2 && st2.printed, st3 && st3.printed);
    if (!st3Matches || !printedStable3) {
      discards++; last = { inconsistent: true }; await waitTimeout(300); continue;
    }
    return { status: 'captured', pageid: st3.pageid, printed: st3.printed, text: f.text, chars: f.chars, hash: f.hash, frameId: f.frameId, identity: f.identity, active: f.active, reason: null, discards, audit: { pageid: st3.pageid, printed: st3.printed, frameIdentity: f.identity, frameId: f.frameId, origin: 'identity-sync', activeStyle: f.active, hash: f.hash, chars: f.chars, status: 'accepted', discards } };
  }
  const reason = last && last.byIdentity > 0 ? 'frame-nao-atualizou-conteudo' : 'sem-frame-identificavel';
  const ref = lastStable || (last && !last.inconsistent ? last.st : null);
  return { status: 'rejected', pageid: ref ? ref.pageid : null, printed: ref ? ref.printed : null, text: null, chars: 0, hash: null, reason, discards, audit: { pageid: ref ? ref.pageid : null, printed: ref ? ref.printed : null, status: 'rejected', reason, discards } };
}

// Contrato do driver do leitor pageid (real ou simulado) usado pela extração.
//   state():        { pageid, printed }
//   frames():       frames de conteúdo com { identity:{pageid,pages}, active, text, chars, hash, frameId }
//   next():         Promise<boolean> — navega para a próxima página
//   chapterPages(): { capítulo: página impressa inicial }
function createPageidDriver(app) {
  return {
    state: () => getCurrentPageState(app),
    frames: () => readPageidFrames(app),
    next: () => clickNextPage(app),
    chapterPages: () => getTocChapterPages(app),
  };
}

// Extrai o capítulo esperado com SINCRONIZAÇÃO página×frame (Issue B): captura o
// estado inicial, navega, espera mudança verificável da página, espera o frame
// correspondente atualizar e captura só depois da confirmação de identidade.
async function extractPageidViaSync(driver, expected, opts = {}) {
  const maxPages = opts.maxPages || 120;
  const steps = [];
  const audit = [];
  const trace = Array.isArray(opts.trace) ? opts.trace : null;

  const initFrames = await driver.frames();
  const readerLoaded = initFrames.some((f) => f.text && f.text.trim().length > 0);
  if (!readerLoaded) {
    return {
      url: null, format: 'pageid', status: 'inaccessible', text: '', chars: 0,
      readerLoaded: false, readerUrl: null, steps, attempts: ['leitor-nao-carregou'], error: 'leitor-nao-carregou',
      validation: validateContent({ text: '', expected, kind: 'pageid' }), audit: [],
    };
  }

  const nextChapter = expected && expected.chapter ? new RegExp(`(?:^|\\n)\\s*Cap[ií]tulo\\s*${expected.chapter + 1}\\b`, 'i') : null;
  const tocPages = await driver.chapterPages();
  const nextChapterPage = expected && expected.chapter ? tocPages[expected.chapter + 1] : null;
  const startChapterPage = expected && expected.chapter ? tocPages[expected.chapter] : null;
  const collected = [];
  const unexpectedContent = [];
  let reachedChapterEnd = false;
  let maxPagesHit = false;
  let ambiguousCount = 0;
  let discardedCount = 0;
  let rawCharsTotal = 0;
  let uniqueCharsTotal = 0;
  let prevHash = null;

  // Seção 4.3: o intervalo de páginas declarado pelo AVA (expected.pageRange)
  // PARTICIPA da navegação e validação quando presente (mesmo junto do capítulo).
  // Seleção pela PAGINAÇÃO IMPRESSA (distinta do índice interno pageid); sem
  // paginação confiável o intervalo NÃO é confirmado (tratamento conservador).
  const rangeStart = expected && expected.hasPageRange && expected.pageRange && Number.isFinite(Number(expected.pageRange.start)) ? Number(expected.pageRange.start) : null;
  const rangeEnd = expected && expected.hasPageRange && expected.pageRange && Number.isFinite(Number(expected.pageRange.end)) ? Number(expected.pageRange.end) : null;
  const rangePrintedSeen = new Set();
  let rangeStartConfirmed = false;
  let rangeEndConfirmed = false;
  let rangeMissingPages = 0;
  let rangeOvershootAfter = 0;

  let prevState = await driver.state();
  for (let i = 0; i < maxPages; i++) {
    const curPage = prevState.printed;
    if (nextChapterPage && curPage != null && curPage >= nextChapterPage) {
      reachedChapterEnd = true; steps.push('pagina-limite-capitulo'); break;
    }
    // Para ao ULTRAPASSAR o fim do intervalo declarado — confirma o fim do intervalo.
    if (rangeEnd != null && curPage != null && curPage > rangeEnd) {
      rangeEndConfirmed = true; steps.push('pagina-limite-intervalo'); break;
    }
    // Só captura dentro do intervalo solicitado (nada antes do início).
    const inRange = rangeStart == null || (curPage != null && curPage >= rangeStart);

    const sync = await syncCaptureFrame(driver, prevState, prevHash, 8000);
    audit.push(sync.audit);
    discardedCount += sync.discards || 0;
    if (trace) trace.push({ step: i, kind: 'sync', pageid: sync.pageid, printed: sync.printed, status: sync.status, reason: sync.reason, chars: sync.chars || 0, hash: sync.hash, frameId: sync.frameId ?? null, activeStyle: sync.active ?? null, discards: sync.discards || 0 });

    if (sync.status === 'ambiguous') {
      ambiguousCount++;
      steps.push('associacao-ambigua');
    } else if (sync.status === 'captured') {
      if (inRange) {
        collected.push({ page: sync.printed, pageid: sync.pageid, text: sync.text });
        uniqueCharsTotal += sync.chars;
        rawCharsTotal += sync.chars;
        prevHash = sync.hash;
      }
      if (sync.printed != null) {
        // Confirmação CONSERVADORA (seção 5.4): o extremo só é confirmado quando a
        // PÁGINA EXATA do intervalo é observada pela paginação impressa — ver uma
        // página maior que o início não confirma que a página inicial foi alcançada;
        // ver a última página do intervalo confirma o fim (o loop para ao passar dele).
        if (rangeStart != null && sync.printed === rangeStart) rangeStartConfirmed = true;
        if (rangeEnd != null && sync.printed === rangeEnd) rangeEndConfirmed = true;
        if (rangeEnd != null && sync.printed > rangeEnd) rangeOvershootAfter++;
        if (inRange) rangePrintedSeen.add(sync.printed);
      }
    } else {
      steps.push(sync.reason === 'frame-nao-atualizou-conteudo' ? 'frame-sem-conteudo-atualizado' : 'sem-frame-identificavel');
      break;
    }

    if (!nextChapterPage && collected.length >= 2 && nextChapter && sync.status === 'captured' && nextChapter.test(sync.text.slice(0, 300))) {
      reachedChapterEnd = true; steps.push('cabecalho-capitulo-seguinte'); break;
    }

    const ok = await driver.next();
    if (!ok) { steps.push('sem-botao-seguinte'); break; }
    const changed = await waitDriverChange(driver, prevState, 8000);
    if (!changed) { steps.push('sem-mudanca-de-pagina'); break; }
    prevState = await driver.state();
  }
  if (!reachedChapterEnd && collected.length >= maxPages) { maxPagesHit = true; steps.push('limite-de-paginas'); }

  // Páginas ausentes DENTRO do intervalo (apenas quando ambos os limites são
  // numéricos e o fim foi alcançado): conta as páginas impressas esperadas que não
  // apareceram na captura — sinal de salto/falha, rebaixa a confirmação.
  if (rangeStart != null && rangeEnd != null && rangeEnd >= rangeStart) {
    let covered = 0;
    for (let p = rangeStart; p <= rangeEnd; p++) if (rangePrintedSeen.has(p)) covered++;
    rangeMissingPages = Math.max(0, (rangeEnd - rangeStart + 1) - covered);
  }

  if (collected.length && nextChapter) {
    const last = collected[collected.length - 1];
    if (nextChapter.test(last.text.slice(0, 300))) unexpectedContent.push('cabecalho-do-proximo-capitulo-no-ultimo-bloco');
  }

  if (trace) trace.push({
    kind: 'summary',
    steps: steps.slice(),
    collectedPages: collected.length,
    rawCharsTotal,
    uniqueCharsTotal,
    uniqueParas: countParas(collected.map((p) => p.text).join('\n\n')),
    reachedChapterEnd,
    maxPagesHit,
    ambiguousCount,
    discardedCount,
    startChapterPage,
    nextChapterPage,
    rangeStart,
    rangeEnd,
    rangeStartConfirmed,
    rangeEndConfirmed,
    rangeMissingPages,
    rangeOvershootAfter,
    pageSequence: collected.map((p) => p.page),
    pageidSequence: collected.map((p) => p.pageid),
    collectedHashes: collected.map((p) => ({ page: p.page, pageid: p.pageid, chars: p.text.trim().length, sha256: sha256(p.text.trim()) })),
  });

  const text = collected.map((p) => `\n[PÁGINA ${p.page ? 'impressa ' + p.page : '?'}]\n${p.text}`).join('\n\n');
  const chapterPageRangeConfirmed = !!(nextChapterPage && reachedChapterEnd);
  const validation = validateContent({
    text,
    expected: { ...expected, reachedChapterEnd, maxPagesHit, chapterPageRangeConfirmed, startChapterPage, nextChapterPage, ambiguousPages: ambiguousCount, unexpectedContent, rangeStart, rangeEnd, rangeStartConfirmed, rangeEndConfirmed, rangeMissingPages, rangeOvershootAfter },
    kind: 'pageid',
  });

  return {
    url: null,
    format: 'pageid',
    status: statusForBook({ format: 'pageid', validation, readerLoaded, chapterNotFound: false, expected }),
    text,
    chars: text.trim().length,
    source: 'pageid',
    readerUrl: null,
    readerLoaded,
    steps,
    attempts: ['navegacao-paginas-sincronizada'],
    validation,
    audit,
    ambiguousCount,
    discardedCount,
    unexpectedContent,
    pages: collected.length,
    // Seção 5.3: distinção entre páginas IDENTIFICADAS (números impressos distintos
    // observados), CAPTURADAS (blocos efetivamente aceitos) e DUPLICADAS (números
    // impressos que se repetiram — sinal de paginação duplicada).
    identifiedPages: new Set(collected.filter((p) => p.page != null).map((p) => p.page)).size,
    capturedPages: collected.length,
    duplicatePages: (() => {
      const uniq = new Set(collected.map((p) => (p.page != null ? `p${p.page}` : `i${p.pageid}`)));
      return Math.max(0, collected.length - uniq.size);
    })(),
    reachedChapterEnd,
    maxPagesHit,
    rangeStart,
    rangeEnd,
    rangeStartConfirmed,
    rangeEndConfirmed,
    rangeMissingPages,
    rangeOvershootAfter,
    tocPages,
    error: null,
  };
}

// Extrai o capítulo esperado no leitor real com sincronização página×frame.
async function extractPageid(app, win, launchUrl, expected, opts = {}) {
  // Leitor PDF da Minha Biblioteca (VitalSource): camada textual `#pdf-ax-text`
  // (descoberta real 2026-11-18). Presente → extração dedicada; ausente →
  // pipeline pageid HTML existente (preservado).
  const vsProbe = await createVitalsourceDriver(app).waitContent(
    opts.vsProbeTimeoutMs != null ? opts.vsProbeTimeoutMs : 10000
  );
  if (vsProbe) {
    const r = await extractVitalsource(app, win, launchUrl, expected, opts);
    if ((r.text || '').trim()) return r;
    // sem texto útil → continua no pipeline pageid HTML abaixo
  }
  // Reutiliza o leitor JÁ ABERTO (sem goto) — o lançamento é de extractBook.
  const loaded = await poll(
    app,
    async () => {
      const frames = await readPageidFrames(app);
      return frames.some((f) => f.text && f.text.trim().length > 0) ? true : null;
    },
    { timeoutMs: opts.waitTimeoutMs != null ? opts.waitTimeoutMs : 35000, interval: 2000 }
  );
  if (!loaded) {
    return {
      url: launchUrl, format: 'pageid', status: 'inaccessible', text: '', chars: 0,
      readerLoaded: false, readerUrl: null, steps: [], attempts: ['leitor-nao-carregou'], error: 'leitor-nao-carregou',
      validation: validateContent({ text: '', expected, kind: 'pageid' }), audit: [],
    };
  }
  const driver = createPageidDriver(app);
  const r = await extractPageidViaSync(driver, expected, opts);
  return { ...r, url: launchUrl };
}

// ---- VitalSource / Minha Biblioteca — camada textual #pdf-ax-text (§7) ----
//
// Descobertas REAIS (Edge, 2026-11-18 — DESCOBERTAS §10):
//   - conteúdo em cadeia de iframes same-origin: topo → mosaic/wrapper.html →
//     <mosaic-book> (shadowRoot) → iframes `/books/{isbn}/pages/{pageRef}/content`
//     (CONTEÚDO) e `/books/{isbn}/pageid/{N}` (shell). O Playwright achata os
//     frames (inclusive os hospedados em shadow DOM) — a busca cobre todos;
//   - texto completo em `#pdf-ax-text` (div.comment{pageRef} > p.comment{pageRef});
//   - pageRef incrementa +1 por página impressa (constante por livro);
//   - TOC: button[aria-label^="Acesse "] com "Acesse {TÍTULO}, página {P}";
//   - navegação funcional: caixa "Ir para Página" (input.InputControl__input) +
//     Enter com a PÁGINA IMPRESSA absoluta; o botão "Seguinte" NÃO avançou na
//     sessão testada — não é usado como mecanismo principal aqui;
//   - a UA de automação pode ser recusada ("Browser Not Supported") — limitação
//     registrada, sem contornar SSO/autenticação/UA.

// Driver REAL do leitor VitalSource sobre o app Electron (frames achatados).
function createVitalsourceDriver(app) {
  // Rodada final: o LIVRO ativo e o FRAME que recebeu o comando ficam vinculados.
  // Nunca escolher silenciosamente o primeiro frame entre todas as janelas.
  let boundBook = null;
  let boundFrame = null;

  // Frame de conteúdo do livro ativo: exatamente um ISBN, senão ambiguidade.
  const contentFrames = async () => {
    const all = (await collectFrames(app)).filter(({ url }) => /\/books\/[^/]+\/pages\/\d+\/content/i.test(url));
    if (!all.length) return [];
    const isbns = new Set(all.map(({ url }) => (url.match(/\/books\/([^/]+)\/pages\//i) || [])[1]).filter(Boolean));
    if (isbns.size !== 1) return null; // dois livros/sem ISBN → falha fechada
    const isbn = [...isbns][0];
    if (boundBook && boundBook !== isbn) return null;
    boundBook = isbn;
    return all;
  };

  // Leitura ATÔMICA: URL (com ISBN/pageRef) e #pdf-ax-text no MESMO evaluate,
  // revalidada contra a URL observada pelo driver e contra o livro vinculado.
  // Revalidação contra a URL OBSERVADA AGORA (frame.url() pode mudar a cada
  // navegação — usar a URL da lista inicial gera rejeição falsa).
  const readFrameAx = async (frame) => {
    const snap = await frame.evaluate(() => {
      const el = document.querySelector('#pdf-ax-text');
      return { url: location.href || '', text: el ? (el.innerText || '') : '' };
    }).catch(() => null);
    if (!snap || !snap.url) return null;
    let observed = '';
    try { observed = frame.url ? String(frame.url()) : ''; } catch { observed = ''; }
    if (observed && normFrameUrl(observed) !== normFrameUrl(snap.url)) return null;
    const m = snap.url.match(/\/books\/([^/]+)\/pages\/(\d+)\/content/i);
    if (!m || (boundBook && m[1] !== boundBook)) return null;
    return { pageRef: parseInt(m[2], 10), text: snap.text || '' };
  };

  const readAxText = async () => {
    const frames = await contentFrames();
    if (!frames) return null;
    const candidates = boundFrame ? frames.filter(({ frame }) => frame === boundFrame) : frames;
    if (!candidates.length) return null;
    const states = [];
    for (const { frame } of candidates) {
      const st = await readFrameAx(frame);
      if (st) states.push(st);
    }
    // Candidatos sem associação inequívoca (pageRefs divergentes) → conservador.
    if (states.length !== 1) return null;
    return states[0];
  };
  const expandToc = async () => {
    let expanded = false;
    for (const { frame } of await collectFrames(app)) {
      try {
        const btns = frame.locator('button[aria-label^="Itens em"]');
        const n = await btns.count().catch(() => 0);
        for (let i = 0; i < Math.min(n, 30); i++) {
          await btns.nth(i).click({ timeout: 2000 }).catch(() => {});
          expanded = true;
        }
      } catch { /* frame indisponível */ }
    }
    return expanded;
  };
  return {
    waitContent: (timeoutMs) => poll(app, async () => {
      const st = await readAxText();
      return st && st.text.trim().length > 80 ? st : null;
    }, { timeoutMs, interval: 2000 }),
    expandToc,
    readToc: async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        for (const { frame } of await collectFrames(app)) {
          const items = await frame.evaluate(() => Array.from(document.querySelectorAll('button[aria-label^="Acesse "]')).map((b) => {
            const aria = b.getAttribute('aria-label') || '';
            const m = aria.match(/^Acesse\s+(.+),\s*p[áa]gina\s+(\d+)/i);
            return m ? { label: m[1].trim(), printedPage: parseInt(m[2], 10) } : null;
          }).filter(Boolean)).catch(() => null);
          if (items && items.length) return items;
        }
        if (attempt === 0) {
          // Abre o painel de sumário e expande colapsáveis antes de reler.
          for (const { frame } of await collectFrames(app)) {
            await frame.locator('button[aria-label="Sumário" i]').first().click({ timeout: 2000 }).catch(() => {});
          }
          await expandToc();
        }
      }
      return null;
    },
    gotoPage: async (printed) => {
      const frames = await contentFrames();
      if (!frames) return { ok: false, reason: 'identidade-de-livro-ambigua' };
      // Navegação e leitura ficam no MESMO frame identificado antes do comando.
      const candidates = boundFrame ? frames.filter(({ frame }) => frame === boundFrame) : frames;
      if (!candidates.length) return { ok: false, reason: 'frame-de-leitor-perdido' };
      const before = boundFrame ? await readFrameAx(boundFrame) : await readAxText();
      for (const { frame } of candidates) {
        try {
          const loc = frame.locator('input.InputControl__input').first();
          if (!(await loc.count().catch(() => 0))) continue;
          await loc.fill(String(printed), { timeout: 3000 }).catch(() => {});
          await loc.press('Enter', { timeout: 3000 }).catch(() => {});
          // Evidência de navegação REAL: pageRef/conteúdo tem que MUDAR em
          // relação ao estado capturado ANTES do comando, no MESMO frame.
          const deadline = Date.now() + 10000;
          while (Date.now() < deadline) {
            const st = await readFrameAx(frame);
            if (st && st.pageRef != null && (st.text || '').trim().length > 0 &&
                (!before || st.pageRef !== before.pageRef || st.text !== before.text)) {
              boundFrame = frame;
              return { ok: true, pageRef: st.pageRef };
            }
            await waitTimeout(500);
          }
          return { ok: false, reason: 'navegacao-nao-confirmada' };
        } catch { /* próximo frame */ }
      }
      return { ok: false, reason: 'input-ir-para-pagina-nao-encontrado' };
    },
    readState: readAxText,
  };
}

// Orquestrador PURO (testável) da extração VitalSource: TOC → capítulo →
// fronteira → páginas impressas absolutas via "Ir para Página" → #pdf-ax-text,
// com pageRef conferindo ordem/unicidade e os MESMOS critérios fail-closed de
// `integral` do Pearson (evaluatePageSequence, auditoria §2).
// driver: {
//   waitContent(timeoutMs) -> { pageRef, text } | null
//   expandToc()            -> boolean
//   readToc()              -> [{ label, printedPage }] | null
//   gotoPage(printed)      -> { ok, pageRef?, reason? }
//   readState()            -> { pageRef, text } | null
// }
async function extractVitalsourceViaDriver(driver, expected, opts = {}) {
  const maxPages = opts.maxPages || 120;
  const maxChars = opts.maxChars || 500000;
  const attempts = [];
  const steps = [];

  const first = await driver.waitContent(opts.waitTimeoutMs != null ? opts.waitTimeoutMs : 35000);
  if (!first || !(first.text || '').trim()) {
    attempts.push('camada-ax-text-indisponivel');
    return {
      format: 'pageid', source: 'vitalsource-axtext', status: 'inaccessible', text: '', chars: 0,
      readerLoaded: false, readerUrl: null, attempts, steps, error: 'camada-ax-text-indisponivel',
      validation: { hasText: false, noNonsense: true, startOk: false, midOk: false, endOk: false, pageRangeOk: null, pageRangeNote: null, warnings: ['camada-ax-text-indisponivel'] },
    };
  }

  // TOC (+ expansão dos colapsáveis "Itens em" quando necessário).
  let tocRaw = await driver.readToc();
  if (!tocRaw || !tocRaw.length) {
    await driver.expandToc().catch(() => {});
    tocRaw = await driver.readToc();
  }
  if (!tocRaw || !tocRaw.length) {
    attempts.push('sumario-indisponivel');
    return { format: 'pageid', source: 'vitalsource-axtext', status: 'inaccessible', text: '', chars: 0, readerLoaded: true, readerUrl: null, attempts, steps, error: 'sumario-indisponivel', validation: { hasText: false, noNonsense: true, startOk: false, midOk: false, endOk: false, pageRangeOk: null, pageRangeNote: null, warnings: ['sumario-indisponivel'] } };
  }
  const toc = pearson.parseToc(tocRaw.map((t) => ({ label: t.label, dataPagina: t.printedPage })));
  const loc = pearson.locateInToc(toc, expected);
  attempts.push('localizar=' + loc.reason + (loc.ambiguous ? ' (ambiguo:' + loc.matches + ')' : ''));
  if (!loc.found || !loc.entry) {
    // Sem localização segura: NÃO extrai o livro inteiro (conservador).
    return { format: 'pageid', source: 'vitalsource-axtext', status: 'not_found', text: '', chars: 0, readerLoaded: true, readerUrl: null, attempts, steps, chapterLocated: false, tocEntries: toc.length, error: 'capitulo-nao-localizado', validation: { hasText: false, noNonsense: true, startOk: false, midOk: false, endOk: false, pageRangeOk: null, pageRangeNote: null, warnings: ['capitulo-nao-localizado'] } };
  }

  const boundary = pearson.chapterEndBoundary(toc, loc.entry);
  let startPage = loc.entry.dataPagina;
  let endPage = boundary.endPage; // página impressa do próximo item (exclusiva)
  // §2: intervalo declarado pelo AVA delimita a janela (só estreita; inclusivo
  // → reqEnd + 1 exclusivo).
  const reqStart = expected && expected.hasPageRange && expected.pageRange && Number.isFinite(Number(expected.pageRange.start)) ? Number(expected.pageRange.start) : null;
  const reqEnd = expected && expected.hasPageRange && expected.pageRange && Number.isFinite(Number(expected.pageRange.end)) ? Number(expected.pageRange.end) : null;
  // §2: fim efetivo declarado pelo AVA → completude provada pela paginação
  // real (ambiguidade do item do TOC deixa de ser decisiva).
  let endFromAva = false;
  if (reqStart != null || reqEnd != null) {
    const endBefore = endPage;
    if (startPage != null && reqStart != null && reqStart > startPage) startPage = reqStart;
    if (reqEnd != null) {
      endPage = endPage != null ? Math.min(endPage, reqEnd + 1) : reqEnd + 1;
      endFromAva = endBefore == null || reqEnd + 1 <= endBefore;
    }
    attempts.push('janela-intervalo-ava=' + (startPage != null ? startPage : '?') + '..' + (endPage != null ? endPage - 1 : '?'));
  }
  attempts.push('pagina-inicial=' + (startPage != null ? startPage : 'indefinida') + ' fronteira=' + (endPage != null ? endPage : (boundary.ambiguous ? 'ambigua' : 'indefinida')));
  if (startPage == null) {
    return { format: 'pageid', source: 'vitalsource-axtext', status: 'not_found', text: '', chars: 0, readerLoaded: true, readerUrl: null, attempts, steps, chapterLocated: true, tocEntries: toc.length, error: 'pagina-inicial-indeterminada', validation: { hasText: false, noNonsense: true, startOk: false, midOk: false, endOk: false, pageRangeOk: null, pageRangeNote: null, warnings: ['pagina-inicial-indeterminada'] } };
  }

  // Offset: pageRef = página impressa + offset (constante por livro, §10).
  const goto0 = await driver.gotoPage(startPage);
  if (!goto0 || !goto0.ok) {
    attempts.push('navegacao-inicial-falhou motivo=' + ((goto0 && goto0.reason) || 'erro'));
    return { format: 'pageid', source: 'vitalsource-axtext', status: 'inaccessible', text: '', chars: 0, readerLoaded: true, readerUrl: null, attempts, steps, chapterLocated: true, tocEntries: toc.length, error: 'navegacao-inicial-falhou', validation: { hasText: false, noNonsense: true, startOk: false, midOk: false, endOk: false, pageRangeOk: null, pageRangeNote: null, warnings: ['navegacao-inicial-falhou'] } };
  }
  const offset = goto0.pageRef != null ? goto0.pageRef - startPage : null;
  attempts.push('offset-pageref=' + (offset != null ? offset : 'indeterminado'));

  const lastPage = endPage != null ? Math.min(endPage - 1, startPage + maxPages - 1) : (startPage + maxPages - 1);
  const pages = [];
  let stoppedBy = endPage == null ? 'sem-fronteira' : null;
  let prevRef = goto0.pageRef;
  let prevSig = null;
  for (let p = startPage; p <= lastPage; p++) {
    if (p > startPage) {
      const g = await driver.gotoPage(p);
      if (!g || !g.ok) { attempts.push('navegacao-falhou-pagina=' + p + ' motivo=' + ((g && g.reason) || 'erro')); stoppedBy = stoppedBy || 'falha-de-navegacao'; break; }
      // pageRef precisa AVANÇAR entre páginas (ordem/unicidade, §7).
      if (g.pageRef != null && prevRef != null && g.pageRef <= prevRef) {
        attempts.push('pageref-nao-avancou-pagina=' + p); stoppedBy = stoppedBy || 'pageref-nao-avancou'; break;
      }
      prevRef = g.pageRef;
    }
    const st = await driver.readState();
    const t = ((st && st.text) || '').trim();
    // pageRef confere a identidade da página: esperado p + offset exato.
    if (st && st.pageRef != null && offset != null && st.pageRef !== p + offset) {
      attempts.push('pageref-diverge-pagina=' + p + ' esperado=' + (p + offset));
      stoppedBy = stoppedBy || 'pageref-diverge'; break;
    }
    const sig = t || '<vazio>';
    if (prevSig !== null && sig === prevSig) {
      attempts.push('conteudo-repetido-pagina=' + p); stoppedBy = stoppedBy || 'conteudo-repetido'; break;
    }
    prevSig = sig;
    pages.push({ page: p, pageRef: st ? st.pageRef : null, text: t });
    if (!t) { attempts.push('pagina-vazia=' + p); stoppedBy = stoppedBy || 'pagina-vazia'; break; }
    if (pages.reduce((a, x) => a + (x.text || '').length, 0) > maxChars) { stoppedBy = stoppedBy || 'limite-de-caracteres'; break; }
  }
  if (endPage != null && pages.length && pages[pages.length - 1].page >= endPage - 1) stoppedBy = stoppedBy || 'fim-do-capitulo';
  else if (!stoppedBy) stoppedBy = 'limite-de-paginas';

  const evalRes = evaluatePageSequence({ pages, startPage, endPage, stoppedBy, expected, boundaryAmbiguous: !endFromAva && !!(boundary && boundary.ambiguous) });
  attempts.push('paginas=' + pages.length + ' parada=' + stoppedBy + ' status=' + evalRes.status);
  const text = pages.map((p) => `\n[PÁGINA impressa ${p.page} | pageRef ${p.pageRef != null ? p.pageRef : '?'}]\n${p.text}`).filter((s) => !/\]\n$/.test(s)).join('\n\n');
  return {
    format: 'pageid',
    source: 'vitalsource-axtext',
    url: null,
    ok: evalRes.status === 'integral',
    status: evalRes.status,
    text: evalRes.text ? text : '',
    chars: evalRes.text ? text.trim().length : 0,
    readerLoaded: true,
    readerUrl: null,
    attempts,
    steps,
    validation: evalRes.validation,
    chapterLocated: true,
    tocEntries: toc.length,
    pageStart: startPage,
    pageEnd: endPage,
    pagesExtracted: pages.length,
    pagesWithoutText: evalRes.pagesWithoutText,
    pagesMissing: evalRes.missingPages,
    duplicatePages: evalRes.duplicatePages,
    repetitions: evalRes.repetitions,
    stoppedBy,
    boundaryKnown: evalRes.boundaryKnown,
    pageRefOffset: offset,
    error: null,
  };
}

// Extração real no leitor aberto (mesma assinatura das demais).
async function extractVitalsource(app, win, launchUrl, expected, opts = {}) {
  const driver = createVitalsourceDriver(app);
  const r = await extractVitalsourceViaDriver(driver, expected, opts);
  return { ...r, url: launchUrl };
}

// ---- Entrada principal ----

// Resultado de falha padronizado (nunca 'integral'; sem dados sensíveis).
function failureResult({ url, format, failureType, readerLoaded = false, error, expected, attempts = [], extra = {} }) {
  return {
    url, format, status: 'inaccessible', text: '', chars: 0,
    readerLoaded, readerUrl: null, error,
    failureType,
    attempts,
    validation: validateContent({ text: '', expected, kind: 'epub' }),
    ...extra,
  };
}

// expected: { book, chapter } — identificação esperada do material (para validação).
// opts: { maxPages, observeTimeoutMs, observeInterval } — limites de navegação.
// Orquestração ESTABILIZADA do VitalSource:
//   - UM ÚNICO lançamento inicial por livro;
//   - detectFormat observa o leitor já aberto (nunca navega);
//   - extractEpub/extractPageid reutilizam o leitor (sem goto redundante);
//   - reader-auth → interrompe IMEDIATAMENTE (zero retries, zero relaunches,
//     zero extração) com readerLoaded:false e failureType 'reader-auth';
//   - unknown → espera (observeTimeoutMs) e reavalia SEM navegar; se persistir,
//     permite NO MÁXIMO UM relaunch e uma única reavaliação após ele;
//   - relaunch que resultar em reader-auth → interrompe.
// Frente 4 — com leitor já selecionado, NÃO relançar a URL original.
function deveFazerGotoInicial(opts) { return opts && opts.jaAberto === true ? false : true; }
function deveFazerRelaunch(opts) { return opts && opts.jaAberto === true ? false : true; }

async function extractBookWithReader({ app, win, launchUrl, expected = {}, opts = {} }) {
  const observeTimeoutMs = opts.observeTimeoutMs != null ? opts.observeTimeoutMs : 30000;
  const observeInterval = opts.observeInterval != null ? opts.observeInterval : 1500;
  const attempts = [];
  let gotoCount = 0;

  const goto = async (relaunch) => {
    gotoCount++;
    attempts.push(relaunch ? `relaunch-${gotoCount}` : `launch-inicial`);
    try { await win.goto(launchUrl, { waitUntil: 'domcontentloaded', timeout: 60000 }); return true; }
    catch { attempts.push('goto-falhou'); return false; }
  };
  const extract = async (format) => {
    const r = format === 'epub'
      ? await extractEpub(app, win, launchUrl, expected, opts)
      : await extractPageid(app, win, launchUrl, expected, opts);
    return { ...r, attempts: [...attempts, ...(r.attempts || [])] };
  };
  const finalize = (r) => {
    // failureType a partir do resultado de extração (sem dados sensíveis).
    if (r && r.failureType == null && r.status === 'inaccessible' && r.error) {
      r.failureType = /leitor-nao-carregou|no-text/i.test(r.error) ? 'no-text' : 'network';
    }
    return r;
  };

  // 1) Lançamento inicial (ignorado quando a Frente 4 já selecionou o leitor).
  if (deveFazerGotoInicial(opts)) {
    const ok0 = await goto(false);
    if (!ok0) return failureResult({ url: launchUrl, format: 'unknown', failureType: 'network', readerLoaded: false, error: 'goto-falhou', expected, attempts });
    await waitTimeout(1500);
  } else {
    attempts.push('leitor-ja-aberto-sem-goto');
  }

  // 2) Observa o leitor já aberto (sem navegar).
  let det = await observeReader(app, observeTimeoutMs, observeInterval);
  attempts.push(`classificacao=${det.format}`);

  // 3) reader-auth → interromper imediatamente.
  if (det.format === 'reader-auth') {
    return failureResult({ url: launchUrl, format: 'reader-auth', failureType: 'reader-auth', readerLoaded: false, error: 'sessao-do-leitor-nao-autorizada', expected, attempts });
  }
  if (det.format === 'epub' || det.format === 'pageid') {
    return finalize(await extract(det.format));
  }

  // 4) Desconhecido (unknown/no-frames/bv*): um relaunch + uma reavaliação.
  if (det.format === 'unknown') {
    attempts.push(opts && opts.jaAberto ? 'desconhecido-leitor-ja-aberto' : 'desconhecido-sem-relaunch');
    if (deveFazerRelaunch(opts)) {
      let openedAtStart;
      try { openedAtStart = new Set(allWindows(app)); } catch { openedAtStart = new Set(); }
      const closed = await closeWindowsOpenedSince(app, openedAtStart);
      if (closed) attempts.push('janelas-fechadas-antes-relaunch=' + closed);
      const ok1 = await goto(true);
      if (!ok1) return failureResult({ url: launchUrl, format: 'unknown', failureType: 'network', readerLoaded: false, error: 'goto-falhou', expected, attempts });
      await waitTimeout(1500);
    }
    det = await observeReader(app, observeTimeoutMs, observeInterval);
    attempts.push(`reclassificacao=${det.format}`);
    if (det.format === 'reader-auth') {
      return failureResult({ url: launchUrl, format: 'reader-auth', failureType: 'reader-auth', readerLoaded: false, error: 'sessao-do-leitor-nao-autorizada', expected, attempts });
    }
    if (det.format === 'epub' || det.format === 'pageid') {
      return finalize(await extract(det.format));
    }
    return failureResult({ url: launchUrl, format: 'unknown', failureType: det.failureType || 'unknown', readerLoaded: false, error: 'formato-de-leitor-nao-reconhecido', expected, attempts });
  }

  // 5) BVirtual/Pearson reconhecido, mas o fluxo ainda não selecionou
  // Beta/Clássico. Não presumir DRM/canvas: isso só pode ser afirmado após
  // entrar no leitor escolhido e observar a estrutura real do conteúdo.
  // ANTES de devolver o status pendente, tenta a automação Pearson BEST-EFFORT
  // (seleção Beta/Clássico + navegação por sumário). Se ela não reconhecer a
  // tela com segurança, retorna null e mantém o status original.
  if (det.format === 'bvpdf' || det.format === 'bvleitor' || det.format === 'unknown' || det.format === 'reader-selection-required') {
    const pearsonAttempt = await tryPearsonAutomation({ app, win, expected, opts });
    if (pearsonAttempt && (pearsonAttempt.ok || (pearsonAttempt.text || '').trim().length > 0)) {
      // Status e validação vêm da PRÓPRIA automação Pearson (critérios
      // estruturais do leitor — auditoria §2): validateContent(kind:'epub')
      // NÃO é reaplicada, pois seus critérios são de EPUB e permitiam
      // divergência entre b.status e b.validation. `partial` preserva o texto
      // capturado útil; `integral` só com fronteira alcançada e sequência
      // completa (prova estrutural da própria automação).
      return { ...pearsonAttempt, url: launchUrl, readerLoaded: true };
    }
    if (pearsonAttempt && pearsonAttempt.attempts && pearsonAttempt.attempts.length) {
      attempts.push(...pearsonAttempt.attempts.map((a) => 'pearson:' + a));
    }
  }
  return failureResult({
    url: launchUrl, format: det.format, failureType: 'reader-selection-required', readerLoaded: true,
    error: 'selecao-de-leitor-pearson-nao-automatizada', expected, attempts,
    extra: { source: det.format, readerUrl: det.readerUrl, readerSelectionRequired: true },
  });
}

// Fecha apenas janelas de leitor abertas por este recurso. A janela principal
// e quaisquer janelas que já existiam antes da chamada permanecem intactas.
// A extração é feita antes do fechamento para permitir leitura de frames/popups.
async function closeWindowsOpenedSince(app, originalWindows) {
  const original = originalWindows instanceof Set ? originalWindows : new Set();
  const opened = allWindows(app).filter((w) => !original.has(w));
  for (const w of opened) {
    try {
      if (w && typeof w.isClosed === 'function' && w.isClosed()) continue;
      if (w && typeof w.close === 'function') await w.close();
    } catch { /* melhor esforço: janela já fechada ou contexto destruído */ }
  }
  return opened.length;
}

// Wrapper de ciclo de vida: cada extração de livro mantém popups disponíveis
// durante a leitura e os fecha em finally, inclusive em falha/retorno antecipado.
async function extractBook(args) {
  const originalWindows = new Set(allWindows(args && args.app));
  try {
    return await extractBookWithReader(args);
  } finally {
    await closeWindowsOpenedSince(args && args.app, originalWindows);
  }
}

// ---- Seção 4.5: diagnóstico sanitizado dos leitores (BVirtual/VitalSource) ----

// Redige uma URL para relatórios/logs: remove query string, fragmento e credenciais.
// Parâmetros como `code` (códigos temporários observados na gravação), tokens e
// sessão são tratados como sensíveis — nunca reproduzidos. Puro e testável.
function sanitizeUrlForReport(url, { keepHostPath = true } = {}) {
  if (url == null) return null;
  const s = String(url);
  if (!keepHostPath) return '<url-omitida>';
  try {
    const u = new URL(s);
    // Redação por padrão de toda a query string (pode conter code/token/sessão).
    const clean = u.origin + u.pathname;
    return clean.length > 200 ? clean.slice(0, 200) + '…' : clean;
  } catch {
    // Não é URL absoluta: remove qualquer coisa que pareça query/credencial.
    const withoutQuery = s.split(/[?#]/, 1)[0];
    return withoutQuery.length > 200 ? withoutQuery.slice(0, 200) + '…' : withoutQuery;
  }
}

// Conteúdo bruto que nunca deve ir para relatório (credenciais/tokens/cookies).
const SENSITIVE_REPORT_RE = /(password|senha|token|access_token|refresh_token|code=|authorization|cookie|session|login_hint|wantsurl)=/i;

// Modo de diagnóstico SANITIZADO: abre o leitor (uma navegação), classifica-o e
// gera relatório técnico SEM credenciais/tokens/query strings/conteúdo de livros.
// Reutiliza as infraestruturas de observação/classificação de produção.
// Retorna objeto serializável; usa redação por padrão em todas as URLs.
async function diagnoseReader(app, win, launchUrl, expected = {}, opts = {}) {
  const started = Date.now();
  const attempts = [];
  let gotoOk = false;
  try { await win.goto(launchUrl, { waitUntil: 'domcontentloaded', timeout: 60000 }); gotoOk = true; } catch (e) { attempts.push('goto-falhou'); }
  if (gotoOk) await waitTimeout(1500);
  attempts.push('goto=' + (gotoOk ? 'ok' : 'falhou'));
  const det = await observeReader(app, opts.observeTimeoutMs != null ? opts.observeTimeoutMs : 25000, 1500);
  attempts.push('classificacao=' + det.format);
  const frames = await collectFrames(app);
  const types = new Set();
  for (const f of frames) {
    const clean = sanitizeUrlForReport(f.url);
    const hay = String(f.url || '');
    if (/\.pdf($|[?#])/i.test(hay)) types.add('pdf-link');
    if (/\.x?html?($|[?#])/i.test(hay) && !/\.pdf/i.test(hay)) types.add('html-doc');
    if (/\/epub\/OEBPS\/Text\//i.test(hay)) types.add('epub-content-frame');
    if (/\/pages\/\d+\/content/i.test(hay)) types.add('pageid-content-frame');
    if (/jigsaw\.minhabiblioteca/i.test(hay)) types.add('jigsaw-frame');
    if (clean) types.add('host:' + (new URL(f.url).hostname || '').replace(/^www\./, ''));
  }
  const typesList = [...types].filter((t) => !t.startsWith('host:'));
  const hosts = [...types].filter((t) => t.startsWith('host:'));
  let pdfEvidence = 'nao-observado';
  let epdfEvidence = 'nao-observado';
  if (typesList.some((t) => /pdf/i.test(t))) pdfEvidence = 'indicio-de-pdf-na-url';
  if (typesList.some((t) => /epub-content-frame|html-doc/i.test(t))) epdfEvidence = 'indicio-de-conteudo-html/epub';
  const report = {
    ts: new Date().toISOString(),
    origemAva: sanitizeUrlForReport(launchUrl),
    dominioOrigem: (() => { try { return new URL(launchUrl).hostname; } catch { return null; } })(),
    tituloAtividadeAva: expected.text || null,
    tituloLivroEsperado: expected.book || null,
    classificacao: det.format,
    failureType: det.failureType || null,
    janelas: allWindows(app).length,
    framesDeConteudo: frames.length,
    dominiosObservados: hosts.map((h) => h.slice(5)).filter(Boolean).slice(0, 8),
    tiposDeConteudo: typesList.slice(0, 12),
    evidenciaPdf: pdfEvidence,
    evidenciaConteudoHtmlEpub: epdfEvidence,
    metodoNavegacao: det.format === 'epub' ? 'documentos-EPUB' : det.format === 'pageid' ? 'paginas-pageid' : 'nao-determinado',
    estrategiaExtrai: det.format === 'epub' || det.format === 'pageid' ? 'extração estrutural' : 'não aplicável (formato não reconhecido/canvas)',
    carregamentoMs: Date.now() - started,
    attempts,
    limitacoes: [
      'diagnóstico baseado em observação de frames/URLs na sessão autenticada',
      'presença de PDF/EPUB só pode ser CONFIRMADA por inspeção de rede/DOM com sessão real',
      'query strings (ex.: parâmetro code) são redigidas por padrão',
    ],
    semDadosSensiveis: !SENSITIVE_REPORT_RE.test(JSON.stringify({ origemAva: sanitizeUrlForReport(launchUrl), dominios: hosts })),
  };
  return report;
}

// Núcleo PURO de avaliação da sequência de páginas capturadas (auditoria §2) —
// compartilhado entre Pearson (Beta/Clássico) e VitalSource (§7). `integral`
// SOMENTE com: fronteira do próximo item ALCANÇADA (stoppedBy='fim-do-capitulo',
// nunca apenas conhecida) e NÃO AMBÍGUA (§6-B: fronteira "outro" sem numeração
// nunca aprova integral), sequência completa (sem páginas ausentes/duplicadas),
// texto plausível, sem página vazia e sem repetições. Limites de páginas/
// caracteres e falhas de navegação → partial. Texto útil incompleto é preservado.
function evaluatePageSequence({ pages, startPage, endPage, stoppedBy, expected, boundaryAmbiguous }) {
  const pagesWithoutText = pages.filter((p) => !p.text).length;
  const text = pages.map((p) => p.text).filter(Boolean).join('\n\n');
  const layer = pearson.detectContentLayer({ mainText: text, framesText: '', hasImages: false });
  const validated = pearson.validateExtractedText({ text, expected });
  const dups = detectRepetitions(text);
  const boundaryKnown = endPage != null;
  const boundaryReached = stoppedBy === 'fim-do-capitulo';
  const pageSeq = pages.map((p) => p.page);
  const duplicatePages = pageSeq.length !== new Set(pageSeq).size;
  let missingPages = 0;
  if (startPage != null && endPage != null) {
    const seen = new Set(pageSeq);
    for (let p = startPage; p < endPage; p++) if (!seen.has(p)) missingPages++;
  }
  const sequenceOk = !duplicatePages && missingPages === 0;
  const usefulText = validated.ok === true && layer.hasText;
  // Integral SOMENTE com evidência positiva completa; qualquer reprovado
  // estrutural → partial (nunca coexistem integral × validação reprovada).
  const ok = usefulText && pagesWithoutText === 0 && dups.length === 0 && boundaryReached && sequenceOk && !boundaryAmbiguous;
  const validation = {
    // Validação efetivamente aplicável ao leitor paginado (não reaproveita
    // critérios de EPUB/pageid) — o status final é derivado dela.
    hasText: usefulText,
    noNonsense: validated.ok === true,
    startOk: usefulText,
    midOk: usefulText && (pages.length > 1 || boundaryReached),
    endOk: boundaryReached,
    pageRangeOk: null,
    pageRangeNote: boundaryKnown && startPage != null ? `${startPage}..${Math.max(endPage - 1, startPage)}` : null,
    sequenceOk,
    missingPages,
    duplicatePages,
    boundaryKnown,
    boundaryReached,
    boundaryAmbiguous: !!boundaryAmbiguous,
    stoppedBy,
    repetitions: dups,
    ambiguousPages: 0,
    warnings: [
      ...(pagesWithoutText > 0 ? [`paginas-sem-texto (${pagesWithoutText})`] : []),
      ...(duplicatePages ? ['paginas-duplicadas'] : []),
      ...(missingPages > 0 ? [`paginas-ausentes (${missingPages})`] : []),
      ...(validated.ok ? [] : ['validacao-conteudo-reprovada: ' + validated.reason]),
      ...dups.map((r) => `repeticao-suspeita (${r.count}x, ${r.length} chars)`),
      ...(boundaryAmbiguous ? ['fronteira-ambigua-item-sem-numeracao'] : []),
      ...(boundaryKnown && !boundaryReached ? ['fronteira-conhecida-mas-nao-alcancada'] : []),
    ],
  };
  return {
    ok,
    status: ok ? 'integral' : 'partial',
    validation,
    text: usefulText ? text : '',
    chars: usefulText ? text.length : 0,
    pagesWithoutText,
    missingPages,
    duplicatePages,
    repetitions: dups.length,
    boundaryKnown,
    boundaryReached,
    layer,
  };
}
// Leitura do SUMÁRIO na página real (adaptador): Beta abre #summary-btn e lê
// button[id^="summary-item-"]; Clássico abre a.btn-sumario e lê
// section.sumario li.box-capt[data-pagina]. Tolerante ao tradutor automático.
async function readPearsonTocFromPage(win, isBeta, attempts) {
  const first = await win.evaluate((beta) => {
    const readBetaItems = () => Array.from(document.querySelectorAll('button[id^="summary-item-"]')).map((b) => ({
      id: b.id,
      text: (b.textContent || '').trim(),
      aria: b.getAttribute('aria-label') || '',
      active: /active/i.test(b.className || ''),
    }));
    const readClassicItems = () => Array.from(document.querySelectorAll('section.sumario ul li.box-capt')).map((li) => {
      const p = li.querySelector('p');
      return {
        dataPagina: li.getAttribute('data-pagina'),
        label: p ? (p.id || (p.getAttribute('aria-label') || '').replace(/^Acesse\s+/i, '')) : (li.textContent || '').trim(),
      };
    });
    const items = beta ? readBetaItems() : readClassicItems();
    if (items.length) return { ok: true, items };
    const opener = beta
      ? (document.querySelector('#summary-btn') || document.querySelector('button[aria-label="Sumário" i]'))
      : (document.querySelector('a.btn-sumario') || document.querySelector('button#acess-btn-sumario'));
    if (!opener) return { ok: false, reason: beta ? 'sem-sumario-beta' : 'sem-sumario-classico' };
    opener.click();
    return { ok: false, reason: 'sumario-precisa-reabrir' };
  }, isBeta).catch(() => null);
  if (first && first.ok) return first.items;
  if (first && first.reason === 'sumario-precisa-reabrir') {
    if (win.waitForTimeout) await win.waitForTimeout(1500);
    const second = await win.evaluate((beta) => {
      const readBetaItems = () => Array.from(document.querySelectorAll('button[id^="summary-item-"]')).map((b) => ({
        id: b.id, text: (b.textContent || '').trim(), aria: b.getAttribute('aria-label') || '', active: /active/i.test(b.className || ''),
      }));
      const readClassicItems = () => Array.from(document.querySelectorAll('section.sumario ul li.box-capt')).map((li) => {
        const p = li.querySelector('p');
        return { dataPagina: li.getAttribute('data-pagina'), label: p ? (p.id || (p.getAttribute('aria-label') || '').replace(/^Acesse\s+/i, '')) : (li.textContent || '').trim() };
      });
      return beta ? readBetaItems() : readClassicItems();
    }, isBeta).catch(() => null);
    if (second && second.length) return second;
    attempts.push('sumario-motivo=' + (first.reason || 'vazio-apos-abrir'));
    return null;
  }
  attempts.push('sumario-motivo=' + ((first && first.reason) || 'erro'));
  return null;
}

// Orquestrador PURO da automação Pearson (produção; testável com drivers falsos
// — auditoria §9). Executa UM leitor de ponta a ponta (seleção → carregamento →
// diálogo → sumário → localização → extração do intervalo) e aplica o fallback
// ÚNICO Beta->Clássico após falha comprovada (auditoria §3): sem loop, sem
// reabrir a mesma URL, sem os dois leitores simultaneamente. Falha de seleção
// inicial NÃO é declarada como fallback. `integral` com os critérios fail-closed
// de evaluatePageSequence (auditoria §2).
//
// driver: {
//   selectReader(name)       -> false | string ('id:...' | 'texto')
//   waitFor(ms)
//   handleDialog()           -> string
//   readToc(isBeta)          -> items[] | null
//   clickTocEntry(reader, n) -> boolean
//   readCurrentPage()        -> { page, source } | null
//   navigateToPage(p)        -> boolean                (Beta)
//   readNavState()           -> { input, shown } | null (Beta)
//   readPageAlts()           -> string[]                (Beta)
//   fetchPaginationPage(p)   -> { ok, text, hasImageUrl?, reason? } (Clássico)
// }
async function extractPearsonViaDriver(driver, expected, opts = {}) {
  const attempts = Array.isArray(opts.attempts) ? opts.attempts : [];
  const maxPages = Number(opts.maxPages) > 0 ? Number(opts.maxPages) : 120;
  const maxChars = Number(opts.maxChars) > 0 ? Number(opts.maxChars) : 500000;
  const pageWaitMs = Number(opts.pageWaitMs) > 0 ? Number(opts.pageWaitMs) : 1200;
  const fmtFormat = opts.format || 'pdf';
  const readerUrl = opts.readerUrl || null;
  const preferred = opts.preferred || 'beta';

  // Extração do intervalo [startPage, endPage) para UM leitor (passos 8-10).
  const extractPearsonRange = async (reader, toc, entry) => {
    // 8) Navega pelo SUMÁRIO até o capítulo e descobre a fronteira final
    //    (próximo item de MESMO nível estrutural). NUNCA "próxima página".
    // §5/F8: a referência de conteúdo antigo para a 1ª página é capturada NO
    // INÍCIO DO WALK (abaixo) — após a navegação de fronteira, que é o estado
    // real de partida. A página da fronteira nunca pode ser capturada como
    // conteúdo do capítulo (corrida constatada na expansão Beta).
    // F8 (real 2026-12-03): no ramo sem fronteira navegável (última unidade do
    // livro), o walk parte da PRÓPRIA página de pouso — a referência de
    // diferença da 1ª página é o conteúdo PRÉ-salto (capturado aqui, antes do
    // clique no alvo); indisponível → cai para o walkStart (comportamento antigo).
    let preJumpAlts = null;
    if (reader === 'beta') {
      try { preJumpAlts = await driver.readPageAlts(); } catch { preJumpAlts = null; }
      attempts.push('referencia-pre-salto=' + (Array.isArray(preJumpAlts) && preJumpAlts.length ? 'ok' : 'indisponivel'));
    }
    const clickedTarget = await driver.clickTocEntry(reader, reader === 'beta' ? entry.summaryItemIndex : entry.dataPagina);
    attempts.push('navegar-sumario=' + (clickedTarget ? 'ok' : 'nao'));
    await driver.waitFor(2000);

    const boundary = pearson.chapterEndBoundary(toc, entry);
    let startPage = null;
    let endPage = null;
    // Ressalva do auditor (F8): fronteira EXISTENTE no sumário com navegação
    // falhada ≠ última unidade (fronteira ausente) — cenários distintos.
    let fronteiraExisteMasFalhou = false;

    if (reader === 'beta') {
      const cur = await driver.readCurrentPage();
      startPage = cur && cur.page != null ? cur.page : null;
      attempts.push('pagina-inicial=' + (startPage != null ? startPage : 'indefinida'));
      // 7.4 (aprovada): o Beta FECHA o overlay do sumário após a 1ª navegação —
      // reabrir (padrão readPearsonTocFromPage) e confirmar a disponibilidade da
      // entrada ANTES do clique; navegação de fronteira só vale com confirmação
      // observável (input/URL), nunca a página corrente stale.
      if (boundary.index < toc.length && toc[boundary.index] && toc[boundary.index].summaryItemIndex != null) {
        const bIdx = toc[boundary.index].summaryItemIndex;
        const nav0 = await driver.readNavState();
        // readPagePath é opcional no contrato do driver (drivers antigos/fakes
        // não o têm); null = sem sinal de URL — confirmação fica só no input.
        const readPath = async () => (driver.readPagePath ? await driver.readPagePath() : null);
        const base = { input: nav0 ? nav0.input : null, path: await readPath() };
        const navFronteira = async () => {
          // disponibilidade = RETORNO do clique (elemento existe no overlay)
          if (!(await driver.clickTocEntry('beta', bIdx))) return { confirmed: false, reason: 'clique-falhou' };
          const deadline = Date.now() + Math.max(pageWaitMs, 2000);
          while (Date.now() < deadline) {
            await driver.waitFor(500);
            const st = await driver.readNavState();
            const path = await readPath();
            if ((st && st.input != null && base.input != null && st.input !== base.input)
              || (path != null && base.path != null && path !== base.path)) {
              return { confirmed: true, page: st && st.input != null ? Number(st.input) : path };
            }
          }
          return { confirmed: false, reason: 'timeout-sem-mudanca' };
        };
        // 7.4: o Beta FECHA o overlay após a navegação do alvo — reabrir antes
        // do 1º clique; falha → UMA recuperação (reabrir + reclique, aprovado).
        await driver.readToc(true);
        let nav = await navFronteira();
        if (!nav.confirmed) {
          attempts.push('fronteira-1a-tentativa-falhou motivo=' + (nav.reason || 'indefinido'));
          await driver.readToc(true); // recuperação única (7.4)
          nav = await navFronteira();
        }
        if (nav.confirmed) {
          endPage = nav.page != null ? Number(nav.page) : null;
          attempts.push('fronteira=' + (endPage != null ? endPage : 'indefinida') + ' navegacao-confirmada');
        } else {
          // 7.4: fronteira não confirmada NUNCA vira a página atual (stale) —
          // janela indefinida aqui; com pageRange do AVA o fim vem dele (§2).
          endPage = null;
          attempts.push('fronteira-nao-navegavel motivo=' + (nav.reason || 'indefinido'));
          fronteiraExisteMasFalhou = true;
        }
      } else {
        // Ressalva do auditor (F8): fronteira AUSENTE no sumário = última
        // unidade (walk permitido, referência pré-salto) — cenário distinto
        // da fronteira existente com navegação falhada (flag acima).
        attempts.push('fronteira-ausente-no-sumario=ultima-unidade');
      }
    } else {
      startPage = entry.dataPagina != null ? entry.dataPagina : null;
      endPage = boundary.endPage;
      attempts.push('pagina-inicial=' + (startPage != null ? startPage : 'indefinida'));
      attempts.push('fronteira=' + (endPage != null ? endPage : 'indefinida'));
    }

    // §2: quando o AVA declara um intervalo de páginas (hasPageRange), a janela
    // de extração é o INTERVALO pedido — nunca o capítulo inteiro. Só estreita
    // (endPage é EXCLUSIVO; o intervalo do AVA é inclusivo → reqEnd + 1).
    const reqStart = expected && expected.hasPageRange && expected.pageRange && Number.isFinite(Number(expected.pageRange.start)) ? Number(expected.pageRange.start) : null;
    const reqEnd = expected && expected.hasPageRange && expected.pageRange && Number.isFinite(Number(expected.pageRange.end)) ? Number(expected.pageRange.end) : null;
    // §2: quando o FIM efetivo é declarado pelo AVA (reqEnd), a completude do
    // intervalo é provada pela paginação real — a ambiguidade do item do TOC
    // como fronteira (§6-B) deixa de ser o critério decisivo.
    let endFromAva = false;
    if (reqStart != null || reqEnd != null) {
      const endBefore = endPage;
      if (startPage != null && reqStart != null && reqStart > startPage) startPage = reqStart;
      if (reqEnd != null) {
        endPage = endPage != null ? Math.min(endPage, reqEnd + 1) : reqEnd + 1;
        endFromAva = endBefore == null || reqEnd + 1 <= endBefore;
      }
      attempts.push('janela-intervalo-ava=' + (startPage != null ? startPage : '?') + '..' + (endPage != null ? endPage - 1 : '?'));
    }

    // 9) Extração do intervalo [startPage, endPage) com limites estruturais duros.
    const pages = [];
    let stoppedBy = null;
    // F8 (auditoria A): o walk do Beta só começa com a fronteira ASSENTADA —
    // timeout de assentamento NUNCA é aprovação. O Clássico não depende disto.
    let fronteiraAssentada = true;
    let walkStartAlts = null; // referência posicional para a 1ª página (F8)
    let prevAlts = null;      // alts posicionais da página anterior (F8)
    let sigOf = null;         // assinatura POSICIONAL (posição vazia = '<vazio>')
    if (startPage != null) {
      if (endPage == null) stoppedBy = 'sem-fronteira';
      const lastPage = endPage != null ? Math.min(endPage - 1, startPage + maxPages - 1) : (startPage + maxPages - 1);
      if (reader === 'beta') {
        // F8 (auditoria B): assinatura POSICIONAL — cada imagem ocupa sempre a
        // sua posição (alt vazio = '<vazio>'); spread incompleto nunca parece
        // estável (o .filter(Boolean) antigo escondia a metade pendente).
        sigOf = (a) => ((a || []).map((s) => { const v = String(s || '').trim(); return v || '<vazio>'; }).join('\n')) || '<vazio>';
        // F8: assenta o conteúdo APÓS a navegação de fronteira antes de usá-lo
        // como referência (o walk parte da página da fronteira; conteúdo em
        // transição não serve de referência). Estável por ≥2 leituras após
        // ≥3 polls (~1,2s) elimina o lag de render da fronteira. Sem
        // estabilidade → falha explícita, o walk NÃO começa.
        walkStartAlts = await driver.readPageAlts();
        let prevRead = sigOf(walkStartAlts);
        fronteiraAssentada = false;
        for (let j = 1; j <= 8; j++) {
          await driver.waitFor(400);
          walkStartAlts = await driver.readPageAlts();
          const s = sigOf(walkStartAlts);
          if (j >= 3 && s === prevRead) { fronteiraAssentada = true; break; }
          prevRead = s;
        }
        if (!fronteiraAssentada) {
          attempts.push('assentamento-fronteira-nao-concluido');
          stoppedBy = stoppedBy || 'assentamento-fronteira';
        }
        // Ressalva do auditor (F8): fronteira EXISTENTE no sumário com
        // navegação falhada e SEM janela do AVA — fim desconhecido, o walk
        // poderia invadir a unidade seguinte → fail-closed (não começa).
        if (fronteiraExisteMasFalhou && !endFromAva) {
          fronteiraAssentada = false;
          attempts.push('walk-bloqueado-fronteira-existente-nao-navegada');
          stoppedBy = stoppedBy || 'fronteira-existente-nao-navegada';
        }
        // Referência da 1ª página: no ramo SEM fronteira navegável (última
        // unidade) E quando a fronteira EXISTE mas a navegação falhou (o pouso
        // é a própria 1ª página nos dois casos) — exigir diferença do walkStart
        // rejeitaria sempre; usa o conteúdo PRÉ-salto. Com fronteira confirmada,
        // walkStart (= página da fronteira) prevalece (regra F8 aprovada: a
        // página da fronteira nunca vira conteúdo).
        const refPrimeira = (endPage == null || fronteiraExisteMasFalhou) && preJumpAlts && preJumpAlts.length ? preJumpAlts : walkStartAlts;
        // Beta: navega pelo campo de página; a página só é aceita quando o
        // ESTADO do leitor confirma a navegação (valor do input == página
        // solicitada; #ExibicaoAtual quando presente) e o conteúdo é DISTINTO
        // do anterior (auditoria §5 — disparar input/change não prova navegação).
        for (let p = startPage; fronteiraAssentada && p <= lastPage; p++) {
          const nav = await driver.navigateToPage(p);
          if (!nav) { attempts.push('navegacao-falhou-pagina=' + p); stoppedBy = stoppedBy || 'falha-de-navegacao'; break; }
          // Espera o estado REAL do leitor confirmar a página solicitada
          // (poll limitado a pageWaitMs — tempo fixo nunca é prova).
          const navAttempts = Math.max(1, Math.ceil(pageWaitMs / 300));
          let confirmed = false;
          for (let k = 0; k < navAttempts; k++) {
            await driver.waitFor(300);
            const st = await driver.readNavState();
            // §5: o input é preenchido por NÓS (programático) — nunca é prova
            // sozinha. Confirmação exige evidência INDEPENDENTE: #ExibicaoAtual
            // (leitor clássico) OU aria-label do próprio leitor (leitor Beta
            // novo — F8) OU mudança REAL de conteúdo (assinatura ≠ assinatura
            // de referência — na 1ª página, a do início do walk; nas
            // seguintes, a da página anterior).
            if (st && (st.shown === p || st.ariaPage === p)) { confirmed = true; break; }
            if (st && st.shown == null && st.ariaPage == null && st.input === p) {
              const altsNow = await driver.readPageAlts();
              const sigNow = sigOf(altsNow);
              const refSig = prevAlts !== null ? sigOf(prevAlts) : sigOf(refPrimeira);
              if (sigNow !== '<vazio>' && sigNow !== refSig) { confirmed = true; break; }
            }
          }
          if (!confirmed) { attempts.push('pagina-nao-confirmada-solicitada=' + p); stoppedBy = stoppedBy || 'pagina-nao-confirmada'; break; }
          // F8 (auditoria A/B) — assentamento POR IMAGEM: o ESTADO do leitor
          // confirma a navegação, NUNCA o conteúdo (corrida da expansão Beta:
          // captura pós-salto pegou a página anterior). Captura só quando
          // TODAS as posições estão presentes (mesma contagem da referência),
          // estáveis por 2 leituras consecutivas e DIFERENTES das suas
          // referências posicionais (início do walk / página anterior).
          // Timeout NUNCA é aprovação: sem assentamento, nada é capturado.
          const refAlts = prevAlts !== null ? prevAlts : refPrimeira;
          let alts = await driver.readPageAlts();
          let sig = sigOf(alts);
          let settled = false;
          for (let j = 0; j < 8; j++) {
            await driver.waitFor(400);
            alts = await driver.readPageAlts();
            const sig2 = sigOf(alts);
            // Página genuinamente vazia (TODAS as posições vazias, estável):
            // captura como sem-texto — a sequência vira partial (nunca
            // integral). Spread PENDENTE (só algumas posições vazias) NÃO
            // entra aqui: a assinatura posicional difere de '<vazio>'.
            if (sig2 === '<vazio>' && sig2 === sig) { settled = true; break; }
            const allFresh = Array.isArray(alts) && alts.length > 0
              && alts.length === (refAlts || []).length
              && alts.every((s, i) => {
                const v = String(s || '').trim();
                return !!v && v !== String((refAlts || [])[i] || '').trim();
              });
            settled = sig2 === sig && allFresh;
            sig = sig2;
            if (settled) break;
          }
          if (!settled) {
            // esgotado sem assentamento: NADA é capturado (fail-closed)
            const stale = sig === sigOf(refAlts);
            attempts.push((stale ? 'conteudo-repetido-pagina=' : 'assentamento-incompleto-pagina=') + p);
            stoppedBy = stoppedBy || (stale ? 'conteudo-repetido' : 'assentamento-incompleto');
            break;
          }
          prevAlts = alts;
          const t = (alts || []).map((s) => String(s || '').trim()).filter(Boolean).join('\n').trim();
          pages.push({ page: p, text: t });
          if (pages.reduce((acc, x) => acc + (x.text || '').length, 0) > maxChars) { stoppedBy = stoppedBy || 'limite-de-caracteres'; break; }
        }
      } else {
        // Clássico: texto vem do XHR de paginação (aria-label de #divBookMark).
        // Proteções (auditoria §4): timeout, HTTP != 200, redirecionamento para
        // login, sessão expirada, resposta sem a estrutura esperada e texto
        // vazio são falhas registradas POR PÁGINA (razões sanitizadas — nunca
        // code/cookies/URLs assinadas). O timeout vive no adaptador (evaluate
        // só aceita 1 argumento) e nunca deixa a requisição pendente.
        for (let p = startPage; p <= lastPage; p++) {
          const r = await driver.fetchPaginationPage(p);
          if (!r || !r.ok) { attempts.push('paginacao-falhou-pagina=' + p + ' motivo=' + ((r && r.reason) || 'erro')); stoppedBy = stoppedBy || 'falha-de-paginacao'; break; }
          pages.push({ page: p, text: String(r.text || '').trim(), hasImageUrl: !!r.hasImageUrl });
          if (pages.reduce((acc, x) => acc + (x.text || '').length, 0) > maxChars) { stoppedBy = stoppedBy || 'limite-de-caracteres'; break; }
        }
      }
    }
    if (endPage != null && pages.length && pages[pages.length - 1].page >= endPage - 1) stoppedBy = stoppedBy || 'fim-do-capitulo';
    else if (!stoppedBy) stoppedBy = 'limite-de-paginas';
    attempts.push('paginas-extraidas=' + pages.length + ' sem-texto=' + pages.filter((p) => !p.text).length + ' parada=' + stoppedBy);

    // 10) Validação honesta fail-closed (núcleo compartilhado, auditoria §2).
    const evalRes = evaluatePageSequence({ pages, startPage, endPage, stoppedBy, expected, boundaryAmbiguous: !endFromAva && !!(boundary && boundary.ambiguous) });
    attempts.push('camada=' + evalRes.layer.layer + ' status=' + evalRes.status + ' parada=' + stoppedBy + ' sequencia=' + (evalRes.sequenceOk ? 'ok' : 'ausentes=' + evalRes.missingPages + ',duplicadas=' + evalRes.duplicatePages) + ' fronteira=' + (evalRes.boundaryReached ? 'alcancada' : 'nao-alcancada'));
    return {
      ok: evalRes.ok,
      format: fmtFormat,
      reader,
      readerUrl,
      text: evalRes.text,
      chars: evalRes.chars,
      status: evalRes.status,
      validation: evalRes.validation,
      layer: evalRes.layer,
      chapterLocated: true,
      tocEntries: toc.length,
      pageStart: startPage,
      pageEnd: endPage,
      pagesExtracted: pages.length,
      pagesWithoutText: evalRes.pagesWithoutText,
      pagesMissing: evalRes.missingPages,
      duplicatePages: evalRes.duplicatePages,
      repetitions: evalRes.repetitions,
      stoppedBy,
      boundaryKnown: evalRes.boundaryKnown,
      attempts,
    };
  };

  // Executa UM leitor de ponta a ponta e devolve o estágio onde falhou
  // (auditoria §3: verificação real de seleção, carregamento, sumário,
  // localização e extração — nunca presumir sucesso).
  const runReader = async (readerName) => {
    const selected = await driver.selectReader(readerName);
    attempts.push('selecionar-' + readerName + '=' + (selected || 'nao'));
    if (!selected) return { stage: 'select' };

    // 5) Aguarda o leitor carregar.
    await driver.waitFor(opts.waitMs != null ? opts.waitMs : 5000);

    // 6) Diálogo "continuar leitura": SEMPRE "Página atual". Se só existir
    //    "Última página lida", NÃO clica (conservador).
    const dialogAction = await driver.handleDialog();
    attempts.push('dialogo-continuar=' + dialogAction);

    // 7) Leitura do SUMÁRIO com os seletores reais do leitor escolhido.
    const tocRaw = await driver.readToc(readerName === 'beta');
    const toc = readerName === 'beta' ? pearson.parseTocFromSummaryItems(tocRaw || []) : pearson.parseTocClassic(tocRaw || []);
    attempts.push('sumario-entradas=' + toc.length);
    if (!toc.length) return { stage: 'toc', tocEntries: 0 };
    const loc = pearson.locateInToc(toc, expected);
    attempts.push('localizar=' + loc.reason + (loc.ambiguous ? ' (ambiguo:' + loc.matches + ')' : ''));
    if (!loc.found || !loc.entry) {
      // Sem localização segura: NÃO extrai o livro inteiro (conservador).
      return { stage: 'locate', tocEntries: toc.length, loc };
    }
    const extraction = await extractPearsonRange(readerName, toc, loc.entry);
    const usable = !!(extraction && extraction.text && extraction.text.trim().length > 0);
    return { stage: usable ? 'done' : 'extract-fail', tocEntries: toc.length, loc, result: extraction };
  };

  let reader = preferred;
  let out = await runReader(reader);
  if (out.stage === 'select') {
    // Falha na SELEÇÃO inicial: tenta o OUTRO leitor uma única vez — isto é a
    // escolha do primeiro leitor disponível, NÃO um fallback de conteúdo
    // (auditoria §3: não declarar fallback quando só a seleção falhou).
    const other = reader === 'beta' ? 'classic' : 'beta';
    attempts.push('selecao-inicial-falhou-tentar=' + other);
    reader = other;
    out = await runReader(reader);
  } else if (out.stage !== 'done') {
    // Fallback ÚNICO (auditoria §3): o leitor foi selecionado, mas falhou em
    // carregar, no sumário, na localização ou na extração → o outro leitor
    // UMA vez. Sem loop, sem reabrir a mesma URL, sem os dois leitores
    // abertos simultaneamente (um por vez; janelas fechadas pelo chamador).
    const nxt = pearson.nextReaderAfterFailure(preferred, reader);
    if (nxt) {
      // §3: o Beta pode ter NAVEGADO a janela para dentro do leitor — voltar
      // à tela de seleção é pré-requisito para selecionar o outro leitor.
      if (typeof (driver && driver.resetToSelection) === 'function') {
        try {
          const back = await driver.resetToSelection();
          attempts.push('retorno-tela-selecao=' + (back ? 'ok' : 'nao'));
        } catch { attempts.push('retorno-tela-selecao=erro'); }
      }
      // §3: janelas/popup abertos pelo leitor que falhou fecham ANTES do
      // fallback — nunca dois leitores abertos ao mesmo tempo.
      if (typeof (driver && driver.closeNewWindows) === 'function') {
        try {
          const closed = await driver.closeNewWindows();
          if (closed) attempts.push('janelas-fechadas-antes-fallback=' + closed);
        } catch { /* melhor esforço */ }
      }
      attempts.push('fallback-unico=' + nxt + ' motivo=' + out.stage + '-falhou-no-' + reader);
      reader = nxt;
      out = await runReader(reader);
    }
  }
  if (out.stage !== 'done') {
    // Ambos falharam (ou fallback indisponível): causa real registrada.
    attempts.push('pearson-sem-extracao-causa=' + out.stage);
    return {
      ok: false,
      format: fmtFormat,
      failureType: 'pearson-falhou-' + out.stage,
      reader,
      attempts,
      chapterLocated: false,
      tocEntries: out.tocEntries || 0,
      locateReason: out.loc ? out.loc.reason : undefined,
      locAmbiguous: !!(out.loc && out.loc.ambiguous),
    };
  }
  return out.result;
}


// ---- Pearson (Beta/Clássico) — automação BEST-EFFORT por sumário ----
//
// Integração não-rompedora com extractBookWithReader: quando o leitor Pearson é
// reconhecido (reader-selection-required), tenta automatizar a seleção de leitor
// (Beta primeiro, fallback Clássico) e a navegação pelo sumário até o capítulo/
// intervalo indicado. NÃO abre os dois leitores simultaneamente.
//
// IMPORTANTE (honestidade): os seletores do DOM real do leitor Pearson só podem
// ser confirmados com sessão real no AVA. Esta função usa heurísticas marcadas
// (texto visível/aria/classes genéricas) e, se NÃO reconhecer a tela com
// segurança, retorna null — o fluxo mantém o status `reader-selection-required`
// original (não inventa seletores, não classifica como DRM sem evidência).
//
// driver: { evaluate(fn) — Playwright page.evaluate; app — instância Electron }
// expected: { chapter, book, pageRange } — indicação do professor.
// Retorna { ok, format, text, ... } ou null (não automatizável / não detectado).
// ---- Automação Pearson (leitor Beta e Clássico) — seletores REAIS ----
//
// driver: { evaluate(fn, arg?) — Playwright page.evaluate (1 argumento,
// promessas são aguardadas); win.waitForTimeout(ms); app — instância Electron }
//
// Seletores reais capturados em sessão real (2026-11-18; ver
// DESCOBERTAS-PEARSON-2026-11-18.md):
//   - Tela de seleção: `#pdf-novo` (Beta) / `#pdf` (Clássico).
//   - Beta: sumário `button#summary-btn` → `button#summary-item-N` (nome completo
//     em aria-label); conteúdo em img[class^="PdfImageView_pageImage"] com `alt`
//     = texto da página (vendor OCR); navegação por input#input-navigate-read.
//   - Clássico: sumário `a.menu-links.btn-sumario` → `section.sumario` →
//     `li.box-capt[data-pagina]` com `p[id]` = nome da seção; o texto da página
//     NÃO está no DOM (canvas fabric.js) — chega no XHR /Leitor/pagination
//     (#divBookMark[aria-label]); imagem em #page-canvas[data-src] (URL assinada,
//     NUNCA registrada em logs/relatórios).
//   - Diálogo "continuar leitura": clicar sempre "Página atual".
//   - O tradutor automático pode reescrever o DOM ao vivo (inclusive aria-label):
//     decisões de navegação por ids/estrutura; texto real extraído de alt/XHR.
async function tryPearsonAutomation({ app, win, expected = {}, opts = {} }) {
  const attempts = [];
  const maxPages = Number(opts.pearsonMaxPages) > 0 ? Number(opts.pearsonMaxPages) : 120;
  const maxChars = Number(opts.pearsonMaxChars) > 0 ? Number(opts.pearsonMaxChars) : 500000;
  const pageWaitMs = Number(opts.pearsonPageWaitMs) > 0 ? Number(opts.pearsonPageWaitMs) : 1200;
  try {
    if (!win || typeof win.evaluate !== 'function') return null;

    // 1) Lê o estado da página (ids reais + texto) para reconhecer a tela.
    const page = await win.evaluate(() => {
      const ids = Array.from(document.querySelectorAll('[id]')).map((e) => e.id).filter(Boolean);
      const bodyText = (document.body && document.body.innerText) || '';
      return {
        bodyText: bodyText.slice(0, 20000),
        href: location.href,
        ids: ids.filter((id) => /^(pdf(-novo)?$|summary|input-navigate|page-canvas|ExibicaoAtual|divBookMark)/.test(id)).slice(0, 60),
      };
    }).catch(() => null);
    if (!page) return null;
    attempts.push('pagina-lida');

    // 2) Reconhece a tela de seleção de leitor (ids reais primeiro; texto como fallback).
    const choices = pearson.detectReaderChoices({ bodyText: page.bodyText, ids: page.ids });
    attempts.push('tela-selecao=' + (choices.recognized ? String(choices.reason) : 'nao'));
    if (!choices.recognized) return null;

    // 3) Detecta formato (pdf/epub) por evidência da página.
    const fmt = pearson.detectBookFormat({ bodyText: page.bodyText, url: page.href });
    attempts.push('formato=' + fmt.format);

    // Preferência aprendida (memória local do runner) tem prioridade sobre a
    // heurística padrão Beta→Clássico quando uma sessão anterior provou que o
    // Clássico funciona para aquele tipo de leitor.
    const learned = opts && (opts.preferred === 'beta' || opts.preferred === 'classic') ? opts.preferred : null;
    const preferred = learned || pearson.chooseReaderPreference(choices);
    if (!preferred) return null;
    attempts.push('leitor-preferido=' + preferred);

    // Seleção por IDs reais (#pdf-novo = Beta, #pdf = Clássico); fallback textual
    // Adaptador REAL (win.evaluate) do contrato de driver — a lógica de
    // produção está em extractPearsonViaDriver (pura; testável com drivers
    // falsos, auditoria §9). Seletores reais (DESCOBERTAS 2026-11-18).
    // Rastreio §3: o BASELINE é capturado ANTES de qualquer seleção — capturá-lo
    // só no fallback registraria o popup recém-aberto como "preexistente".
    const pearsonWindows = new Set(allWindows(app));
    // Janela que efetivamente contém o leitor (pode ser um popup aberto pela
    // seleção); a tela de seleção continua sendo lida em `win`.
    let activeWin = win;
    let readerWindowAmbiguous = false;
    const driver = {
      closeNewWindows: async () => {
        const n = await closeWindowsOpenedSince(app, pearsonWindows);
        return n;
      },
      // Volta à tela de seleção original (a URL é usada apenas em memória;
      // nunca é registrada em log/relatório — contém parâmetros temporários).
      resetToSelection: async () => {
        try {
          await win.goto(page.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
          activeWin = win;
          if (win.waitForTimeout) await win.waitForTimeout(2000);
          return true;
        } catch { return false; }
      },
      selectReader: async (readerName) => {
        activeWin = win; // nunca reutilizar o popup da tentativa anterior
        readerWindowAmbiguous = false;
        const before = new Set(allWindows(app));
        const chosen = await win.evaluate((name) => {
          const id = name === 'beta' ? 'pdf-novo' : 'pdf';
          const byId = document.getElementById(id);
          if (byId) { byId.click(); return 'id:' + id; }
          const norm = (s) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
          const clickable = Array.from(document.querySelectorAll('button, [role="button"], a, label, [class*="reader"]')).filter((el) => {
            const t = norm(el.textContent);
            return (name === 'beta' && /beta/.test(t)) || (name === 'classic' && /(cl[aá]ssico|classic)/.test(t));
          });
          if (clickable.length) { clickable[0].click(); return 'texto'; }
          return false;
        }, readerName).catch(() => false);
        if (chosen) {
          const opened = allWindows(app).filter((w) => !before.has(w));
          if (opened.length === 1) activeWin = opened[0];
          else if (opened.length > 1) { readerWindowAmbiguous = true; attempts.push('janela-leitor-ambigua=' + opened.length); }
        }
        return chosen;
      },
      waitFor: (ms) => (win.waitForTimeout ? win.waitForTimeout(ms) : Promise.resolve()),
      handleDialog: () => activeWin.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button, [role="button"], a'));
        const label = (b) => ((b.textContent || '') + ' ' + (b.getAttribute('aria-label') || ''));
        const current = btns.find((b) => /p[aá]gina\s+atual|current\s+page/i.test(label(b)));
        if (current) { current.click(); return 'pagina-atual'; }
        return btns.some((b) => /[uú]ltima\s+p[aá]gina|last\s+page/i.test(label(b))) ? 'dialogo-sem-botao-seguro' : 'sem-dialogo';
      }).catch(() => 'erro'),
      readToc: (isBeta) => (readerWindowAmbiguous ? Promise.resolve(null) : readPearsonTocFromPage(activeWin, isBeta, attempts)),
      clickTocEntry: (readerName, n) => activeWin.evaluate(({ reader, n }) => {
        const el = reader === 'beta'
          ? document.getElementById('summary-item-' + n)
          : Array.from(document.querySelectorAll('section.sumario ul li.box-capt')).find((li) => li.getAttribute('data-pagina') === String(n));
        if (!el) return false;
        el.click();
        return true;
      }, { reader: readerName, n }).catch(() => false),
      readCurrentPage: () => activeWin.evaluate(() => {
        const inp = document.querySelector('input#input-navigate-read, input[type="number"]');
        const v = inp ? parseInt(inp.value, 10) : NaN;
        if (Number.isFinite(v)) return { page: v, source: 'input' };
        const m = ((document.body && document.body.innerText) || '').match(/p[aá]gina\s+(\d+)/i);
        return m ? { page: parseInt(m[1], 10), source: 'texto-progresso' } : { page: null, source: 'indefinido' };
      }).catch(() => null),
      navigateToPage: (p) => activeWin.evaluate((n) => {
        const inp = document.querySelector('input#input-navigate-read, input[type="number"]');
        if (!inp) return false;
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(inp, String(n));
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }, p).catch(() => false),
      readNavState: () => activeWin.evaluate(() => {
        const inp = document.querySelector('input#input-navigate-read, input[type="number"]');
        const v = inp ? parseInt(inp.value, 10) : NaN;
        const ex = document.getElementById('ExibicaoAtual');
        const s = ex ? parseInt((ex.textContent || '').replace(/\D+/g, ''), 10) : NaN;
        // F8: aria-label do PRÓPRIO leitor ("Atualmente na página X de N") —
        // declaração do leitor sobre a página efetiva; independente do input
        // programático (§5) e presente no leitor Beta novo (sem #ExibicaoAtual).
        const m = inp ? (inp.getAttribute('aria-label') || '').match(/p[aá]gina\s+(\d+)/i) : null;
        return { input: Number.isFinite(v) ? v : null, shown: Number.isFinite(s) ? s : null, ariaPage: m ? parseInt(m[1], 10) : null };
      }).catch(() => null),
      // 7.4: sinal observável de navegação independente do input programático —
      // página corrente na URL /pdf/N (navegação por sumário é dirigida por URL).
      readPagePath: () => activeWin.evaluate(() => {
        const m = (location.pathname || '').match(/\/pdf\/(\d+)/);
        return m ? parseInt(m[1], 10) : null;
      }).catch(() => null),
      readPageAlts: () => activeWin.evaluate(() => Array.from(document.querySelectorAll('img[class^="PdfImageView_pageImage"]')).map((i) => i.getAttribute('alt') || '')).catch(() => []),
      // XHR /Leitor/pagination com proteções (auditoria §4): timeout fixo 15s +
      // fallback 30s (nunca pendente), HTTP != 200, redirecionamento para login,
      // sessão expirada, resposta sem #divBookMark e texto vazio. Razões
      // sanitizadas — code/cookies/URLs assinadas nunca são registradas.
      fetchPaginationPage: (p) => activeWin.evaluate((n) => new Promise((resolve) => {
        const u = new URL(location.href);
        const code = u.searchParams.get('code');
        if (!code) { resolve({ ok: false, reason: 'sem-code' }); return; }
        const xh = new XMLHttpRequest();
        let settled = false;
        let fallbackTimer = null;
        const done = (v) => {
          if (settled) return;
          settled = true;
          // §4: o fallback de 30s nunca deixa a requisição pendente — limpa o
          // timer e aborta o XHR quando a resposta definitiva já chegou.
          if (fallbackTimer) clearTimeout(fallbackTimer);
          try { if (xh.readyState !== 4) xh.abort(); } catch (e) {}
          resolve(v);
        };
        xh.open('GET', '/Leitor/pagination?code=' + encodeURIComponent(code) + '&page=' + n + '&paginaAnteriorId=0', true);
        xh.withCredentials = true;
        xh.timeout = 15000;
        xh.onload = () => {
          try {
            if (xh.status !== 200) { done({ ok: false, reason: 'http-' + xh.status }); return; }
            const finalUrl = String(xh.responseURL || '');
            if (/login|logon|autentic/i.test(finalUrl)) { done({ ok: false, reason: 'redirecionamento-login' }); return; }
            const body = String(xh.responseText || '');
            if (/sess[ãa]o expirada|fa[çc]a login/i.test(body.slice(0, 2000))) { done({ ok: false, reason: 'sessao-expirada' }); return; }
            const doc = new DOMParser().parseFromString(body, 'text/html');
            const fig = doc.querySelector('#divBookMark');
            if (!fig) { done({ ok: false, reason: 'resposta-sem-divbookmark' }); return; }
            const text = (fig.getAttribute('aria-label') || '').trim();
            if (!text) { done({ ok: false, reason: 'texto-vazio' }); return; }
            const canvas = doc.querySelector('#page-canvas');
            done({ ok: true, text, hasImageUrl: !!(canvas && canvas.getAttribute('data-src')) });
          } catch (e) { done({ ok: false, reason: 'parse' }); }
        };
        xh.ontimeout = () => done({ ok: false, reason: 'timeout' });
        xh.onerror = () => done({ ok: false, reason: 'rede' });
        xh.onabort = () => done({ ok: false, reason: 'abortado' });
        fallbackTimer = setTimeout(() => done({ ok: false, reason: 'timeout' }), 30000);
        xh.send();
      }), p).catch(() => ({ ok: false, reason: 'erro-evaluate' })),
    };

    return await extractPearsonViaDriver(driver, expected, {
      attempts, maxPages, maxChars, pageWaitMs, preferred,
      format: fmt.format, readerUrl: page.href,
    });
  } catch (e) {
    attempts.push('erro=' + String((e && e.message) || 'desconhecido').slice(0, 120));
    return { ok: false, failureType: 'pearson-erro', attempts };
  }
}

module.exports = {
  extractBook,
  extractBookWithReader,
  deveFazerGotoInicial,
  deveFazerRelaunch,
  closeWindowsOpenedSince,
  detectFormat,
  classifyReader,
  observeReader,
  validateContent,
  statusForBook,
  detectRepetitions,
  isActiveFrameStyle,
  classifyContentFrames,
  associateActivePage,
  parseEpubDocIdentity,
  endsAtSentenceBoundary,
  readEpubActiveDocument,
  navigateEpubViaToc,
  getCurrentPageState,
  readContentFrameStyles,
  waitPageChange,
  collectFrames,
  confirmEpubBoundaryDecision,
  allWindows,
  clickNextPage,
  getCurrentPrintedPage,
  parsePageidFrameIdentity,
  isPageidContentFrame,
  readPageidFrames,
  syncCaptureFrame,
  waitDriverChange,
  createPageidDriver,
  extractPageidViaSync,
  applyEpubStructuralValidation,
  fetchEpubPackageFromReader,
  fetchEpubPackageFromFetcher,
  candidateOpfDirs,
  epubDocDirFromUrl,
  extractEpubViaAdapter,
  createEpubReaderAdapter,
  epubDocPathFromUrl,
  navigateEpubNextDoc,
  waitEpubDocChange,
  sanitizeUrlForReport,
  diagnoseReader,
  tryPearsonAutomation,
  extractPearsonViaDriver,
  readPearsonTocFromPage,
  evaluatePageSequence,
  createVitalsourceDriver,
  extractVitalsourceViaDriver,
  extractVitalsource,
  pearson,
};
