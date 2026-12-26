// Atlas do ouro. Criterios fixados antes de ver o resultado. Uso: node ouro-atlas.mjs <minutos do tempo grafico>
// Decisao no fechamento da vela; entrada na abertura M5 seguinte; saida apos 1h, 4h ou 24h; uma posicao por vez; custo spread 0,30.
// Descoberta 2018-2022: n>=100, liquido>0, t>=2, acima do movimento medio do periodo na mesma direcao.
// Confirmacao 2023-2026: n>=50, liquido>0 e acima do movimento medio. A melhor = maior t NA DESCOBERTA entre as confirmadas.
// Controle: 50 deslocamentos dos sinais no tempo.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile), MIN = Number(process.argv[2]), INI = Date.parse('2017-11-01'), FIM = Date.parse('2026-12-25'), D0 = Date.parse('2018-01-01'), CORTE = Date.parse('2023-01-01'), SP = 0.3, DIA = 86400000;
async function baixar(id) {
  const m = new Map();
  for (let a = INI; a < FIM; a += 90 * DIA) {
    const de = new Date(a).toISOString().slice(0, 10), ate = new Date(Math.min(a + 90 * DIA, FIM)).toISOString().slice(0, 10); let ok = false;
    for (let t = 0; t < 4 && !ok; t++) { try { const dir = mkdtempSync(join(tmpdir(), 'duka-')); await run('npx', ['--yes', 'dukascopy-node', '-i', id, '-from', de, '-to', ate, '-t', 'm5', '-v', '-f', 'csv', '-dir', dir], { timeout: 600000, maxBuffer: 1 << 26 }); const f = readdirSync(dir).find((x) => x.endsWith('.csv')); if (f) { for (const l of readFileSync(join(dir, f), 'utf8').trim().split(/\r?\n/).slice(1)) { const p = l.split(','); m.set(+p[0], { t: +p[0], o: +p[1], h: +p[2], l: +p[3], c: +p[4], v: +p[5] || 0 }); } ok = true; } } catch { console.log(`${id} ${de}: falha ${t + 1}`); } }
    if (!ok) throw new Error(`sem dados ${id} ${de}`);
  }
  return [...m.values()].sort((x, y) => x.t - y.t);
}
const ouro = await baixar('xauusd');
const outros = {}; for (const [n, id] of [['euro', 'eurusd'], ['prata', 'xagusd'], ['sp', 'usa500idxusd']]) outros[n] = await baixar(id);
const primeiro = (a, t) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m].t < t) lo = m + 1; else hi = m; } return lo; };
// forca relativa: retorno de 4h comparado com os ultimos 30 dias (amostra por hora)
function forca(serie) {
  const hist = [], out = new Map();
  for (let t = INI; t < FIM; t += 3600000) {
    const i = primeiro(serie, t) - 1, j = primeiro(serie, t - 4 * 3600000) - 1;
    if (i < 0 || j < 0 || t - serie[i].t > 3600000) continue;
    const r = serie[i].c / serie[j].c - 1; if (hist.length > 300) { let me = 0; for (const x of hist) if (x < r) me++; out.set(t, me / hist.length); } hist.push(r); if (hist.length > 500) hist.shift();
  }
  return out;
}
const F = { ouro: forca(ouro), euro: forca(outros.euro), prata: forca(outros.prata), sp: forca(outros.sp) };
function agrupar(min) { const out = []; let cur; const p = min * 60000; for (const x of ouro) { const t = x.t - (x.t % p); if (!cur || cur.t !== t) { cur = { t, o: x.o, h: x.h, l: x.l, c: x.c, v: x.v }; out.push(cur); } else { cur.h = Math.max(cur.h, x.h); cur.l = Math.min(cur.l, x.l); cur.c = x.c; cur.v += x.v; } } return out; }
const c = agrupar(MIN), n = c.length, h4 = agrupar(240);
const ema = (a, p) => { const r = [a[0].c]; for (let i = 1; i < a.length; i++) r.push(r[i - 1] + (2 / (p + 1)) * (a[i].c - r[i - 1])); return r; };
const e200 = ema(c, 200), e4a = ema(h4, 20), e4b = ema(h4, 50);
const atr = [c[0].h - c[0].l]; for (let i = 1; i < n; i++) atr.push((atr[i - 1] * 13 + Math.max(c[i].h - c[i].l, Math.abs(c[i].h - c[i - 1].c), Math.abs(c[i].l - c[i - 1].c))) / 14);
const sa = [0], sv = [0]; for (let i = 0; i < n; i++) { sa.push(sa[i] + atr[i]); sv.push(sv[i] + c[i].v); }
const media = (s, i) => (s[i + 1] - s[Math.max(0, i - 499)]) / Math.min(i + 1, 500);
const faixa = (r) => (r < 0.5 ? 0 : r < 0.786 ? 1 : r < 1 ? 2 : r < 1.618 ? 3 : 4), NF = ['curta', 'media', 'quase toda', 'rompe', 'explode'];
const EV = new Map(); const add = (k, i) => { let l = EV.get(k); if (!l) EV.set(k, (l = [])); l.push(i); };
let dir = 1, ext = c[0].h, ie = 0; const piv = []; let topo = null, fundo = null, ultBos = 0, k4 = 0;
for (let i = 3; i < n; i++) {
  const x = c[i], y = c[i - 1], corpo = Math.abs(x.c - x.o), tam = x.h - x.l || 1e-9, a = atr[i];
  if (dir > 0) { if (x.h > ext) { ext = x.h; ie = i; } else if (ext - x.l >= 2 * a) { piv.push({ p: ext, i: ie, topo: true }); topo = { p: ext }; dir = -1; ext = x.l; ie = i; } }
  else if (x.l < ext) { ext = x.l; ie = i; } else if (x.h - ext >= 2 * a) { piv.push({ p: ext, i: ie, topo: false }); fundo = { p: ext }; dir = 1; ext = x.h; ie = i; }
  let forma = null;
  if (piv.length > 5) piv.shift();
  if (piv.length === 5 && piv[4] !== add.ult) { add.ult = piv[4]; const L = [1, 2, 3, 4].map((j) => Math.abs(piv[j].p - piv[j - 1].p)); if (L.every((v) => v > 0)) forma = `estrutura ${piv[4].topo ? 'no topo' : 'no fundo'} ${NF[faixa(L[1] / L[0])]}>${NF[faixa(L[2] / L[1])]}>${NF[faixa(L[3] / L[2])]}`; }
  const nomes = [];
  const cima = x.c > x.o;
  if (corpo < 0.1 * tam) nomes.push('doji');
  if (corpo > 0.8 * tam && tam > a) nomes.push(cima ? 'candle de forca de alta' : 'candle de forca de baixa');
  if (Math.min(x.o, x.c) - x.l > 0.6 * tam) nomes.push('pavio longo embaixo');
  if (x.h - Math.max(x.o, x.c) > 0.6 * tam) nomes.push('pavio longo em cima');
  if (cima && y.c < y.o && x.c >= y.o && x.o <= y.c) nomes.push('engolfo de alta');
  if (!cima && y.c > y.o && x.c <= y.o && x.o >= y.c) nomes.push('engolfo de baixa');
  if (x.h < y.h && x.l > y.l) nomes.push('candle interno');
  if (x.h > y.h && x.l < y.l) nomes.push('candle externo');
  nomes.push(`sequencia ${[c[i - 2], y, x].map((v) => (v.c > v.o ? 'V' : 'R')).join('')}`);
  if (x.l > c[i - 2].h) nomes.push('gap de alta');
  if (x.h < c[i - 2].l) nomes.push('gap de baixa');
  if (topo && !topo.usado) { if (x.c > topo.p) { nomes.push('rompimento de topo'); if (ultBos < 0) nomes.push('mudanca de carater para alta'); ultBos = 1; topo.usado = true; } else if (x.h > topo.p) nomes.push('varredura de topo'); }
  if (fundo && !fundo.usado) { if (x.c < fundo.p) { nomes.push('rompimento de fundo'); if (ultBos > 0) nomes.push('mudanca de carater para baixa'); ultBos = -1; fundo.usado = true; } else if (x.l < fundo.p) nomes.push('varredura de fundo'); }
  const fim = x.t + MIN * 60000; if (fim < D0 || fim >= FIM) continue;
  while (k4 + 1 < h4.length && h4[k4 + 1].t + 240 * 60000 <= fim) k4++;
  const hora = fim - (fim % 3600000), d = new Date(fim), h = d.getUTCHours(), ds = d.getUTCDay();
  const ctx = [h < 7 ? 'Asia' : h < 12 ? 'Londres' : h < 16 ? 'Londres+Nova York' : h < 21 ? 'Nova York tarde' : 'fim do dia', x.c > e200[i] ? 'acima da EMA200' : 'abaixo da EMA200', e4a[k4] > e4b[k4] ? 'H4 em alta' : 'H4 em baixa', atr[i] > media(sa, i) ? 'volatilidade alta' : 'volatilidade baixa'];
  if (x.v > 1.5 * media(sv, i)) ctx.push('volume alto');
  if (ds === 1) ctx.push('segunda'); if (ds === 5) ctx.push('sexta');
  for (const [nome, forte, fraco] of [['ouro', 'ouro forte 4h', 'ouro fraco 4h'], ['euro', 'dolar fraco 4h', 'dolar forte 4h'], ['prata', 'prata forte 4h', 'prata fraca 4h'], ['sp', 'S&P forte 4h', 'S&P fraco 4h']]) { const r = F[nome].get(hora); if (r >= 0.8) ctx.push(forte); else if (r <= 0.2) ctx.push(fraco); }
  for (const e of nomes) { add(e, i); for (const k of ctx) add(`${e} + ${k}`, i); }
  if (forma) add(forma, i);
}
// preco de entrada e saida por horizonte
const HZ = [1, 4, 24], ent = new Float64Array(n).fill(NaN), sai = HZ.map(() => new Float64Array(n).fill(NaN)), jsai = HZ.map(() => new Float64Array(n));
for (let i = 0; i < n; i++) { const T = c[i].t + MIN * 60000, a = primeiro(ouro, T); if (a >= ouro.length || ouro[a].t - T > 3600000) continue; ent[i] = ouro[a].o; HZ.forEach((z, zi) => { const b = primeiro(ouro, T + z * 3600000); if (b < ouro.length) { sai[zi][i] = ouro[b].o; jsai[zi][i] = ouro[b].t; } }); }
const i0 = primeiro(c, D0), ic = primeiro(c, CORTE), iF = n;
const base = HZ.map((_, zi) => [[i0, ic], [ic, iF]].map(([a, b]) => { let s = 0, q = 0; for (let i = a; i < b; i++) { const y = sai[zi][i] / ent[i] - 1; if (!Number.isNaN(y)) { s += y; q++; } } return s / q; }));
function medir(lista, zi, a, b, d, desl, ops) {
  let livre = 0, q = 0, s = 0, s2 = 0;
  const usar = desl ? lista.filter((i) => i >= a && i < b).map((i) => a + ((i - a + desl) % (b - a))).sort((x, y) => x - y) : lista;
  for (const i of usar) { if (i < a || i >= b || c[i].t < livre) continue; const bruto = sai[zi][i] / ent[i] - 1; if (Number.isNaN(bruto)) continue; const y = d * bruto - SP / ent[i]; q++; s += y; s2 += y * y; livre = jsai[zi][i] - MIN * 60000; if (ops) ops.push({ i, t: c[i].t + MIN * 60000, usd: d * (sai[zi][i] - ent[i]) - SP, zi, d }); }
  const m = q ? s / q : 0, dp = Math.sqrt(Math.max(1e-14, s2 / (q || 1) - m * m));
  return { n: q, med: m, t: q ? m / (dp / Math.sqrt(q)) : 0 };
}
const hip = [...EV].filter(([, l]) => l.length >= 100);
function avaliar(desl) {
  const sel = [];
  for (const [nome, l] of hip) HZ.forEach((z, zi) => {
    let m = null;
    for (const d of [1, -1]) { const r = medir(l, zi, i0, ic, d, desl && desl[0]); if (r.n >= 100 && r.med > 0 && r.t >= 2 && r.med > d * base[zi][0] && (!m || r.t > m.r.t)) m = { d, r }; }
    if (!m) return;
    const v = medir(l, zi, ic, iF, m.d, desl && desl[1]);
    sel.push({ nome, l, z, zi, d: m.d, r: m.r, v, ok: v.n >= 50 && v.med > 0 && v.med > m.d * base[zi][1] });
  });
  return sel;
}
const TF = `M${MIN}`, pc = (x) => (100 * x).toFixed(3) + '%', R = (x) => x.toFixed(0);
let semente = 5; const rnd = () => ((semente = (semente * 48271) % 2147483647) / 2147483647);
console.log(`RES ${TF} | velas ${n - i0} | situacoes com amostra ${hip.length} | hipoteses ${hip.length * 3}`);
const sel = avaliar(), ok = sel.filter((x) => x.ok).sort((a, b) => b.r.t - a.r.t);
const S = 50, ns = [], no = [];
for (let k = 0; k < S; k++) { const desl = [500 + Math.floor(rnd() * (ic - i0 - 1000)), 500 + Math.floor(rnd() * (iF - ic - 1000))]; const s = avaliar(desl); ns.push(s.length); no.push(s.filter((x) => x.ok).length); }
const med = (a) => a.reduce((x, y) => x + y, 0) / a.length;
console.log(`RES ${TF} | passaram na descoberta ${sel.length} (embaralhado ${med(ns).toFixed(1)}) | confirmadas ${ok.length} (embaralhado ${med(no).toFixed(1)}) | embaralhados com tantas ou mais: ${R((100 * no.filter((x) => x >= ok.length).length) / S)}%`);
ok.slice(0, 6).forEach((x, pos) => {
  console.log(`RES ${TF} | #${pos + 1} ${x.d > 0 ? 'compra' : 'venda'} ${x.z}h | ${x.nome} | desc n${x.r.n} ${pc(x.r.med)} t${x.r.t.toFixed(2)} | conf n${x.v.n} ${pc(x.v.med)} t${x.v.t.toFixed(2)}`);
  const ops = []; medir(x.l, x.zi, i0, iF, x.d, 0, ops);
  const resumo = (nome, l) => { let eq = 0, tp = 0, dd = 0, g = 0, pior = 0; for (const o of l) { let p = o.usd; const a = primeiro(ouro, o.t), b = primeiro(ouro, o.t + HZ[o.zi] * 3600000); let mn = 0; for (let j = a; j < b && j < ouro.length; j++) mn = Math.min(mn, o.d > 0 ? ouro[j].l - ouro[a].o - SP : ouro[a].o - ouro[j].h - SP); pior = Math.min(pior, mn); dd = Math.max(dd, tp - (eq + mn)); eq += p; tp = Math.max(tp, eq); dd = Math.max(dd, tp - eq); if (p > 0) g++; } return `${nome}: n${l.length} US$ ${R(eq)} queda ${R(dd)} acerto ${R((100 * g) / (l.length || 1))}% pior momento ${R(pior)}`; };
  if (pos < 3) { console.log(`RES ${TF} | #${pos + 1} lote 0,01 | ${[2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026].map((a) => resumo(a, ops.filter((o) => new Date(o.t).getUTCFullYear() === a))).join(' ; ')}`); console.log(`RES ${TF} | #${pos + 1} lote 0,01 | ${resumo('2023-2026', ops.filter((o) => o.t >= CORTE))} | ${resumo('tudo', ops)}`); }
});
