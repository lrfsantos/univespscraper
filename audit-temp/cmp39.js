const fs = require('fs');
const load = (p) => JSON.parse(fs.readFileSync(p, 'utf8')).registros;
const a3 = load('C:/Users/luiza/Documents/univesp-f8-run3/ADM270 Empreendedorismo e Inovação Turma 002/RECORDS.json');
const a9 = load('C:/Users/luiza/Documents/univesp-f8-run9/ADM270 Empreendedorismo e Inovação Turma 002/RECORDS.json');
const m3 = new Map(a3.map(x => [x.title, x]));
const m9 = new Map(a9.map(x => [x.title, x]));
const st = (a) => { const s = {}; for (const x of a) s[x.status] = (s[x.status] || 0) + 1; return s; };
console.log('STATUS run3=' + JSON.stringify(st(a3)));
console.log('STATUS run9=' + JSON.stringify(st(a9)));
console.log('== MUDARAM ==');
for (const [t, x9] of m9) { const x3 = m3.get(t); if (!x3) { console.log('NOVO: ' + t); continue; } if (x9.status !== x3.status) console.log(x3.status + ' -> ' + x9.status + ' | ' + t.slice(0, 65)); }
for (const [t, x3] of m3) { if (!m9.get(t)) console.log('SAIU: ' + t); }
console.log('== FALHAS run9 (detalhe/attempts) ==');
for (const x of a9) { if (x.status !== 'integral' && x.status !== 'partial') console.log('[' + x.status + '] ' + x.title.slice(0, 55) + ' | detail=' + String(x.detail).slice(0, 90)); }
