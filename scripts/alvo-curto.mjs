// ALVO CURTO FIXO ("consolidacao"): TP liquido de spread = P US$ por onca, stop estrutural do SMC (alem da zona), entrada limite na borda da zona.
// Com 0,10 lote (10 oncas): P=0,20/0,30/0,50 => US$ 2/3/5 por operacao. Com 0,01 lote (1 onca): P=2/3/5 => US$ 2/3/5.
// Regras fixadas ANTES: sinais do SMC base, so Toquio/HK/Londres, spread 0,60, 96 velas M5 no maximo. 6 variantes (Bonferroni 0,05/6).
// ADOTA so se, em 2025 E 2026, >= 100 fechadas, expectativa > 0 e fator de lucro >= 1,15, e p (bootstrap, expectativa <= 0) < 0,05/6 no total.
// Ponto de equilibrio do acerto por operacao: (risco+spread)/(P+risco+spread).
import { CONFIG } from '../lib/config.mjs';
import * as db from '../lib/db.mjs';
import { rodarBacktest } from '../lib/backtest/engine.mjs';
import { janelasAtivas } from '../lib/sessions.mjs';
import { readFileSync } from 'node:fs';
const cfgJ = JSON.parse(readFileSync(new URL('../config/janelas.json', import.meta.url)));
const emJan = (t) => janelasAtivas(t, cfgJ.janelas.map((j) => ({ ...j, ativa: true }))).some((j) => j.nome !== 'Nova York');
const rows = await db.query("select hora, abertura, maxima, minima, fechamento from candles where simbolo = $1 and timeframe = 'M5' and fonte = 'dukascopy' order by hora", [CONFIG.simbolo]);
const c = rows.map((r) => ({ t: new Date(r.hora).getTime(), o: +r.abertura, h: +r.maxima, l: +r.minima, c: +r.fechamento, v: 0 }));
const SP = 0.6;
console.log(`Ativo ${CONFIG.simbolo} | M5 ${c.length} | spread ${SP}`);
const ano = (s) => new Date(s.t).getUTCFullYear();
function stats(sn) {
  const f = sn.filter((s) => (s.resultado === 'alvo' || s.resultado === 'stop' || s.resultado === 'expirado') && s.rrReal != null);
  const usd = f.map((s) => s.rrReal * (s.risco + SP)); // US$ por onca, liquido de spread
  const n = f.length, m = n ? usd.reduce((a, b) => a + b, 0) / n : 0;
  const g = usd.filter((x) => x > 0).reduce((a, b) => a + b, 0), p = Math.abs(usd.filter((x) => x < 0).reduce((a, b) => a + b, 0));
  const alvos = f.filter((s) => s.resultado === 'alvo').length;
  const be = f.length ? f.reduce((a, s) => a + (s.risco + SP) / (s.rr * (s.risco + SP) + s.risco + SP), 0) / n : 0;
  let acum = 0, pico = 0, dd = 0; [...f].sort((a, b) => a.t - b.t).forEach((s) => { acum += s.rrReal * (s.risco + SP); pico = Math.max(pico, acum); dd = Math.max(dd, pico - acum); });
  return { n, acerto: n ? alvos / n : 0, be, m, pf: p ? g / p : 0, dd, stopMed: n ? f.reduce((a, s) => a + s.risco, 0) / n : 0, usd };
}
let sem = 5; const rnd = () => (sem = (sem * 1664525 + 1013904223) % 4294967296) / 4294967296;
const pBoot = (v) => { if (v.length < 30) return null; let le = 0; for (let b = 0; b < 3000; b++) { let t = 0; for (let k = 0; k < v.length; k++) t += v[Math.floor(rnd() * v.length)]; if (t <= 0) le++; } return le / 3000; };
console.log('\nP (US$/onca) | periodo | fechadas | acerto% | acerto de equilibrio% | expectativa US$/onca | fator lucro | stop medio US$/onca | pior queda US$/onca');
for (const P of [0.2, 0.3, 0.5, 2, 3, 5]) {
  const sn = rodarBacktest(c, { minRR: 0, spread: SP, alvoFixoPreco: P, filtro: ({ t }) => emJan(t) });
  let ok = true;
  for (const [rot, l] of [['2024', sn.filter((s) => ano(s) === 2024)], ['2025', sn.filter((s) => ano(s) === 2025)], ['2026', sn.filter((s) => ano(s) === 2026)], ['TOTAL', sn]]) {
    const k = stats(l);
    console.log(`${P} | ${rot} | ${k.n} | ${(100 * k.acerto).toFixed(1)} | ${(100 * k.be).toFixed(1)} | ${k.m.toFixed(3)} | ${k.pf.toFixed(2)} | ${k.stopMed.toFixed(2)} | ${k.dd.toFixed(1)}`);
    if ((rot === '2025' || rot === '2026') && !(k.n >= 100 && k.m > 0 && k.pf >= 1.15)) ok = false;
  }
  const kt = stats(sn), p = pBoot(kt.usd);
  console.log(`   => P=${P}: p(<=0) ${p} | regra de adocao: ${ok && p !== null && p < 0.05 / 6 ? 'ATENDE' : 'NAO atende'} | com 0,10 lote: US$ ${(kt.m * 10).toFixed(2)} por operacao em media, stop medio US$ ${(kt.stopMed * 10).toFixed(0)}, pior queda US$ ${(kt.dd * 10).toFixed(0)}`);
}
process.exit(0);
