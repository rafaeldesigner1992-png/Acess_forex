// Teste do modelo SMC de manual (varredura de liquidez -> MSS -> FVG), regras fixadas antes de ver os resultados.
//  - 8 variantes => achado so com p < 0,05/8 (bootstrap da expectativa total) E 2025 e 2026 com >= 60 fechadas, expectativa > 0 e PF >= 1,15;
//  - ordem limite na borda do FVG, spread 0,30, so Toquio/HK/Londres no momento do toque, 1 operacao por vez, maximo 96 velas.
import { CONFIG } from '../lib/config.mjs';
import * as db from '../lib/db.mjs';
import { resolver } from '../lib/backtest/engine.mjs';
import { resumir } from '../lib/backtest/metricas.mjs';
import { atrSeries } from '../lib/candles.mjs';
import { criarViesMultiTF } from '../lib/smc/vies.mjs';
import { gerarSetups } from '../lib/smc/modelo.mjs';
import { janelasAtivas } from '../lib/sessions.mjs';
import { readFileSync } from 'node:fs';

const cfgJ = JSON.parse(readFileSync(new URL('../config/janelas.json', import.meta.url)));
const emJanela = (t) => janelasAtivas(t, cfgJ.janelas.map((j) => ({ ...j, ativa: true }))).some((j) => j.nome !== 'Nova York');
const rows = await db.query("select hora, abertura, maxima, minima, fechamento, volume from candles where simbolo = $1 and timeframe = 'M5' and fonte = 'dukascopy' order by hora", [CONFIG.simbolo]);
const c = rows.map((r) => ({ t: new Date(r.hora).getTime(), o: +r.abertura, h: +r.maxima, l: +r.minima, c: +r.fechamento, v: +r.volume || 0 }));
const SP = CONFIG.spreadUSD, N = c.length;
console.log(`Ativo ${CONFIG.simbolo} | velas M5: ${N} | de ${new Date(c[0].t).toISOString().slice(0, 10)} a ${new Date(c.at(-1).t).toISOString().slice(0, 10)} | spread ${SP}`);
console.log('REGRAS (fixadas antes): 8 variantes => achado so com p < 0,00625 e 2025 e 2026 com >= 60 fechadas, expectativa > 0, PF >= 1,15. Referencia: sistema SMC anterior (zona FVG/OB, RR 3, janelas) = +0,03 R em 468 operacoes.');
const atr = atrSeries(c, 14);
const vies = criarViesMultiTF(c);

function executar(setups, spread) {
  const out = []; let livre = 0;
  for (const s of setups) {
    if (s.fill < livre) continue;
    const r = resolver(c, s.fill, s.dir, { ...s.p, rr: s.p.rr }, { maxVelas: 96, spread, tfMin: 5 });
    out.push({ t: c[s.fill].t, direcao: s.dir, rr: s.p.rr, risco: s.p.risco, tipo: s.tipo, ...r });
    livre = r.minutos === null ? N : s.fill + Math.max(1, Math.round(r.minutos / 5));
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
let rodada2 = false;
function variante(nome, o) {
  const { setups, diag } = gerarSetups(c, atr, { spread: SP, filtroT: emJanela, ...o });
  console.log(`\n== ${nome} ==`);
  console.log(`funil: varreduras ${diag.varreduras} -> MSS com deslocamento ${diag.mss} -> com FVG ${diag.fvg} -> premio/desconto ${diag.premioDesconto} -> RR ok ${diag.rrOk} -> tocadas ${diag.tocadas} -> na janela e a favor do vies ${diag.finais}`);
  const sn = executar(setups, SP);
  console.log('periodo | fechados | acerto% | expectativa R | fator lucro | pior sequencia R | RR previsto medio');
  let ok = true;
  for (const [rot, l] of [['2024', sn.filter((s) => ano(s) === 2024)], ['2025', sn.filter((s) => ano(s) === 2025)], ['2026', sn.filter((s) => ano(s) === 2026)], ['TOTAL', sn]]) {
    const r = resumir(l);
    console.log(`${rot} | ${r.fechados} | ${r.taxaAcertoPct} | ${r.expectativaR} | ${r.fatorLucro} | ${r.drawdownMaxR} | ${r.rrPrevistoMedio}`);
    if ((rot === '2025' || rot === '2026') && !(r.fechados >= 60 && r.expectativaR > 0 && r.fatorLucro >= 1.15)) ok = false;
  }
  const t = resumir(sn), p = pvalor(sn);
  const sn6 = executar(setups, SP * 2.0);
  const risco = sn.length ? sn.reduce((a, s) => a + s.risco, 0) / sn.length : 0;
  const pos = [2024, 2025, 2026].filter((a) => +resumir(sn.filter((s) => ano(s) === a)).expectativaR > 0).length;
  const achado = rodada2 ? (t.fechados >= 100 && t.expectativaR > 0 && t.fatorLucro >= 1.15 && pos >= 2 && p !== null && p < 0.05 / 13) : (ok && p !== null && p < 0.05 / 8);
  if (rodada2 && t.fechados < 100) console.log('AMOSTRA INSUFICIENTE (< 100 fechadas): nao conclui');
  console.log(`p (expectativa <= 0) = ${p} | ${(sn.length / SEM).toFixed(1)} sinais/semana | stop medio US$ ${risco.toFixed(2)} | spread 0,60 (re-resolvido): ${resumir(sn6).expectativaR} R | regra: ${achado ? 'ACHADO' : 'NAO atende'}`);
  resumo.push({ nome, exp: t.expectativaR, n: t.fechados, p, achado });
}
const so2 = process.argv.includes('--so2');
if (!so2) {
variante('M1 liquidez de swing | vies ON | premio/desconto ON | borda do FVG | RR >= 3', { tipos: ['swing'], vies, minRR: 3 });
variante('M2 idem, RR >= 2', { tipos: ['swing'], vies, minRR: 2 });
variante('M3 liquidez de sessao (dia anterior + faixa asiatica) | RR >= 3', { tipos: ['sess'], vies, minRR: 3 });
variante('M4 liquidez de sessao | RR >= 2', { tipos: ['sess'], vies, minRR: 2 });
variante('M5 swing, SEM filtro de vies | RR >= 3', { tipos: ['swing'], vies: null, minRR: 3 });
variante('M6 swing, SEM premio/desconto | RR >= 3', { tipos: ['swing'], vies, pd: false, minRR: 3 });
variante('M7 swing, entrada em 50% do FVG | RR >= 3', { tipos: ['swing'], vies, meio: true, minRR: 3 });
variante('M8 swing + sessao juntos | RR >= 3', { tipos: ['swing', 'sess'], vies, minRR: 3 });
}
if (process.argv.includes('--rodada2')) {
  console.log('\n######## RODADA 2 (fixada depois de ver que a rodada 1 teve so ~8 operacoes: afrouxa SO horario e vies; o nucleo SMC varredura -> MSS -> FVG e mantido). Total de variantes das duas rodadas = 13 => p < 0,0038. Regra: >= 100 fechadas no total, expectativa > 0, PF >= 1,15, >= 2 de 3 anos positivos. Menos de 100 fechadas = amostra insuficiente (nao conclui). ########');
  rodada2 = true;
  variante('P1 todas as horas | sem vies | premio/desconto ON | RR >= 2', { tipos: ['swing'], vies: null, filtroT: null, minRR: 2 });
  variante('P2 todas as horas | sem vies | SEM premio/desconto | RR >= 2', { tipos: ['swing'], vies: null, filtroT: null, pd: false, minRR: 2 });
  variante('P3 todas as horas | sem vies | SEM premio/desconto | RR >= 3', { tipos: ['swing'], vies: null, filtroT: null, pd: false, minRR: 3 });
  variante('P4 todas as horas | COM vies | premio/desconto ON | RR >= 2', { tipos: ['swing'], vies, filtroT: null, minRR: 2 });
  variante('P5 so janelas | sem vies | premio/desconto ON | RR >= 2', { tipos: ['swing'], vies: null, minRR: 2 });
}
console.log('\n== RESUMO ==');
for (const r of resumo) console.log(`${r.achado ? 'ACHADO' : '------'} | exp ${r.exp} R | ${r.n} fechadas | p ${r.p} | ${r.nome}`);
process.exit(0);
