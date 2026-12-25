// OURO (copia do teste do BTC): spread 0,30 (dobro 0,60), folga 0,5, US$ 1 por US$ 1 de preco em 0,01. Roda com teto de stop de US$ 3 e sem teto.
// BTCUSD 12 meses: SMC de cima para baixo com confluencias somadas uma a uma. REGRAS FIXADAS ANTES DE VER O RESULTADO.
// N1: vies H4 e H1 iguais (EMA20/50) + 1o toque em FVG/OB do M15 a favor.
// N2: N1 + varredura no M5 (extremo das ultimas 12 velas passa o das 24 anteriores) + fechamento alem do ultimo pivo (k=2), ate 12 velas apos o toque.
// N3: N2 + histograma do MACD(12,26,9) no M15 virando a favor. N4: N3 + volume da vela de confirmacao >= 1,2x a media de 20.
// N5: N4 + US30 no M15 do mesmo lado da EMA50.
// Entrada na abertura da vela M5 seguinte. Stop 10 pontos alem do extremo das ultimas 12 velas; risco entre US$ 0,50 e US$ 3 (lote 0,01).
// Alvo 2x ou 3x o risco, liquido de spread. Stop vale no empate. 1 posicao, max 5 entradas e 2 perdas por dia, sai em 24h.
// Aprovacao: n>=100 em 12m, PF>=1,2 nos 8 meses E nos 4 finais, queda <= US$ 10, PF>1 com spread 10.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { detectarFVG, detectarOB } from '../lib/smc/detect.mjs';

let TETO = 3;
const DIA = 86400000, FIM = Date.parse('2026-12-25T00:00:00Z'), INI = FIM - 365 * DIA, CORTE = INI + 243 * DIA, BANCA = 31.22;

function lerCsv(texto) {
  const l = texto.trim().split(/\r?\n/); const cab = l.shift().split(',').map((s) => s.trim().toLowerCase());
  const col = (n) => cab.indexOf(n);
  return l.map((x) => { const p = x.split(','); let t = /^\d+(\.\d+)?$/.test(p[col('timestamp')]) ? Number(p[col('timestamp')]) : Date.parse(p[col('timestamp')]); if (t < 1e11) t *= 1000; return { t, o: +p[col('open')], h: +p[col('high')], l: +p[col('low')], c: +p[col('close')], v: col('volume') < 0 ? NaN : +p[col('volume')] }; }).filter((x) => x.t && x.c);
}
function baixar(id) {
  const out = []; let a = FIM - 395 * DIA;
  while (a < FIM) {
    const b = Math.min(a + 30 * DIA, FIM), de = new Date(a).toISOString().slice(0, 10), ate = new Date(b).toISOString().slice(0, 10);
    let ok = false;
    for (let tent = 0; tent < 3 && !ok; tent++) {
      try {
        const dir = mkdtempSync(join(tmpdir(), 'duka-'));
        execFileSync('npx', ['--yes', 'dukascopy-node', '-i', id, '-from', de, '-to', ate, '-t', 'm5', '-f', 'csv', '-v', '-dir', dir], { stdio: 'ignore', timeout: 600000 });
        const f = readdirSync(dir).find((x) => x.endsWith('.csv'));
        if (f) { out.push(...lerCsv(readFileSync(join(dir, f), 'utf8'))); ok = true; }
      } catch { console.log(`${id} ${de}: falha ${tent + 1}/3`); }
    }
    if (!ok) throw new Error(`sem dados ${id} ${de}`);
    a = b;
  }
  return [...new Map(out.map((v) => [v.t, v])).values()].sort((x, y) => x.t - y.t);
}
function agrega(c, min) {
  const ms = min * 60000, out = []; let b = null;
  for (const v of c) { const k = Math.floor(v.t / ms) * ms; if (!b || b.t !== k) { b = { t: k, o: v.o, h: v.h, l: v.l, c: v.c, fim: k + ms }; out.push(b); } else { b.h = Math.max(b.h, v.h); b.l = Math.min(b.l, v.l); b.c = v.c; } }
  return out;
}
const ema = (a, n) => { const k = 2 / (n + 1); let e = a[0]; return a.map((x, i) => (e = i ? x * k + e * (1 - k) : x)); };
// indice da ultima barra ja fechada em ms
const fechada = (b, ms) => { let lo = 0, hi = b.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (b[m].fim <= ms) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
function vies(b) {
  const c = b.map((x) => x.c), e20 = ema(c, 20), e50 = ema(c, 50);
  return (ms) => { const i = fechada(b, ms); if (i < 50) return 0; return c[i] > e20[i] && e20[i] > e50[i] ? 1 : c[i] < e20[i] && e20[i] < e50[i] ? -1 : 0; };
}

const m5 = baixar('xauusd'), us = baixar('usa30idxusd');
if (!m5.some((x) => x.v > 0)) throw new Error('sem volume');
const m15 = agrega(m5, 15), h1 = vies(agrega(m5, 60)), h4 = vies(agrega(m5, 240)), u15 = agrega(us, 15);
const uc = u15.map((x) => x.c), ue = ema(uc, 50);
const mc = m15.map((x) => x.c), macd = ema(mc, 12).map((x, i) => x - ema(mc, 26)[i]);
const sinalM = ema(macd, 9), hist = macd.map((x, i) => x - sinalM[i]);
const zonas = [...detectarFVG(m15), ...detectarOB(m15)].sort((a, b) => a.idx - b.idx);
console.log(`BTC ${m5.length} velas M5 | US30 ${us.length} | zonas M15 ${zonas.length}`);

function gerar(nivel) {
  const sinais = [], ativas = []; let pz = 0, ult15 = -1, pivoAlto = null, pivoBaixo = null, somaV = 0;
  for (let i = 0; i < m5.length - 1; i++) {
    const x = m5[i], agora = x.t + 300000;
    somaV += x.v; if (i >= 20) somaV -= m5[i - 20].v;
    if (i >= 4) { const p = m5[i - 2], viz = [m5[i - 4], m5[i - 3], m5[i - 1], x]; if (viz.every((y) => p.h > y.h)) pivoAlto = p.h; if (viz.every((y) => p.l < y.l)) pivoBaixo = p.l; }
    const j = fechada(m15, agora);
    while (ult15 < j) {
      ult15++;
      for (let k = ativas.length - 1; k >= 0; k--) { const z = ativas[k], cl = m15[ult15].c; if (ult15 - z.idx > 96 || (z.dir > 0 ? cl < z.min : cl > z.max)) ativas.splice(k, 1); }
      while (pz < zonas.length && zonas[pz].idx <= ult15) { const z = zonas[pz++]; ativas.push({ ...z, dir: z.direcao === 'alta' ? 1 : -1, toque: null, usada: false }); }
    }
    if (i < 40 || x.t < INI) continue;
    for (const z of ativas) if (z.toque === null && x.t >= m15[z.idx].fim && x.l <= z.max && x.h >= z.min) z.toque = i;
    const d = h1(agora); if (!d || h4(agora) !== d) continue;
    const z = ativas.find((a) => a.dir === d && !a.usada && a.toque !== null && (nivel === 1 ? a.toque === i : i - a.toque <= 12));
    if (!z) continue;
    const ult = m5.slice(i - 11, i + 1);
    const ext = d > 0 ? Math.min(...ult.map((y) => y.l)) : Math.max(...ult.map((y) => y.h));
    if (nivel >= 2) {
      const antes = m5.slice(i - 35, i - 11);
      const varreu = d > 0 ? ext < Math.min(...antes.map((y) => y.l)) : ext > Math.max(...antes.map((y) => y.h));
      const piv = d > 0 ? pivoAlto : pivoBaixo;
      const rompeu = piv !== null && (d > 0 ? x.c > piv && m5[i - 1].c <= piv : x.c < piv && m5[i - 1].c >= piv);
      if (!varreu || !rompeu) continue;
    }
    if (nivel >= 3 && !(j > 0 && (hist[j] - hist[j - 1]) * d > 0)) continue;
    if (nivel >= 4 && !(x.v >= 1.2 * (somaV / 20))) continue;
    if (nivel >= 5) { const u = fechada(u15, agora); if (u < 50 || agora - u15[u].fim > 2 * 3600000 || (uc[u] - ue[u]) * d <= 0) continue; }
    z.usada = true; sinais.push({ i: i + 1, d, stop: ext - d * 0.5 });
  }
  return sinais;
}
function aleatorio(n, semente) {
  let s = semente; const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const pool = []; for (let i = 40; i < m5.length - 1; i++) { if (m5[i].t < INI) continue; const ms = m5[i].t + 300000, d = h1(ms); if (d && h4(ms) === d) pool.push([i, d]); }
  const esc = new Set(); while (esc.size < Math.min(n, pool.length)) esc.add(Math.floor(rnd() * pool.length));
  return [...esc].sort((a, b) => a - b).map((k) => { const [i, d] = pool[k], u = m5.slice(i - 11, i + 1); return { i: i + 1, d, stop: (d > 0 ? Math.min(...u.map((y) => y.l)) : Math.max(...u.map((y) => y.h))) - d * 0.5 }; });
}
function simular(sinais, rr, spread, teto = TETO) {
  const ops = []; let livre = 0, dia = '', n = 0, perdas = 0;
  for (const s of sinais) {
    if (s.i < livre) continue;
    const ent = m5[s.i].o, dist = (ent - s.stop) * s.d; if (dist <= 0) continue;
    const risco = dist + spread; if (risco > teto) continue;
    const hoje = new Date(m5[s.i].t).toISOString().slice(0, 10); if (hoje !== dia) { dia = hoje; n = 0; perdas = 0; }
    if (n >= 5 || perdas >= 2) continue;
    const alvo = ent + s.d * (rr * (dist + spread) + spread); let usd = null, k = s.i;
    for (; k < Math.min(s.i + 288, m5.length); k++) {
      const v = m5[k];
      if (s.d > 0 ? v.l <= s.stop : v.h >= s.stop) { usd = -risco; break; }
      if (s.d > 0 ? v.h >= alvo : v.l <= alvo) { usd = rr * risco; break; }
    }
    if (usd === null) { if (s.i + 288 > m5.length) continue; k = s.i + 287; usd = (m5[k].c - ent) * s.d - spread; }
    n++; if (usd < 0) perdas++; livre = k + 1; ops.push({ t: m5[s.i].t, usd, risco });
  }
  return ops;
}
function est(o) {
  let g = 0, p = 0, s = 0, topo = 0, dd = 0, min = 0, w = 0;
  for (const x of o) { if (x.usd > 0) { g += x.usd; w++; } else p -= x.usd; s += x.usd; topo = Math.max(topo, s); dd = Math.max(dd, topo - s); min = Math.min(min, s); }
  return { n: o.length, acerto: o.length ? w / o.length : 0, pf: p ? g / p : 0, tot: s, dd, min, risco: o.length ? o.reduce((a, x) => a + x.risco, 0) / o.length : 0 };
}
const f = (x) => x.toFixed(2);
for (TETO of [3, Infinity]) {
for (let nivel = 1; nivel <= 5; nivel++) for (const rr of [2, 3]) {
  const sinais = gerar(nivel), ops = simular(sinais, rr, 0.3), a = est(ops), tr = est(ops.filter((x) => x.t < CORTE)), te = est(ops.filter((x) => x.t >= CORTE)), s10 = est(simular(sinais, rr, 0.6));
  const ctl = [1, 2, 3, 4, 5].map((k) => est(simular(aleatorio(sinais.length, k * 7919), rr, 0.3)).pf);
  const ok = a.n >= 100 && tr.pf >= 1.2 && te.pf >= 1.2 && a.dd <= 10 && s10.pf > 1;
  console.log(`RES teto ${TETO} N${nivel} alvo ${rr}R | n ${a.n} acerto ${(a.acerto * 100).toFixed(0)}% risco medio ${f(a.risco)} PF ${f(a.pf)} total ${f(a.tot)} queda ${f(a.dd)} | 8m PF ${f(tr.pf)} total ${f(tr.tot)} | 4m PF ${f(te.pf)} total ${f(te.tot)} | spread2x PF ${f(s10.pf)} | banca final ${f(BANCA + a.tot)} minima ${f(BANCA + a.min)} | aleatorio PF ${ctl.map(f).join('/')} | ${ok ? 'APROVADA' : 'REPROVADA'}`);
}
}
