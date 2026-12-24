// Regras fixadas ANTES de ver resultados.
// Parte N (filtro de noticias): bloqueio de -30/+15 min em volta de eventos USD de alto impacto (08:30 NY, proxy = vela M5 das 08:30 NY com amplitude >= 3x a media das 12 velas anteriores; FOMC 14:00 NY por datas oficiais). Spread 0,60 (spread real mediano do Dukascopy: 0,55 a 0,73).
//   N1 janelas Toquio/HK/Londres sem filtro | N2 mesmas com filtro | N3 janela Nova York sem filtro | N4 Nova York com filtro | N5 todas as horas sem filtro | N6 todas as horas com filtro.
//   Filtro "ajuda" so se N4 ou N6 superar N3 ou N5 em R por operacao E em R total, sem perder >50% das operacoes. Poder: ~470 operacoes dao IC de +-0,2 R.
// Parte A (deriva asiatica, comprado): J1 00-07 UTC | J2 00-03 UTC | J3 22 (dia anterior)-07 UTC. Custo = spread 0,70 por operacao (1 ida e volta). Teste sign-flip unilateral, Bonferroni 0,05/3. Swap ignorado.
import { CONFIG } from '../lib/config.mjs';
import * as db from '../lib/db.mjs';
import { rodarBacktest } from '../lib/backtest/engine.mjs';
import { resumir } from '../lib/backtest/metricas.mjs';
import { janelasAtivas, partesLocais } from '../lib/sessions.mjs';
import { readFileSync } from 'node:fs';
const cfgJ = JSON.parse(readFileSync(new URL('../config/janelas.json', import.meta.url)));
const sessoes = (t) => janelasAtivas(t, cfgJ.janelas.map((j) => ({ ...j, ativa: true }))).map((j) => j.nome);
const rows = await db.query("select hora, abertura, maxima, minima, fechamento, volume from candles where simbolo = $1 and timeframe = 'M5' and fonte = 'dukascopy' order by hora", [CONFIG.simbolo]);
const c = rows.map((r) => ({ t: new Date(r.hora).getTime(), o: +r.abertura, h: +r.maxima, l: +r.minima, c: +r.fechamento }));
console.log(`Ativo ${CONFIG.simbolo} | velas M5: ${c.length} | ${new Date(c[0].t).toISOString().slice(0, 10)} a ${new Date(c.at(-1).t).toISOString().slice(0, 10)}`);

// ---- eventos ----
const FOMC = ['2024-01-31','2024-03-20','2024-05-01','2024-06-12','2024-07-31','2024-09-18','2024-11-07','2024-12-18','2025-01-29','2025-03-19','2025-05-07','2025-06-18','2025-07-30','2025-09-17','2025-10-29','2025-12-10','2026-01-28','2026-03-18','2026-04-29','2026-06-17','2026-07-29','2026-09-16','2026-10-28','2026-12-09'];
const eventos = []; // ms do evento
for (let i = 12; i < c.length; i++) {
  const p = partesLocais(c[i].t, 'America/New_York');
  if (p.minutos === 510 && p.dia <= 5) {
    const m = c.slice(i - 12, i).reduce((a, x) => a + (x.h - x.l), 0) / 12;
    if (c[i].h - c[i].l >= 3 * m) eventos.push(c[i].t);
  }
}
const nfomc = [];
for (const d of FOMC) { for (let ms = Date.parse(d + 'T12:00:00Z'); ms < Date.parse(d + 'T22:00:00Z'); ms += 300000) { if (partesLocais(ms, 'America/New_York').minutos === 840) { eventos.push(ms); nfomc.push(ms); break; } } }
eventos.sort((a, b) => a - b);
console.log(`eventos de alto impacto: ${eventos.length} (08:30 NY por amplitude: ${eventos.length - nfomc.length}; FOMC: ${nfomc.length})`);
const bloq = (t) => eventos.some((e) => t >= e - 30 * 60000 && t <= e + 15 * 60000);
const SP = 0.6, ano = (s) => new Date(s.t).getUTCFullYear();
const emJan = (t) => sessoes(t).some((n) => n !== 'Nova York');
const emNY = (t) => sessoes(t).includes('Nova York');
const nyOn = (b) => (t) => emNY(t) && (!b || !bloq(t));
const base = { minRR: CONFIG.minRR, spread: SP };
const rel = (nome, sn) => {
  const r = resumir(sn); const tot = sn.filter((s) => s.rrReal != null).reduce((a, s) => a + s.rrReal, 0);
  console.log(`${nome} | fechadas ${r.fechados} | acerto ${r.taxaAcertoPct} | exp ${r.expectativaR} R | PF ${r.fatorLucro} | R total ${tot.toFixed(1)} | bloqueadas-no-evento ${sn.filter((s) => bloq(s.t)).length}`);
  return { n: +r.fechados, exp: +r.expectativaR, tot };
};
console.log('\n== PARTE N: filtro de noticias (spread 0,60) ==');
const N1 = rel('N1 Toquio/HK/Londres sem filtro', rodarBacktest(c, { ...base, filtro: ({ t }) => emJan(t) }));
rel('N2 Toquio/HK/Londres com filtro', rodarBacktest(c, { ...base, filtro: ({ t }) => emJan(t) && !bloq(t) }));
const N3 = rel('N3 Nova York sem filtro', rodarBacktest(c, { ...base, filtro: ({ t }) => nyOn(false)(t) }));
const N4 = rel('N4 Nova York com filtro', rodarBacktest(c, { ...base, filtro: ({ t }) => nyOn(true)(t) }));
const N5 = rel('N5 todas as horas sem filtro', rodarBacktest(c, { ...base }));
const N6 = rel('N6 todas as horas com filtro', rodarBacktest(c, { ...base, filtro: ({ t }) => !bloq(t) }));
const ajuda = (a, b) => b.exp > a.exp && b.tot > a.tot && b.n >= 0.5 * a.n;
console.log(`filtro ajuda em Nova York: ${ajuda(N3, N4) ? 'SIM' : 'NAO'} | em todas as horas: ${ajuda(N5, N6) ? 'SIM' : 'NAO'}`);

// ---- deriva asiatica ----
console.log('\n== PARTE A: deriva asiatica, comprado, custo 0,70 por operacao ==');
const porT = new Map(c.map((x) => [x.t, x]));
const dia = (ms) => new Date(ms).toISOString().slice(0, 10);
const dias = [...new Set(c.map((x) => dia(x.t)))];
function jan(nome, hIni, hFim, deslocaIni) {
  const r = [];
  for (const d of dias) {
    const t0 = Date.parse(d + 'T00:00:00Z');
    const dow = new Date(t0).getUTCDay(); if (dow < 1 || dow > 5) continue;
    const ini = t0 + hIni * 3600000 + deslocaIni * 86400000, fim = t0 + hFim * 3600000;
    const a = porT.get(ini), b = porT.get(fim);
    if (!a || !b) continue;
    r.push({ t: t0, g: b.o - a.o });
  }
  return r;
}
let sem = 7; const rnd = () => (sem = (sem * 1664525 + 1013904223) % 4294967296) / 4294967296;
for (const [nome, hI, hF, d] of [['J1 00-07 UTC', 0, 7, 0], ['J2 00-03 UTC (Toquio)', 0, 3, 0], ['J3 22(ant)-07 UTC', 22, 7, -1]]) {
  const r = jan(nome, hI, hF, d); const liq = r.map((x) => x.g - 0.7); const n = liq.length;
  const med = liq.reduce((a, b) => a + b, 0) / n, brut = r.reduce((a, x) => a + x.g, 0) / n;
  const sd = Math.sqrt(liq.reduce((a, b) => a + (b - med) ** 2, 0) / (n - 1)), ep = sd / Math.sqrt(n);
  let ge = 0; for (let b = 0; b < 5000; b++) { let s = 0; for (const x of liq) s += rnd() < 0.5 ? x : -x; if (s / n >= med) ge++; }
  const p = ge / 5000;
  const anos = [2024, 2025, 2026].map((y) => { const l = r.filter((x) => new Date(x.t).getUTCFullYear() === y); return `${y}: ${(l.reduce((a, x) => a + x.g, 0) / l.length).toFixed(2)}`; }).join(' | ');
  console.log(`${nome} | dias ${n} | bruto ${brut.toFixed(2)} US$/oz | liquido ${med.toFixed(2)} | erro-padrao ${ep.toFixed(2)} | p(unilateral) ${p.toFixed(3)} | bruto por ano: ${anos} | regra (p<0,0167 e liquido>0): ${p < 0.0167 && med > 0 ? 'ATENDE' : 'NAO atende'}`);
}
const todos = dias.map((d) => { const t0 = Date.parse(d + 'T07:00:00Z'), t1 = t0 + 17 * 3600000; const a = porT.get(t0), b = porT.get(t1); return a && b ? b.o - a.o : null; }).filter((x) => x !== null);
console.log(`referencia: 07-24 UTC (resto do dia), bruto medio ${(todos.reduce((a, b) => a + b, 0) / todos.length).toFixed(2)} US$/oz em ${todos.length} dias`);
process.exit(0);
