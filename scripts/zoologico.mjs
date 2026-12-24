// Zoologico de estrategias classicas no M5, com as MESMAS regras de custo e de avaliacao do sistema SMC.
// Regras fixadas ANTES de ver os resultados (sem ajuste de parametros):
//  - entrada a mercado no fechamento do sinal; TP fixo em 2R liquido de spread; maximo 96 velas; so dentro de Toquio/HK/Londres; uma operacao por vez;
//  - 8 estrategias testadas => correcao de Bonferroni: so conta como "achado" se p < 0,05/8 (bootstrap, expectativa total) E 2025 e 2026 tiverem >= 100 fechadas, expectativa > 0 e fator de lucro >= 1,15.
//  - CONTROLE: entradas aleatorias com o mesmo stop e o mesmo TP (mostra o que o custo faz sozinho).
import { CONFIG } from '../lib/config.mjs';
import * as db from '../lib/db.mjs';
import { resolver } from '../lib/backtest/engine.mjs';
import { resumir } from '../lib/backtest/metricas.mjs';
import { atrSeries } from '../lib/candles.mjs';
import { criarViesMultiTF } from '../lib/smc/vies.mjs';
import { janelasAtivas, partesLocais } from '../lib/sessions.mjs';
import { readFileSync } from 'node:fs';

const cfgJ = JSON.parse(readFileSync(new URL('../config/janelas.json', import.meta.url)));
const sess = (t) => janelasAtivas(t, cfgJ.janelas.map((j) => ({ ...j, ativa: true }))).map((j) => j.nome);
const emJanela = (t) => sess(t).some((n) => n !== 'Nova York');

const rows = await db.query("select hora, abertura, maxima, minima, fechamento, volume from candles where simbolo = $1 and timeframe = 'M5' and fonte = 'dukascopy' order by hora", [CONFIG.simbolo]);
const c = rows.map((r) => ({ t: new Date(r.hora).getTime(), o: +r.abertura, h: +r.maxima, l: +r.minima, c: +r.fechamento, v: +r.volume || 0 }));
const SP = CONFIG.spreadUSD;
const N = c.length;
console.log(`Ativo ${CONFIG.simbolo} | velas M5: ${N} | de ${new Date(c[0].t).toISOString().slice(0, 10)} a ${new Date(c.at(-1).t).toISOString().slice(0, 10)} | spread ${SP}`);
console.log('REGRAS (fixadas antes): entrada a mercado, TP fixo 2R liquido, max 96 velas, so janelas Toquio/HK/Londres, 1 operacao por vez; 8 estrategias => achado so se p < 0,00625 (Bonferroni) e 2025 e 2026 com >= 100 fechadas, expectativa > 0, PF >= 1,15.');

// ---------- indicadores ----------
const atr = atrSeries(c, 14);
const ema = (n) => { const k = 2 / (n + 1); const o = []; let e = c[0].c; c.forEach((x, i) => { e = i === 0 ? x.c : x.c * k + e * (1 - k); o.push(e); }); return o; };
const e20 = ema(20);
const rsi = (() => { const o = new Array(N).fill(50); let g = 0, p = 0; for (let i = 1; i < N; i++) { const d = c[i].c - c[i - 1].c; const gg = Math.max(d, 0), pp = Math.max(-d, 0); if (i <= 14) { g += gg / 14; p += pp / 14; } else { g = (g * 13 + gg) / 14; p = (p * 13 + pp) / 14; } if (i >= 14) o[i] = p === 0 ? 100 : 100 - 100 / (1 + g / p); } return o; })();
const bb = (() => { const m = new Array(N).fill(null), s = new Array(N).fill(null); for (let i = 19; i < N; i++) { let a = 0; for (let j = i - 19; j <= i; j++) a += c[j].c; const mu = a / 20; let v = 0; for (let j = i - 19; j <= i; j++) v += (c[j].c - mu) ** 2; m[i] = mu; s[i] = Math.sqrt(v / 20); } return { m, s }; })();
const dia = c.map((x) => new Date(x.t).toISOString().slice(0, 10));
const vwap = (() => { const o = new Array(N); let pv = 0, vv = 0, d0 = ''; for (let i = 0; i < N; i++) { if (dia[i] !== d0) { d0 = dia[i]; pv = 0; vv = 0; } const w = c[i].v > 0 ? c[i].v : 1; pv += ((c[i].h + c[i].l + c[i].c) / 3) * w; vv += w; o[i] = pv / vv; } return o; })();
const lon = c.map((x) => partesLocais(x.t, 'Europe/London'));
const tok = c.map((x) => partesLocais(x.t, 'Asia/Tokyo'));
const vies = criarViesMultiTF(c);

// ---------- geradores de sinais: {i, dir, dist} (dist = distancia do stop ao fechamento) ----------
function porDia() { const m = new Map(); for (let i = 0; i < N; i++) { if (!m.has(dia[i])) m.set(dia[i], []); m.get(dia[i]).push(i); } return [...m.values()]; }
const DIAS = porDia();

function rompimento(ini, fimRange, fimBusca, tz, minRangeATR) {
  const out = [];
  for (const idxs of DIAS) {
    const loc = (i) => (tz === 'lon' ? lon[i] : tok[i]);
    if (loc(idxs[0]).dia > 5) continue;
    const r = idxs.filter((i) => loc(i).minutos >= ini && loc(i).minutos < fimRange);
    if (r.length < Math.max(3, Math.floor((fimRange - ini) / 5) - 2)) continue;
    const hi = Math.max(...r.map((i) => c[i].h)), lo = Math.min(...r.map((i) => c[i].l));
    const busca = idxs.filter((i) => loc(i).minutos >= fimRange && loc(i).minutos < fimBusca);
    for (const i of busca) {
      if (hi - lo < minRangeATR * atr[i]) break;
      if (c[i].c > hi) { out.push({ i, dir: 'alta', dist: c[i].c - lo }); break; }
      if (c[i].c < lo) { out.push({ i, dir: 'baixa', dist: hi - c[i].c }); break; }
    }
  }
  return out;
}
function faixaAsiatica() {
  const out = [];
  for (const idxs of DIAS) {
    if (lon[idxs[0]].dia > 5) continue;
    const abre = idxs.find((i) => lon[i].minutos >= 480);
    if (abre === undefined) continue;
    const r = idxs.filter((i) => i < abre);
    if (r.length < 40) continue;
    const hi = Math.max(...r.map((i) => c[i].h)), lo = Math.min(...r.map((i) => c[i].l));
    for (const i of idxs.filter((x) => x >= abre && lon[x].minutos < 690)) {
      if (hi - lo < 2 * atr[i]) break;
      if (c[i].c > hi) { out.push({ i, dir: 'alta', dist: c[i].c - lo }); break; }
      if (c[i].c < lo) { out.push({ i, dir: 'baixa', dist: hi - c[i].c }); break; }
    }
  }
  return out;
}
const gen = {
  'Z1 Rompimento da faixa asiatica na abertura de Londres': faixaAsiatica,
  'Z2 Rompimento dos primeiros 30 min de Londres (ORB)': () => rompimento(480, 510, 690, 'lon', 1),
  'Z3 Rompimento dos primeiros 30 min de Toquio (ORB)': () => rompimento(540, 570, 720, 'tok', 1),
  'Z4 Pullback na EMA20 a favor da tendencia H1/H4/D1 (stop 1,5 ATR)': () => { const o = []; for (let i = 60; i < N; i++) { const v = vies(c[i].t + 300000).final; if (v === 'alta' && c[i].l <= e20[i] && c[i].c > e20[i] && c[i - 1].c > e20[i - 1]) o.push({ i, dir: 'alta', dist: 1.5 * atr[i] }); if (v === 'baixa' && c[i].h >= e20[i] && c[i].c < e20[i] && c[i - 1].c < e20[i - 1]) o.push({ i, dir: 'baixa', dist: 1.5 * atr[i] }); } return o; },
  'Z5 Rompimento Donchian 48 velas (stop 1,5 ATR)': () => { const o = []; for (let i = 50; i < N; i++) { let hi = -1e9, lo = 1e9; for (let j = i - 48; j < i; j++) { hi = Math.max(hi, c[j].h); lo = Math.min(lo, c[j].l); } if (c[i].c > hi) o.push({ i, dir: 'alta', dist: 1.5 * atr[i] }); else if (c[i].c < lo) o.push({ i, dir: 'baixa', dist: 1.5 * atr[i] }); } return o; },
  'Z6 Donchian 48 so a favor do vies de tempo maior': () => { const o = []; for (let i = 50; i < N; i++) { let hi = -1e9, lo = 1e9; for (let j = i - 48; j < i; j++) { hi = Math.max(hi, c[j].h); lo = Math.min(lo, c[j].l); } const v = vies(c[i].t + 300000).final; if (c[i].c > hi && v === 'alta') o.push({ i, dir: 'alta', dist: 1.5 * atr[i] }); else if (c[i].c < lo && v === 'baixa') o.push({ i, dir: 'baixa', dist: 1.5 * atr[i] }); } return o; },
  'Z7 Reversao: RSI(14) extremo + fora da Bollinger(20;2)': () => { const o = []; for (let i = 25; i < N; i++) { if (rsi[i] < 20 && c[i].c < bb.m[i] - 2 * bb.s[i]) o.push({ i, dir: 'alta', dist: 1.5 * atr[i] }); else if (rsi[i] > 80 && c[i].c > bb.m[i] + 2 * bb.s[i]) o.push({ i, dir: 'baixa', dist: 1.5 * atr[i] }); } return o; },
  'Z8 Reversao ao VWAP do dia (desvio > 2,5 ATR)': () => { const o = []; for (let i = 30; i < N; i++) { const d = c[i].c - vwap[i]; if (d < -2.5 * atr[i]) o.push({ i, dir: 'alta', dist: 1.5 * atr[i] }); else if (d > 2.5 * atr[i]) o.push({ i, dir: 'baixa', dist: 1.5 * atr[i] }); } return o; },
};
const controle = () => { let s = 12345; const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; const o = []; for (let i = 60; i < N; i++) if (rnd() < 0.01) o.push({ i, dir: rnd() < 0.5 ? 'alta' : 'baixa', dist: 1.5 * atr[i] }); return o; };

// ---------- execucao ----------
function executar(cands, spread) {
  const out = []; let livre = 0;
  for (const g of cands.sort((a, b) => a.i - b.i)) {
    if (g.i < livre || g.dist <= 0 || !emJanela(c[g.i].t)) continue;
    const alta = g.dir === 'alta';
    const entrada = c[g.i].c, risco = g.dist, ganho = 2 * (risco + spread) + spread;
    const p = { entrada, stop: alta ? entrada - risco : entrada + risco, alvo: alta ? entrada + ganho : entrada - ganho, risco, rr: 2 };
    const r = resolver(c, g.i, g.dir, p, { maxVelas: 96, spread, tfMin: 5, mercado: true });
    out.push({ t: c[g.i].t, dir: g.dir, rr: 2, risco, ...r });
    livre = r.minutos === null ? N : g.i + Math.max(1, Math.round(r.minutos / 5));
  }
  return out;
}
const ano = (s) => new Date(s.t).getUTCFullYear();
function pvalor(sn) {
  const v = sn.filter((s) => s.rrReal !== null && s.rrReal !== undefined).map((s) => s.rrReal);
  if (v.length < 30) return null;
  let sem = 7; const rnd = () => (sem = (sem * 1664525 + 1013904223) % 4294967296) / 4294967296;
  let le = 0; const B = 4000;
  for (let b = 0; b < B; b++) { let t = 0; for (let k = 0; k < v.length; k++) t += v[Math.floor(rnd() * v.length)]; if (t <= 0) le++; }
  return le / B;
}
const SEM = (c.at(-1).t - c[0].t) / (7 * 86400000);
const resumo = [];
function relatar(nome, cands, contar = true) {
  const sn = executar(cands, SP);
  console.log(`\n== ${nome} ==`);
  console.log('periodo | fechados | acerto% | expectativa R | fator lucro | pior sequencia R');
  let ok = true;
  for (const [rot, l] of [['2024', sn.filter((s) => ano(s) === 2024)], ['2025', sn.filter((s) => ano(s) === 2025)], ['2026', sn.filter((s) => ano(s) === 2026)], ['TOTAL', sn]]) {
    const r = resumir(l);
    console.log(`${rot} | ${r.fechados} | ${r.taxaAcertoPct} | ${r.expectativaR} | ${r.fatorLucro} | ${r.drawdownMaxR}`);
    if ((rot === '2025' || rot === '2026') && !(r.fechados >= 100 && r.expectativaR > 0 && r.fatorLucro >= 1.15)) ok = false;
  }
  const t = resumir(sn), p = pvalor(sn);
  const sn6 = executar(cands, SP * 2), t6 = resumir(sn6);
  const risco = sn.length ? sn.reduce((a, s) => a + s.risco, 0) / sn.length : 0;
  const achado = ok && p !== null && p < 0.05 / 8;
  console.log(`p (expectativa <= 0) = ${p} | ${(sn.length / SEM).toFixed(1)} sinais/semana | stop medio US$ ${risco.toFixed(2)} | com spread 0,60: ${t6.expectativaR} R | regra: ${achado ? 'ACHADO (passa Bonferroni e os anos)' : 'NAO atende'}`);
  if (contar) resumo.push({ nome, exp: t.expectativaR, n: t.fechados, p, achado });
}
relatar('CONTROLE: entradas aleatorias (mesmo stop 1,5 ATR e TP 2R)', controle(), false);
for (const [nome, f] of Object.entries(gen)) relatar(nome, f());
console.log('\n== RESUMO ==');
for (const r of resumo) console.log(`${r.achado ? 'ACHADO' : '------'} | exp ${r.exp} R | ${r.n} fechadas | p ${r.p} | ${r.nome}`);
process.exit(0);
