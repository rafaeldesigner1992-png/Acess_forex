// Abertura US30 / JP225 (aula "Estruturacao de Preco") + ouro nas mesmas aberturas. REGRAS FIXADAS ANTES DE VER O RESULTADO.
// Abertura: US30 09:30 Nova York; JP225 09:00 Toquio. Londres: 08:00-16:30 (US30: do dia ate a abertura; JP225: ultima sessao anterior).
// Regiao: posicao do preco de abertura na faixa de Londres: >=0.75 so venda; <=0.25 so compra; meio nao opera.
// Entrada: 1o FVG M1 a favor, formado apos a abertura; ordem limite na borda; preenchida ate 60 min. Stop: extremo da vela do meio do FVG.
// Alvo 3R; saida a mercado 4h apos a abertura; stop e alvo na mesma vela = stop. 1 op/dia. Ignora risco < 3x spread.
// Aprovacao: R liquido medio > 0 em 2022-2023 E em 2024-2026, E acima do percentil 95 de 500 entradas aleatorias (mesmo dia, direcao e risco).
// Secundario (so descritivo): zero a zero apos 1R; sem filtro de regiao; spread em dobro.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile), DIA = 86400000, M = 60000;
const D0 = Date.parse('2022-01-01'), CORTE = Date.parse('2024-01-01'), FIM = Date.parse('2026-12-25'), INI = D0 - 10 * DIA;
const SP = { usa30idxusd: 1.0, jpnidxjpy: 3.4, xauusd: 0.3 };
async function baixar(id) {
  const m = new Map();
  for (let a = INI; a < FIM; a += 30 * DIA) {
    const de = new Date(a).toISOString().slice(0, 10), ate = new Date(Math.min(a + 30 * DIA, FIM)).toISOString().slice(0, 10); let ok = false;
    for (let t = 0; t < 4 && !ok; t++) { try { const dir = mkdtempSync(join(tmpdir(), 'duka-')); await run('npx', ['--yes', 'dukascopy-node', '-i', id, '-from', de, '-to', ate, '-t', 'm1', '-f', 'csv', '-dir', dir], { timeout: 600000, maxBuffer: 1 << 26 }); const f = readdirSync(dir).find((x) => x.endsWith('.csv')); if (f) { for (const l of readFileSync(join(dir, f), 'utf8').trim().split(/\r?\n/).slice(1)) { const p = l.split(','); m.set(+p[0], { t: +p[0], o: +p[1], h: +p[2], l: +p[3], c: +p[4] }); } ok = true; } } catch { console.log(`${id} ${de}: falha ${t + 1}`); } }
    if (!ok) throw new Error(`sem dados ${id} ${de}`);
  }
  const s = [...m.values()].sort((x, y) => x.t - y.t); console.log(`RES DADOS ${id}: ${s.length} velas, ${new Date(s[0].t).toISOString().slice(0, 10)} a ${new Date(s.at(-1).t).toISOString().slice(0, 10)}, ultimo ${s.at(-1).c}`); return s;
}
const fmt = {};
function utc(dia, h, mi, tz) {
  const g = dia + h * 3600000 + mi * M; fmt[tz] ??= new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const p = Object.fromEntries(fmt[tz].formatToParts(new Date(g)).map((x) => [x.type, x.value]));
  return g - (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - g);
}
const idx = (a, t) => { let lo = 0, hi = a.length; while (lo < hi) { const x = (lo + hi) >> 1; if (a[x].t < t) lo = x + 1; else hi = x; } return lo; };
const faixaLondres = (s, ini, fim) => { let h = -Infinity, l = Infinity, n = 0; for (let i = idx(s, ini); i < s.length && s[i].t < fim; i++) { if (s[i].h > h) h = s[i].h; if (s[i].l < l) l = s[i].l; n++; } return n >= 60 ? { h, l } : null; };
function sessoes(s, tipo) {
  const out = [];
  for (let d = D0; d < FIM; d += DIA) {
    const ab = tipo === 'EUA' ? utc(d, 9, 30, 'America/New_York') : utc(d, 9, 0, 'Asia/Tokyo');
    const wd = new Date(d).getUTCDay(); if (wd === 0 || wd === 6) continue;
    const i = idx(s, ab); if (i >= s.length || s[i].t - ab > 5 * M) continue;
    let fx = null;
    if (tipo === 'EUA') fx = faixaLondres(s, utc(d, 8, 0, 'Europe/London'), ab);
    else for (let k = 1; k <= 4 && !fx; k++) { const e = d - k * DIA, w = new Date(e).getUTCDay(); if (w === 0 || w === 6) continue; fx = faixaLondres(s, utc(e, 8, 0, 'Europe/London'), utc(e, 16, 30, 'Europe/London')); }
    if (!fx || fx.h <= fx.l) continue;
    out.push({ ab, i, pos: (s[i].o - fx.l) / (fx.h - fx.l) });
  }
  return out;
}
function sair(s, j, dir, ent, risco, fim, be, mesma) {
  let stop = ent - dir * risco; const alvo = ent + dir * 3 * risco; let ult = ent;
  for (let k = j; k < s.length && s[k].t < fim; k++) {
    const x = s[k]; ult = x.c;
    if (dir > 0 ? x.l <= stop : x.h >= stop) return (dir * (stop - ent)) / risco;
    if ((k > j || mesma) && (dir > 0 ? x.h >= alvo : x.l <= alvo)) return 3;
    if (be && (k > j || mesma) && (dir > 0 ? x.h >= ent + risco : x.l <= ent - risco)) stop = ent;
  }
  return (dir * (ult - ent)) / risco;
}
function operacoes(s, ses, sp, { regiao = true, be = false } = {}) {
  const ops = [];
  for (const S of ses) {
    const dirs = !regiao ? [1, -1] : S.pos >= 0.75 ? [-1] : S.pos <= 0.25 ? [1] : [];
    if (!dirs.length) continue;
    const lim = S.ab + 60 * M; let fvg = null;
    for (let k = S.i + 2; k < s.length && s[k].t < lim; k++) {
      if (fvg) { const x = s[k]; if (fvg.dir > 0 ? x.l <= fvg.nivel : x.h >= fvg.nivel) { ops.push({ S, j: k, dir: fvg.dir, ent: fvg.nivel, risco: fvg.risco, r: sair(s, k, fvg.dir, fvg.nivel, fvg.risco, S.ab + 240 * M, be, false) - sp / fvg.risco }); break; } continue; }
      for (const dir of dirs) {
        const gap = dir > 0 ? s[k].l > s[k - 2].h : s[k].h < s[k - 2].l; if (!gap) continue;
        const nivel = dir > 0 ? s[k].l : s[k].h, stop = dir > 0 ? s[k - 1].l : s[k - 1].h, risco = dir * (nivel - stop);
        if (risco >= 3 * sp) { fvg = { dir, nivel, risco }; break; }
      }
    }
  }
  return ops;
}
let semente = 12345; const rnd = () => ((semente = (semente * 48271) % 2147483647) / 2147483647);
const med = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const tst = (a) => { const m = med(a), v = a.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, a.length - 1); return m / Math.sqrt(v / a.length || 1); };
const resumo = (ops) => { const r = ops.map((o) => o.r); let ac = 0, pico = 0, dd = 0; for (const x of r) { ac += x; pico = Math.max(pico, ac); dd = Math.max(dd, pico - ac); } return `n=${r.length} acerto=${r.length ? ((100 * r.filter((x) => x > 0).length) / r.length).toFixed(1) : 0}% media=${med(r).toFixed(3)}R total=${ac.toFixed(1)}R t=${r.length > 1 ? tst(r).toFixed(2) : 0} piorQueda=${dd.toFixed(1)}R`; };
function testar(nome, s, ses, sp) {
  const ops = operacoes(s, ses, sp), A = ops.filter((o) => o.S.ab < CORTE), B = ops.filter((o) => o.S.ab >= CORTE);
  const medias = [];
  for (let z = 0; z < 500; z++) {
    medias.push(med(ops.map((o) => { let j, t = 0; do { j = idx(s, o.S.ab + Math.floor(rnd() * 60) * M); t++; } while ((j >= s.length || s[j].t >= o.S.ab + 60 * M) && t < 20); j = Math.min(j, s.length - 1); return sair(s, j, o.dir, s[j].o, o.risco, o.S.ab + 240 * M, false, true) - sp / o.risco; })));
  }
  const m = med(ops.map((o) => o.r)), pc = (100 * medias.filter((x) => x < m).length) / medias.length;
  const ok = med(A.map((o) => o.r)) > 0 && med(B.map((o) => o.r)) > 0 && pc > 95;
  console.log(`RES === ${nome} === dias=${ses.length} ${ok ? 'APROVADA' : 'REPROVADA'}`);
  console.log(`RES ${nome} total: ${resumo(ops)} riscoMediano=${ops.map((o) => o.risco).sort((a, b) => a - b)[ops.length >> 1]?.toFixed(1)} custoMedio=${med(ops.map((o) => sp / o.risco)).toFixed(3)}R`);
  console.log(`RES ${nome} 2022-23: ${resumo(A)}`); console.log(`RES ${nome} 2024-26: ${resumo(B)}`);
  console.log(`RES ${nome} aleatorio: media=${med(medias).toFixed(3)}R percentil=${pc.toFixed(1)}`);
  for (let a = 2022; a <= 2026; a++) console.log(`RES ${nome} ${a}: ${resumo(ops.filter((o) => new Date(o.S.ab).getUTCFullYear() === a))}`);
  console.log(`RES ${nome} zeroAzero: ${resumo(operacoes(s, ses, sp, { be: true }))}`);
  console.log(`RES ${nome} semRegiao: ${resumo(operacoes(s, ses, sp, { regiao: false }))}`);
  console.log(`RES ${nome} spreadDobro: ${resumo(operacoes(s, ses, 2 * sp))}`);
}
const us = await baixar('usa30idxusd'), jp = await baixar('jpnidxjpy'), au = await baixar('xauusd');
const sUS = sessoes(us, 'EUA'), sJP = sessoes(jp, 'JAPAO'), auUS = sessoes(au, 'EUA'), auJP = sessoes(au, 'JAPAO');
testar('US30', us, sUS, SP.usa30idxusd); testar('JP225', jp, sJP, SP.jpnidxjpy);
testar('OURO-abertura-EUA', au, auUS, SP.xauusd); testar('OURO-abertura-Japao', au, auJP, SP.xauusd);
// Ouro: descricao do que acontece nas aberturas. Chama atencao so se |t|>=2 com o mesmo sinal nos dois periodos.
const px = (s, t) => { const i = idx(s, t) - 1; return i >= 0 && t - s[i].t <= 10 * M ? s[i].c : null; };
const amp = (s, a, b) => { let h = -Infinity, l = Infinity; for (let i = idx(s, a); i < s.length && s[i].t < b; i++) { h = Math.max(h, s[i].h); l = Math.min(l, s[i].l); } return h > l ? h - l : null; };
for (const [nome, ses, ind, sInd, hLon] of [['EUA', auUS, 'US30', us, 'EUA'], ['Japao', auJP, 'JP225', jp, 'JAPAO']]) {
  for (const [per, a, b] of [['2022-23', D0, CORTE], ['2024-26', CORTE, FIM]]) {
    const L = ses.filter((S) => S.ab >= a && S.ab < b);
    const horas = []; for (let t = a; t < b; t += 3600000) { const v = amp(au, t, t + 3600000); if (v) horas.push(v / au[idx(au, t)].o); }
    const r1 = L.map((S) => { const v = amp(au, S.ab, S.ab + 60 * M); return v ? v / au[S.i].o : null; }).filter(Boolean);
    console.log(`RES OURO ${nome} ${per} amplitude 1a hora: ${(100 * med(r1)).toFixed(3)}% vs hora media ${(100 * med(horas)).toFixed(3)}% (x${(med(r1) / med(horas)).toFixed(2)})`);
    const teste = (rot, f) => { const v = L.map(f).filter((x) => x !== null); console.log(`RES OURO ${nome} ${per} ${rot}: n=${v.length} acerto=${((100 * v.filter((x) => x > 0).length) / v.length).toFixed(1)}% media=${(100 * med(v)).toFixed(4)}% t=${tst(v).toFixed(2)}`); };
    const seg = (S, m1, m2, s = au) => { const p = m1 === 0 ? s[idx(s, S.ab)]?.o : px(s, S.ab + m1 * M), q = px(s, S.ab + m2 * M); return p && q ? q / p - 1 : null; };
    for (const fimM of [60, 240]) teste(`continua os 1os 15min ate ${fimM}min`, (S) => { const x = seg(S, 0, 15), y = seg(S, 15, fimM); return x && y !== null ? Math.sign(x) * y : null; });
    teste('1a hora continua o movimento desde Londres', (S) => { const d = new Date(S.ab), dia = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); const t0 = utc(hLon === 'EUA' ? dia : dia - DIA, 8, 0, 'Europe/London'); const p = px(au, t0 + M), q = au[S.i].o, y = seg(S, 0, 60); return p && y !== null && q !== p ? Math.sign(q - p) * y : null; });
    teste(`ouro segue os 1os 15min do ${ind} (15-60min)`, (S) => { const x = seg(S, 0, 15, sInd), y = seg(S, 15, 60); return x && y !== null ? Math.sign(x) * y : null; });
    teste(`ouro na mesma direcao do ${ind} nos 1os 15min`, (S) => { const x = seg(S, 0, 15, sInd), y = seg(S, 0, 15); return x && y ? Math.sign(x * y) : null; });
    teste('regra da regiao de Londres no ouro (1a hora)', (S) => { const dir = S.pos >= 0.75 ? -1 : S.pos <= 0.25 ? 1 : 0, y = seg(S, 0, 60); return dir && y !== null ? dir * y : null; });
  }
}
