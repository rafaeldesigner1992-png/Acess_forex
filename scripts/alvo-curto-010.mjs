// ALVO CURTO COM 0,10 LOTE (10 oncas): P = 0,20 / 0,30 / 0,50 US$ por onca = US$ 2 / 3 / 5 por operacao ganha (retirada ao alcancar): TP liquido de spread = P US$ por onca, stop estrutural do SMC, entrada limite na borda da zona.
// Com 0,01 lote (1 onca): P=1 => US$ 1 por operacao ganha, P=2 => US$ 2.
// Regras fixadas ANTES de ver o resultado: sinais do SMC base, so Toquio/HK/Londres, M5, 96 velas no maximo, uma operacao por vez (motor).
// Spreads: 0,20 (medido no Exness demo, 1 ponto), 0,40 (intermediario), 0,60 (Dukascopy Toquio/HK 0,65; conservador).
// ADOCAO decidida no spread 0,40: em 2025 E 2026, >= 100 fechadas, expectativa > 0 e fator de lucro >= 1,15, e p (bootstrap, expectativa <= 0) < 0,05/2 no total.
// 0,20 e 0,60 sao sensibilidade (descritivos). Ponto de equilibrio do acerto: (risco+spread)/(P+risco+spread).
import { CONFIG } from '../lib/config.mjs';
import * as db from '../lib/db.mjs';
import { rodarBacktest } from '../lib/backtest/engine.mjs';
import { janelasAtivas } from '../lib/sessions.mjs';
import { readFileSync } from 'node:fs';
const cfgJ = JSON.parse(readFileSync(new URL('../config/janelas.json', import.meta.url)));
const emJan = (t) => janelasAtivas(t, cfgJ.janelas.map((j) => ({ ...j, ativa: true }))).some((j) => j.nome !== 'Nova York');
const rows = await db.query("select hora, abertura, maxima, minima, fechamento from candles where simbolo = $1 and timeframe = 'M5' and fonte = 'dukascopy' order by hora", [CONFIG.simbolo]);
const c = rows.map((r) => ({ t: new Date(r.hora).getTime(), o: +r.abertura, h: +r.maxima, l: +r.minima, c: +r.fechamento, v: 0 }));
console.log(`Ativo ${CONFIG.simbolo} | M5 ${c.length}`);
const ano = (s) => new Date(s.t).getUTCFullYear();
function stats(sn, SP) {
  const f = sn.filter((s) => (s.resultado === 'alvo' || s.resultado === 'stop' || s.resultado === 'expirado') && s.rrReal != null);
  const usd = f.map((s) => s.rrReal * (s.risco + SP));
  const n = f.length, m = n ? usd.reduce((a, b) => a + b, 0) / n : 0;
  const g = usd.filter((x) => x > 0).reduce((a, b) => a + b, 0), p = Math.abs(usd.filter((x) => x < 0).reduce((a, b) => a + b, 0));
  const alvos = f.filter((s) => s.resultado === 'alvo').length, stops = f.filter((s) => s.resultado === 'stop').length;
  const be = n ? f.reduce((a, s) => a + (s.risco + SP) / (s.rr * (s.risco + SP) + s.risco + SP), 0) / n : 0;
  let acum = 0, pico = 0, dd = 0; [...f].sort((a, b) => a.t - b.t).forEach((s) => { acum += s.rrReal * (s.risco + SP); pico = Math.max(pico, acum); dd = Math.max(dd, pico - acum); });
  const dias = new Set(f.map((s) => new Date(s.t).toISOString().slice(0, 10))).size;
  return { n, acerto: n ? alvos / n : 0, stops, be, m, total: usd.reduce((a, b) => a + b, 0), pf: p ? g / p : 0, dd, stopMed: n ? f.reduce((a, s) => a + s.risco, 0) / n : 0, dias, usd };
}
let sem = 5; const rnd = () => (sem = (sem * 1664525 + 1013904223) % 4294967296) / 4294967296;
const pBoot = (v) => { if (v.length < 30) return null; let le = 0; for (let b = 0; b < 3000; b++) { let t = 0; for (let k = 0; k < v.length; k++) t += v[Math.floor(rnd() * v.length)]; if (t <= 0) le++; } return le / 3000; };
console.log('\nspread | P | periodo | fechadas | acerto% | equilibrio% | exp US$/onca | fator lucro | stop medio | pior queda US$ (0,10 lote = x10) | total US$ (0,10 lote = x10) | dias com operacao');
for (const SP of [0.2, 0.4]) {
  for (const P of [0.2, 0.3, 0.5]) {
    const sn = rodarBacktest(c, { minRR: 0, spread: SP, alvoFixoPreco: P, filtro: ({ t }) => emJan(t) });
    let ok = true;
    for (const [rot, l] of [['2024', sn.filter((s) => ano(s) === 2024)], ['2025', sn.filter((s) => ano(s) === 2025)], ['2026', sn.filter((s) => ano(s) === 2026)], ['TOTAL', sn]]) {
      const k = stats(l, SP);
      console.log(`${SP} | ${P} | ${rot} | ${k.n} | ${(100 * k.acerto).toFixed(1)} | ${(100 * k.be).toFixed(1)} | ${k.m.toFixed(3)} | ${k.pf.toFixed(2)} | ${k.stopMed.toFixed(2)} | ${(k.dd*10).toFixed(0)} | ${(k.total*10).toFixed(0)} | ${k.dias}`);
      if ((rot === '2025' || rot === '2026') && !(k.n >= 100 && k.m > 0 && k.pf >= 1.15)) ok = false;
    }
    const kt = stats(sn, SP), p = pBoot(kt.usd);
    const decisivo = false;
    console.log(`   => spread ${SP} P=${P}: media US$ ${(kt.m*10).toFixed(2)} por operacao (0,10 lote), stop medio US$ ${(kt.stopMed*10).toFixed(0)} (0,10 lote = x10) | p(<=0) ${p} | ${decisivo ? 'REGRA DE ADOCAO: ' + (ok && p !== null && p < 0.05 / 2 ? 'ATENDE' : 'NAO atende') : '(sensibilidade, nao decide)'}`);
  }
}
process.exit(0);
