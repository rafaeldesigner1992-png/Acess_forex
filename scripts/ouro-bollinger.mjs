// Ouro M5, volta para dentro de Bollinger(14,2). Regras do usuario, fixadas antes do resultado. Execucao em M1.
// Sinal: fechamento anterior fora da banda e atual dentro -> entra na abertura seguinte. Stop 1,5 ATR(14), alvo 3 ATR,
// stop na entrada apos +1,5 ATR, sinal contrario fecha e inverte, 1 posicao, lote 0,05 (US$5 por US$1), para o dia (Brasilia) em -US$50.
// Aprovacao: liquido > 0 (spread 0,30) em 2022-2023 E em 2024-2026.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile), DIA = 86400000, M5 = 300000, USD = 5, LIM = 50;
const D0 = Date.parse('2022-01-01'), FIM = Date.parse('2026-12-28'), INI = D0 - 10 * DIA;
const m = new Map();
for (let a = INI; a < FIM; a += 30 * DIA) {
  const de = new Date(a).toISOString().slice(0, 10), ate = new Date(Math.min(a + 30 * DIA, FIM)).toISOString().slice(0, 10); let ok = false;
  for (let t = 0; t < 4 && !ok; t++) { try { const dir = mkdtempSync(join(tmpdir(), 'duka-')); await run('npx', ['--yes', 'dukascopy-node', '-i', 'xauusd', '-from', de, '-to', ate, '-t', 'm1', '-f', 'csv', '-dir', dir], { timeout: 600000, maxBuffer: 1 << 26 }); const f = readdirSync(dir).find((x) => x.endsWith('.csv')); if (f) { for (const l of readFileSync(join(dir, f), 'utf8').trim().split(/\r?\n/).slice(1)) { const p = l.split(','); m.set(+p[0], { t: +p[0], o: +p[1], h: +p[2], l: +p[3], c: +p[4] }); } ok = true; } } catch { console.log(`${de}: falha ${t + 1}`); } }
  if (!ok) throw new Error(`sem dados ${de}`);
}
const s = [...m.values()].sort((x, y) => x.t - y.t);
console.log(`RES DADOS: ${s.length} velas M1, ate ${new Date(s.at(-1).t).toISOString()}`);
const c = []; for (let i = 0; i < s.length; i++) { const x = s[i], t = x.t - (x.t % M5); let k = c.at(-1); if (!k || k.t !== t) c.push((k = { t, o: x.o, h: x.h, l: x.l, c: x.c, i })); else { k.h = Math.max(k.h, x.h); k.l = Math.min(k.l, x.l); k.c = x.c; } }
const atr = [c[0].h - c[0].l]; for (let i = 1; i < c.length; i++) atr.push((atr[i - 1] * 13 + Math.max(c[i].h - c[i].l, Math.abs(c[i].h - c[i - 1].c), Math.abs(c[i].l - c[i - 1].c))) / 14);
const banda = c.map((_, i) => { if (i < 13) return null; let soma = 0, q = 0; for (let k = i - 13; k <= i; k++) { soma += c[k].c; q += c[k].c ** 2; } const me = soma / 14, dp = Math.sqrt(Math.max(0, q / 14 - me * me)); return { a: me + 2 * dp, b: me - 2 * dp }; });
const sinal = new Map(); // indice M1 da abertura seguinte -> {dir, atr}
for (let i = 14; i < c.length - 1; i++) { const p = banda[i - 1], n = banda[i]; const dir = c[i - 1].c < p.b && c[i].c >= n.b ? 1 : c[i - 1].c > p.a && c[i].c <= n.a ? -1 : 0; if (dir) sinal.set(c[i + 1].i, { dir, atr: atr[i] }); }
function simular(sp) {
  const ops = []; let pos = null, dia = 0, pnlDia = 0, bloqueios = 0, bloqueado = false;
  const fechar = (px, t, motivo) => { const v = (pos.dir * (px - pos.ent) - sp) * USD; ops.push({ t, v, motivo, risco: 1.5 * pos.atr * USD }); pnlDia += v; pos = null; if (pnlDia <= -LIM + 1e-6 && !bloqueado) { bloqueado = true; bloqueios++; } };
  for (let j = 0; j < s.length; j++) {
    const x = s[j]; if (x.t < D0) continue;
    const d = Math.floor((x.t - 3 * 3600000) / DIA); if (d !== dia) { dia = d; pnlDia = 0; bloqueado = false; }
    const g = sinal.get(j);
    if (g && pos && g.dir !== pos.dir) fechar(x.o, x.t, 'contrario');
    if (g && !pos && !bloqueado) pos = { dir: g.dir, ent: x.o, atr: g.atr, stop: x.o - g.dir * 1.5 * g.atr, alvo: x.o + g.dir * 3 * g.atr };
    if (!pos) continue;
    const dr = pos.dir, lim = pos.ent - dr * ((LIM + pnlDia) / USD - sp), stop = dr > 0 ? Math.max(pos.stop, lim) : Math.min(pos.stop, lim);
    const pior = dr > 0 ? x.l : x.h, melhor = dr > 0 ? x.h : x.l;
    if (dr * (pior - stop) <= 0) { const px = dr * (x.o - stop) < 0 ? x.o : stop; fechar(px, x.t, stop === lim && lim !== pos.stop ? 'limite do dia' : pos.stop === pos.ent ? 'zero a zero' : 'stop'); }
    else if (dr * (melhor - pos.alvo) >= 0) fechar(pos.alvo, x.t, 'alvo');
    else if (dr * (melhor - pos.ent) >= 1.5 * pos.atr) pos.stop = pos.ent;
  }
  return { ops, bloqueios };
}
const resumo = (L) => { let ac = 0, pico = 0, dd = 0, g = 0, p = 0; for (const o of L) { ac += o.v; pico = Math.max(pico, ac); dd = Math.max(dd, pico - ac); if (o.v > 0) g += o.v; else p -= o.v; } return `n=${L.length} acerto=${((100 * L.filter((o) => o.v > 0).length) / (L.length || 1)).toFixed(1)}% total=${ac.toFixed(0)} media=${(ac / (L.length || 1)).toFixed(2)} fatorLucro=${(g / (p || 1)).toFixed(2)} piorQueda=${dd.toFixed(0)}`; };
for (const sp of [0.3, 0.2, 0]) {
  const { ops, bloqueios } = simular(sp);
  console.log(`RES spread ${sp} total: ${resumo(ops)} diasBloqueados=${bloqueios}`);
  console.log(`RES spread ${sp} 2022-23: ${resumo(ops.filter((o) => o.t < Date.parse('2024-01-01')))}`);
  console.log(`RES spread ${sp} 2024-26: ${resumo(ops.filter((o) => o.t >= Date.parse('2024-01-01')))}`);
  if (sp === 0.3) {
    for (let a = 2022; a <= 2026; a++) console.log(`RES ano ${a}: ${resumo(ops.filter((o) => new Date(o.t).getUTCFullYear() === a))}`);
    for (const mo of ['alvo', 'stop', 'zero a zero', 'contrario', 'limite do dia']) console.log(`RES saida ${mo}: ${ops.filter((o) => o.motivo === mo).length}`);
    const r = ops.map((o) => o.risco).sort((a, b) => a - b); console.log(`RES risco mediano por operacao US$${r[r.length >> 1].toFixed(2)}`);
    for (const banca of [31, 500, 1000]) { let b = banca, k = 0; for (const o of ops) { b += o.v; k++; if (b <= 0) break; } console.log(`RES banca ${banca}: ${b <= 0 ? `zera apos ${k} operacoes em ${new Date(ops[k - 1].t).toISOString().slice(0, 10)}` : `termina em ${b.toFixed(0)}`}`); }
  }
}
