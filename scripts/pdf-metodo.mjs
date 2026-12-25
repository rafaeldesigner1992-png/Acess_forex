// Metodo do e-book do usuario (SMC institucional) em BTC e ouro, 12 meses. REGRAS FIXADAS ANTES DE VER O RESULTADO.
// Tendencia: D1 e H4 iguais (fechamento de corpo alem do ultimo pivo, k=2).
// A: Order Block H1 (rompe estrutura, varre liquidez das 5 velas anteriores, deixa FVG), 1o toque, gatilho M15 (engolfo ou pin bar), alvo 3R.
// B: A + inducao (pivo M15 formado antes da zona, entre a criacao e o toque). C: A + so 05h-19h de Brasilia (08-22 UTC).
// D: padrao ATM no H1 (tendencia H4, dois topos ascendentes, rompimento do ultimo fundo curto; espelhado), alvo 3R.
// Saida por tempo: 5 dias. 1 posicao por vez. Empate na vela: stop. Resultado em R liquido de spread.
// Aprovacao: n>=50, PF>=1,2 nos 8 meses e nos 4 finais, queda <= 10R (10% com 1% de risco), PF>1 com spread dobrado.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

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

function rodar(nome, id, spread, folga) {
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
  const t5 = m5.map((x) => x.t);
  const indice = (ms) => { let lo = 0, hi = t5.length; while (lo < hi) { const m = (lo + hi) >> 1; if (t5[m] < ms) lo = m + 1; else hi = m; } return lo; };
  const simular = (sinais, sp) => {
    const ops = []; let livre = 0;
    for (const s of sinais) {
      const i = indice(s.ms); if (i >= m5.length || i < livre) continue;
      const ent = m5[i].o, dist = (ent - s.stop) * s.d; if (dist <= 2 * sp) continue;
      const risco = dist + sp, alvo = ent + s.d * (3 * risco + sp), lim = i + 5 * 288; let r = null, k = i;
      for (; k < Math.min(lim, m5.length); k++) { const v = m5[k]; if (s.d > 0 ? v.l <= s.stop : v.h >= s.stop) { r = -1; break; } if (s.d > 0 ? v.h >= alvo : v.l <= alvo) { r = 3; break; } }
      if (r === null) { if (m5.length < lim) continue; k = lim - 1; r = ((m5[k].c - ent) * s.d - sp) / risco; }
      livre = k + 1; ops.push({ t: m5[i].t, r, usd: risco * (nome === 'BTC' ? 0.01 : 1), dist, d: s.d });
    }
    return ops;
  };
  const est = (o) => { let g = 0, p = 0, s = 0, topo = 0, dd = 0, w = 0; for (const x of o) { if (x.r > 0) { g += x.r; w++; } else p -= x.r; s += x.r; topo = Math.max(topo, s); dd = Math.max(dd, topo - s); } return { n: o.length, acerto: o.length ? w / o.length : 0, pf: p ? g / p : 0, tot: s, dd, usd: o.length ? o.reduce((a, x) => a + x.usd, 0) / o.length : 0 }; };
  let sem = 12345; const rnd = () => (sem = (sem * 48271) % 2147483647) / 2147483647;
  const pool = []; for (let i = 0; i < m15.length; i++) { if (m15[i].fim < INI) continue; const d = tend(m15[i].fim); if (d) pool.push([m15[i].fim, m15[i].c, d]); }
  // controle: momentos aleatorios a favor da tendencia, com as mesmas distancias de stop
  const controle = (ops) => { const r = []; for (let k = 0; k < 200; k++) { const sel = ops.map((o) => { const [ms, c, d] = pool[Math.floor(rnd() * pool.length)]; return { ms, d, stop: c - d * o.dist }; }).sort((a, b) => a.ms - b.ms); r.push(est(simular(sel, spread)).tot); } return r; };
  const f = (x) => x.toFixed(2);
  for (const [v, sinais] of [['A OB completo', sinaisOB(false)], ['B A+inducao', sinaisOB(true)], ['C A+sessao', sinaisOB(false).filter((s) => { const h = new Date(s.ms).getUTCHours(); return h >= 8 && h < 22; })], ['D ATM H1', sinaisATM()]]) {
    const ops = simular(sinais, spread), a = est(ops), tr = est(ops.filter((x) => x.t < CORTE)), te = est(ops.filter((x) => x.t >= CORTE)), s2 = est(simular(sinais, spread * 2));
    const c = ops.length ? controle(ops) : [];
    if (nome === 'OURO') { let b = 31.22, min = b; const seq = []; for (const x of ops) { b += x.r * x.usd; min = Math.min(min, b); seq.push((x.r * x.usd).toFixed(0)); } console.log(`RES USD ${v} | final ${b.toFixed(2)} minima ${min.toFixed(2)} | sequencia ${seq.slice(0, 15).join(' ')}`); }
    const acima = c.length ? c.filter((x) => x >= a.tot).length / c.length : 1;
    const ok = a.n >= 50 && tr.pf >= 1.2 && te.pf >= 1.2 && a.dd <= 10 && s2.pf > 1;
    console.log(`RES ${nome} ${v} | n ${a.n} acerto ${(a.acerto * 100).toFixed(0)}% PF ${f(a.pf)} total ${f(a.tot)}R queda ${f(a.dd)}R | 8m n ${tr.n} PF ${f(tr.pf)} ${f(tr.tot)}R | 4m n ${te.n} PF ${f(te.pf)} ${f(te.tot)}R | spread2x PF ${f(s2.pf)} | risco medio US$ ${f(a.usd)} em 0,01 | aleatorio >= este: ${(acima * 100).toFixed(0)}% | ${ok ? 'APROVADA' : 'REPROVADA'}`);
  }
}
rodar('BTC', 'btcusd', 6.4, 10);
rodar('OURO', 'xauusd', 0.3, 0.5);
