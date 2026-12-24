// Modelo SMC "de manual" (lib/smc/modelo.mjs) em varios ativos, para ter amostra. Dados direto da Dukascopy (M5, bid, UTC), sem gravar no banco.
//   node scripts/smc-multi.mjs --ativo EURUSD --saida dir     (um job por ativo)
//   node scripts/smc-multi.mjs --juntar dir                   (junta os resultados)
// Regras fixadas ANTES de ver os resultados:
//  - 4 variantes (todas as horas, sem janela de sessao porque os ativos tem sessoes diferentes): Q1 premio/desconto ON, sem vies, RR>=2 | Q2 sem premio/desconto, RR>=2 | Q3 sem premio/desconto, RR>=3 | Q4 com vies, premio/desconto ON, RR>=2;
//  - spread por ativo (suposicao, Exness Standard): XAUUSD 0,30 | EURUSD 0,00012 | GBPUSD 0,00015 | USDJPY 0,015 | BTCUSD 25; tambem com o dobro;
//  - ACHADO (conjunto de 5 ativos) so se: >= 300 fechadas, expectativa > 0, PF >= 1,15, p < 0,05/17 (17 variantes em todos os testes do modelo) e expectativa > 0 em >= 3 dos 5 ativos.
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { resolver } from '../lib/backtest/engine.mjs';
import { resumir } from '../lib/backtest/metricas.mjs';
import { atrSeries } from '../lib/candles.mjs';
import { criarViesMultiTF } from '../lib/smc/vies.mjs';
import { gerarSetups } from '../lib/smc/modelo.mjs';

const ATIVOS = { XAUUSD: { id: 'xauusd', sp: 0.3 }, EURUSD: { id: 'eurusd', sp: 0.00012 }, GBPUSD: { id: 'gbpusd', sp: 0.00015 }, USDJPY: { id: 'usdjpy', sp: 0.015 }, BTCUSD: { id: 'btcusd', sp: 25 } };
const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : undefined; };
const VARIANTES = [
  ['Q1 premio/desconto ON, sem vies, RR >= 2', { pd: true, vies: false, minRR: 2 }],
  ['Q2 sem premio/desconto, sem vies, RR >= 2', { pd: false, vies: false, minRR: 2 }],
  ['Q3 sem premio/desconto, sem vies, RR >= 3', { pd: false, vies: false, minRR: 3 }],
  ['Q4 com vies, premio/desconto ON, RR >= 2', { pd: true, vies: true, minRR: 2 }],
];
const ano = (s) => new Date(s.t).getUTCFullYear();

function lerCsv(texto) {
  const linhas = texto.trim().split(/\r?\n/);
  const cab = linhas.shift().split(',').map((s) => s.trim().toLowerCase());
  const col = (...n) => cab.findIndex((x) => n.includes(x));
  const it = col('timestamp', 'time', 'date'), io = col('open'), ih = col('high'), il = col('low'), ic = col('close'), iv = col('volume');
  return linhas.map((l) => { const p = l.split(','); let t = /^\d+(\.\d+)?$/.test(p[it]) ? Number(p[it]) : Date.parse(p[it].includes('Z') ? p[it] : p[it].replace(' ', 'T') + 'Z'); if (t < 1e11) t *= 1000; return { t, o: +p[io], h: +p[ih], l: +p[il], c: +p[ic], v: iv >= 0 ? +p[iv] || 0 : 0 }; }).filter((v) => Number.isFinite(v.t) && Number.isFinite(v.o) && Number.isFinite(v.c));
}
function baixar(id) {
  const out = [];
  let a = new Date('2024-01-01T00:00:00Z');
  const fim = new Date('2026-12-11T00:00:00Z');
  while (a < fim) {
    const b = new Date(Math.min(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + 1, 1), fim.getTime()));
    const de = a.toISOString().slice(0, 10), ate = b.toISOString().slice(0, 10);
    for (let tent = 0; tent < 2; tent++) {
      try {
        const dir = mkdtempSync(join(tmpdir(), 'duka-'));
        execFileSync('npx', ['--yes', 'dukascopy-node', '-i', id, '-from', de, '-to', ate, '-t', 'm5', '-f', 'csv', '-dir', dir], { stdio: 'ignore', timeout: 600000 });
        const f = readdirSync(dir).find((x) => x.endsWith('.csv'));
        if (f) { const v = lerCsv(readFileSync(join(dir, f), 'utf8')); out.push(...v); console.log(`${id} ${de}: ${v.length} velas`); }
        else console.log(`${id} ${de}: sem arquivo`);
        break;
      } catch (e) { console.log(`${id} ${de}: falha (${tent + 1}/2)`); }
    }
    a = b;
  }
  const mapa = new Map(out.map((v) => [v.t, v]));
  return [...mapa.values()].sort((x, y) => x.t - y.t);
}

function executar(c, setups, spread) {
  const out = []; let livre = 0;
  for (const s of setups) {
    if (s.fill < livre) continue;
    const r = resolver(c, s.fill, s.dir, s.p, { maxVelas: 96, spread, tfMin: 5 });
    out.push({ t: c[s.fill].t, rr: s.p.rr, risco: s.p.risco, ...r });
    livre = r.minutos === null ? c.length : s.fill + Math.max(1, Math.round(r.minutos / 5));
  }
  return out;
}

function pvalor(v) {
  if (v.length < 30) return null;
  let sem = 7; const rnd = () => (sem = (sem * 1664525 + 1013904223) % 4294967296) / 4294967296;
  let le = 0; const B = 4000;
  for (let b = 0; b < B; b++) { let t = 0; for (let k = 0; k < v.length; k++) t += v[Math.floor(rnd() * v.length)]; if (t <= 0) le++; }
  return le / B;
}

if (arg('ativo')) {
  const nome = arg('ativo'), cfg = ATIVOS[nome];
  if (!cfg) throw new Error('ativo desconhecido');
  const c = baixar(cfg.id);
  console.log(`\nAtivo ${nome} | velas M5: ${c.length} | de ${new Date(c[0].t).toISOString().slice(0, 10)} a ${new Date(c.at(-1).t).toISOString().slice(0, 10)} | spread ${cfg.sp}`);
  const atr = atrSeries(c, 14);
  const vies = criarViesMultiTF(c);
  const res = {};
  for (const [vn, o] of VARIANTES) {
    const { setups, diag } = gerarSetups(c, atr, { spread: cfg.sp, tipos: ['swing'], vies: o.vies ? vies : null, filtroT: null, pd: o.pd, minRR: o.minRR });
    const sn = executar(c, setups, cfg.sp), sn2 = executar(c, setups, cfg.sp * 2);
    res[vn] = { sn: sn.map((s) => ({ t: s.t, r: s.rrReal, res: s.resultado, rr: s.rr })), sn2: sn2.map((s) => ({ t: s.t, r: s.rrReal })) };
    console.log(`\n== ${nome} | ${vn} ==`);
    console.log(`funil: varreduras ${diag.varreduras} -> MSS ${diag.mss} -> FVG ${diag.fvg} -> premio/desconto ${diag.premioDesconto} -> RR ok ${diag.rrOk} -> tocadas ${diag.tocadas} -> finais ${diag.finais}`);
    console.log('periodo | fechados | acerto% | expectativa R | fator lucro');
    for (const [rot, l] of [['2024', sn.filter((s) => ano(s) === 2024)], ['2025', sn.filter((s) => ano(s) === 2025)], ['2026', sn.filter((s) => ano(s) === 2026)], ['TOTAL', sn]]) { const r = resumir(l); console.log(`${rot} | ${r.fechados} | ${r.taxaAcertoPct} | ${r.expectativaR} | ${r.fatorLucro}`); }
    console.log(`spread dobrado: ${resumir(sn2).expectativaR} R | RR previsto medio ${resumir(sn).rrPrevistoMedio}`);
  }
  const dir = arg('saida') || 'saida';
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${nome}.json`), JSON.stringify(res));
  process.exit(0);
}

if (arg('juntar')) {
  const dir = arg('juntar');
  const dados = {};
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) dados[f.replace('.json', '')] = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const nomes = Object.keys(dados);
  console.log(`ATIVOS JUNTADOS: ${nomes.join(', ')}`);
  console.log('REGRA (fixada antes): achado so com >= 300 fechadas, expectativa > 0, PF >= 1,15, p < 0,05/17 e expectativa > 0 em >= 3 dos 5 ativos.');
  const conta = (l) => { const f = l.filter((s) => s.res === 'alvo' || s.res === 'stop'); const v = l.filter((s) => s.r !== null && s.r !== undefined).map((s) => s.r); const g = v.filter((x) => x > 0).reduce((a, x) => a + x, 0), p = Math.abs(v.filter((x) => x < 0).reduce((a, x) => a + x, 0)); return { n: f.length, acerto: f.length ? 100 * f.filter((s) => s.res === 'alvo').length / f.length : 0, exp: v.length ? v.reduce((a, x) => a + x, 0) / v.length : 0, pf: p ? g / p : 0, v }; };
  for (const [vn] of VARIANTES) {
    console.log(`\n== JUNTO | ${vn} ==`);
    console.log('ativo | fechados | acerto% | expectativa R | fator lucro | expectativa R com spread dobrado');
    let todos = [], pos = 0, todos2 = [];
    for (const nome of nomes) {
      const d = dados[nome][vn]; if (!d) continue;
      const k = conta(d.sn); const k2 = conta(d.sn2.map((s) => ({ ...s, res: 'x' })));
      todos = todos.concat(d.sn); todos2 = todos2.concat(d.sn2.map((s) => ({ ...s, res: 'x' })));
      if (k.exp > 0) pos++;
      console.log(`${nome} | ${k.n} | ${k.acerto.toFixed(1)} | ${k.exp.toFixed(2)} | ${k.pf.toFixed(2)} | ${k2.exp.toFixed(2)}`);
    }
    const k = conta(todos), k2 = conta(todos2), p = pvalor(k.v);
    const achado = k.n >= 300 && k.exp > 0 && k.pf >= 1.15 && p !== null && p < 0.05 / 17 && pos >= 3;
    console.log(`CONJUNTO | ${k.n} | ${k.acerto.toFixed(1)} | ${k.exp.toFixed(2)} | ${k.pf.toFixed(2)} | ${k2.exp.toFixed(2)} | p (<= 0) = ${p} | ativos positivos ${pos}/${nomes.length} | regra: ${achado ? 'ACHADO' : k.n < 300 ? 'AMOSTRA INSUFICIENTE' : 'NAO atende'}`);
  }
  process.exit(0);
}
