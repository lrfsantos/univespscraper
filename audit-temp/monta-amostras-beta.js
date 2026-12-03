const fs = require('fs');
const path = require('path');
const run = 'C:/Users/luiza/Documents/univesp-f8-run12';
const dirCurso = path.join(run, 'ADM270 Empreendedorismo e Inovação Turma 002');
const rec = JSON.parse(fs.readFileSync(path.join(dirCurso, 'RECORDS.json'), 'utf8'));
const out = 'C:/Users/luiza/Documents/univespscraper-pearson-ocr/audit-temp/amostra-qualidade/';
const mk = (recTitle, arquivo, recursoId, sem, intervalo, attempts, notaConteudo) => {
  const r = rec.registros.find((x) => x.title.startsWith(recTitle.replace(/".*/, '')));
  if (!r || !r.file) return { erro: 'registro-sem-file ' + recTitle };
  const src = path.isAbsolute(r.file) ? r.file : path.join(dirCurso, r.file);
  const t = fs.readFileSync(src, 'utf8');
  const i = t.indexOf('\n', t.indexOf('Status:'));
  const corpo = t.slice(i + 1).trim();
  const head = [
    '# Amostra Beta pós-F8 (captura PDF, leitor Beta novo)',
    '',
    '- Disciplina: Empreendedorismo e Inovação Turma 002 (ADM270)',
    '- Semana: ' + sem,
    '- Recurso AVA: ' + recTitle + ' (mod/lti/view.php?id=' + recursoId + ')',
    '- URL de origem: https://ava.univesp.br/mod/lti/view.php?id=' + recursoId,
    '- Leitor: Beta novo (leitor.bvirtual.com.br) — captura PDF com walk F8',
    '- Extrator: univespscraper integration/pearson-ocr-master, commit 136a356',
    '- Corrida: run12 (2026-12-03, ' + rec.runId + ')',
    '- Status da extração: ' + r.status + ' — ' + r.chars + ' caracteres, ' + r.detail,
    '- Intervalo declarado pelo AVA: não declarado no título; a janela é a que o PRÓPRIO livro atribui à unidade no sumário (TOC), com início no pouso do LTI e fim na fronteira confirmada',
    '- Intervalo extraído: ' + intervalo,
    '- Attempts sanitizados do walk (fonte: sonda isolada v8/v11, reproduzidos na run12): ' + attempts,
    '- Sanitização: sem token/senha nos attempts; conteúdo acadêmico UNIVESP — amostra TEMPORÁRIA de auditoria, remover após avaliação',
    notaConteudo,
    '',
    '## Conteúdo acadêmico extraído',
    '',
    corpo,
    '',
  ].filter(Boolean).join('\n');
  fs.writeFileSync(out + arquivo, head);
  return { ok: arquivo, chars: corpo.length };
};
const r1 = mk(
  'S1 - Texto-base - Empreendedorismo (Leia a Unidade 1 "Empreendedorismo")',
  'amostra-beta-adm270-s1-unidade1.md', 263475, 'Semana 1',
  'páginas 1-28 (28 páginas; pouso do LTI na p.1; fronteira p.29 navegada e confirmada no sumário)',
  'pagina-lida | tela-selecao=selecao-ids-reais | formato=pdf | leitor-preferido=beta | selecionar-beta=id:pdf-novo | dialogo-continuar=pagina-atual | sumario-entradas=22 | localizar=unidade-numerica | referencia-pre-salto=ok | navegar-sumario=ok | pagina-inicial=1 | fronteira=29 navegacao-confirmada | paginas-extraidas=28 sem-texto=0 parada=fim-do-capitulo | camada=dom status=integral sequencia=ausentes=0,duplicadas=false fronteira=alcancada',
  null,
);
const r2 = mk(
  'S2 - Texto-base - Empreendedorismo (Leia a Unidade 2)',
  'amostra-beta-adm270-s2-unidade2.md', 263486, 'Semana 2',
  'páginas 29-66 (38 páginas; pouso do LTI na p.29; fronteira p.67 navegada e confirmada no sumário)',
  'pagina-lida | tela-selecao=selecao-ids-reais | formato=pdf | leitor-preferido=beta | selecionar-beta=id:pdf-novo | dialogo-continuar=pagina-atual | sumario-entradas=22 | localizar=unidade-dividida-no-sumario inicio=primeira (partes=2) | referencia-pre-salto=ok | navegar-sumario=ok | pagina-inicial=29 | fronteira=67 navegacao-confirmada | paginas-extraidas=38 sem-texto=0 parada=fim-do-capitulo | camada=dom status=integral sequencia=ausentes=0,duplicadas=false fronteira=alcancada',
  '- Observação de conteúdo: a janela 29-66 é a que o sumário do PRÓPRIO livro atribui à entrada "Unidade 2" (unidade dividida em 2 partes; a 1ª parte começa na p.29) e coincide com o pouso do LTI (p.29). As páginas 29-~41 contêm o fechamento editorial da Unidade 1 (restante do Quadro 1.6 + exercícios de fixação) — o título grande "Unidade 2" aparece ~p.42. A janela segue a divisão do livro, não o rótulo do recurso no AVA.',
);
console.log(JSON.stringify([r1, r2]));
