// Teste de estresse com regras decididas ANTES de ver os resultados.
//   node scripts/estresse.mjs --grupo A|B|C
// Compara por ano (2024, 2025, 2026) e total; mostra intervalo de confianca (bootstrap) da expectativa.
import { CONFIG } from '../lib/config.mjs';
import * as db from '../lib/db.mjs';
import { rodarBacktest } from '../lib/backtest/engine.mjs';
import { rodarSmcPro } from '../lib/backtest/smcpro.mjs';
import { resumir } from '../lib/backtest/metricas.mjs';
import { janelasAtivas } from '../lib/sessions.mjs';
import { readFileSync } from 'node:fs';
const cfgJ = JSON.parse(readFileSync(new URL('../config/janelas.json', import.meta.url)));
const sessoes = (t) => janelasAtivas(t, cfgJ.janelas.map((j) => ({ ...j, ativa: true }))).map((j) => j.nome);

const gi = process.argv.indexOf('--grupo');
const grupo = gi > -1 ? process.argv[gi + 1] : 'A';
const rows = await db.query("select hora, abertura, maxima, minima, fechamento, volume from candles where simbolo = $1 and timeframe = 'M5' and fonte = 'dukascopy' order by hora", [CONFIG.simbolo]);
const velas = rows.map((r) => ({ t: new Date(r.hora).getTime(), o: +r.abertura, h: +r.maxima, l: +r.minima, c: +r.fechamento, v: +r.volume || 0 }));
console.log(`Ativo ${CONFIG.simbolo} | velas M5: ${velas.length} | de ${new Date(velas[0].t).toISOString().slice(0, 10)} a ${new Date(velas.at(-1).t).toISOString().slice(0, 10)} | spread base ${CONFIG.spreadUSD}`);
console.log('REGRA DE ADOCAO (fixada antes): uma variante so e adotada se em 2025 E em 2026 tiver >= 100 operacoes fechadas, expectativa > 0 e fator de lucro >= 1,15; e se a expectativa total superar a da base (grupo A).');

const U = CONFIG.unidades;
const SP = CONFIG.spreadUSD;
const ano = (s) => new Date(s.t).getUTCFullYear();

function ic95(sn) {
  const v = sn.filter((s) => s.rrReal !== null && s.rrReal !== undefined).map((s) => s.rrReal);
  if (v.length < 30) return '(amostra pequena)';
  let sem = 99; const rnd = () => (sem = (sem * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const m = [];
  for (let b = 0; b < 2000; b++) { let t = 0; for (let k = 0; k < v.length; k++) t += v[Math.floor(rnd() * v.length)]; m.push(t / v.length); }
  m.sort((a, b) => a - b);
  return `[${m[50].toFixed(2)} ; ${m[1949].toFixed(2)}]`;
}

function relatar(nome, sn) {
  console.log(`\n== ${nome} ==`);
  console.log('periodo | fechados | acerto% | expectativa R | fator lucro | pior sequencia R | RR previsto medio');
  let ok = true;
  for (const [rot, lista] of [['2024', sn.filter((s) => ano(s) === 2024)], ['2025', sn.filter((s) => ano(s) === 2025)], ['2026', sn.filter((s) => ano(s) === 2026)], ['TOTAL', sn]]) {
    const r = resumir(lista);
    console.log(`${rot} | ${r.fechados} | ${r.taxaAcertoPct} | ${r.expectativaR} | ${r.fatorLucro} | ${r.drawdownMaxR} | ${r.rrPrevistoMedio}`);
    if ((rot === '2025' || rot === '2026') && !(r.fechados >= 100 && r.expectativaR > 0 && r.fatorLucro >= 1.15)) ok = false;
  }
  console.log(`IC 95% da expectativa (total): ${ic95(sn)} | regra de adocao: ${ok ? 'ATENDE' : 'NAO atende'}`);
}

const cap4 = ({ plano }) => (plano.risco + SP) * U <= 4;
const base = { minRR: CONFIG.minRR, spread: SP };
const exec = (nome, o) => relatar(nome, rodarBacktest(velas, { ...base, ...o }));

if (grupo === 'A') {
  exec('V0 BASE: alvo = swing mais proximo, RR liquido >= 3', {});
  exec('V0c BASE + limite de stop US$ 4', { filtro: cap4 });
  exec('V0s BASE com spread dobrado (0,60)', { spread: SP * 2 });
}
if (grupo === 'B') {
  exec('V1 alvo = 1o swing que ja da RR liquido >= 3', { alvoRR: 3 });
  exec('V2 = V1 + limite de stop US$ 4', { alvoRR: 3, filtro: cap4 });
  exec('V1s = V1 com spread dobrado (0,60)', { alvoRR: 3, spread: SP * 2 });
}
if (grupo === 'C') {
  exec('V3 alvo = 1o swing que ja da RR liquido >= 5 (aprova se >= 3)', { alvoRR: 5 });
  for (const [nome, o] of [['SMC Pro v5 COMO ESCRITO (RR minimo 2 do proprio indicador)', { corrigido: false }], ['SMC Pro v5 CORRIGIDO (sweep/liquidez), RR minimo 2', { corrigido: true }], ['SMC Pro v5 CORRIGIDO, RR minimo 3', { corrigido: true, minRR: 3 }]]) {
    const { sinais, diag } = rodarSmcPro(velas, { spread: SP, ...o });
    console.log(`\n[diagnostico ${nome}] barras avaliadas ${diag.barras} | MSS alta ${diag.mssAlta} | MSS baixa ${diag.mssBaixa} | barras com POI ${diag.poi} | em desconto ${diag.desconto} | em premio ${diag.premio} | sinais brutos ${diag.sinaisBrutos} | sinais apos folga ${sinais.length}`);
    if (sinais.length) {
      relatar(nome, sinais);
      const ny = sinais.filter((s) => { const h = new Date(s.t).getUTCHours(); return h >= 15 && h < 20; });
      relatar(`${nome} | so 12h-17h BRT (filtro NY do indicador)`, ny);
    }
  }
}
if (grupo === 'D') {
  console.log('\nTESTE FORA DA AMOSTRA: as hipoteses abaixo nasceram do ano de 2026. Valem so se 2024 E 2025 (anos que NAO as inspiraram) tiverem >= 40 fechadas, expectativa > 0 e fator de lucro >= 1,15.');
  const fora = (nome, o) => {
    const sn = rodarBacktest(velas, { ...base, ...o });
    console.log(`\n== ${nome} ==\nperiodo | fechados | acerto% | expectativa R | fator lucro | pior sequencia R`);
    let ok = true;
    for (const a of [2024, 2025, 2026]) {
      const r = resumir(sn.filter((s) => ano(s) === a));
      console.log(`${a}${a === 2026 ? ' (ano que inspirou)' : ''} | ${r.fechados} | ${r.taxaAcertoPct} | ${r.expectativaR} | ${r.fatorLucro} | ${r.drawdownMaxR}`);
      if (a !== 2026 && !(r.fechados >= 40 && r.expectativaR > 0 && r.fatorLucro >= 1.15)) ok = false;
    }
    console.log(`IC 95% (total): ${ic95(sn)} | fora da amostra: ${ok ? 'CONFIRMA' : 'NAO confirma'}`);
  };
  fora('H1a RR liquido minimo 5', { minRR: 5 });
  fora('H1b RR liquido minimo 6', { minRR: 6 });
  fora('H2 so Toquio e Hong Kong', { filtro: ({ t }) => sessoes(t).some((n) => /quio|hong/i.test(n)) });
}
process.exit(0);
