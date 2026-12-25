// Versao da regra que cabe no Workpip. FIXADO ANTES DE VER O RESULTADO.
// BTC M5: EMA240>EMA600 e EMA960>EMA2400 (equivalem a EMA20/50 de H1 e H4); varredura do ultimo pivo (3 velas) nas ultimas 12 velas; fechamento rompendo o ultimo pivo oposto.
// Versoes: sem FVG | com FVG (preco tocou FVG a favor nas ultimas 12 velas).
// Saida FIXA em preco (stop = 3x a mediana da distancia ate o extremo das 12 velas, medida SO no ano anterior), alvo 1,3x. Referencia: stop variavel por operacao.
// 1 posicao, para apos 2 perdas no dia, sai apos 1440 velas. Lote 0,01, spread 6,4.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
const DIA = 86400000, FIM = Date.parse('2026-12-25T00:00:00Z'), MEIO = FIM - 365 * DIA, INI = FIM - 730 * DIA, SP = 6.4;
const m = new Map();
for (let a = INI - 30 * DIA; a < FIM; a += 30 * DIA) {
  const b = Math.min(a + 30 * DIA, FIM), de = new Date(a).toISOString().slice(0, 10), ate = new Date(b).toISOString().slice(0, 10); let ok = false;
  for (let t = 0; t < 3 && !ok; t++) { try { const dir = mkdtempSync(join(tmpdir(), 'duka-')); execFileSync('npx', ['--yes', 'dukascopy-node', '-i', 'btcusd', '-from', de, '-to', ate, '-t', 'm5', '-f', 'csv', '-dir', dir], { stdio: 'ignore', timeout: 600000 }); const f = readdirSync(dir).find((x) => x.endsWith('.csv')); if (f) { for (const l of readFileSync(join(dir, f), 'utf8').trim().split(/\r?\n/).slice(1)) { const p = l.split(','); m.set(+p[0], { t: +p[0], o: +p[1], h: +p[2], l: +p[3], c: +p[4] }); } ok = true; } } catch { console.log(`${de}: falha ${t + 1}/3`); } }
  if (!ok) throw new Error(`sem dados ${de}`);
}
const c = [...m.values()].sort((x, y) => x.t - y.t);
const ema = (n) => { const k = 2 / (n + 1); let e = c[0].c; return c.map((x, i) => (e = i ? x.c * k + e * (1 - k) : x.c)); };
const a = ema(240), b = ema(600), d4 = ema(960), e4 = ema(2400);
function sinais(comFvg) {
  const out = []; let ph = null, pl = null, varC = -99, varV = -99, extC = 0, extV = 0; const fvgs = []; let fvgC = -99, fvgV = -99;
  for (let i = 6; i < c.length - 1; i++) {
    const x = c[i], p = c[i - 3]; let alto = true, baixo = true;
    for (let j = i - 6; j <= i; j++) { if (j === i - 3) continue; if (!(p.h > c[j].h)) alto = false; if (!(p.l < c[j].l)) baixo = false; }
    if (alto) ph = p.h; if (baixo) pl = p.l;
    for (let k = fvgs.length - 1; k >= 0; k--) { const z = fvgs[k]; if (i - z.i > 288 || (z.d > 0 ? x.c < z.min : x.c > z.max)) { fvgs.splice(k, 1); continue; } if (x.l <= z.max && x.h >= z.min) { if (z.d > 0) fvgC = i; else fvgV = i; } }
    if (x.l > c[i - 2].h) fvgs.push({ d: 1, min: c[i - 2].h, max: x.l, i }); if (x.h < c[i - 2].l) fvgs.push({ d: -1, min: x.h, max: c[i - 2].l, i });
    if (pl !== null && x.l < pl && x.c > pl) varC = i;
    if (ph !== null && x.h > ph && x.c < ph) varV = i;
    if (x.t < INI) continue;
    const tend = a[i] > b[i] && d4[i] > e4[i] ? 1 : a[i] < b[i] && d4[i] < e4[i] ? -1 : 0;
    let d = 0;
    if (tend > 0 && ph !== null && i - varC <= 12 && x.c > ph && c[i - 1].c <= ph && (!comFvg || i - fvgC <= 12)) { d = 1; varC = -99; }
    else if (tend < 0 && pl !== null && i - varV <= 12 && x.c < pl && c[i - 1].c >= pl && (!comFvg || i - fvgV <= 12)) { d = -1; varV = -99; }
    if (!d) continue;
    const u = c.slice(i - 11, i + 1), ext = d > 0 ? Math.min(...u.map((y) => y.l)) : Math.max(...u.map((y) => y.h));
    out.push({ i: i + 1, d, dist: (c[i + 1].o - (ext - d * 10)) * d });
  }
  return out.filter((s) => s.dist > 0);
}
function simular(lista, fixo) {
  let livre = 0, dia = '', perdas = 0, b0 = 0, topo = 0, dd = 0, n = 0, w = 0, R = 0, risco = 0, meses = 0;
  for (const s of lista) {
    if (s.i < livre) continue; const hoje = new Date(c[s.i].t).toISOString().slice(0, 10); if (hoje !== dia) { dia = hoje; perdas = 0; } if (perdas >= 2) continue;
    const ent = c[s.i].o, stop = fixo ? fixo - SP : s.dist * 3, rk = stop + SP, alvo = ent + s.d * (1.3 * rk + SP), sl = ent - s.d * stop;
    let r = null, k = s.i;
    for (; k < Math.min(s.i + 1440, c.length); k++) { const v = c[k]; if (s.d > 0 ? v.l <= sl : v.h >= sl) { r = -1; break; } if (s.d > 0 ? v.h >= alvo : v.l <= alvo) { r = 1.3; break; } }
    if (r === null) { if (s.i + 1440 > c.length) continue; k = s.i + 1439; r = ((c[k].c - ent) * s.d - SP) / rk; }
    livre = k + 1; if (r < 0) perdas++; const usd = (r * rk) / 100; n++; if (r > 0) w++; R += r; risco += rk / 100; b0 += usd; topo = Math.max(topo, b0); dd = Math.max(dd, topo - b0);
  }
  return { n, acerto: n ? (100 * w) / n : 0, R, usd: b0, dd, risco: n ? risco / n : 0 };
}
for (const fvg of [false, true]) {
  const l = sinais(fvg), ant = l.filter((s) => c[s.i].t < MEIO), ult = l.filter((s) => c[s.i].t >= MEIO);
  const ds = ant.map((s) => s.dist * 3 + SP).sort((x, y) => x - y), fixo = Math.round(ds[ds.length >> 1] / 50) * 50;
  console.log(`RES ${fvg ? 'com' : 'sem'} FVG | stop fixo ${fixo} pontos = US$ ${(fixo / 100).toFixed(2)} | alvo US$ ${(fixo * 1.3 / 100).toFixed(2)}`);
  for (const [ano, lista] of [['ano anterior', ant], ['ultimo ano', ult]]) for (const [tipo, fx] of [['saida FIXA', fixo], ['stop variavel', null]]) {
    const r = simular(lista, fx);
    console.log(`RES ${fvg ? 'com' : 'sem'} FVG | ${ano} | ${tipo} | n ${r.n} acerto ${r.acerto.toFixed(1)}% (empate 43.5%) R ${r.R.toFixed(1)} | 0,01 lote: US$ ${r.usd.toFixed(2)} queda US$ ${r.dd.toFixed(2)} risco medio US$ ${r.risco.toFixed(2)}`);
  }
}
