// BTC x outros ativos, 12 meses, M5 (Dukascopy bid). REGRAS FIXADAS ANTES DE VER O RESULTADO.
// Ativos de comparacao: XAUUSD, US30 (Dow), NAS100, JP225, EURUSD (proxy do dolar, inverso), USDJPY, ETHUSD. Total 7 => correcao de Bonferroni.
// A) Lead-lag em M5: corr(retorno X em t-k, retorno BTC em t) e corr(retorno BTC em t-k, retorno X em t), k=0..6. Retornos log, cortados em 5 desvios. Fusos em UTC.
//    "Util" = passa Bonferroni (z >= 3,4; 84 testes), |r| >= 0,03 e mesmo sinal em >= 9 de 12 blocos de 30 dias.
// B) Estabilidade: correlacao contemporanea horaria por bloco de 30 dias e por sessao (Asia 0-8, Europa 8-13, EUA 13-21, fim 21-24 UTC). Pergunta: o sinal do bloco anterior prediz o sinal do bloco seguinte?
// C) Filtro no motor: sinais SMC do BTC (M5, RR liquido >= 3, spread 6,4, 24h). Para cada X, o retorno de 1h de X ate a vela do sinal. O sinal do vinculo (X sobe => BTC sobe?) e APRENDIDO na 1a metade (6 meses) e TESTADO na 2a.
//    "A favor" = direcao do sinal igual a do vinculo. Adocao: >= 30 sinais a favor no teste, media(R) a favor > media(R) de todos, p de permutacao (10000) < 0,05/7.
// D) Descritivo: volatilidade e retorno medio do BTC por hora UTC; desempenho dos sinais por sessao.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { rodarBacktest } from '../lib/backtest/engine.mjs';

function lerCsv(texto) {
  const linhas = texto.trim().split(/\r?\n/); const cab = linhas.shift().split(',').map((s) => s.trim().toLowerCase());
  const col = (...n) => cab.findIndex((x) => n.includes(x)); const it = col('timestamp', 'time', 'date'), io = col('open'), ih = col('high'), il = col('low'), ic = col('close');
  return linhas.map((l) => { const p = l.split(','); let t = /^\d+(\.\d+)?$/.test(p[it]) ? Number(p[it]) : Date.parse(p[it].includes('Z') ? p[it] : p[it].replace(' ', 'T') + 'Z'); if (t < 1e11) t *= 1000; return { t, o: +p[io], h: +p[ih], l: +p[il], c: +p[ic], v: 0 }; }).filter((x) => x.t && x.c);
}
function baixar(id, de0, ate0) {
  const out = []; let a = new Date(de0); const fim = new Date(ate0);
  while (a < fim) {
    const b = new Date(Math.min(a.getTime() + 30 * 86400000, fim.getTime())); const de = a.toISOString().slice(0, 10), ate = b.toISOString().slice(0, 10);
    for (let tent = 0; tent < 2; tent++) {
      try {
        const dir = mkdtempSync(join(tmpdir(), 'duka-'));
        execFileSync('npx', ['--yes', 'dukascopy-node', '-i', id, '-from', de, '-to', ate, '-t', 'm5', '-f', 'csv', '-dir', dir], { stdio: 'ignore', timeout: 600000 });
        const f = readdirSync(dir).find((x) => x.endsWith('.csv')); if (f) { const v = lerCsv(readFileSync(join(dir, f), 'utf8')); out.push(...v); console.log(`${id} ${de}: ${v.length} velas`); } else console.log(`${id} ${de}: sem arquivo`);
        break;
      } catch (e) { console.log(`${id} ${de}: falha (${tent + 1}/2)`); }
    }
    a = b;
  }
  const m = new Map(out.map((v) => [v.t, v])); return [...m.values()].sort((x, y) => x.t - y.t);
}

const fim = new Date('2026-12-25T00:00:00Z'), ini = new Date(fim.getTime() - 360 * 86400000), MS = 300000, BLOCO = 30 * 86400000;
const ATIVOS = [['XAU', 'xauusd'], ['US30', 'usa30idxusd'], ['NAS100', 'usatechidxusd'], ['JP225', 'jpnidxjpy'], ['EURUSD', 'eurusd'], ['USDJPY', 'usdjpy'], ['ETH', 'ethusd']];
const btc = baixar('btcusd', ini, fim);
console.log(`BTCUSD ${btc.length} velas | ${new Date(btc[0].t).toISOString()} a ${new Date(btc[btc.length - 1].t).toISOString()}`);
const dados = {};
for (const [nome, id] of ATIVOS) { const v = baixar(id, ini, fim); console.log(`${nome} (${id}): ${v.length} velas`); if (v.length > 1000) dados[nome] = v; }

// ---------- utilitarios
const mapaRet = (c) => { const m = new Map(); for (let i = 1; i < c.length; i++) if (c[i].t - c[i - 1].t === MS) m.set(c[i].t, Math.log(c[i].c / c[i - 1].c)); return m; };
function corte(m) { const v = [...m.values()]; const mu = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - mu) ** 2, 0) / v.length); for (const [k, x] of m) m.set(k, Math.max(-5 * sd, Math.min(5 * sd, x))); return m; }
function corr(pares) {
  const n = pares.length; if (n < 30) return { r: NaN, n };
  let sx = 0, sy = 0; for (const [x, y] of pares) { sx += x; sy += y; } const mx = sx / n, my = sy / n; let sxx = 0, syy = 0, sxy = 0;
  for (const [x, y] of pares) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
  return { r: sxy / Math.sqrt(sxx * syy), n };
}
const fmt = (x, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : 'n/d');
const t0 = btc[0].t;
const bloco = (t) => Math.min(11, Math.floor((t - t0) / BLOCO));
const sessao = (t) => { const h = new Date(t).getUTCHours(); return h < 8 ? 'Asia' : h < 13 ? 'Europa' : h < 21 ? 'EUA' : 'Fim'; };
const rb = corte(mapaRet(btc));

// ---------- A) lead-lag M5
console.log('\n## A) Lead-lag M5 (r por defasagem k; X lidera = X em t-k, BTC em t)');
const ZB = 3.4; const uteis = [];
for (const nome of Object.keys(dados)) {
  const rx = corte(mapaRet(dados[nome])); const linhasA = [];
  for (const dirn of ['X->BTC', 'BTC->X']) {
    for (let k = (dirn === 'X->BTC' ? 0 : 1); k <= 6; k++) {
      const pares = [], porBloco = Array.from({ length: 12 }, () => []);
      const [lider, seg] = dirn === 'X->BTC' ? [rx, rb] : [rb, rx];
      for (const [t, y] of seg) { const x = lider.get(t - k * MS); if (x !== undefined) { pares.push([x, y]); porBloco[bloco(t)].push([x, y]); } }
      const { r, n } = corr(pares); const z = Math.abs(r) * Math.sqrt(n);
      const blocos = porBloco.map((p) => corr(p).r).filter(Number.isFinite); const mesmo = blocos.filter((b) => Math.sign(b) === Math.sign(r)).length;
      const util = k >= 1 && z >= ZB && Math.abs(r) >= 0.03 && mesmo >= 9;
      if (util) uteis.push(`${nome} ${dirn} k=${k} r=${fmt(r)}`);
      linhasA.push(`${dirn} k=${k} | n ${n} | r ${fmt(r)} | z ${fmt(z, 1)} | blocos com mesmo sinal ${mesmo}/${blocos.length}${util ? ' | UTIL' : ''}`);
    }
  }
  console.log(`\n${nome}`); linhasA.forEach((l) => console.log(l));
}
console.log(`\nA) relacoes UTEIS pela regra fixada: ${uteis.length ? uteis.join('; ') : 'NENHUMA'}`);

// ---------- B) estabilidade (retorno horario, contemporaneo)
function horario(c) { const m = new Map(); for (const v of c) if (new Date(v.t).getUTCMinutes() === 55) m.set(v.t + MS, v.c); return m; } // fecha na hora cheia
const hB = horario(btc);
const retH = (h) => { const r = new Map(); for (const [t, p] of h) { const q = h.get(t - 3600000); if (q) r.set(t, Math.log(p / q)); } return r; };
const rbH = retH(hB);
console.log('\n## B) Estabilidade da correlacao horaria (contemporanea) por bloco de 30 dias e sessao');
for (const nome of Object.keys(dados)) {
  const rxH = retH(horario(dados[nome])); const porB = Array.from({ length: 12 }, () => []), porS = { Asia: [], Europa: [], EUA: [], Fim: [] }, tudo = [];
  for (const [t, y] of rbH) { const x = rxH.get(t); if (x === undefined) continue; porB[bloco(t - 1)].push([x, y]); porS[sessao(t - 3600000)].push([x, y]); tudo.push([x, y]); }
  const bs = porB.map((p) => corr(p).r); const val = bs.filter(Number.isFinite);
  let acertos = 0, total = 0; for (let i = 1; i < bs.length; i++) if (Number.isFinite(bs[i]) && Number.isFinite(bs[i - 1])) { total++; if (Math.sign(bs[i]) === Math.sign(bs[i - 1])) acertos++; }
  const tot = corr(tudo);
  console.log(`${nome} | r total ${fmt(tot.r)} (n ${tot.n}) | blocos: ${bs.map((b) => fmt(b, 2)).join(' ')} | min ${fmt(Math.min(...val), 2)} max ${fmt(Math.max(...val), 2)} | sinal do bloco anterior acerta o seguinte ${acertos}/${total} | por sessao: ${Object.entries(porS).map(([s, p]) => `${s} ${fmt(corr(p).r, 2)}`).join(' ')}`);
}

// ---------- C) filtro no motor
const SP = 6.4;
console.log('\n## C) Filtro no motor (sinais SMC do BTC, RR liquido >= 3, spread 6,4)');
const sinais = rodarBacktest(btc, { minRR: 3, spread: SP }).filter((s) => s.t >= t0 + 20 * 86400000 && s.resultado !== undefined);
const meio = t0 + 180 * 86400000; const R = (s) => (Number.isFinite(s.rrReal) ? s.rrReal : 0);
const med = (l) => (l.length ? l.reduce((a, s) => a + R(s), 0) / l.length : NaN);
const pf = (l) => { const g = l.filter((s) => R(s) > 0).reduce((a, s) => a + R(s), 0), p = Math.abs(l.filter((s) => R(s) < 0).reduce((a, s) => a + R(s), 0)); return p ? g / p : NaN; };
const tr = sinais.filter((s) => s.t < meio), te = sinais.filter((s) => s.t >= meio);
console.log(`Sinais: ${sinais.length} (treino ${tr.length}, teste ${te.length}) | R medio treino ${fmt(med(tr))} PF ${fmt(pf(tr), 2)} | R medio teste ${fmt(med(te))} PF ${fmt(pf(te), 2)}`);
const porRes = {}; for (const s of sinais) porRes[s.resultado] = (porRes[s.resultado] || 0) + 1; console.log('Resultados:', JSON.stringify(porRes));
let seed = 12345; const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const adotados = [];
for (const nome of Object.keys(dados)) {
  const mx = new Map(dados[nome].map((v, i) => [v.t, i])); const cx = dados[nome];
  const ret1h = (s) => { const i = mx.get(s.t), j = mx.get(s.t - 12 * MS); return i !== undefined && j !== undefined ? Math.log(cx[i].c / cx[j].c) : null; };
  const rxH = retH(horario(cx)); const trein = []; for (const [t, y] of rbH) { if (t >= meio) continue; const x = rxH.get(t); if (x !== undefined) trein.push([x, y]); }
  const sinal = Math.sign(corr(trein).r) || 1; // vinculo aprendido no treino
  const feat = (l) => l.map((s) => ({ s, f: ret1h(s) })).filter((o) => o.f !== null && o.f !== 0);
  const ft = feat(te), aFav = ft.filter((o) => Math.sign(o.f) * sinal === (o.s.direcao === 'alta' ? 1 : -1)).map((o) => o.s), contra = ft.filter((o) => !aFav.includes(o.s)).map((o) => o.s);
  const ftr = feat(tr), aFavTr = ftr.filter((o) => Math.sign(o.f) * sinal === (o.s.direcao === 'alta' ? 1 : -1)).map((o) => o.s);
  const base = ft.map((o) => o.s), dif = med(aFav) - med(contra);
  let maiores = 0; const N = 10000; const rs = base.map(R);
  for (let it = 0; it < N; it++) { const idx = rs.map((_, i) => i); for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; } let sa = 0, sc = 0; for (let k = 0; k < idx.length; k++) { if (k < aFav.length) sa += rs[idx[k]]; else sc += rs[idx[k]]; } if (sa / aFav.length - sc / (rs.length - aFav.length) >= dif) maiores++; }
  const p = (maiores + 1) / (N + 1); const ok = aFav.length >= 30 && med(aFav) > med(base) && p < 0.05 / 7;
  if (ok) adotados.push(nome);
  console.log(`${nome} | vinculo aprendido: ${sinal > 0 ? 'X sobe => BTC sobe' : 'X sobe => BTC cai'} | teste com dado de ${nome}: ${base.length} sinais | a favor ${aFav.length} R ${fmt(med(aFav))} | contra ${contra.length} R ${fmt(med(contra))} | todos R ${fmt(med(base))} | p ${fmt(p, 4)} | (treino a favor ${aFavTr.length} de ${ftr.length}: R ${fmt(med(aFavTr))}) ${ok ? '| ADOTA' : ''}`);
}
console.log(`C) filtros adotados pela regra fixada: ${adotados.length ? adotados.join(', ') : 'NENHUM'}`);

// ---------- D) descritivo por hora e sessao
console.log('\n## D) BTC por hora UTC (M5): vol relativa (|ret| medio / media geral) e retorno medio por vela em pontos-base');
const ah = Array.from({ length: 24 }, () => ({ a: 0, s: 0, n: 0 })); let tA = 0, tN = 0;
for (const [t, r] of rb) { const h = new Date(t).getUTCHours(); ah[h].a += Math.abs(r); ah[h].s += r; ah[h].n++; tA += Math.abs(r); tN++; }
console.log(ah.map((x, h) => `${String(h).padStart(2, '0')}h vol ${fmt(x.a / x.n / (tA / tN), 2)} ret ${fmt(x.s / x.n * 1e4, 2)}bp`).join('\n'));
console.log('\nSinais por sessao (UTC): n | R medio');
for (const s of ['Asia', 'Europa', 'EUA', 'Fim']) { const l = sinais.filter((x) => sessao(x.t) === s); console.log(`${s} | ${l.length} | ${fmt(med(l))}`); }
process.exit(0);
