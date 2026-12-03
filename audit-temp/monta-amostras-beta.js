const fs = require('fs');
const path = require('path');
const run = 'C:/Users/luiza/Documents/univesp-f8-run12';
const dirCurso = path.join(run, 'ADM270 Empreendedorismo e Inovação Turma 002');
const rec = JSON.parse(fs.readFileSync(path.join(dirCurso, 'RECORDS.json'), 'utf8'));
const out = 'C:/Users/luiza/Documents/univespscraper-pearson-ocr/audit-temp/amostra-qualidade/';
const mk = (recTitle, arquivo, recursoId, sem) => {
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
    '- Sanitização: sem token/senha nos attempts; conteúdo acadêmico UNIVESP — amostra TEMPORÁRIA de auditoria, remover após avaliação',
    '',
    '## Conteúdo acadêmico extraído',
    '',
    corpo,
    '',
  ].join('\n');
  fs.writeFileSync(out + arquivo, head);
  return { ok: arquivo, chars: corpo.length };
};
const r1 = mk('S1 - Texto-base - Empreendedorismo (Leia a Unidade 1 "Empreendedorismo")', 'amostra-beta-adm270-s1-unidade1.md', 263475, 'Semana 1');
const r2 = mk('S2 - Texto-base - Empreendedorismo (Leia a Unidade 2)', 'amostra-beta-adm270-s2-unidade2.md', 263486, 'Semana 2');
console.log(JSON.stringify([r1, r2]));
