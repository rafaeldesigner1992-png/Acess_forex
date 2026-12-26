// Quebra de estrutura + tendencia H1 e H4 + recuo 50-61,8% (zona de Elliott) + FVG/OB + candle de confirmacao. REGRAS FIXADAS ANTES DE VER O RESULTADO.
// Quebra: fechamento alem do ultimo pivo (3 velas). Perna: da origem (extremo oposto desde o pivo) ate o topo apos a quebra.
// Invalida se fechar alem da origem ou passar 48 velas sem entrar. Entrada na abertura apos candle que fecha alem da maxima anterior, depois de tocar a zona.
// Stop alem da origem (regra da onda 2). Alvo A: 2R. Alvo B: extensao 1,618 da perna a partir do fundo do recuo (exige >= 1,3R).
// 1 posicao por vez, sai em 5 dias. Risco 1% sobre R$ 7.000.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { detectarFVG, detectarOB } from '../lib/smc/detect.mjs';
const DIA = 86400000, FIM = Date.parse('2026-12-25T00:00:00Z'), MEIO = FIM - 365 * DIA, INI = FIM - 730 * DIA;
function baixar(id) {
  const m = new Map();
  for (let a = INI - 40 * DIA; a < FIM; a += 30 * DIA) {
    const b = Math.min(a + 30 * DIA, FIM), de = new Date(a).toISOString().slice(0, 10), ate = new Date(b).toISOString().slice(0, 10); let ok = false;
    for (let t = 0; t < 3 && !ok; t++) { try { const dir = mkdtempSync(join(tmpdir(), 'duka-')); execFileSync('npx', ['--yes', 'dukascopy-node', '-i', id, '-from', de, '-to', ate, '-t', 'm5', '-f', 'csv', '-dir', dir], { stdio: 'ignore', timeout: 600000 }); const f = readdirSync(dir).find((x) => x.endsWith('.csv')); if (f) { for (const l of readFileSync(join(dir, f), 'utf8').trim().split(/\r?\n/).slice(1)) { const p = l.split(','); m.set(+p[0], { t: +p[0], o: +p[1], h: +p[2], l: +p[3], c: +p[4] }); } ok = true; } } catch { console.log(`${id} ${de}: falha ${t + 1}/3`); } }
    if (!ok) throw new Error(`sem dados ${id} ${de}`);
  }
  return [...m.values()].sort((x, y) => x.t - y.t);
}
function agrega(c, min) { const ms = min * 60000, out = []; let b = null; for (const v of c) { const k = Math.floor(v.t / ms) * ms; if (!b || b.t !== k) { b = { t: k, o: v.o, h: v.h, l: v.l, c: v.c, fim: k + ms }; out.push(b); } else { b.h = Math.max(b.h, v.h); b.l = Math.min(b.l, v.l); b.c = v.c; } } return out; }
const fechada = (b, ms) => { let lo = 0, hi = b.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (b[m].fim <= ms) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
const ema = (a, n) => { const k = 2 / (n + 1); let e = a[0]; return a.map((x, i) => (e = i ? x * k + e * (1 - k) : x)); };
function vies(b) { const c = b.map((x) => x.c), e20 = ema(c, 20), e50 = ema(c, 50); return (ms) => { const i = fechada(b, ms); if (i < 50) return 0; return c[i] > e20[i] && e20[i] > e50[i] ? 1 : c[i] < e20[i] && e20[i] < e50[i] ? -1 : 0; }; }

function rodar(nome, id, spread, folga) {
  const m5 = baixar(id), h1 = vies(agrega(m5, 60)), h4 = vies(agrega(m5, 240));
  const tend = (ms) => { const d = h1(ms); return d && h4(ms) === d ? d : 0; };
  console.log(`RES ${nome} | ${m5.length} velas M5`);
  const t5 = m5.map((x) => x.t);
  const indice = (ms) => { let lo = 0, hi = t5.length; while (lo < hi) { const m = (lo + hi) >> 1; if (t5[m] < ms) lo = m + 1; else hi = m; } return lo; };
  const sinais = (tf, confl) => {
    const b = tf === 5 ? m5.map((x) => ({ ...x, fim: x.t + 300000 })) : agrega(m5, tf);
    const zonas = [...detectarFVG(b), ...detectarOB(b)].sort((x, y) => x.idx - y.idx); let pz = 0; const rec = [];
    const out = []; let ph = null, pl = null, s = null;
    for (let i = 6; i < b.length; i++) {
      const x = b[i], p = b[i - 3]; let alto = true, baixo = true;
      for (let j = i - 6; j <= i; j++) { if (j === i - 3) continue; if (!(p.h > b[j].h)) alto = false; if (!(p.l < b[j].l)) baixo = false; }
      if (alto) ph = { v: p.h, i: i - 3 }; if (baixo) pl = { v: p.l, i: i - 3 };
      while (pz < zonas.length && zonas[pz].idx <= i) rec.push(zonas[pz++]); while (rec.length && i - rec[0].idx > 200) rec.shift();
      const t = tend(x.fim);
      if (s) {
        const d = s.d;
        if (t !== d || (d > 0 ? x.c < s.origem : x.c > s.origem) || i - s.i > 48) s = null;
        else {
          const perna = (s.topo - s.origem) * d, z50 = s.topo - d * 0.5 * perna, z618 = s.topo - d * 0.618 * perna;
          if (s.fundo === null && (d > 0 ? x.h > s.topo : x.l < s.topo)) s.topo = d > 0 ? x.h : x.l;
          else if (d > 0 ? x.l <= z50 : x.h >= z50) {
            s.fundo = s.fundo === null ? (d > 0 ? x.l : x.h) : (d > 0 ? Math.min(s.fundo, x.l) : Math.max(s.fundo, x.h));
          }
          if (s && s.fundo !== null) {
            const confirma = d > 0 ? x.c > b[i - 1].h : x.c < b[i - 1].l;
            const temZona = !confl || rec.some((z) => z.idx >= s.oi && (z.direcao === 'alta' ? 1 : -1) === d && z.min <= Math.max(z50, z618) && z.max >= Math.min(z50, z618));
            if (confirma && temZona && x.fim >= INI) { out.push({ ms: x.fim, d, stop: s.origem - d * folga, ext: s.fundo + d * 1.618 * perna }); s = null; }
          }
        }
      }
      let d = 0; if (ph && x.c > ph.v) { d = 1; } else if (pl && x.c < pl.v) { d = -1; }
      if (d) {
        const piv = d > 0 ? ph : pl; let oi = piv.i; for (let j = piv.i; j <= i; j++) if (d > 0 ? b[j].l < b[oi].l : b[j].h > b[oi].h) oi = j;
        if (t === d) s = { d, i, oi, origem: d > 0 ? b[oi].l : b[oi].h, topo: d > 0 ? x.h : x.l, fundo: null };
        if (d > 0) ph = null; else pl = null;
      }
    }
    return out;
  };
  const simular = (lista, modo) => {
    const ops = []; let livre = 0;
    for (const q of lista) {
      const i = indice(q.ms); if (i >= m5.length || i < livre) continue;
      const ent = m5[i].o, dist = (ent - q.stop) * q.d; if (dist <= 2 * spread) continue;
      const risco = dist + spread; let rr = 2; if (modo === 'ext') { rr = ((q.ext - ent) * q.d - spread) / risco; if (rr < 1.3) continue; }
      const alvo = ent + q.d * (rr * risco + spread), lim = i + 5 * 288; let r = null, k = i;
      for (; k < Math.min(lim, m5.length); k++) { const v = m5[k]; if (q.d > 0 ? v.l <= q.stop : v.h >= q.stop) { r = -1; break; } if (q.d > 0 ? v.h >= alvo : v.l <= alvo) { r = rr; break; } }
      if (r === null) { if (m5.length < lim) continue; k = lim - 1; r = ((m5[k].c - ent) * q.d - spread) / risco; }
      livre = k + 1; ops.push({ t: m5[i].t, r, dist, rr });
    }
    return ops;
  };
  const est = (o) => { let bk = 7000, topo = 7000, dd = 0, w = 0, R = 0; for (const x of o) { bk *= 1 + 0.01 * x.r; topo = Math.max(topo, bk); dd = Math.max(dd, 1 - bk / topo); if (x.r > 0) w++; R += x.r; } return { n: o.length, acerto: o.length ? (100 * w) / o.length : 0, R, saldo: bk.toFixed(0), dd: (100 * dd).toFixed(0), rr: o.length ? o.reduce((a, x) => a + x.rr, 0) / o.length : 0 }; };
  let sem = 313; const rnd = () => (sem = (sem * 48271) % 2147483647) / 2147483647;
  const pool = []; for (let i = 0; i < m5.length; i += 1) if (m5[i].t >= INI) { const d = tend(m5[i].t); if (d) pool.push({ i, d }); }
  // regra definida: M5, com FVG/OB, 07:00-11:30 de Brasilia, alvo 2R, lote fixo 0,15 (15 oncas)
  const janela = (ms) => { const d = new Date(ms), mi = d.getUTCHours() * 60 + d.getUTCMinutes(); return mi >= 600 && mi < 870; };
  const l = sinais(5, true).filter((q) => janela(q.ms)), BANCA = 7000 / 5.667, brl = (x) => (x * 5.667).toFixed(0);
  for (const [ano, a, z] of [['ultimo ano', MEIO, FIM], ['ano anterior', INI, MEIO], ['dois anos seguidos', INI, FIM]]) {
    const ops = simular(l.filter((q) => q.ms >= a && q.ms < z), '2R');
    let b = BANCA, topo = BANCA, min = BANCA, dd = 0, seq = 0, pior = 0, zerou = ''; const usds = [], stops = [];
    ops.forEach((o, k) => { const risco = (o.dist + spread) * 15, u = o.r * risco; stops.push(risco); usds.push(u); b += u; topo = Math.max(topo, b); min = Math.min(min, b); dd = Math.max(dd, topo - b); if (u < 0) { seq += u; pior = Math.min(pior, seq); } else seq = 0; if (b <= 0 && !zerou) zerou = `ZEROU na operacao ${k + 1} (${new Date(o.t).toISOString().slice(0, 10)})`; });
    const s = [...stops].sort((x, y) => x - y);
    console.log(`RES ${ano} | n ${ops.length} | lucro R$ ${brl(b - BANCA)} | final R$ ${brl(b)} minima R$ ${brl(min)} | maior queda R$ ${brl(dd)} | pior sequencia de perdas R$ ${brl(-pior)} | stop mediano US$ ${s[s.length >> 1].toFixed(0)} (R$ ${brl(s[s.length >> 1])}) maior US$ ${s.at(-1).toFixed(0)} (R$ ${brl(s.at(-1))}) 90% ate R$ ${brl(s[Math.floor(s.length * 0.9)])} | ${zerou || 'nao zerou'}`);
    console.log(`RES ${ano} | primeiras 10 em R$: ${usds.slice(0, 10).map(brl).join(' ')}`);
  }
  // ordem das operacoes embaralhada 5000 vezes: chance de a banca de R$ 7.000 zerar
  let sm = 11; const rd = () => (sm = (sm * 48271) % 2147483647) / 2147483647;
  const todas = simular(l, '2R').map((o) => o.r * (o.dist + spread) * 15), porAno = Math.round(todas.length / 2);
  let k0 = 0, neg = 0; for (let t = 0; t < 5000; t++) { let b = BANCA, q = false; for (let n = 0; n < porAno; n++) { b += todas[Math.floor(rd() * todas.length)]; if (b <= 0) q = true; } if (q) k0++; if (b < BANCA) neg++; }
  console.log(`RES reamostragem 1 ano (${porAno} operacoes) | chance de zerar R$ 7000: ${(k0 / 50).toFixed(0)}% | chance de fechar o ano no prejuizo: ${(neg / 50).toFixed(0)}%`);
}
rodar('OURO', 'xauusd', 0.3, 0.5);
