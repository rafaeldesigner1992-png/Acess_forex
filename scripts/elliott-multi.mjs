// CONFLUENCIA SMC + ZONAS DE ELLIOTT (interpretacao mecanica, a confirmar com o grupo do usuario).
//   node scripts/elliott-multi.mjs --ativo XAUUSD --saida dir   |   node scripts/elliott-multi.mjs --juntar dir
// Definicao FIXADA ANTES: "zona de Elliott" = zona de retracao da ultima perna impulsiva (zigzag de swings k=5 confirmados, perna >= 3 ATR) = 50% a 78,6% da perna
//   (onda 2/4 em Fibonacci); alta: perna fundo->topo, zona = [topo - 0,786*perna ; topo - 0,5*perna]; baixa: espelho. Preco ainda dentro da perna (nao rompeu o inicio).
//   CONFLUENCIA = a zona SMC (FVG/OB do motor base, 1o toque, vies H1/H4/D1) sobrepoe a zona de Elliott. Entrada, stop e alvo = motor base (RR liquido >= 3); sem filtro de horario (ativos tem sessoes diferentes).
// Variantes: C0 controle sem confluencia | E1 confluencia 50-78,6 | E2 confluencia so 61,8-78,6 | E3 como E1 com TP fixo 2R liquido. Spread (suposto; XAU medido): XAUUSD 0,60 | BTCUSD 25 | US30 3,0 | JP225 10; E1 tambem com o dobro.
// CONFIRMADA so se, no conjunto dos 4 ativos, E1, E2 ou E3: >= 300 fechadas, expectativa > 0, PF >= 1,15, p < 0,05/3, positiva em >= 3 dos 4 ativos E expectativa maior que a do controle C0.
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { rodarBacktest } from '../lib/backtest/engine.mjs';
import { resumir } from '../lib/backtest/metricas.mjs';
import { atrSeries } from '../lib/candles.mjs';

const ATIVOS = { XAUUSD: { id: 'xauusd', sp: 0.6 }, BTCUSD: { id: 'btcusd', sp: 25 }, US30: { id: 'usa30idxusd', sp: 3 }, JP225: { id: 'jpnidxjpy', sp: 10 } };
const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : undefined; };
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



function perna(w, dir) {
  const K = 5, n = w.length, u = n - 1; const sw = [];
  for (let j = K; j <= u - K; j++) {
    let h = true, l = true;
    for (let q = 1; q <= K; q++) { if (!(w[j].h > w[j - q].h && w[j].h > w[j + q].h)) h = false; if (!(w[j].l < w[j - q].l && w[j].l < w[j + q].l)) l = false; }
    if (h) sw.push({ tipo: 'H', idx: j, p: w[j].h }); if (l) sw.push({ tipo: 'L', idx: j, p: w[j].l });
  }
  const zz = [];
  for (const s of sw) { const ult = zz[zz.length - 1]; if (ult && ult.tipo === s.tipo) { if ((s.tipo === 'H' && s.p > ult.p) || (s.tipo === 'L' && s.p < ult.p)) zz[zz.length - 1] = s; } else zz.push(s); }
  if (zz.length < 2) return null;
  const b = zz[zz.length - 1], a = zz[zz.length - 2];
  if (dir === 'alta' && !(a.tipo === 'L' && b.tipo === 'H')) return null;
  if (dir === 'baixa' && !(a.tipo === 'H' && b.tipo === 'L')) return null;
  return { ini: a.p, fim: b.p };
}
function confluencia(w, z, atr, lo, hi) {
  const p = perna(w, z.direcao); if (!p) return false;
  const L = Math.abs(p.fim - p.ini); if (L < 3 * atr) return false;
  const px = w[w.length - 1].c;
  let zl, zh;
  if (z.direcao === 'alta') { zl = p.fim - hi * L; zh = p.fim - lo * L; if (px <= p.ini) return false; } else { zl = p.fim + lo * L; zh = p.fim + hi * L; if (px >= p.ini) return false; }
  return z.min <= zh && z.max >= zl;
}
function pvalor(v) {
  if (v.length < 30) return null;
  let sem = 7; const rnd = () => (sem = (sem * 1664525 + 1013904223) % 4294967296) / 4294967296;
  let le = 0; const B = 4000;
  for (let b = 0; b < B; b++) { let t = 0; for (let k = 0; k < v.length; k++) t += v[Math.floor(rnd() * v.length)]; if (t <= 0) le++; }
  return le / B;
}
const VAR = [['C0', 1, null, {}], ['E1', 1, [0.5, 0.786], {}], ['E2', 1, [0.618, 0.786], {}], ['E3', 1, [0.5, 0.786], { alvoFixoRR: 2, minRR: 2 }], ['E1x2', 2, [0.5, 0.786], {}]];
if (arg('ativo')) {
  const nome = arg('ativo'), cfg = ATIVOS[nome]; if (!cfg) throw new Error('ativo desconhecido');
  const c = baixar(cfg.id); const atr = atrSeries(c, 14); const mapa = new Map(c.map((x, i) => [x.t, i]));
  console.log(`Ativo ${nome} | velas M5: ${c.length}`);
  const res = {};
  for (const [vn, f, fib, extra] of VAR) {
    const sn = rodarBacktest(c, { minRR: 3, spread: cfg.sp * f, ...extra, filtro: fib ? ({ t, zona, velas }) => confluencia(velas, zona, atr[mapa.get(t)] || 0, fib[0], fib[1]) : null });
    res[vn] = sn.map((s) => ({ t: s.t, r: s.rrReal ?? null, res: s.resultado }));
    const r = resumir(sn); console.log(`${nome} ${vn} | fechadas ${r.fechados} | acerto ${r.taxaAcertoPct} | exp ${r.expectativaR} R | PF ${r.fatorLucro}`);
  }
  mkdirSync(arg('saida') || 'saida', { recursive: true }); writeFileSync(join(arg('saida') || 'saida', `${nome}.json`), JSON.stringify(res)); process.exit(0);
}
if (arg('juntar')) {
  const dir = arg('juntar'); const D = {};
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) D[f.replace('.json', '')] = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const st = (l) => { const f = l.filter((s) => s.res === 'alvo' || s.res === 'stop' || s.res === 'parcial'); const v = l.filter((s) => s.r !== null).map((s) => s.r); const g = v.filter((x) => x > 0).reduce((a, x) => a + x, 0), p = Math.abs(v.filter((x) => x < 0).reduce((a, x) => a + x, 0)); return { n: f.length, exp: v.length ? v.reduce((a, x) => a + x, 0) / v.length : 0, pf: p ? g / p : 0, v }; };
  const nomes = Object.keys(D); console.log('ATIVOS:', nomes.join(', '));
  const exps = {};
  for (const [vn] of VAR) {
    console.log(`\n== ${vn} ==`); let todos = [], pos = 0;
    for (const n of nomes) { const k = st(D[n][vn]); todos = todos.concat(D[n][vn]); if (k.exp > 0) pos++; console.log(`${n}: ${k.n} fechadas | exp ${k.exp.toFixed(2)} | PF ${k.pf.toFixed(2)}`); }
    const K = st(todos), p = pvalor(K.v); exps[vn] = K.exp;
    const ok = ['E1', 'E2', 'E3'].includes(vn) && K.n >= 300 && K.exp > 0 && K.pf >= 1.15 && p !== null && p < 0.05 / 3 && pos >= 3;
    console.log(`CONJUNTO: ${K.n} fechadas | exp ${K.exp.toFixed(2)} | PF ${K.pf.toFixed(2)} | p ${p} | positivos ${pos}/${nomes.length} | ${['E1', 'E2', 'E3'].includes(vn) ? (ok ? 'passa criterio basico' : K.n < 300 ? 'AMOSTRA INSUFICIENTE' : 'NAO atende') : ''}`);
  }
  const bate = ['E1', 'E2', 'E3'].filter((v) => exps[v] > exps.C0);
  console.log(`\nconfluencia melhora o controle (exp maior que C0 ${exps.C0.toFixed(2)}): ${bate.join(', ') || 'nenhuma'}`);
  process.exit(0);
}
