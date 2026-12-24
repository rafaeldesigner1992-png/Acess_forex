// CONFLUENCIA MULTI-TIMEFRAME (FVG/OB em M5, M15, H1, H4) COM ENTRADA NO M1. Regras FIXADAS ANTES de ver resultados.
//   node scripts/mtf-confluencia.mjs --ativo XAUUSD --saida dir   |   node scripts/mtf-confluencia.mjs --juntar dir
// Zonas: FVG e OB (detect.mjs, parametros padrao) em M5, M15, H1, H4 reamostrados do M1 (UTC). Zona existe no FECHAMENTO da vela; invalida quando uma
//   vela do proprio TF fecha alem da borda distal; expira apos 500 velas do proprio TF.
// Zona base = zona M5 (1o toque no M1, vies EMA D1/H4/H1 a favor). NOTA S = 1 (M5) + numero de TFs entre M15, H1, H4 com zona ATIVA, mesma direcao, sobrepondo a zona base.
// Gatilho M1 (alta; baixa e o espelho): apos o toque, dentro de 30 velas M1, 1a vela de ALTA cujo fechamento supera a maxima das 5 velas M1 anteriores,
//   sem nenhum fechamento M1 alem da borda distal da zona desde o toque. Entrada a mercado no fechamento dessa vela.
//   Stop = minima M1 desde o toque - 0,1*ATR(M1,14). TP = 3R LIQUIDO de spread. Maximo 240 velas M1 e sai a mercado. Stop e alvo na mesma vela = stop.
// Posicoes nao se sobrepoem dentro de cada variante (uma por vez). Sem filtro de horario (primario); janelas Toquio/HK/Londres so descritivo.
// Variantes: C0 qualquer nota | V2 nota>=2 | V3 nota>=3 | V4 nota=4. Spread suposto: XAUUSD 0,60 | BTCUSD 25 | US30 3,0 | JP225 10; tambem com o dobro.
// ADOTAR so se, no conjunto dos 4 ativos (1x spread), V2, V3 ou V4: >= 300 fechadas, expectativa > 0, PF >= 1,15, p < 0,05/3, positiva em >= 3 dos 4 ativos
//   E expectativa maior que a do controle C0.
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { resample, atrSeries } from '../lib/candles.mjs';
import { detectarFVG, detectarOB } from '../lib/smc/detect.mjs';
import { criarViesMultiTF } from '../lib/smc/vies.mjs';
import { janelasAtivas } from '../lib/sessions.mjs';

const ATIVOS = { XAUUSD: { id: 'xauusd', sp: 0.6 }, BTCUSD: { id: 'btcusd', sp: 25 }, US30: { id: 'usa30idxusd', sp: 3 }, JP225: { id: 'jpnidxjpy', sp: 10 } };
const VIDA = 500, JAN_GATILHO = 30, MAX_VELAS = 240, N_ROMPE = 5, BUF = 0.1, RR_ALVO = 3;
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
    for (let tent = 0; tent < 3; tent++) {
      try {
        const dir = mkdtempSync(join(tmpdir(), 'duka-'));
        execFileSync('npx', ['--yes', 'dukascopy-node', '-i', id, '-from', de, '-to', ate, '-t', 'm1', '-f', 'csv', '-dir', dir], { stdio: 'ignore', timeout: 900000 });
        const f = readdirSync(dir).find((x) => x.endsWith('.csv'));
        if (f) { const v = lerCsv(readFileSync(join(dir, f), 'utf8')); out.push(...v); console.log(`${id} ${de}: ${v.length} velas M1`); }
        else console.log(`${id} ${de}: sem arquivo`);
        break;
      } catch (e) { console.log(`${id} ${de}: falha (${tent + 1}/3)`); }
    }
    a = b;
  }
  const mapa = new Map(out.map((v) => [v.t, v]));
  return [...mapa.values()].sort((x, y) => x.t - y.t);
}

// zonas de um TF: { d (1 alta / -1 baixa), min, max, a (disponivel a partir de, ms), e (fim da validade, ms) }
function zonasTF(c, tfMin) {
  const ms = tfMin * 60000;
  const todas = [...detectarFVG(c), ...detectarOB(c)];
  const idxDe = new Map(c.map((x, i) => [x.t, i]));
  const out = [];
  for (const z of todas) {
    const i = idxDe.get(z.t); if (i === undefined) continue;
    const d = z.direcao === 'alta' ? 1 : -1;
    const a = z.t + ms; let e = a + VIDA * ms;
    for (let k = i + 1; k < c.length && k <= i + VIDA; k++) {
      if (d === 1 ? c[k].c < z.min : c[k].c > z.max) { e = c[k].t + ms; break; }
    }
    out.push({ d, min: z.min, max: z.max, a, e });
  }
  return out.sort((x, y) => x.a - y.a);
}
function acharZonas(zs, T, d, mn, mx, vidaMs) {  // ha zona do TF ativa em T, mesma direcao, sobrepondo [mn,mx]?
  let lo = 0, hi = zs.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (zs[m].a <= T) { r = m; lo = m + 1; } else hi = m - 1; }
  const limite = T - vidaMs - 1;  // varre so zonas dentro da vida do TF
  for (let k = r; k >= 0 && zs[k].a >= limite; k--) {
    const z = zs[k];
    if (z.d === d && z.e > T && z.min <= mx && z.max >= mn) return true;
  }
  return false;
}

function resolver(c, m, d, entrada, stop, alvo, risco, sp) {
  const fim = Math.min(m + MAX_VELAS, c.length - 1);
  for (let k = m + 1; k <= fim; k++) {
    const x = c[k];
    if (d === 1 ? x.l <= stop : x.h >= stop) return { res: 'stop', r: -1, fimT: x.t };
    if (d === 1 ? x.h >= alvo : x.l <= alvo) return { res: 'alvo', r: RR_ALVO, fimT: x.t };
  }
  if (m + MAX_VELAS > c.length - 1) return { res: 'em_aberto', r: null, fimT: c[fim].t };
  return { res: 'expirado', r: (d * (c[fim].c - entrada) - sp) / (risco + sp), fimT: c[fim].t };
}

function candidatos(c) {   // independente do spread
  const m5 = resample(c, 5), tf = { M15: zonasTF(resample(c, 15), 15), H1: zonasTF(resample(c, 60), 60), H4: zonasTF(resample(c, 240), 240) };
  const z5 = zonasTF(m5, 5);
  const vies = criarViesMultiTF(c), atr1 = atrSeries(c, 14);
  const tIdx = c.map((x) => x.t);
  const primeiro = (T) => { let lo = 0, hi = tIdx.length - 1, r = tIdx.length; while (lo <= hi) { const m = (lo + hi) >> 1; if (tIdx[m] >= T) { r = m; hi = m - 1; } else lo = m + 1; } return r; };
  const cfgJ = JSON.parse(readFileSync(new URL('../config/janelas.json', import.meta.url)));
  const lista = [];
  for (const z of z5) {
    let j = primeiro(z.a), toque = -1;
    for (; j < c.length && c[j].t < z.e; j++) { if (c[j].l <= z.max && c[j].h >= z.min) { toque = j; break; } }
    if (toque < 0) continue;
    const d = z.d, x0 = c[toque];
    if (d === 1 ? x0.c < z.min : x0.c > z.max) continue;
    const T = x0.t;
    let S = 1;
    for (const k of ['M15', 'H1', 'H4']) if (acharZonas(tf[k], T, d, z.min, z.max, VIDA * { M15: 15, H1: 60, H4: 240 }[k] * 60000)) S++;
    let ext = d === 1 ? x0.l : x0.h;
    for (let m = toque + 1; m <= toque + JAN_GATILHO && m < c.length; m++) {
      const x = c[m];
      if (d === 1 ? x.c < z.min : x.c > z.max) break;            // fechou alem da borda distal
      if (d === 1 ? x.l < ext : x.h > ext) ext = d === 1 ? x.l : x.h;
      let ref = d === 1 ? -Infinity : Infinity;
      for (let q = m - N_ROMPE; q < m; q++) ref = d === 1 ? Math.max(ref, c[q].h) : Math.min(ref, c[q].l);
      const gatilho = d === 1 ? (x.c > ref && x.c > x.o) : (x.c < ref && x.c < x.o);
      if (!gatilho) continue;
      const tDec = x.t + 60000;
      if (vies(tDec).final !== (d === 1 ? 'alta' : 'baixa')) break;
      const stop = d === 1 ? ext - BUF * atr1[m] : ext + BUF * atr1[m];
      const risco = Math.abs(x.c - stop);
      if (!(risco > 0)) break;
      lista.push({ m, t: x.t, d, S, entrada: x.c, stop, risco, jan: janelasAtivas(x.t, cfgJ.janelas.map((q) => ({ ...q, ativa: q.nome !== 'Nova York' }))).length > 0 });
      break;
    }
  }
  return lista.sort((a, b) => a.m - b.m);
}
function simular(c, cand, sp) {
  const trades = cand.map((s) => {
    const g = RR_ALVO * (s.risco + sp) + sp;
    const alvo = s.d === 1 ? s.entrada + g : s.entrada - g;
    return { ...s, ...resolver(c, s.m, s.d, s.entrada, s.stop, alvo, s.risco, sp) };
  });
  const filtros = { C0: () => true, V2: (s) => s.S >= 2, V3: (s) => s.S >= 3, V4: (s) => s.S === 4 };
  const out = {};
  for (const [vn, f] of Object.entries(filtros)) {
    let livreAte = 0; const l = [];
    for (const s of trades) {
      if (!f(s) || s.t < livreAte) continue;
      livreAte = s.fimT + 60000; l.push({ t: s.t, r: s.r, res: s.res, S: s.S, jan: s.jan });
    }
    out[vn] = l;
  }
  return out;
}

function pvalor(v) {
  if (v.length < 30) return null;
  let sem = 7; const rnd = () => (sem = (sem * 1664525 + 1013904223) % 4294967296) / 4294967296;
  let le = 0; const B = 4000;
  for (let b = 0; b < B; b++) { let t = 0; for (let k = 0; k < v.length; k++) t += v[Math.floor(rnd() * v.length)]; if (t <= 0) le++; }
  return le / B;
}
const st = (l) => { const f = l.filter((s) => s.res === 'alvo' || s.res === 'stop'); const v = l.filter((s) => s.r !== null).map((s) => s.r); const g = v.filter((x) => x > 0).reduce((a, x) => a + x, 0), p = Math.abs(v.filter((x) => x < 0).reduce((a, x) => a + x, 0)); return { n: f.length, exp: v.length ? v.reduce((a, x) => a + x, 0) / v.length : 0, pf: p ? g / p : 0, v }; };

function sintetico(n) {  // so para teste de fumaca: passeio aleatorio com tendencia lenta
  let sem = 42; const rnd = () => (sem = (sem * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const out = []; let p = 2000; let t = Date.UTC(2025, 0, 6);
  for (let i = 0; i < n; i++) { const o = p; const vol = 0.35 * (0.5 + rnd()); const c = o + (rnd() - 0.49) * 2 * vol; out.push({ t, o, h: Math.max(o, c) + rnd() * vol, l: Math.min(o, c) - rnd() * vol, c, v: 1 }); p = c; t += 60000; }
  return out;
}
if (arg('ativo')) {
  const nome = arg('ativo'), cfg = ATIVOS[nome]; if (!cfg) throw new Error('ativo desconhecido');
  const c = arg('sintetico') ? sintetico(Number(arg('sintetico'))) : baixar(cfg.id);
  console.log(`Ativo ${nome} | velas M1: ${c.length}`);
  const cand = candidatos(c);
  console.log(`candidatos (toque + gatilho M1 + vies): ${cand.length} | por nota: ${[1, 2, 3, 4].map((s) => `S${s}=${cand.filter((x) => x.S === s).length}`).join(' ')}`);
  const res = { x1: simular(c, cand, cfg.sp), x2: simular(c, cand, cfg.sp * 2) };
  for (const [k, o] of Object.entries(res)) for (const [vn, l] of Object.entries(o)) { const r = st(l); console.log(`${nome} ${k} ${vn} | fechadas ${r.n} | exp ${r.exp.toFixed(2)} R | PF ${r.pf.toFixed(2)}`); }
  mkdirSync(arg('saida') || 'saida', { recursive: true }); writeFileSync(join(arg('saida') || 'saida', `${nome}.json`), JSON.stringify(res)); process.exit(0);
}
if (arg('juntar')) {
  const dir = arg('juntar'); const D = {};
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) D[f.replace('.json', '')] = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const nomes = Object.keys(D); console.log('ATIVOS:', nomes.join(', '));
  for (const sp of ['x1', 'x2']) {
    console.log(`\n######## SPREAD ${sp === 'x1' ? 'suposto' : 'DOBRO'} ########`);
    const exps = {};
    for (const vn of ['C0', 'V2', 'V3', 'V4']) {
      console.log(`\n== ${vn} ==`); let todos = [], pos = 0;
      for (const n of nomes) { const l = D[n][sp][vn]; const k = st(l); todos = todos.concat(l); if (k.exp > 0) pos++; console.log(`${n}: ${k.n} fechadas | exp ${k.exp.toFixed(2)} | PF ${k.pf.toFixed(2)}`); }
      const K = st(todos), p = pvalor(K.v); exps[vn] = K.exp;
      const ok = vn !== 'C0' && K.n >= 300 && K.exp > 0 && K.pf >= 1.15 && p !== null && p < 0.05 / 3 && pos >= 3;
      console.log(`CONJUNTO: ${K.n} fechadas | exp ${K.exp.toFixed(2)} | PF ${K.pf.toFixed(2)} | p ${p} | positivos ${pos}/${nomes.length}${vn === 'C0' ? '' : ok ? ' | passa criterio basico' : K.n < 300 ? ' | AMOSTRA INSUFICIENTE' : ' | NAO atende'}`);
      if (sp === 'x1') {
        const j = st(todos.filter((s) => s.jan)); console.log(`  (descritivo) so dentro das janelas Toquio/HK/Londres: ${j.n} fechadas | exp ${j.exp.toFixed(2)} | PF ${j.pf.toFixed(2)}`);
        for (const S of [1, 2, 3, 4]) { const q = st(todos.filter((s) => s.S === S)); if (q.n) console.log(`  (descritivo) nota ${S}: ${q.n} fechadas | exp ${q.exp.toFixed(2)}`); }
      }
    }
    const bate = ['V2', 'V3', 'V4'].filter((v) => exps[v] > exps.C0);
    console.log(`\nvariantes com expectativa maior que o controle C0 (${exps.C0.toFixed(2)}): ${bate.join(', ') || 'nenhuma'}`);
  }
  process.exit(0);
}
