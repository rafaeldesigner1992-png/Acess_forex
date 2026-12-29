// BTC M5 SuperTrend(12,2) a favor da EMA150. Regras do usuario, fixadas antes do resultado. Execucao em M1.
// Sinal: SuperTrend muda de lado no fechamento M5 -> entra na abertura seguinte se fechamento do lado certo da EMA150.
// Stop 2 ATR(14), alvo 1,5 ATR, stop na entrada apos 0,56x o stop, 1 posicao, lote 0,03, entradas 18:00-12:00 Brasilia.
// Principal: nao fecha no sinal contrario. Aprovacao: liquido > 0 (spread 6,4) em 2022-2023 E em 2024-2026.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile), DIA = 86400000, M5 = 300000, USD = 0.03;
const D0 = Date.parse('2022-01-01'), FIM = Date.parse('2026-12-29'), INI = D0 - 10 * DIA;
const m = new Map();
for (let a = INI; a < FIM; a += 30 * DIA) {
  const de = new Date(a).toISOString().slice(0, 10), ate = new Date(Math.min(a + 30 * DIA, FIM)).toISOString().slice(0, 10); let ok = false;
  for (let t = 0; t < 4 && !ok; t++) { try { const dir = mkdtempSync(join(tmpdir(), 'duka-')); await run('npx', ['--yes', 'dukascopy-node', '-i', 'btcusd', '-from', de, '-to', ate, '-t', 'm1', '-f', 'csv', '-dir', dir], { timeout: 600000, maxBuffer: 1 << 26 }); const f = readdirSync(dir).find((x) => x.endsWith('.csv')); if (f) { for (const l of readFileSync(join(dir, f), 'utf8').trim().split(/\r?\n/).slice(1)) { const p = l.split(','); m.set(+p[0], { t: +p[0], o: +p[1], h: +p[2], l: +p[3], c: +p[4] }); } ok = true; } } catch { console.log(`${de}: falha ${t + 1}`); } }
  if (!ok) throw new Error(`sem dados ${de}`);
}
const s = [...m.values()].sort((x, y) => x.t - y.t);
console.log(`RES DADOS: ${s.length} velas M1, ate ${new Date(s.at(-1).t).toISOString()}`);
const c = []; for (let i = 0; i < s.length; i++) { const x = s[i], t = x.t - (x.t % M5); let k = c.at(-1); if (!k || k.t !== t) c.push((k = { t, o: x.o, h: x.h, l: x.l, c: x.c, i })); else { k.h = Math.max(k.h, x.h); k.l = Math.min(k.l, x.l); k.c = x.c; } }
const atrN = (p) => { const r = [c[0].h - c[0].l]; for (let i = 1; i < c.length; i++) r.push((r[i - 1] * (p - 1) + Math.max(c[i].h - c[i].l, Math.abs(c[i].h - c[i - 1].c), Math.abs(c[i].l - c[i - 1].c))) / p); return r; };
const atr = atrN(14), a12 = atrN(12);
const ema = [c[0].c]; for (let i = 1; i < c.length; i++) ema.push(ema[i - 1] + (2 / 151) * (c[i].c - ema[i - 1]));
const sinal = new Map(); let up = 0, dn = 0, lado = 1;
for (let i = 1; i < c.length - 1; i++) {
  const hl = (c[i].h + c[i].l) / 2, bu = hl + 2 * a12[i], bl = hl - 2 * a12[i], antes = lado;
  if (i === 1) { up = bu; dn = bl; } else { up = bu < up || c[i - 1].c > up ? bu : up; dn = bl > dn || c[i - 1].c < dn ? bl : dn; }
  if (lado < 0 && c[i].c > up) { lado = 1; dn = bl; } else if (lado > 0 && c[i].c < dn) { lado = -1; up = bu; }
  if (lado !== antes && i > 500) sinal.set(c[i + 1].i, { dir: lado, atr: atr[i], favor: lado * (c[i].c - ema[i]) > 0 });
}
function simular(sp, fechaContrario) {
  const ops = []; let pos = null;
  const fechar = (px, t, motivo) => { ops.push({ t, v: (pos.dir * (px - pos.ent) - sp) * USD, motivo, risco: 2 * pos.atr * USD }); pos = null; };
  for (let j = 0; j < s.length; j++) {
    const x = s[j]; if (x.t < D0) continue;
    const g = sinal.get(j), h = new Date(x.t - 3 * 3600000).getUTCHours();
    if (g && pos && fechaContrario && g.dir !== pos.dir) fechar(x.o, x.t, 'contrario');
    if (g && !pos && g.favor && (h >= 18 || h < 12)) pos = { dir: g.dir, ent: x.o, atr: g.atr, stop: x.o - g.dir * 2 * g.atr, alvo: x.o + g.dir * 1.5 * g.atr };
    if (!pos) continue;
    const dr = pos.dir, pior = dr > 0 ? x.l : x.h, melhor = dr > 0 ? x.h : x.l;
    if (dr * (pior - pos.stop) <= 0) fechar(dr * (x.o - pos.stop) < 0 ? x.o : pos.stop, x.t, pos.stop === pos.ent ? 'zero a zero' : 'stop');
    else if (dr * (melhor - pos.alvo) >= 0) fechar(pos.alvo, x.t, 'alvo');
    else if (dr * (melhor - pos.ent) >= 0.56 * 2 * pos.atr) pos.stop = pos.ent;
  }
  return ops;
}
const resumo = (L) => { let ac = 0, pico = 0, dd = 0, g = 0, p = 0; for (const o of L) { ac += o.v; pico = Math.max(pico, ac); dd = Math.max(dd, pico - ac); if (o.v > 0) g += o.v; else p -= o.v; } return `n=${L.length} acerto=${((100 * L.filter((o) => o.v > 0).length) / (L.length || 1)).toFixed(1)}% total=${ac.toFixed(0)} media=${(ac / (L.length || 1)).toFixed(3)} fatorLucro=${(g / (p || 1)).toFixed(2)} piorQueda=${dd.toFixed(0)}`; };
for (const [nome, sp, fc] of [['principal', 6.4, false], ['semSpread', 0, false], ['fechaContrario', 6.4, true]]) {
  const ops = simular(sp, fc);
  console.log(`RES ${nome} total: ${resumo(ops)}`);
  console.log(`RES ${nome} 2022-23: ${resumo(ops.filter((o) => o.t < Date.parse('2024-01-01')))}`);
  console.log(`RES ${nome} 2024-26: ${resumo(ops.filter((o) => o.t >= Date.parse('2024-01-01')))}`);
  if (nome === 'principal') {
    for (let a = 2022; a <= 2026; a++) console.log(`RES ano ${a}: ${resumo(ops.filter((o) => new Date(o.t).getUTCFullYear() === a))}`);
    for (const mo of ['alvo', 'stop', 'zero a zero']) console.log(`RES saida ${mo}: ${ops.filter((o) => o.motivo === mo).length}`);
    const r = ops.map((o) => o.risco).sort((a, b) => a - b); console.log(`RES risco mediano US$${r[r.length >> 1].toFixed(2)} custo por operacao US$${(6.4 * USD).toFixed(2)}`);
    for (const banca of [31, 500, 1000]) { let b = banca, k = 0; for (const o of ops) { b += o.v; k++; if (b <= 0) break; } console.log(`RES banca ${banca}: ${b <= 0 ? `zera em ${new Date(ops[k - 1].t).toISOString().slice(0, 10)} apos ${k}` : `termina em ${b.toFixed(0)}`}`); }
  }
}
