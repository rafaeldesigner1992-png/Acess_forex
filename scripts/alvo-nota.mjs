// ALVO FIXO US$ 1 / US$ 2 SO COM NOTA >= 3 (porta da nota 0-6 do indicador) E JANELA ABERTA. Regras fixadas ANTES de ver o resultado.
// Base: sinais do SMC base (motor, 1o toque, vies D1/H4/H1 >= 2 de 3), Toquio/HK/Londres, M5, TP liquido = P US$/onca, stop estrutural, 96 velas no maximo.
// NOTA (0-6) = (1) Diario em desconto (compra) ou premio (venda): posicao da ultima M5 na faixa dos 20 dias diarios ANTERIORES (UTC), <0,5 compra / >0,5 venda
//   + (2) vies H4 EMA20/50 a favor + (3) vies H1 a favor + (4) zona sobrepoe zona FVG/OB H1 ou H4 ainda valida (ultimas 40 criadas, mesma direcao; detectores do repo, nao os do Pine)
//   + (5) zona sobrepoe zona de Elliott 50-78,6% (zigzag k=5, perna >= 3 ATR, como em elliott-multi) + (6) ultimo BOS/CHoCH (pivo k=10, quebra por fechamento) na direcao da operacao.
// Variantes: A (todas, controle), B (nota >= 3). Decisao SO em B, spread 0,40, P=1 e P=2 (Bonferroni 0,05/2): em 2025 E 2026 >= 100 fechadas, expectativa > 0, PF >= 1,15, p(bootstrap) < 0,025.
// Menos de 100 fechadas em um ano = AMOSTRA INSUFICIENTE (inconclusivo; nao conta como adocao nem como prova de ausencia). Spreads 0,20 e 0,60 e as faixas de nota sao descritivos.
import { CONFIG } from '../lib/config.mjs';
import * as db from '../lib/db.mjs';
import { rodarBacktest } from '../lib/backtest/engine.mjs';
import { janelasAtivas } from '../lib/sessions.mjs';
import { criarViesMultiTF } from '../lib/smc/vies.mjs';
import { detectarFVG, detectarOB, evoluirZonas } from '../lib/smc/detect.mjs';
import { resample, atrSeries } from '../lib/candles.mjs';
import { readFileSync } from 'node:fs';
const cfgJ = JSON.parse(readFileSync(new URL('../config/janelas.json', import.meta.url)));
const emJan = (t) => janelasAtivas(t, cfgJ.janelas.map((j) => ({ ...j, ativa: true }))).some((j) => j.nome !== 'Nova York');
const rows = await db.query("select hora, abertura, maxima, minima, fechamento from candles where simbolo = $1 and timeframe = 'M5' and fonte = 'dukascopy' order by hora", [CONFIG.simbolo]);
const c = rows.map((r) => ({ t: new Date(r.hora).getTime(), o: +r.abertura, h: +r.maxima, l: +r.minima, c: +r.fechamento, v: 0 }));
console.log(`Ativo ${CONFIG.simbolo} | M5 ${c.length}`);
const mapa = new Map(c.map((x, i) => [x.t, i]));
const atr = atrSeries(c, 14);
const vies = criarViesMultiTF(c);

// (1) Diario: faixa dos 20 dias anteriores
const d1 = resample(c, 1440);
const d1faixa = new Map();
for (let m = 20; m < d1.length; m++) { let hi = -Infinity, lo = Infinity; for (let q = m - 20; q < m; q++) { hi = Math.max(hi, d1[q].h); lo = Math.min(lo, d1[q].l); } d1faixa.set(d1[m].t, { hi, lo }); }
const pdOk = (i, dir) => { const f = d1faixa.get(Math.floor(c[i].t / 86400000) * 86400000); if (!f || f.hi <= f.lo) return false; const p = (c[i].c - f.lo) / (f.hi - f.lo); return dir === 'alta' ? p < 0.5 : p > 0.5; };

// (4) zonas H1/H4 validas no tempo
function zonasHtf(tfMin) {
  const b = resample(c, tfMin);
  const z = evoluirZonas([...detectarFVG(b), ...detectarOB(b)], b).map((q) => ({ dir: q.direcao, min: q.min, max: q.max, cria: q.t + tfMin * 60000, inval: q.invalidIdx === null ? Infinity : b[q.invalidIdx].t + tfMin * 60000 }));
  return z.sort((x, y) => x.cria - y.cria);
}
const Z = [zonasHtf(60), zonasHtf(240)];
function sobrepoeHtf(ms, dir, mn, mx) {
  for (const lista of Z) {
    let lo = 0, hi = lista.length - 1, r = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (lista[m].cria <= ms) { r = m; lo = m + 1; } else hi = m - 1; }
    let validas = 0;
    for (let k = r; k >= 0 && validas < 40; k--) {
      const q = lista[k]; if (q.inval <= ms) continue;
      validas++;
      if (q.dir === dir && q.min <= mx && q.max >= mn) return true;
    }
  }
  return false;
}

// (5) Elliott (igual ao elliott-multi)
function perna(w, dir) {
  const K = 5, n = w.length, u = n - 1; const sw = [];
  for (let j = K; j <= u - K; j++) {
    let h = true, l = true;
    for (let q = 1; q <= K; q++) { if (!(w[j].h > w[j - q].h && w[j].h > w[j + q].h)) h = false; if (!(w[j].l < w[j - q].l && w[j].l < w[j + q].l)) l = false; }
    if (h) sw.push({ tipo: 'H', p: w[j].h }); if (l) sw.push({ tipo: 'L', p: w[j].l });
  }
  const zz = [];
  for (const s of sw) { const ult = zz[zz.length - 1]; if (ult && ult.tipo === s.tipo) { if ((s.tipo === 'H' && s.p > ult.p) || (s.tipo === 'L' && s.p < ult.p)) zz[zz.length - 1] = s; } else zz.push(s); }
  if (zz.length < 2) return null;
  const b = zz[zz.length - 1], a = zz[zz.length - 2];
  if (dir === 'alta' && !(a.tipo === 'L' && b.tipo === 'H')) return null;
  if (dir === 'baixa' && !(a.tipo === 'H' && b.tipo === 'L')) return null;
  return { ini: a.p, fim: b.p };
}
function elliott(w, dir, mn, mx, a) {
  const p = perna(w, dir); if (!p) return false;
  const L = Math.abs(p.fim - p.ini); if (L < 3 * a) return false;
  const px = w[w.length - 1].c; let zl, zh;
  if (dir === 'alta') { zl = p.fim - 0.786 * L; zh = p.fim - 0.5 * L; if (px <= p.ini) return false; } else { zl = p.fim + 0.5 * L; zh = p.fim + 0.786 * L; if (px >= p.ini) return false; }
  return mn <= zh && mx >= zl;
}

// (6) ultimo BOS/CHoCH (pivo k=10, quebra por fechamento), por barra
const KE = 10; const ultQ = new Int8Array(c.length);
{ let lastPH = null, lastPL = null, phOk = false, plOk = false, q = 0;
  for (let i = 0; i < c.length; i++) {
    const j = i - KE;
    if (j >= KE) {
      let h = true, l = true;
      for (let k = 1; k <= KE; k++) { if (!(c[j].h > c[j - k].h && c[j].h > c[j + k].h)) h = false; if (!(c[j].l < c[j - k].l && c[j].l < c[j + k].l)) l = false; }
      if (h) { lastPH = c[j].h; phOk = true; } if (l) { lastPL = c[j].l; plOk = true; }
    }
    if (phOk && c[i].c > lastPH) { phOk = false; q = 1; }
    if (plOk && c[i].c < lastPL) { plOk = false; q = -1; }
    ultQ[i] = q;
  } }

const cache = new Map();
function nota(t, z, velas) {
  const k = `${t}|${z.direcao}|${z.min}|${z.max}`; if (cache.has(k)) return cache.get(k);
  const i = mapa.get(t), ms = t + 300000, v = vies(ms), d = z.direcao === 'alta' ? 1 : -1;
  const n = (pdOk(i, z.direcao) ? 1 : 0) + (v.H4 === z.direcao ? 1 : 0) + (v.H1 === z.direcao ? 1 : 0) + (sobrepoeHtf(ms, z.direcao, z.min, z.max) ? 1 : 0) + (elliott(velas, z.direcao, z.min, z.max, atr[i] || 0) ? 1 : 0) + (ultQ[i] === d ? 1 : 0);
  cache.set(k, n); return n;
}

const ano = (s) => new Date(s.t).getUTCFullYear();
function stats(sn, SP) {
  const f = sn.filter((s) => (s.resultado === 'alvo' || s.resultado === 'stop' || s.resultado === 'expirado') && s.rrReal != null);
  const usd = f.map((s) => s.rrReal * (s.risco + SP));
  const n = f.length, m = n ? usd.reduce((a, b) => a + b, 0) / n : 0;
  const g = usd.filter((x) => x > 0).reduce((a, b) => a + b, 0), p = Math.abs(usd.filter((x) => x < 0).reduce((a, b) => a + b, 0));
  const alvos = f.filter((s) => s.resultado === 'alvo').length;
  const be = n ? f.reduce((a, s) => a + (s.risco + SP) / (s.rr * (s.risco + SP) + s.risco + SP), 0) / n : 0;
  return { n, acerto: n ? alvos / n : 0, be, m, total: usd.reduce((a, b) => a + b, 0), pf: p ? g / p : 0, stopMed: n ? f.reduce((a, s) => a + s.risco, 0) / n : 0, usd };
}
let sem = 5; const rnd = () => (sem = (sem * 1664525 + 1013904223) % 4294967296) / 4294967296;
const pBoot = (v) => { if (v.length < 30) return null; let le = 0; for (let b = 0; b < 3000; b++) { let t = 0; for (let k = 0; k < v.length; k++) t += v[Math.floor(rnd() * v.length)]; if (t <= 0) le++; } return le / 3000; };
const linha = (SP, P, nome, rot, k) => console.log(`${SP} | ${P} | ${nome} | ${rot} | ${k.n} | ${(100 * k.acerto).toFixed(1)} | ${(100 * k.be).toFixed(1)} | ${k.m.toFixed(3)} | ${k.pf.toFixed(2)} | ${k.stopMed.toFixed(2)} | ${k.total.toFixed(0)}`);
console.log('\nspread | P | variante | periodo | fechadas | acerto% | equilibrio% | exp US$/onca | fator lucro | stop medio | total US$ (0,01 lote)');
for (const SP of [0.2, 0.4, 0.6]) {
  for (const P of [1, 2]) {
    const sn = rodarBacktest(c, { minRR: 0, spread: SP, alvoFixoPreco: P, filtro: ({ t, zona, velas }) => { if (!emJan(t)) return false; zona._nota = nota(t, zona, velas); return true; } });
    // a nota fica na zona; recomputa pelo cache para cada sinal
    for (const s of sn) s.nota = cache.get(`${s.t}|${s.direcao}|${s.zonaMin}|${s.zonaMax}`);
    const variantes = [['A todas', sn], ['B nota>=3', sn.filter((s) => s.nota >= 3)]];
    if (SP === 0.4) variantes.push(['faixa 0-2', sn.filter((s) => s.nota <= 2)], ['faixa 3', sn.filter((s) => s.nota === 3)], ['faixa 4-6', sn.filter((s) => s.nota >= 4)]);
    for (const [nome, l] of variantes) {
      let ok = true;
      for (const [rot, ll] of [['2024', l.filter((s) => ano(s) === 2024)], ['2025', l.filter((s) => ano(s) === 2025)], ['2026', l.filter((s) => ano(s) === 2026)], ['TOTAL', l]]) {
        const k = stats(ll, SP); linha(SP, P, nome, rot, k);
        if ((rot === '2025' || rot === '2026') && !(k.n >= 100 && k.m > 0 && k.pf >= 1.15)) ok = false;
      }
      if (nome.startsWith('B')) {
        const kt = stats(l, SP), p = pBoot(kt.usd);
        const poucos = ['2025', '2026'].some((y) => stats(l.filter((s) => String(ano(s)) === y), SP).n < 100);
        console.log(`   => spread ${SP} P=${P} ${nome}: media US$ ${kt.m.toFixed(2)} por operacao | p(<=0) ${p} | ${SP === 0.4 ? 'REGRA DE ADOCAO: ' + (poucos ? 'AMOSTRA INSUFICIENTE (inconclusivo)' : ok && p !== null && p < 0.025 ? 'ATENDE' : 'NAO atende') : '(descritivo)'}`);
      }
    }
  }
}
process.exit(0);
