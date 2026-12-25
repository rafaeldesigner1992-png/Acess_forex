// BTCUSD: comparacao de familias de tecnicas, 12 meses, M5 (Dukascopy bid). REGRAS FIXADAS ANTES DE VER O RESULTADO.
// Meta do usuario: banca ~US$ 31, lote 0,01 (US$ 1 = 100 pontos de preco), stop em dinheiro pequeno, alvo >= 2x o stop.
// Familias (10) + controle aleatorio x sinal em M5/M15/H1 x stop US$ 1/2/3 x 4 saidas. Entrada na abertura da vela M5 seguinte ao sinal.
// Stop/alvo sao o resultado LIQUIDO (spread incluido). Empate na mesma vela: vale o stop. 1 posicao, max 5 entradas e 2 perdas por dia (UTC), sai em 24h.
// Saidas: R2 (alvo 2x) | R2BE (2x, stop no zero apos +1x) | R3 (alvo 3x) | R2T24 (2x, sai apos 24 velas M5).
// Selecao: SO nos 8 primeiros meses (n>=130, PF>1; 5 maiores PF). Validacao nos 4 ultimos.
// Aprovacao: teste PF>=1,2 e queda<=6; 12 meses n>=200, PF>=1,2, queda<=6; com spread 10 PF>1; p(media<=0 no teste) < 0,05/5.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

function lerCsv(texto) {
  const linhas = texto.trim().split(/\r?\n/); const cab = linhas.shift().split(',').map((s) => s.trim().toLowerCase());
  const col = (...n) => cab.findIndex((x) => n.includes(x)); const it = col('timestamp', 'time', 'date'), io = col('open'), ih = col('high'), il = col('low'), ic = col('close');
  return linhas.map((l) => { const p = l.split(','); let t = /^\d+(\.\d+)?$/.test(p[it]) ? Number(p[it]) : Date.parse(p[it].includes('Z') ? p[it] : p[it].replace(' ', 'T') + 'Z'); if (t < 1e11) t *= 1000; return { t, o: +p[io], h: +p[ih], l: +p[il], c: +p[ic] }; }).filter((x) => x.t && x.c);
}
function baixar(id, de0, ate0) {
  const out = []; let a = new Date(de0); const fim = new Date(ate0);
  while (a < fim) {
    const b = new Date(Math.min(a.getTime() + 30 * 86400000, fim.getTime())); const de = a.toISOString().slice(0, 10), ate = b.toISOString().slice(0, 10);
    for (let tent = 0; tent < 3; tent++) {
      try {
        const dir = mkdtempSync(join(tmpdir(), 'duka-'));
        execFileSync('npx', ['--yes', 'dukascopy-node', '-i', id, '-from', de, '-to', ate, '-t', 'm5', '-f', 'csv', '-dir', dir], { stdio: 'ignore', timeout: 600000 });
        const f = readdirSync(dir).find((x) => x.endsWith('.csv')); if (f) { const v = lerCsv(readFileSync(join(dir, f), 'utf8')); out.push(...v); console.log(`${de}: ${v.length} velas`); } else console.log(`${de}: sem arquivo`);
        break;
      } catch (e) { console.log(`${de}: falha (${tent + 1}/3)`); }
    }
    a = b;
  }
  const m = new Map(out.map((v) => [v.t, v])); return [...m.values()].sort((x, y) => x.t - y.t);
}

const DIA = 86400000, fim = new Date('2026-12-25T00:00:00Z').getTime();
const m5 = baixar('btcusd', new Date(fim - 395 * DIA), new Date(fim));
const tIni = fim - 365 * DIA, tCorte = tIni + 243 * DIA;
console.log(`M5 ${m5.length} velas | treino ${new Date(tIni).toISOString().slice(0, 10)} a ${new Date(tCorte).toISOString().slice(0, 10)} | teste ate ${new Date(m5[m5.length - 1].t).toISOString().slice(0, 10)}`);

function agrega(min) {
  const ms = min * 60000, out = []; let b = null;
  for (const v of m5) { const k = Math.floor(v.t / ms) * ms; if (!b || b.t !== k) { b = { t: k, o: v.o, h: v.h, l: v.l, c: v.c, fim: k + ms }; out.push(b); } else { b.h = Math.max(b.h, v.h); b.l = Math.min(b.l, v.l); b.c = v.c; } }
  return out;
}
const ema = (a, n) => { const o = new Array(a.length).fill(NaN), k = 2 / (n + 1); let s = 0; for (let i = 0; i < a.length; i++) { if (i < n) { s += a[i]; if (i === n - 1) o[i] = s / n; } else o[i] = a[i] * k + o[i - 1] * (1 - k); } return o; };
const sma = (a, n) => { const o = new Array(a.length).fill(NaN); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) o[i] = s / n; } return o; };
const sd = (a, m, n) => a.map((_, i) => { if (i < n - 1) return NaN; let s = 0; for (let k = i - n + 1; k <= i; k++) s += (a[k] - m[i]) ** 2; return Math.sqrt(s / n); });
const rsi = (c, n) => { const o = new Array(c.length).fill(NaN); let g = 0, p = 0; for (let i = 1; i < c.length; i++) { const d = c[i] - c[i - 1], u = Math.max(d, 0), q = Math.max(-d, 0); if (i <= n) { g += u / n; p += q / n; } else { g = (g * (n - 1) + u) / n; p = (p * (n - 1) + q) / n; } if (i >= n) o[i] = 100 - 100 / (1 + g / (p || 1e-9)); } return o; };
const atr = (v, n) => { const o = new Array(v.length).fill(NaN); let s = 0; for (let i = 0; i < v.length; i++) { const tr = i ? Math.max(v[i].h - v[i].l, Math.abs(v[i].h - v[i - 1].c), Math.abs(v[i].l - v[i - 1].c)) : v[i].h - v[i].l; if (i < n) { s += tr; if (i === n - 1) o[i] = s / n; } else o[i] = (o[i - 1] * (n - 1) + tr) / n; } return o; };
const maxH = (v, a, b) => { let m = -Infinity; for (let k = Math.max(0, a); k <= b; k++) m = Math.max(m, v[k].h); return m; };
const minL = (v, a, b) => { let m = Infinity; for (let k = Math.max(0, a); k <= b; k++) m = Math.min(m, v[k].l); return m; };

// ---------- familias: devolvem vetor de sinal (+1/-1/0) por vela fechada do tempo grafico
function familias(v, min) {
  const n = v.length, c = v.map((x) => x.c), zero = () => new Int8Array(n);
  const e21 = ema(c, 21), e55 = ema(c, 55), e200 = ema(c, 200), e12 = ema(c, 12), e26 = ema(c, 26);
  const m20 = sma(c, 20), s20 = sd(c, m20, 20), r14 = rsi(c, 14), a10 = atr(v, 10);
  const macd = c.map((_, i) => (Number.isFinite(e26[i]) ? e12[i] - e26[i] : 0)), sinalM = ema(macd, 9);
  const F = {};
  const de = (nome, fn) => { const s = zero(); for (let i = 250; i < n; i++) s[i] = fn(i) || 0; F[nome] = s; };
  de('Pullback na EMA21 (tendencia)', (i) => (e21[i] > e55[i] && c[i] > e55[i] && v[i].l <= e21[i] && c[i] > e21[i] && c[i] > v[i].o ? 1 : e21[i] < e55[i] && c[i] < e55[i] && v[i].h >= e21[i] && c[i] < e21[i] && c[i] < v[i].o ? -1 : 0));
  de('Cruzamento EMA21/55', (i) => (e21[i - 1] <= e55[i - 1] && e21[i] > e55[i] ? 1 : e21[i - 1] >= e55[i - 1] && e21[i] < e55[i] ? -1 : 0));
  de('Rompimento 20 velas (Donchian)', (i) => { const h = maxH(v, i - 20, i - 1), l = minL(v, i - 20, i - 1); return c[i] > h && c[i - 1] <= h ? 1 : c[i] < l && c[i - 1] >= l ? -1 : 0; });
  de('Reversao Bollinger 20/2', (i) => (c[i - 1] < m20[i - 1] - 2 * s20[i - 1] && c[i] > m20[i] - 2 * s20[i] ? 1 : c[i - 1] > m20[i - 1] + 2 * s20[i - 1] && c[i] < m20[i] + 2 * s20[i] ? -1 : 0));
  de('Reversao RSI 30/70', (i) => (r14[i - 1] < 30 && r14[i] >= 30 ? 1 : r14[i - 1] > 70 && r14[i] <= 70 ? -1 : 0));
  de('MACD a favor da EMA200', (i) => (macd[i - 1] <= sinalM[i - 1] && macd[i] > sinalM[i] && c[i] > e200[i] ? 1 : macd[i - 1] >= sinalM[i - 1] && macd[i] < sinalM[i] && c[i] < e200[i] ? -1 : 0));
  // Supertrend 10/3
  { const s = zero(); let up = NaN, dn = NaN, dir = 1; for (let i = 11; i < n; i++) { const m = (v[i].h + v[i].l) / 2, bu = m + 3 * a10[i], bl = m - 3 * a10[i]; const nu = !Number.isFinite(up) || bu < up || c[i - 1] > up ? bu : up, nd = !Number.isFinite(dn) || bl > dn || c[i - 1] < dn ? bl : dn; const ant = dir; if (dir === 1 && c[i] < nd) dir = -1; else if (dir === -1 && c[i] > nu) dir = 1; up = nu; dn = nd; if (i >= 250 && dir !== ant) s[i] = dir; } F['Supertrend 10/3'] = s; }
  // Rompimento da faixa da Asia (00-07 UTC), 1 por lado por dia, entre 07 e 16 UTC
  if (min < 60) { const s = zero(); let dia = -1, h = -Infinity, l = Infinity, fc = false, fv = false; for (let i = 0; i < n; i++) { const d = Math.floor(v[i].t / DIA), hr = new Date(v[i].t).getUTCHours(); if (d !== dia) { dia = d; h = -Infinity; l = Infinity; fc = fv = false; } if (hr < 7) { h = Math.max(h, v[i].h); l = Math.min(l, v[i].l); } else if (hr < 16 && i >= 250 && h > -Infinity) { if (!fc && c[i] > h) { s[i] = 1; fc = true; } else if (!fv && c[i] < l) { s[i] = -1; fv = true; } } } F['Rompimento da faixa da Asia'] = s; }
  // SMC: varredura de pivo (3 velas de cada lado) + BOS + FVG nas ultimas 12 velas, com filtro de tendencia 12x
  {
    const filtro = ema(c, Math.min(660, Math.floor(n / 4))), filtroR = ema(c, 252);
    const s = zero(), t = zero(); let ph = NaN, pl = NaN, phB = NaN, plB = NaN, sl = -999, sh = -999, bu = -999, bd = -999, fu = -999, fd = -999;
    for (let i = 7; i < n; i++) {
      const p = i - 3; let eh = true, el = true; for (let k = p - 3; k <= p + 3; k++) { if (v[k].h > v[p].h) eh = false; if (v[k].l < v[p].l) el = false; }
      if (eh) { ph = v[p].h; phB = v[p].h; } if (el) { pl = v[p].l; plB = v[p].l; }
      let novoC = false, novoV = false;
      if (v[i].l < pl && c[i] > pl) { sl = i; novoC = true; pl = NaN; }
      if (v[i].h > ph && c[i] < ph) { sh = i; novoV = true; ph = NaN; }
      if (c[i] > phB) { bu = i; phB = NaN; } if (c[i] < plB) { bd = i; plB = NaN; }
      if (v[i].l > v[i - 2].h) fu = i; if (v[i].h < v[i - 2].l) fd = i;
      if (i < 700) continue;
      const tc = c[i] > filtro[i] && filtroR[i] > filtro[i], tv = c[i] < filtro[i] && filtroR[i] < filtro[i];
      const okC = tc && i - sl < 12 && bu >= sl && i - bu < 12 && i - fu < 12, okV = tv && i - sh < 12 && bd >= sh && i - bd < 12 && i - fd < 12;
      if (okC && (bu === i || fu === i)) s[i] = 1; else if (okV && (bd === i || fd === i)) s[i] = -1;
      if (novoC && tc) t[i] = 1; else if (novoV && tv) t[i] = -1;
    }
    F['SMC: varredura + BOS + FVG'] = s; F['SMC: varredura a favor da tendencia'] = t;
  }
  let seed = 99; const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  de('CONTROLE aleatorio', () => { const x = rnd(); return x < 0.025 ? 1 : x < 0.05 ? -1 : 0; });
  return F;
}

// ---------- simulacao
const idx5 = new Map(m5.map((x, i) => [x.t, i]));
const primeiro5 = (t) => { let k = idx5.get(t); if (k !== undefined) return k; let a = 0, b = m5.length; while (a < b) { const m = (a + b) >> 1; if (m5[m].t < t) a = m + 1; else b = m; } return a; };
const SAIDAS = { R2: { rr: 2 }, R2BE: { rr: 2, be: 1 }, R3: { rr: 3 }, R2T24: { rr: 2, max: 24 } };
function simular(entradas, stopUsd, saida, spread) {
  const { rr, be, max = 288 } = SAIDAS[saida]; const R = stopUsd * 100; const out = []; let livre = 0, dia = -1, ent = 0, perdas = 0;
  for (const [k, dir] of entradas) {
    if (k < livre || k >= m5.length - 1) continue;
    const d = Math.floor(m5[k].t / DIA); if (d !== dia) { dia = d; ent = 0; perdas = 0; }
    if (ent >= 5 || perdas >= 2) continue;
    const E = m5[k].o; // preco bid; o custo de spread entra no resultado
    let sl = -(R - spread), pnl = null, j = k; const tp = rr * R + spread;
    for (; j < m5.length && j < k + max; j++) {
      const x = m5[j], baixo = dir > 0 ? x.l - E : E - x.h, alto = dir > 0 ? x.h - E : E - x.l;
      if (baixo <= sl) { pnl = sl - spread; break; }
      if (alto >= tp) { pnl = tp - spread; break; }
      if (be && alto >= be * R + spread) sl = Math.max(sl, spread);
    }
    if (pnl === null) { j = Math.min(j, m5.length) - 1; pnl = dir * (m5[j].c - E) - spread; }
    livre = j + 1; ent++; if (pnl < -1e-9) perdas++;
    out.push({ t: m5[k].t, usd: pnl * 0.01 });
  }
  return out;
}
function est(l) {
  let g = 0, p = 0, ac = 0, pico = 0, dd = 0, w = 0;
  for (const x of l) { if (x.usd > 0) { g += x.usd; w++; } else p -= x.usd; ac += x.usd; pico = Math.max(pico, ac); dd = Math.max(dd, pico - ac); }
  return { n: l.length, pf: p ? g / p : 0, tot: ac, dd, acerto: l.length ? w / l.length : 0 };
}
const corta = (l, a, b) => l.filter((x) => x.t >= a && x.t < b);
const f2 = (x) => x.toFixed(2);
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };

const variantes = [];
for (const min of [5, 15, 60]) {
  const v = min === 5 ? m5.map((x) => ({ ...x, fim: x.t + 300000 })) : agrega(min);
  const F = familias(v, min);
  for (const [fam, s] of Object.entries(F)) {
    const entradas = []; for (let i = 0; i < v.length; i++) if (s[i] && v[i].fim >= tIni) entradas.push([primeiro5(v[i].fim), s[i]]);
    for (const stop of [1, 2, 3]) for (const saida of Object.keys(SAIDAS)) {
      const ops = simular(entradas, stop, saida, 6.4);
      variantes.push({ fam, min, stop, saida, entradas, ops, tr: est(corta(ops, tIni, tCorte)), te: est(corta(ops, tCorte, Infinity)), all: est(ops) });
    }
  }
}
const reais = variantes.filter((x) => !x.fam.startsWith('CONTROLE'));
const nome = (x) => `${x.fam} | M${x.min} | stop US$ ${x.stop} | ${x.saida}`;
const linha = (e) => `n ${e.n} acerto ${(e.acerto * 100).toFixed(0)}% PF ${f2(e.pf)} total US$ ${f2(e.tot)} queda US$ ${f2(e.dd)}`;
console.log(`\n## Variantes testadas: ${reais.length} (+ ${variantes.length - reais.length} de controle aleatorio), spread 6,4`);
console.log('\n## 1) Por familia e tempo grafico: PF mediano das 12 variantes (treino | teste | 12 meses) e quantas lucraram nos 12 meses');
for (const fam of [...new Set(variantes.map((x) => x.fam))]) for (const min of [5, 15, 60]) {
  const g = variantes.filter((x) => x.fam === fam && x.min === min); if (!g.length) continue;
  console.log(`${fam} | M${min} | PF ${f2(med(g.map((x) => x.tr.pf)))} | ${f2(med(g.map((x) => x.te.pf)))} | ${f2(med(g.map((x) => x.all.pf)))} | lucro ${g.filter((x) => x.all.tot > 0).length}/${g.length} | n mediano ${med(g.map((x) => x.all.n))}`);
}
console.log('\n## 2) Medianas por stop, saida e tempo grafico (PF 12 meses | queda US$)');
for (const [chave, vals] of [['stop', [1, 2, 3]], ['saida', Object.keys(SAIDAS)], ['min', [5, 15, 60]]]) for (const val of vals) { const g = reais.filter((x) => x[chave] === val); console.log(`${chave} ${val}: PF ${f2(med(g.map((x) => x.all.pf)))} | queda ${f2(med(g.map((x) => x.all.dd)))} | lucrativas ${g.filter((x) => x.all.tot > 0).length}/${g.length}`); }
const bons = reais.filter((x) => x.tr.pf >= 1.2 && x.tr.n >= 30);
console.log(`\n## 3) Sobreajuste: ${bons.length} variantes com PF>=1,2 no treino (n>=30); delas ${bons.filter((x) => x.te.pf > 1).length} seguiram com PF>1 no teste e ${bons.filter((x) => x.te.pf >= 1.2).length} com PF>=1,2. No total, ${reais.filter((x) => x.te.pf > 1).length}/${reais.length} tiveram PF>1 no teste.`);

const cand = reais.filter((x) => x.tr.n >= 130 && x.tr.pf > 1).sort((a, b) => b.tr.pf - a.tr.pf).slice(0, 5);
console.log(`\n## 4) Finalistas (escolhidas SO pelo treino): ${cand.length}`);
let seed = 7; const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
const aprovadas = [];
for (const x of cand) {
  const te = corta(x.ops, tCorte, Infinity).map((o) => o.usd); let pior = 0; const N = 10000;
  for (let it = 0; it < N; it++) { let s = 0; for (let k = 0; k < te.length; k++) s += te[Math.floor(rnd() * te.length)]; if (s <= 0) pior++; }
  const p = (pior + 1) / (N + 1), s10 = est(simular(x.entradas, x.stop, x.saida, 10)), s15 = est(simular(x.entradas, x.stop, x.saida, 15));
  const ok = x.te.pf >= 1.2 && x.te.dd <= 6 && x.all.n >= 200 && x.all.pf >= 1.2 && x.all.dd <= 6 && s10.pf > 1 && p < 0.01;
  const semQueda = x.te.pf >= 1.2 && x.all.n >= 200 && x.all.pf >= 1.2 && s10.pf > 1 && p < 0.01;
  if (ok) aprovadas.push(x);
  console.log(`\n${nome(x)}\n  treino: ${linha(x.tr)}\n  teste:  ${linha(x.te)} | p ${p.toFixed(4)}\n  12m:    ${linha(x.all)}\n  spread 10: PF ${f2(s10.pf)} total ${f2(s10.tot)} | spread 15: PF ${f2(s15.pf)} total ${f2(s15.tot)}\n  ${ok ? 'APROVADA' : semQueda ? 'REPROVADA (so pela queda)' : 'REPROVADA'}`);
}
console.log(`\nAPROVADAS: ${aprovadas.length ? aprovadas.map(nome).join(' ; ') : 'NENHUMA'}`);
console.log('\n## 5) Descritivo (NAO e selecao): 8 maiores totais nos 12 meses com n>=200');
for (const x of reais.filter((y) => y.all.n >= 200).sort((a, b) => b.all.tot - a.all.tot).slice(0, 8)) console.log(`${nome(x)} | 12m ${linha(x.all)} | treino PF ${f2(x.tr.pf)} teste PF ${f2(x.te.pf)}`);
const ctl = variantes.filter((x) => x.fam.startsWith('CONTROLE'));
console.log(`\nControle aleatorio: melhor total 12m US$ ${f2(Math.max(...ctl.map((x) => x.all.tot)))}, melhor PF ${f2(Math.max(...ctl.map((x) => x.all.pf)))}, lucrativas ${ctl.filter((x) => x.all.tot > 0).length}/${ctl.length}`);
