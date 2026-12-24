// TESTE PRE-REGISTRADO da janela de Nova York (hipotese vinda de um resultado a posteriori: +0,24 R em 191 operacoes no ouro, spread 0,60).
//   node scripts/ny-prereg.mjs --ativo XAUUSD --saida dir   |   node scripts/ny-prereg.mjs --juntar dir
// REGRAS FIXADAS ANTES de rodar nos outros ativos e por ano:
//  - sistema = SMC base do repo (rodarBacktest: zona FVG/OB, 1o toque, vies H1/H4/D1, RR liquido >= 3, M5), SO operacoes cujo sinal ocorre em 08:00-11:30 de Nova York (horario local, com horario de verao); sem outros filtros; nenhum parametro ajustado;
//  - spread: XAUUSD 0,60 (medido, Dukascopy) | EURUSD 0,00012 | GBPUSD 0,00015 | USDJPY 0,015 | BTCUSD 25 (suposicoes); testa tambem o dobro;
//  - HIPOTESE CONFIRMADA so se TODAS: (1) ouro: expectativa > 0 em CADA ano 2024, 2025 e 2026, com >= 30 fechadas por ano; (2) ouro com spread dobrado (1,20) ainda > 0 no total; (3) OUTROS 4 ativos juntos (amostra que nao foi usada para formular a hipotese): >= 150 fechadas, expectativa > 0, PF >= 1,15, p < 0,05 e positivos em >= 3 dos 4. Falhou qualquer uma = NAO confirmada.
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { rodarBacktest } from '../lib/backtest/engine.mjs';
import { resumir } from '../lib/backtest/metricas.mjs';
import { partesLocais } from '../lib/sessions.mjs';

const ATIVOS = { XAUUSD: { id: 'xauusd', sp: 0.6 }, EURUSD: { id: 'eurusd', sp: 0.00012 }, GBPUSD: { id: 'gbpusd', sp: 0.00015 }, USDJPY: { id: 'usdjpy', sp: 0.015 }, BTCUSD: { id: 'btcusd', sp: 25 } };
const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : undefined; };
const emNY = (t) => { const p = partesLocais(t, 'America/New_York'); return p.dia <= 5 && p.minutos >= 480 && p.minutos < 690; };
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


function pvalor(v) {
  if (v.length < 30) return null;
  let sem = 7; const rnd = () => (sem = (sem * 1664525 + 1013904223) % 4294967296) / 4294967296;
  let le = 0; const B = 4000;
  for (let b = 0; b < B; b++) { let t = 0; for (let k = 0; k < v.length; k++) t += v[Math.floor(rnd() * v.length)]; if (t <= 0) le++; }
  return le / B;
}
if (arg('ativo')) {
  const nome = arg('ativo'), cfg = ATIVOS[nome]; if (!cfg) throw new Error('ativo desconhecido');
  const c = baixar(cfg.id);
  console.log(`Ativo ${nome} | velas M5: ${c.length}`);
  const res = {};
  for (const [rot, f] of [['x1', 1], ['x2', 2]]) {
    const sn = rodarBacktest(c, { minRR: 3, spread: cfg.sp * f, filtro: ({ t }) => emNY(t) });
    res[rot] = sn.map((s) => ({ t: s.t, r: s.rrReal ?? null, res: s.resultado }));
    const r = resumir(sn); console.log(`${nome} spread x${f} | fechadas ${r.fechados} | acerto ${r.taxaAcertoPct} | exp ${r.expectativaR} R | PF ${r.fatorLucro}`);
    if (f === 1) for (const y of [2024, 2025, 2026]) { const ry = resumir(sn.filter((s) => ano(s) === y)); console.log(`   ${y}: ${ry.fechados} fechadas | exp ${ry.expectativaR} | PF ${ry.fatorLucro}`); }
  }
  mkdirSync(arg('saida') || 'saida', { recursive: true });
  writeFileSync(join(arg('saida') || 'saida', `${nome}.json`), JSON.stringify(res));
  process.exit(0);
}
if (arg('juntar')) {
  const dir = arg('juntar'); const D = {};
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) D[f.replace('.json', '')] = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const st = (l) => { const f = l.filter((s) => s.res === 'alvo' || s.res === 'stop' || s.res === 'parcial'); const v = l.filter((s) => s.r !== null).map((s) => s.r); const g = v.filter((x) => x > 0).reduce((a, x) => a + x, 0), p = Math.abs(v.filter((x) => x < 0).reduce((a, x) => a + x, 0)); return { n: f.length, exp: v.length ? v.reduce((a, x) => a + x, 0) / v.length : 0, pf: p ? g / p : 0, v }; };
  console.log('ATIVOS:', Object.keys(D).join(', '));
  let ok1 = true, ok2 = false, ok3 = false;
  const ouro = D.XAUUSD;
  if (ouro) {
    console.log('\nOURO por ano (spread 0,60):');
    for (const y of [2024, 2025, 2026]) { const k = st(ouro.x1.filter((s) => new Date(s.t).getUTCFullYear() === y)); console.log(`${y}: ${k.n} fechadas | exp ${k.exp.toFixed(2)} | PF ${k.pf.toFixed(2)}`); if (!(k.n >= 30 && k.exp > 0)) ok1 = false; }
    const k2 = st(ouro.x2); ok2 = k2.exp > 0; console.log(`OURO spread 1,20: ${k2.n} fechadas | exp ${k2.exp.toFixed(2)}`);
  } else ok1 = false;
  const outros = Object.keys(D).filter((n) => n !== 'XAUUSD'); let todos = [], pos = 0;
  console.log('\nOUTROS ativos (spread suposto):');
  for (const n of outros) { const k = st(D[n].x1); todos = todos.concat(D[n].x1); if (k.exp > 0) pos++; console.log(`${n}: ${k.n} fechadas | exp ${k.exp.toFixed(2)} | PF ${k.pf.toFixed(2)} | spread dobrado exp ${st(D[n].x2).exp.toFixed(2)}`); }
  const K = st(todos), p = pvalor(K.v); ok3 = K.n >= 150 && K.exp > 0 && K.pf >= 1.15 && p !== null && p < 0.05 && pos >= 3;
  console.log(`CONJUNTO OUTROS: ${K.n} fechadas | exp ${K.exp.toFixed(2)} | PF ${K.pf.toFixed(2)} | p ${p} | positivos ${pos}/${outros.length}`);
  console.log(`\nCRITERIOS: (1) ouro positivo em cada ano ${ok1 ? 'SIM' : 'NAO'} | (2) ouro com spread dobrado > 0 ${ok2 ? 'SIM' : 'NAO'} | (3) outros ativos ${ok3 ? 'SIM' : 'NAO'} => HIPOTESE ${ok1 && ok2 && ok3 ? 'CONFIRMADA' : 'NAO CONFIRMADA'}`);
  process.exit(0);
}
