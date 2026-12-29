// US30: varredura de liquidez antes da abertura. REGRAS FIXADAS ANTES DO RESULTADO.
// Faixa: Londres 08:00 ate 08:30 NY. Janela pre-abertura: 08:30-09:30 NY. Varredura = preco passar da maxima/minima da faixa na janela.
// A (antes da varredura): as 08:30, se o preco esta dentro, opera rumo ao lado MAIS PERTO; alvo = extremo+2 pts, stop = mesma distancia; sai 09:30.
// B (inicio da reversao): 1a varredura; 1o fechamento M1 de volta para dentro antes das 09:30 -> entra contra; stop no extremo da varredura; alvo 3R (e 2R); sai 4h apos a abertura.
// Spread 1,0; ignora risco < 3 pts; stop e alvo na mesma vela = stop. Aprovacao: media liquida>0 em 2022-23 E 2024-26 E > percentil 95 de 500 aleatorios.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile), DIA = 86400000, M = 60000, SP = 1.0;
const D0 = Date.parse('2022-01-01'), CORTE = Date.parse('2024-01-01'), FIM = Date.parse('2026-12-29'), INI = D0 - 10 * DIA;
const m = new Map();
for (let a = INI; a < FIM; a += 30 * DIA) {
  const de = new Date(a).toISOString().slice(0, 10), ate = new Date(Math.min(a + 30 * DIA, FIM)).toISOString().slice(0, 10); let ok = false;
  for (let t = 0; t < 4 && !ok; t++) { try { const dir = mkdtempSync(join(tmpdir(), 'duka-')); await run('npx', ['--yes', 'dukascopy-node', '-i', 'usa30idxusd', '-from', de, '-to', ate, '-t', 'm1', '-f', 'csv', '-dir', dir], { timeout: 600000, maxBuffer: 1 << 26 }); const f = readdirSync(dir).find((x) => x.endsWith('.csv')); if (f) { for (const l of readFileSync(join(dir, f), 'utf8').trim().split(/\r?\n/).slice(1)) { const p = l.split(','); m.set(+p[0], { t: +p[0], o: +p[1], h: +p[2], l: +p[3], c: +p[4] }); } ok = true; } } catch { console.log(`${de}: falha ${t + 1}`); } }
  if (!ok) throw new Error(`sem dados ${de}`);
}
const s = [...m.values()].sort((x, y) => x.t - y.t);
const fmt = {};
function utc(dia, h, mi, tz) { const g = dia + h * 3600000 + mi * M; fmt[tz] ??= new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); const p = Object.fromEntries(fmt[tz].formatToParts(new Date(g)).map((x) => [x.type, x.value])); return g - (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - g); }
const idx = (t) => { let lo = 0, hi = s.length; while (lo < hi) { const x = (lo + hi) >> 1; if (s[x].t < t) lo = x + 1; else hi = x; } return lo; };
const dias = [];
for (let d = D0; d < FIM; d += DIA) {
  const wd = new Date(d).getUTCDay(); if (wd === 0 || wd === 6) continue;
  const lon = utc(d, 8, 0, 'Europe/London'), ini = utc(d, 8, 30, 'America/New_York'), ab = utc(d, 9, 30, 'America/New_York');
  const i = idx(ini), j = idx(ab); if (j >= s.length || s[j].t - ab > 5 * M || j - i < 45) continue;
  let h = -Infinity, l = Infinity, n = 0; for (let k = idx(lon); k < i; k++) { h = Math.max(h, s[k].h); l = Math.min(l, s[k].l); n++; }
  if (n < 120 || h <= l) continue;
  dias.push({ d, ini, ab, i, j, h, l });
}
function sair(k0, dir, ent, stop, alvo, fim, mesma = false) {
  let ult = ent;
  for (let k = k0; k < s.length && s[k].t < fim; k++) { const x = s[k]; ult = x.c; if (dir > 0 ? x.l <= stop : x.h >= stop) return dir * (stop - ent); if ((k > k0 || mesma) && (dir > 0 ? x.h >= alvo : x.l <= alvo)) return dir * (alvo - ent); }
  return dir * (ult - ent);
}
let semente = 7; const rnd = () => ((semente = (semente * 48271) % 2147483647) / 2147483647);
const med = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const resumo = (L) => `n=${L.length} acerto=${((100 * L.filter((o) => o.r > 0).length) / (L.length || 1)).toFixed(1)}% media=${med(L.map((o) => o.r)).toFixed(3)}R total=${L.reduce((a, o) => a + o.r, 0).toFixed(1)}R`;
// frequencia
let nada = 0, alta = 0, baixa = 0, ambas = 0, dentro = 0, perto = 0, esperado = 0, nenhum = 0;
const depois = { alta: [], baixa: [] };
for (const D of dias) {
  let a = false, b = false; for (let k = D.i; k < D.j; k++) { if (s[k].h > D.h) a = true; if (s[k].l < D.l) b = true; }
  if (a && b) ambas++; else if (a) alta++; else if (b) baixa++; else nada++;
  const h1 = idx(D.ab + 60 * M) - 1, v = s[h1].c - s[D.j].o;
  if (a && !b) depois.alta.push(v < 0 ? 1 : 0); if (b && !a) depois.baixa.push(v > 0 ? 1 : 0);
  const p = s[D.i].o; if (p < D.h && p > D.l) { const up = D.h - p, dn = p - D.l, lado = up <= dn ? 1 : -1; let prim = 0; for (let k = D.i; k < D.j && !prim; k++) { const x = s[k].h > D.h, y = s[k].l < D.l; if (x && !y) prim = 1; else if (y && !x) prim = -1; } if (!prim) nenhum++; else { dentro++; if (prim === lado) perto++; esperado += Math.max(up, dn) / (up + dn); } }
}
const pc = (x, y) => ((100 * x) / y).toFixed(1);
console.log(`RES dias=${dias.length} ate ${new Date(dias.at(-1).d).toISOString().slice(0, 10)}`);
console.log(`RES varredura na janela: so maxima ${pc(alta, dias.length)}% | so minima ${pc(baixa, dias.length)}% | as duas ${pc(ambas, dias.length)}% | nenhuma ${pc(nada, dias.length)}%`);
console.log(`RES lado varrido primeiro foi o mais perto: ${pc(perto, dentro)}% (acaso pela distancia preveria ${pc(esperado, dentro)}%) n=${dentro} semVarredura=${nenhum}`);
console.log(`RES apos varrer so a maxima, 1a hora caiu: ${(100 * med(depois.alta)).toFixed(1)}% n=${depois.alta.length}; apos varrer so a minima, 1a hora subiu: ${(100 * med(depois.baixa)).toFixed(1)}% n=${depois.baixa.length}`);
function opsA() { const ops = []; for (const D of dias) { const p = s[D.i].o; if (!(p < D.h && p > D.l)) continue; const dir = D.h - p <= p - D.l ? 1 : -1, alvo = dir > 0 ? D.h + 2 : D.l - 2, risco = dir * (alvo - p); if (risco < 3 * SP) continue; ops.push({ D, k: D.i, dir, risco, rr: 1, fim: D.ab, r: (sair(D.i, dir, p, p - dir * risco, alvo, D.ab, true) - SP) / risco }); } return ops; }
function opsB(rr) { const ops = []; for (const D of dias) { let lado = 0, ext = 0; for (let k = D.i; k < D.j - 1; k++) { const x = s[k]; if (!lado) { const a = x.h > D.h, b = x.l < D.l; if (a === b) continue; lado = a ? 1 : -1; ext = a ? x.h : x.l; } else ext = lado > 0 ? Math.max(ext, x.h) : Math.min(ext, x.l); if (x.c < D.h && x.c > D.l) { const ent = s[k + 1].o, dir = -lado, risco = dir * (ent - ext); if (risco >= 3 * SP) { const fim = D.ab + 240 * M; ops.push({ D, k: k + 1, dir, risco, rr, fim, r: (sair(k + 1, dir, ent, ext, ent + dir * rr * risco, fim, true) - SP) / risco }); } break; } } } return ops; }
for (const [nome, ops] of [['A antes da varredura', opsA()], ['B reversao alvo 3R', opsB(3)], ['B reversao alvo 2R', opsB(2)]]) {
  const rand = []; for (let z = 0; z < 500; z++) rand.push(med(ops.map((o) => { const k = o.D.i + (nome[0] === 'A' ? 0 : Math.floor(rnd() * (o.D.j - o.D.i))), dir = nome[0] === 'A' ? (rnd() < 0.5 ? 1 : -1) : o.dir, e = s[k].o; return (sair(k, dir, e, e - dir * o.risco, e + dir * o.rr * o.risco, o.fim, true) - SP) / o.risco; })));
  const A = ops.filter((o) => o.D.d < CORTE), B = ops.filter((o) => o.D.d >= CORTE), x = med(ops.map((o) => o.r)), perc = (100 * rand.filter((v) => v < x).length) / rand.length;
  console.log(`RES === ${nome} === ${med(A.map((o) => o.r)) > 0 && med(B.map((o) => o.r)) > 0 && perc > 95 ? 'APROVADA' : 'REPROVADA'}`);
  console.log(`RES ${nome} total: ${resumo(ops)} riscoMediano=${ops.map((o) => o.risco).sort((a, b) => a - b)[ops.length >> 1].toFixed(1)}pts`);
  console.log(`RES ${nome} 2022-23: ${resumo(A)}`); console.log(`RES ${nome} 2024-26: ${resumo(B)}`);
  console.log(`RES ${nome} aleatorio media=${med(rand).toFixed(3)}R percentil=${perc.toFixed(1)}`);
  for (let a = 2022; a <= 2026; a++) console.log(`RES ${nome} ${a}: ${resumo(ops.filter((o) => new Date(o.D.d).getUTCFullYear() === a))}`);
}
