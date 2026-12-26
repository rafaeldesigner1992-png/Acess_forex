// Atlas de estruturas do BTCUSD (M1, M5, M15, H1), 2023-2026. Criterios fixados antes de ver o resultado.
// Pivos: zigzag, reversao de 2x ATR14 (sem olhar o futuro: a estrutura so existe na vela que confirma o pivo).
// Formato: 4 pernas -> 3 razoes (perna/anterior) em 5 faixas = 125 formatos. Topos e fundos espelhados.
// Variacoes: volume, velocidade, sessao, tendencia EMA200, volatilidade, gap (FVG) na ultima perna, formato anterior.
// Depois: entrada na abertura seguinte, barreiras simetricas de 1,5x ATR, ate 100 velas. Empate na vela = perda. Spread 6,4.
// Selecao 2023-2024: n>=100, media liquida>0, t>=2 (direcao escolhida nesse periodo). Confirmacao 2025-2026: n>=50 e media liquida>0.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
const SP = 6.4, INI = Date.parse('2022-12-25T00:00:00Z'), FIM = Date.parse('2026-12-25T00:00:00Z'), CORTE = Date.parse('2024-12-25T00:00:00Z');
const m = new Map();
for (let a = INI - 20 * 86400000; a < FIM; a += 15 * 86400000) {
  const de = new Date(a).toISOString().slice(0, 10), ate = new Date(Math.min(a + 15 * 86400000, FIM)).toISOString().slice(0, 10); let ok = false;
  for (let t = 0; t < 3 && !ok; t++) { try { const dir = mkdtempSync(join(tmpdir(), 'duka-')); execFileSync('npx', ['--yes', 'dukascopy-node', '-i', 'btcusd', '-from', de, '-to', ate, '-t', 'm1', '-v', '-f', 'csv', '-dir', dir], { stdio: 'ignore', timeout: 600000 }); const f = readdirSync(dir).find((x) => x.endsWith('.csv')); if (f) { for (const l of readFileSync(join(dir, f), 'utf8').trim().split(/\r?\n/).slice(1)) { const p = l.split(','); m.set(+p[0], { t: +p[0], o: +p[1], h: +p[2], l: +p[3], c: +p[4], v: +p[5] || 0 }); } ok = true; } } catch { console.log(`${de}: falha ${t + 1}/3`); } }
  if (!ok) throw new Error(`sem dados ${de}`);
}
const m1 = [...m.values()].sort((x, y) => x.t - y.t);
function agrupar(min) { if (min === 1) return m1; const out = []; let cur; const p = min * 60000; for (const x of m1) { const t = x.t - (x.t % p); if (!cur || cur.t !== t) { cur = { t, o: x.o, h: x.h, l: x.l, c: x.c, v: x.v }; out.push(cur); } else { cur.h = Math.max(cur.h, x.h); cur.l = Math.min(cur.l, x.l); cur.c = x.c; cur.v += x.v; } } return out; }
const faixa = (r) => (r < 0.5 ? 0 : r < 0.786 ? 1 : r < 1 ? 2 : r < 1.618 ? 3 : 4);
const NOMES = ['curta(<50%)', 'media(50-79%)', 'quase toda(79-100%)', 'rompe(100-162%)', 'explode(>162%)'];
const nome = (k) => k.split('').map((d) => NOMES[+d]).join(' > ');
let semente = 7; const rnd = () => ((semente = (semente * 48271) % 2147483647) / 2147483647);
const f = (x, d = 3) => x.toFixed(d);
for (const [tf, min] of [['M1', 1], ['M5', 5], ['M15', 15], ['H1', 60]]) {
  const c = agrupar(min), n = c.length;
  const atr = new Float64Array(n), ema = new Float64Array(n), matr = new Float64Array(n), vac = new Float64Array(n + 1);
  atr[0] = c[0].h - c[0].l; ema[0] = c[0].c; let soma = 0;
  for (let i = 1; i < n; i++) { const tr = Math.max(c[i].h - c[i].l, Math.abs(c[i].h - c[i - 1].c), Math.abs(c[i].l - c[i - 1].c)); atr[i] = (atr[i - 1] * 13 + tr) / 14; ema[i] = ema[i - 1] + (2 / 201) * (c[i].c - ema[i - 1]); }
  for (let i = 0; i < n; i++) { soma += atr[i]; if (i >= 500) soma -= atr[i - 500]; matr[i] = soma / Math.min(i + 1, 500); vac[i + 1] = vac[i] + c[i].v; }
  const piv = [], ev = []; let dir = 1, ext = c[0].h, ie = 0, ant = null;
  for (let i = 1; i < n - 1; i++) {
    let novo = null;
    if (dir > 0) { if (c[i].h > ext) { ext = c[i].h; ie = i; } else if (ext - c[i].l >= 2 * atr[i]) { novo = { p: ext, i: ie, topo: true }; dir = -1; ext = c[i].l; ie = i; } }
    else if (c[i].l < ext) { ext = c[i].l; ie = i; } else if (c[i].h - ext >= 2 * atr[i]) { novo = { p: ext, i: ie, topo: false }; dir = 1; ext = c[i].h; ie = i; }
    if (!novo) continue;
    piv.push(novo); if (piv.length > 5) piv.shift(); if (piv.length < 5) continue;
    const L = [1, 2, 3, 4].map((j) => Math.abs(piv[j].p - piv[j - 1].p)); if (L.some((x) => x <= 0)) continue;
    const forma = `${faixa(L[1] / L[0])}${faixa(L[2] / L[1])}${faixa(L[3] / L[2])}`, s = piv[4].topo ? -1 : 1;
    const volMedio = (a, b) => (vac[b + 1] - vac[a]) / (b - a + 1), barras = (j) => Math.max(1, piv[j].i - piv[j - 1].i);
    let gap = false; for (let j = Math.max(2, piv[3].i + 2); j <= piv[4].i && !gap; j++) gap = s > 0 ? c[j].h < c[j - 2].l : c[j].l > c[j - 2].h;
    const d = new Date(c[i].t), h = d.getUTCHours(), dsem = d.getUTCDay();
    const ctx = [
      volMedio(piv[3].i, piv[4].i) > volMedio(piv[2].i, piv[3].i) ? 'volume maior' : 'volume menor',
      barras(4) < barras(3) ? 'perna rapida' : 'perna lenta',
      dsem === 0 || dsem === 6 ? 'fim de semana' : h < 7 ? 'Asia' : h < 13 ? 'Londres' : h < 21 ? 'Nova York' : 'fim do dia',
      s * (c[i].c - ema[i]) > 0 ? 'a favor da EMA200' : 'contra a EMA200',
      atr[i] > matr[i] ? 'volatilidade alta' : 'volatilidade baixa',
      gap ? 'com gap' : 'sem gap',
    ];
    const anterior = ant; ant = forma;
    if (c[i + 1].t < INI || c[i + 1].t >= FIM) continue;
    const e = c[i + 1].o, R = 1.5 * atr[i]; let res = null, empate = false;
    const fimv = Math.min(n - 1, i + 100);
    for (let j = i + 1; j <= fimv; j++) { const a = s > 0 ? c[j].h >= e + R : c[j].l <= e - R, b = s > 0 ? c[j].l <= e - R : c[j].h >= e + R; if (a && b) { empate = true; res = -1; break; } if (a) { res = 1; break; } if (b) { res = -1; break; } }
    if (res === null) res = Math.max(-1, Math.min(1, (s * (c[fimv].c - e)) / R));
    ev.push({ t: c[i + 1].t, forma, anterior, ctx, res, empate, custo: SP / R, i, s, L, pi: piv[4].i });
  }
  // o que veio depois de cada formato: a perna seguinte contra a ultima perna
  for (let k = 0; k + 1 < ev.length; k++) ev[k].prox = ev[k + 1].i > ev[k].i ? faixa(ev[k + 1].L[3] / ev[k + 1].L[2]) : null;
  const nd = ev.filter((x) => x.t < CORTE).length;
  console.log(`RES ${tf} | velas ${n} | estruturas ${ev.length} (descoberta ${nd}, confirmacao ${ev.length - nd}) | custo medio do spread ${f(ev.reduce((a, x) => a + x.custo, 0) / ev.length)}R`);
  const rompeGeral = ev.filter((x) => x.prox >= 3).length / ev.length;
  const porForma = new Map(); for (const x of ev) { if (!porForma.has(x.forma)) porForma.set(x.forma, []); porForma.get(x.forma).push(x); }
  const top = [...porForma].sort((a, b) => b[1].length - a[1].length);
  console.log(`RES ${tf} | formatos distintos ${top.length} | os 10 mais comuns somam ${f((100 * top.slice(0, 10).reduce((a, x) => a + x[1].length, 0)) / ev.length, 1)}% | geral: perna seguinte supera a anterior em ${f(100 * rompeGeral, 1)}%`);
  for (const [k, l] of top.slice(0, 5)) console.log(`RES ${tf} | comum ${nome(k)} | ${f((100 * l.length) / ev.length, 1)}% das estruturas | depois a perna supera a anterior em ${f((100 * l.filter((x) => x.prox >= 3).length) / l.length, 1)}% | 1a1 a favor da nova perna ${f((100 * l.filter((x) => x.res > 0).length) / l.length, 1)}%`);
  const rom = ev.filter((x) => +x.forma[2] >= 3), nao = ev.filter((x) => +x.forma[2] < 3);
  for (const rot of ['volume maior', 'perna rapida', 'com gap', 'Asia', 'Londres', 'Nova York', 'fim de semana', 'volatilidade alta']) console.log(`RES ${tf} | formacao | ${rot}: ${f((100 * rom.filter((x) => x.ctx.includes(rot)).length) / rom.length, 1)}% das pernas que rompem x ${f((100 * nao.filter((x) => x.ctx.includes(rot)).length) / nao.length, 1)}% das que nao rompem`);
  // hipoteses
  const grupos = new Map(); const add = (k, ix) => { let g = grupos.get(k); if (!g) grupos.set(k, (g = [])); g.push(ix); };
  ev.forEach((x, ix) => { add(`F|${x.forma}`, ix); for (const v of x.ctx) add(`F|${x.forma}|${v}`, ix); if (x.anterior) add(`T|${x.anterior}|${x.forma}`, ix); });
  for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) ev.forEach((x, ix) => add(`C|${x.ctx[a]} + ${x.ctx[b]}`, ix));
  const hip = [...grupos].map(([k, l]) => ({ k, d: l.filter((i) => ev[i].t < CORTE), v: l.filter((i) => ev[i].t >= CORTE), l })).filter((h) => h.d.length >= 100);
  const liq = (x, res, d) => (x.empate ? -1 : d * res) - x.custo;
  function avaliar(res) {
    const sel = [];
    for (const h of hip) {
      let melhor = null;
      for (const d of [1, -1]) { let s1 = 0, s2 = 0; for (const i of h.d) { const y = liq(ev[i], res[i], d); s1 += y; s2 += y * y; } const q = h.d.length, med = s1 / q, dp = Math.sqrt(Math.max(1e-9, s2 / q - med * med)), t = med / (dp / Math.sqrt(q)); if (med > 0 && t >= 2 && (!melhor || t > melhor.t)) melhor = { d, med, t }; }
      if (!melhor) continue;
      const mv = h.v.length ? h.v.reduce((a, i) => a + liq(ev[i], res[i], melhor.d), 0) / h.v.length : 0;
      sel.push({ ...h, ...melhor, mv, ok: h.v.length >= 50 && mv > 0 });
    }
    return sel;
  }
  const real = ev.map((x) => x.res), sel = avaliar(real), ok = sel.filter((x) => x.ok);
  let as = 0, ao = 0; const P = 30;
  for (let p = 0; p < P; p++) {
    const emb = real.slice();
    for (const dentro of [(x) => x.t < CORTE, (x) => x.t >= CORTE]) { const ix = ev.map((x, i) => (dentro(x) ? i : -1)).filter((i) => i >= 0); for (let a = ix.length - 1; a > 0; a--) { const b = Math.floor(rnd() * (a + 1)); [emb[ix[a]], emb[ix[b]]] = [emb[ix[b]], emb[ix[a]]]; } }
    const s = avaliar(emb); as += s.length; ao += s.filter((x) => x.ok).length;
  }
  console.log(`RES ${tf} | hipoteses testadas ${hip.length} | passaram na descoberta ${sel.length} (embaralhado ${f(as / P, 1)}) | confirmadas ${ok.length} (embaralhado ${f(ao / P, 1)})`);
  // referencia sem estrutura
  for (const d of [1, -1]) console.log(`RES ${tf} | referencia toda estrutura ${d > 0 ? 'a favor' : 'contra'} a nova perna: liquido ${f(ev.reduce((a, x) => a + liq(x, x.res, d), 0) / ev.length)}R, bruto ${f(ev.reduce((a, x) => a + (x.empate ? -1 : d * x.res), 0) / ev.length)}R`);
  const rotulo = (k) => { const p = k.split('|'); return p[0] === 'F' ? nome(p[1]) + (p[2] ? ` + ${p[2]}` : '') : p[0] === 'T' ? `${nome(p[1])} SEGUIDO DE ${nome(p[2])}` : p[1]; };
  for (const h of ok.sort((a, b) => b.mv - a.mv).slice(0, 12)) {
    const anos = [2023, 2024, 2025, 2026].map((a) => { const l = h.l.filter((i) => ev[i].t >= Date.parse(`${a - 1}-12-25`) && ev[i].t < Date.parse(`${a}-12-25`)); return `${a}:${l.length ? f(l.reduce((s, i) => s + liq(ev[i], ev[i].res, h.d), 0) / l.length, 2) : '-'}(${l.length})`; }).join(' ');
    console.log(`RES ${tf} | CONFIRMADA ${h.d > 0 ? 'a favor' : 'contra'} | ${rotulo(h.k)} | desc n${h.d === 1 || h.d === -1 ? '' : ''} ${f(h.med)}R t ${f(h.t, 1)} | conf ${f(h.mv)}R | ${anos}`);
  }
}
