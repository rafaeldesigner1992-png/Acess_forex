// Stop alargado (1x, 2x, 3x), alvo 1,2 e 1,3, risco 5%. Varredura e carteira, BTC e ouro, banca R$ 7.000, BTC e ouro, 12 meses, banca R$ 7.000. Regras fixadas antes de ver o resultado.
// Risco 1% e 2% por operacao (juros compostos), lote minimo/passo 0,01, 1 posicao, alvo 3R, saida em 5 dias.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { detectarFVG, detectarOB } from '../lib/smc/detect.mjs';
import { atrSeries } from '../lib/candles.mjs';

const BANCA = 7000 / 5.667;
const DIA = 86400000, FIM = Date.parse('2026-12-25T00:00:00Z'), INI = FIM - 365 * DIA, CORTE = INI + 243 * DIA;
function lerCsv(texto) {
  const l = texto.trim().split(/\r?\n/); const cab = l.shift().split(',').map((s) => s.trim().toLowerCase()); const col = (n) => cab.indexOf(n);
  return l.map((x) => { const p = x.split(','); let t = /^\d+(\.\d+)?$/.test(p[col('timestamp')]) ? Number(p[col('timestamp')]) : Date.parse(p[col('timestamp')]); if (t < 1e11) t *= 1000; return { t, o: +p[col('open')], h: +p[col('high')], l: +p[col('low')], c: +p[col('close')] }; }).filter((x) => x.t && x.c);
}
function baixar(id) {
  const out = []; let a = FIM - 560 * DIA;
  while (a < FIM) {
    const b = Math.min(a + 30 * DIA, FIM), de = new Date(a).toISOString().slice(0, 10), ate = new Date(b).toISOString().slice(0, 10); let ok = false;
    for (let t = 0; t < 3 && !ok; t++) { try { const dir = mkdtempSync(join(tmpdir(), 'duka-')); execFileSync('npx', ['--yes', 'dukascopy-node', '-i', id, '-from', de, '-to', ate, '-t', 'm5', '-f', 'csv', '-dir', dir], { stdio: 'ignore', timeout: 600000 }); const f = readdirSync(dir).find((x) => x.endsWith('.csv')); if (f) { out.push(...lerCsv(readFileSync(join(dir, f), 'utf8'))); ok = true; } } catch { console.log(`${id} ${de}: falha ${t + 1}/3`); } }
    if (!ok) throw new Error(`sem dados ${id} ${de}`); a = b;
  }
  return [...new Map(out.map((v) => [v.t, v])).values()].sort((x, y) => x.t - y.t);
}
function agrega(c, min) { const ms = min * 60000, out = []; let b = null; for (const v of c) { const k = Math.floor(v.t / ms) * ms; if (!b || b.t !== k) { b = { t: k, o: v.o, h: v.h, l: v.l, c: v.c, fim: k + ms }; out.push(b); } else { b.h = Math.max(b.h, v.h); b.l = Math.min(b.l, v.l); b.c = v.c; } } return out; }
const fechada = (b, ms) => { let lo = 0, hi = b.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (b[m].fim <= ms) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
// estrutura: pivos confirmados e direcao apos cada barra
function estrutura(b) {
  let alto = null, baixo = null, dir = 0; const est = [], altos = [], baixos = [];
  for (let i = 0; i < b.length; i++) {
    if (i >= 4) { const p = b[i - 2], viz = [b[i - 4], b[i - 3], b[i - 1], b[i]]; if (viz.every((y) => p.h > y.h)) { alto = p.h; altos.push(p.h); } if (viz.every((y) => p.l < y.l)) { baixo = p.l; baixos.push(p.l); } }
    const antes = i ? b[i - 1].c : b[i].c;
    const rUp = alto !== null && b[i].c > alto && antes <= alto, rDn = baixo !== null && b[i].c < baixo && antes >= baixo;
    if (rUp) dir = 1; if (rDn) dir = -1;
    est.push({ dir, rUp, rDn, altos: altos.slice(-2), baixos: baixos.slice(-2) });
  }
  return est;
}

function rodar(nome, id, spread, folga, redondo) {
  const m5 = baixar(id), m15 = agrega(m5, 15), h1 = agrega(m5, 60), h4 = agrega(m5, 240), d1 = agrega(m5, 1440);
  const e1 = estrutura(h1), e4 = estrutura(h4), ed = estrutura(d1);
  const tend = (ms) => { const a = fechada(h4, ms), b = fechada(d1, ms); if (a < 0 || b < 0) return 0; return e4[a].dir === ed[b].dir ? e4[a].dir : 0; };
  console.log(`${nome}: ${m5.length} velas M5`);
  // Order Blocks H1 validos
  const obs = [];
  for (let d = 12; d < h1.length; d++) {
    const s = e1[d].rUp ? 1 : e1[d].rDn ? -1 : 0; if (!s) continue;
    for (let j = d - 1; j >= Math.max(6, d - 10); j--) {
      if ((h1[j].c - h1[j].o) * s >= 0) continue;
      const antes = h1.slice(j - 5, j);
      const varreu = s > 0 ? h1[j].l < Math.min(...antes.map((x) => x.l)) : h1[j].h > Math.max(...antes.map((x) => x.h));
      let fvg = false; for (let i = j + 1; i < d; i++) if (s > 0 ? h1[i + 1].l > h1[i - 1].h : h1[i + 1].h < h1[i - 1].l) fvg = true;
      if (varreu && fvg) obs.push({ s, min: h1[j].l, max: h1[j].h, idx: d, nasce: h1[d].fim });
      break;
    }
  }
  const sinaisOB = (inducao) => {
    const out = []; let p = 0, uh = -1; const ativas = [];
    for (let i = 4; i < m15.length; i++) {
      const x = m15[i], ant = m15[i - 1], ms = x.fim;
      const j = fechada(h1, ms);
      while (uh < j) { uh++; for (let k = ativas.length - 1; k >= 0; k--) { const z = ativas[k]; if (uh - z.idx > 120 || (z.s > 0 ? h1[uh].c < z.min : h1[uh].c > z.max)) ativas.splice(k, 1); } while (p < obs.length && obs[p].idx <= uh) ativas.push({ ...obs[p++], toque: null, usada: false, ind: false }); }
      const piv = m15[i - 2], viz = [m15[i - 4], m15[i - 3], m15[i - 1], x];
      const pl = viz.every((y) => piv.l < y.l), ph = viz.every((y) => piv.h > y.h);
      for (const z of ativas) {
        if (x.t < z.nasce) continue;
        if (z.toque === null && x.l <= z.max && x.h >= z.min) z.toque = i;
        else if (z.toque === null && piv.t >= z.nasce && (z.s > 0 ? pl && piv.l > z.max : ph && piv.h < z.min)) z.ind = true;
        if (z.usada || z.toque === null || i - z.toque > 8 || x.t < INI) continue;
        if (inducao && !z.ind) continue;
        if (tend(ms) !== z.s || !(x.l <= z.max && x.h >= z.min)) continue;
        const corpo = Math.abs(x.c - x.o), faixa = x.h - x.l, favor = (x.c - x.o) * z.s > 0;
        const engolfo = favor && (ant.c - ant.o) * z.s < 0 && corpo > Math.abs(ant.c - ant.o);
        const pavio = z.s > 0 ? Math.min(x.o, x.c) - x.l : x.h - Math.max(x.o, x.c);
        const pin = pavio >= 2 * corpo && pavio >= 0.5 * faixa;
        if (!engolfo && !pin) continue;
        z.usada = true; out.push({ ms, d: z.s, stop: z.s > 0 ? Math.min(z.min, x.l) - folga : Math.max(z.max, x.h) + folga });
      }
    }
    return out.sort((a, b) => a.ms - b.ms);
  };
  const sinaisATM = () => {
    const out = [];
    for (let i = 1; i < h1.length; i++) {
      const ms = h1[i].fim; if (ms < INI) continue; const a = fechada(h4, ms); if (a < 0) continue; const e = e1[i];
      if (e4[a].dir > 0 && e.rDn && e.altos.length === 2 && e.altos[1] > e.altos[0]) out.push({ ms, d: -1, stop: e.altos[1] + folga });
      if (e4[a].dir < 0 && e.rUp && e.baixos.length === 2 && e.baixos[1] < e.baixos[0]) out.push({ ms, d: 1, stop: e.baixos[1] - folga });
    }
    return out;
  };
  const ema = (a, n) => { const k = 2 / (n + 1); let e = a[0]; return a.map((x, i) => (e = i ? x * k + e * (1 - k) : x)); };
  const vies = (b) => { const cl = b.map((x) => x.c), e20 = ema(cl, 20), e50 = ema(cl, 50); return (ms) => { const i = fechada(b, ms); if (i < 50) return 0; return cl[i] > e20[i] && e20[i] > e50[i] ? 1 : cl[i] < e20[i] && e20[i] < e50[i] ? -1 : 0; }; };
  const tH1 = vies(h1), tH4 = vies(h4);
  const zonas = [...detectarFVG(m15), ...detectarOB(m15)].sort((a, b) => a.idx - b.idx);
  for (const v of m5) v.v = 0;
  const sinaisConf = () => { const nivel = 2;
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
    const d = tH1(agora); if (!d || tH4(agora) !== d) continue;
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
    z.usada = true; sinais.push({ ms: agora, d, stop: ext - d * folga });
  }
  return sinais;
};
  const t5 = m5.map((x) => x.t);
  const indice = (ms) => { let lo = 0, hi = t5.length; while (lo < hi) { const m = (lo + hi) >> 1; if (t5[m] < ms) lo = m + 1; else hi = m; } return lo; };
  // suporte/resistencia: nivel com 2+ pivos H1 (ate 500 barras) a 0,25 ATR, ou numero redondo; preco a ate 0,5 ATR, do lado certo
  const piv = []; for (let i = 4; i < h1.length; i++) { const q = h1[i - 2], viz = [h1[i - 4], h1[i - 3], h1[i - 1], h1[i]]; if (viz.every((y) => q.h > y.h)) piv.push({ i, p: q.h }); if (viz.every((y) => q.l < y.l)) piv.push({ i, p: q.l }); }
  const atr = atrSeries(h1, 14);
  const temSR = (s) => { const i = indice(s.ms); if (i >= m5.length) return false; const preco = m5[i].o, j = fechada(h1, s.ms); if (j < 20 || !atr[j]) return false; const a = atr[j];
    const perto = (n) => (preco - n) * s.d >= -0.1 * a && Math.abs(preco - n) <= 0.5 * a;
    if (perto(Math.round(preco / redondo) * redondo)) return true;
    const rec = piv.filter((x) => x.i <= j && j - x.i <= 500);
    return rec.some((x) => perto(x.p) && rec.filter((y) => Math.abs(y.p - x.p) <= 0.25 * a).length >= 2); };
  const usdPorPonto = nome === 'BTC' ? 0.01 : 1; // por 0,01 lote
  const simular = (sinais, pct, rr, mult) => {
    let banca = BANCA, pico = BANCA, dd = 0, livre = 0, pulados = 0, n = 0, w = 0, R = 0; const meses = new Array(13).fill(0), rs = [];
    for (const s of sinais) {
      const i = indice(s.ms); if (i >= m5.length || i < livre) continue;
      const ent = m5[i].o, base = (ent - s.stop) * s.d; if (base <= 2 * spread) continue; const dist = base * mult, stop = ent - s.d * dist;
      const risco = dist + spread, alvo = ent + s.d * (rr * risco + spread), lim = i + 5 * 288; let r = null, k = i;
      for (; k < Math.min(lim, m5.length); k++) { const v = m5[k]; if (s.d > 0 ? v.l <= stop : v.h >= stop) { r = -1; break; } if (s.d > 0 ? v.h >= alvo : v.l <= alvo) { r = rr; break; } }
      if (r === null) { if (m5.length < lim) continue; k = lim - 1; r = ((m5[k].c - ent) * s.d - spread) / risco; }
      const lotes = Math.floor((banca * pct) / (risco * usdPorPonto)); if (lotes < 1) { pulados++; continue; }
      const usd = r * lotes * risco * usdPorPonto; banca += usd; livre = k + 1; n++; if (r > 0) w++; R += r; rs.push(r);
      meses[Math.min(12, Math.floor((m5[i].t - INI) / (30.42 * DIA)))] += usd; pico = Math.max(pico, banca); dd = Math.max(dd, (pico - banca) / pico);
    }
    return { n, w, R, banca, dd, pulados, meses, rs };
  };
  const todos = { conf: sinaisConf(), ob: sinaisOB(false), atm: sinaisATM() };
  const carteira = [...todos.conf, ...todos.ob, ...todos.atm].sort((a, b) => a.ms - b.ms);
  const brl = (x) => (x * 5.667).toFixed(0);
  // chance de perder metade da banca em 1 ano: reamostra os resultados reais 5000 vezes
  const quebra = (rs) => { let k = 0; for (let t = 0; t < 5000; t++) { let b = 1, topo = 1; for (let q = 0; q < rs.length; q++) { b *= 1 + 0.05 * rs[Math.floor(rnd() * rs.length)]; if (b <= 0.5) { k++; break; } } } return rs.length ? (100 * k) / 5000 : 0; };
  let sem = 777; const rnd = () => (sem = (sem * 48271) % 2147483647) / 2147483647;
  for (const [v, lista] of [['VARREDURA', todos.conf], ['CARTEIRA', carteira]]) for (const rr of [1.2, 1.3]) for (const mult of [1, 2, 3]) {
    const a = simular(lista, 0.05, rr, mult), dias = 365;
    console.log(`RES ${nome} | ${v} | alvo ${rr} | stop ${mult}x | n ${a.n} pulados ${a.pulados} acerto ${a.n ? (100 * a.w / a.n).toFixed(1) : 0}% (empate ${(100 / (1 + rr)).toFixed(1)}%) R ${a.R.toFixed(1)} | final R$ ${brl(a.banca)} queda ${(a.dd * 100).toFixed(0)}% | por dia R$ ${((a.banca - BANCA) * 5.667 / dias).toFixed(2)} | ultimos4m R$ ${brl(a.meses.slice(8).reduce((s, x) => s + x, 0))} | chance de perder metade ${quebra(a.rs).toFixed(0)}%`);
  }
  // controle: entradas sorteadas a favor da tendencia H1/H4, com as mesmas distancias de stop da varredura
  const pool = []; for (const x of m15) { if (x.fim < INI) continue; const d = tH1(x.fim); if (d && tH4(x.fim) === d) pool.push([x.fim, x.c, d]); }
  const dists = todos.conf.map((s) => { const i = indice(s.ms); return i < m5.length ? (m5[i].o - s.stop) * s.d : 0; }).filter((x) => x > 0);
  for (const rr of [1.2, 1.3]) for (const mult of [2, 3]) {
    const fin = [], rsm = []; for (let k = 0; k < 200; k++) { const l = dists.map((dist) => { const [ms, cl, d] = pool[Math.floor(rnd() * pool.length)]; return { ms, d, stop: cl - d * dist }; }).sort((a, b) => a.ms - b.ms); const a = simular(l, 0.05, rr, mult); fin.push(a.banca); rsm.push(a.n ? a.R / a.n : 0); }
    fin.sort((a, b) => a - b); const real = simular(todos.conf, 0.05, rr, mult);
    console.log(`CTL ${nome} | alvo ${rr} stop ${mult}x | sorteio: mediana R$ ${brl(fin[100])} melhor10% R$ ${brl(fin[180])} | varredura acima de ${(100 * fin.filter((x) => x < real.banca).length / 200).toFixed(0)}% | R medio varredura ${(real.R / real.n).toFixed(2)}`);
  }
}
rodar('BTC', 'btcusd', 6.4, 10, 500);
rodar('OURO', 'xauusd', 0.3, 0.5, 50);
