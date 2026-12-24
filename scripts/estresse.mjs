// Teste de estresse com regras decididas ANTES de ver os resultados.
//   node scripts/estresse.mjs --grupo A|B|C|D|E|F|G
// Compara por ano (2024, 2025, 2026) e total; mostra intervalo de confianca (bootstrap) da expectativa.
import { CONFIG } from '../lib/config.mjs';
import * as db from '../lib/db.mjs';
import { rodarBacktest } from '../lib/backtest/engine.mjs';
import { rodarSmcPro } from '../lib/backtest/smcpro.mjs';
import { resolver } from '../lib/backtest/engine.mjs';
import { planejar } from '../lib/smc/plano.mjs';
import { criarViesMultiTF } from '../lib/smc/vies.mjs';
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
if (grupo === 'E') {
  const emJanela = (t) => sessoes(t).some((n) => n !== 'Nova York');
  const sn = rodarBacktest(velas, { ...base, filtro: ({ t }) => emJanela(t) });
  relatar('SISTEMA COMO OPERA: so dentro de Toquio/HK/Londres (RR liquido >= 3)', sn);

  const dias = new Set(velas.filter((v) => { const d = new Date(v.t).getUTCDay(); return d >= 1 && d <= 5; }).map((v) => new Date(v.t).toISOString().slice(0, 10))).size;
  console.log(`\n== FREQUENCIA DE ALERTAS == dias uteis na amostra: ${dias} | sinais dentro das janelas: ${sn.length} | por dia util: ${(sn.length / dias).toFixed(2)} | por semana: ${(5 * sn.length / dias).toFixed(1)}`);
  const porSessao = {};
  for (const x of sn) { const k = sessoes(x.t).filter((n) => n !== 'Nova York').join('+'); (porSessao[k] ||= []).push(x); }
  console.log('sessao | fechados | acerto% | expectativa R | fator lucro');
  for (const [k, l] of Object.entries(porSessao)) { const r = resumir(l); console.log(`${k} | ${r.fechados} | ${r.taxaAcertoPct} | ${r.expectativaR} | ${r.fatorLucro}`); }
  const porMes = {};
  for (const x of sn) { const k = new Date(x.t).toISOString().slice(0, 7); porMes[k] = (porMes[k] || 0) + 1; }
  const meses = Object.values(porMes).sort((a, b) => a - b);
  console.log(`sinais por mes: minimo ${meses[0]} | mediana ${meses[Math.floor(meses.length / 2)]} | maximo ${meses.at(-1)}`);

  // ATRASO: e se a entrada nao for uma ordem limite ja posta, e sim a mercado N velas depois do toque?
  console.log('\n== ATRASO NA ENTRADA (a mercado, N velas de 5 min apos o toque; entra so se o RR liquido ainda for >= 3) ==');
  console.log('atraso | entrou | ja bateu stop (evitou) | ja bateu alvo (perdeu) | RR cairia < 3 | expectativa R de quem entrou | R total por sinal original');
  const base0 = sn.filter((x) => x.rrReal !== null && x.rrReal !== undefined);
  const e0 = (base0.reduce((a, x) => a + x.rrReal, 0) / base0.length).toFixed(2);
  console.log(`ordem limite ja posta (base) | ${base0.length} | - | - | - | ${e0} | ${e0}`);
  for (const N of [0, 1, 2, 3]) {
    let entrou = 0, evitou = 0, perdeu = 0, rrBaixo = 0, soma = 0;
    for (const x of sn) {
      const dir = x.direcao;
      const stopHit = (v) => (dir === 'alta' ? v.l <= x.stop : v.h >= x.stop);
      const alvoHit = (v) => (dir === 'alta' ? v.h >= x.alvo : v.l <= x.alvo);
      const j = x.idx + N;
      if (j >= velas.length - 1) continue;
      let barrado = null;
      for (let k = x.idx; k <= j; k++) { if (stopHit(velas[k])) { barrado = 'stop'; break; } if (alvoHit(velas[k])) { barrado = 'alvo'; break; } }
      if (barrado === 'stop') { evitou++; continue; }
      if (barrado === 'alvo') { perdeu++; continue; }
      const ent = velas[j].c;
      const risco = Math.abs(ent - x.stop);
      const rr = (Math.abs(x.alvo - ent) - SP) / (risco + SP);
      if (!(rr >= CONFIG.minRR)) { rrBaixo++; continue; }
      const res = resolver(velas, j, dir, { entrada: ent, stop: x.stop, alvo: x.alvo, risco, rr }, { maxVelas: 96, spread: SP, tfMin: 5, mercado: true });
      if (res.rrReal === null || res.rrReal === undefined) continue;
      entrou++; soma += res.rrReal;
    }
    console.log(`${N} vela(s) = ${N * 5} min | ${entrou} | ${evitou} | ${perdeu} | ${rrBaixo} | ${entrou ? (soma / entrou).toFixed(2) : '-'} | ${(soma / sn.length).toFixed(2)}`);
  }

  // TEMPO DE AVISO: quantas velas ANTES do toque a zona ja estava armada (plano aprovado + vies alinhado)?
  console.log('\n== TEMPO DE AVISO (zona armada antes do toque) ==');
  const vies = criarViesMultiTF(velas);
  const avisos = [], desdeCriacao = [];
  for (const x of sn) {
    const z = { direcao: x.direcao, min: x.zonaMin, max: x.zonaMax };
    let n = 0;
    for (let k = x.idx - 1; k >= x.zonaIdx && k >= 60; k--) {
      const w = velas.slice(Math.max(0, k - 299), k + 1);
      const p = planejar(z, w, w.length - 1, { minRR: CONFIG.minRR, spread: SP });
      const v = vies(velas[k].t + 300000);
      if (!p || !p.aprovado || v.final !== x.direcao) break;
      n++;
    }
    avisos.push(n); desdeCriacao.push(x.idx - x.zonaIdx);
  }
  const q = (a, p) => { const b = [...a].sort((m, n2) => m - n2); return b[Math.floor((b.length - 1) * p)]; };
  const pct = (a, f) => (100 * a.filter(f).length / a.length).toFixed(0);
  console.log(`velas de aviso (armada antes do toque): p25 ${q(avisos, 0.25)} | mediana ${q(avisos, 0.5)} | p75 ${q(avisos, 0.75)}  (1 vela = 5 min)`);
  console.log(`armada so no toque (0 velas): ${pct(avisos, (n) => n === 0)}% | >= 3 velas (15 min): ${pct(avisos, (n) => n >= 3)}% | >= 12 velas (1 h): ${pct(avisos, (n) => n >= 12)}%`);
  console.log(`idade da zona no toque: mediana ${q(desdeCriacao, 0.5)} velas | p75 ${q(desdeCriacao, 0.75)}`);
}

// ---------- helpers de F e G ----------
const emJanelaOp = (t) => sessoes(t).some((n) => n !== 'Nova York');
function semanas(sn, t0, t1) { return Math.max(1, (t1 - t0) / (7 * 86400000)); }
function linhaFreq(sn, t0, t1) {
  const r = resumir(sn);
  const sem = semanas(sn, t0, t1);
  const porSem = sn.length / sem;
  const rr = +r.rrPrevistoMedio || 0;
  const be = rr > 0 ? (100 / (1 + rr)).toFixed(1) : '?';
  const risco = sn.length ? (sn.reduce((a, s) => a + (s.risco || 0), 0) / sn.length) : 0;
  console.log(`frequencia: ${porSem.toFixed(1)} sinais/semana | acerto ${r.taxaAcertoPct}% contra ponto de equilibrio ~${be}% (RR previsto medio ${r.rrPrevistoMedio}) | R por semana = ${(porSem * (+r.expectativaR || 0)).toFixed(2)} | stop medio US$ ${risco.toFixed(2)} por onca (spread = ${(100 * SP / (risco || 1)).toFixed(0)}% do stop)`);
}
if (grupo === 'F') {
  console.log('\nRR 2:1 NO M5 (3 anos). Regra fixada antes: adota so se 2025 E 2026 tiverem >= 100 fechadas, expectativa > 0 e fator de lucro >= 1,15; e se o R por semana superar o da referencia RR 3 nas janelas. O ponto de equilibrio do acerto com RR 2 e ~33%, com RR 3 e 25% (o spread sobe isso).');
  const J = { filtro: ({ t }) => emJanelaOp(t) };
  const t0 = velas[0].t, t1 = velas.at(-1).t;
  const vars = [
    ['F0 REFERENCIA: RR liquido >= 3, janelas', { minRR: 3, ...J }],
    ['F1 RR liquido >= 2, alvo = swing mais proximo, todas as horas', { minRR: 2 }],
    ['F2 RR liquido >= 2, alvo = swing mais proximo, janelas', { minRR: 2, ...J }],
    ['F3 RR liquido >= 2, alvo = 1o swing que ja da RR >= 2, janelas', { minRR: 2, alvoRR: 2, ...J }],
    ['F2s = F2 com spread dobrado (0,60)', { minRR: 2, spread: SP * 2, ...J }],
  ];
  for (const [nome, o] of vars) { const sn = rodarBacktest(velas, { ...base, ...o }); relatar(nome, sn); linhaFreq(sn, t0, t1); }
}
if (grupo === 'G') {
  const dei = process.argv.indexOf('--de');
  const de = dei > -1 ? process.argv[dei + 1] : '2026-06-01';
  const t0 = Date.parse(de + 'T00:00:00Z');
  const rm1 = await db.query("select hora, abertura, maxima, minima, fechamento, volume from candles where simbolo = $1 and timeframe = 'M1' and fonte = 'dukascopy' and hora >= $2 order by hora", [CONFIG.simbolo, new Date(t0)]);
  const m1 = rm1.map((r) => ({ t: new Date(r.hora).getTime(), o: +r.abertura, h: +r.maxima, l: +r.minima, c: +r.fechamento, v: +r.volume || 0 }));
  console.log(`\nM1: ${m1.length} velas de ${new Date(m1[0].t).toISOString().slice(0, 10)} a ${new Date(m1.at(-1).t).toISOString().slice(0, 10)}. Viés de tempo maior vem do M5 (mais historico). Regra fixada antes (so hipotese, amostra de ~6 meses): M1 so e interessante se >= 100 fechadas, expectativa > 0, fator de lucro >= 1,15, >= 4 de 6 meses positivos E expectativa maior que a do M5 no mesmo periodo e com o mesmo RR.`);
  const t1 = m1.at(-1).t;
  const viesM5 = criarViesMultiTF(velas);
  const J = { filtro: ({ t }) => emJanelaOp(t) };
  const mes = (s) => new Date(s.t).toISOString().slice(0, 7);
  function relMes(nome, sn) {
    console.log(`\n== ${nome} ==`);
    console.log('mes | fechados | acerto% | expectativa R | fator lucro');
    let pos = 0, n = 0;
    for (const m of [...new Set(sn.map(mes))].sort()) { const r = resumir(sn.filter((s) => mes(s) === m)); n++; if (+r.expectativaR > 0) pos++; console.log(`${m} | ${r.fechados} | ${r.taxaAcertoPct} | ${r.expectativaR} | ${r.fatorLucro}`); }
    const r = resumir(sn);
    console.log(`TOTAL | ${r.fechados} | ${r.taxaAcertoPct} | ${r.expectativaR} | ${r.fatorLucro} | pior sequencia ${r.drawdownMaxR} R | meses positivos ${pos}/${n} | IC 95% ${ic95(sn)}`);
    linhaFreq(sn, t0, t1);
  }
  const m5 = (o) => rodarBacktest(velas, { ...base, ...o }).filter((s) => s.t >= t0);
  const um = (o) => rodarBacktest(m1, { ...base, janela: 300, maxVelas: 480, tfMin: 1, tf: 'M1', viesFn: viesM5, ...o });
  relMes('G0 CONTROLE M5, RR liquido >= 3, janelas, mesmo periodo', m5({ minRR: 3, ...J }));
  relMes('G1 CONTROLE M5, RR liquido >= 2, janelas, mesmo periodo', m5({ minRR: 2, ...J }));
  relMes('G2 M1, RR liquido >= 3, janelas', um({ minRR: 3, ...J }));
  relMes('G3 M1, RR liquido >= 2, janelas', um({ minRR: 2, ...J }));
  relMes('G4 M1, RR liquido >= 2, janelas, spread dobrado (0,60)', um({ minRR: 2, spread: SP * 2, ...J }));
  relMes('G5 M1, RR liquido >= 2, todas as horas', um({ minRR: 2 }));
}
if (grupo === 'H') {
  console.log('\nRR 2:1 DE VERDADE: TP fixo em exatamente 2R liquido (entrada na borda da zona, stop alem da zona, TP = entrada +- 2 x (risco + spread) + spread), sem olhar para swings. Ponto de equilibrio do acerto = 33,3%. Regra fixada antes: adota so se 2025 E 2026 tiverem >= 100 fechadas, expectativa > 0, fator de lucro >= 1,15 e R por semana acima da referencia RR 3 (0,09).');
  const J = { filtro: ({ t }) => emJanelaOp(t) };
  const t0 = velas[0].t, t1 = velas.at(-1).t;
  for (const [nome, o] of [['H1 M5, TP fixo 2R, janelas, spread 0,30', { alvoFixoRR: 2, minRR: 2, ...J }], ['H2 M5, TP fixo 2R, janelas, spread 0,60', { alvoFixoRR: 2, minRR: 2, spread: SP * 2, ...J }], ['H1h M5, TP fixo 2R, todas as horas', { alvoFixoRR: 2, minRR: 2 }]]) {
    const sn = rodarBacktest(velas, { ...base, ...o }); relatar(nome, sn); linhaFreq(sn, t0, t1);
  }
  const de0 = Date.parse('2026-06-01T00:00:00Z');
  const rm1 = await db.query("select hora, abertura, maxima, minima, fechamento, volume from candles where simbolo = $1 and timeframe = 'M1' and fonte = 'dukascopy' and hora >= $2 order by hora", [CONFIG.simbolo, new Date(de0)]);
  const m1 = rm1.map((r) => ({ t: new Date(r.hora).getTime(), o: +r.abertura, h: +r.maxima, l: +r.minima, c: +r.fechamento, v: +r.volume || 0 }));
  const viesM5 = criarViesMultiTF(velas);
  const mes = (s) => new Date(s.t).toISOString().slice(0, 7);
  const rel = (nome, sn, ta, tb) => {
    console.log(`\n== ${nome} ==\nmes | fechados | acerto% | expectativa R | fator lucro`);
    let pos = 0, n = 0;
    for (const m of [...new Set(sn.map(mes))].sort()) { const r = resumir(sn.filter((s) => mes(s) === m)); n++; if (+r.expectativaR > 0) pos++; console.log(`${m} | ${r.fechados} | ${r.taxaAcertoPct} | ${r.expectativaR} | ${r.fatorLucro}`); }
    const r = resumir(sn);
    console.log(`TOTAL | ${r.fechados} | ${r.taxaAcertoPct} | ${r.expectativaR} | ${r.fatorLucro} | pior sequencia ${r.drawdownMaxR} R | meses positivos ${pos}/${n} | IC 95% ${ic95(sn)}`);
    linhaFreq(sn, ta, tb);
  };
  const tb = m1.at(-1).t;
  rel('H3 CONTROLE M5, TP fixo 2R, janelas, jun-dez/2026', rodarBacktest(velas, { ...base, alvoFixoRR: 2, minRR: 2, ...J }).filter((s) => s.t >= de0), de0, tb);
  const um = (o) => rodarBacktest(m1, { ...base, janela: 300, maxVelas: 480, tfMin: 1, tf: 'M1', viesFn: viesM5, alvoFixoRR: 2, minRR: 2, ...J, ...o });
  rel('H4 M1, TP fixo 2R, janelas, spread 0,30', um({}), de0, tb);
  rel('H5 M1, TP fixo 2R, janelas, spread 0,60', um({ spread: SP * 2 }), de0, tb);
}
process.exit(0);
