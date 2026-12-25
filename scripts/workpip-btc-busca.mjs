// So o que o Workpip aceita: 1 gatilho, preco a favor de 1 media, stop/take fixos, stop diario US$ 25, sem saida por tempo.
// ESCOLHA pelo ano anterior (maior resultado/queda), CONFERENCIA no ultimo ano.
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
const medias = { 200: ema(200), 600: b, 2400: e4 };
function sinais(gatilho, per) {
  const md = medias[per], out = []; let ph = null, pl = null; const fvgs = [];
  for (let i = 6; i < c.length - 1; i++) {
    const x = c[i], p = c[i - 3]; let alto = true, baixo = true;
    for (let j = i - 6; j <= i; j++) { if (j === i - 3) continue; if (!(p.h > c[j].h)) alto = false; if (!(p.l < c[j].l)) baixo = false; }
    if (alto) ph = p.h; if (baixo) pl = p.l;
    let toqueC = false, toqueV = false;
    for (let k = fvgs.length - 1; k >= 0; k--) { const z = fvgs[k]; if (i - z.i > 288 || (z.d > 0 ? x.c < z.min : x.c > z.max)) { fvgs.splice(k, 1); continue; } if (x.l <= z.max && x.h >= z.min) { if (z.d > 0) toqueC = true; else toqueV = true; fvgs.splice(k, 1); } }
    if (x.l > c[i - 2].h) fvgs.push({ d: 1, min: c[i - 2].h, max: x.l, i }); if (x.h < c[i - 2].l) fvgs.push({ d: -1, min: x.h, max: c[i - 2].l, i });
    if (x.t < INI) continue;
    let cp = false, vd = false;
    if (gatilho === 'varredura') { cp = pl !== null && x.l < pl && x.c > pl; vd = ph !== null && x.h > ph && x.c < ph; }
    if (gatilho === 'quebra') { cp = ph !== null && x.c > ph && c[i - 1].c <= ph; vd = pl !== null && x.c < pl && c[i - 1].c >= pl; }
    if (gatilho === 'fvg') { cp = toqueC; vd = toqueV; }
    if (cp && x.c > md[i]) out.push({ i: i + 1, d: 1 }); else if (vd && x.c < md[i]) out.push({ i: i + 1, d: -1 });
  }
  return out;
}
function simular(lista, stopUsd, rr) {
  let livre = 0, dia = '', doDia = 0, usd = 0, topo = 0, dd = 0, n = 0, w = 0;
  for (const s of lista) {
    if (s.i < livre) continue; const hoje = new Date(c[s.i].t).toISOString().slice(0, 10); if (hoje !== dia) { dia = hoje; doDia = 0; } if (doDia <= -25) continue;
    const ent = c[s.i].o, dist = stopUsd * 100 - SP, sl = ent - s.d * dist, alvo = ent + s.d * (stopUsd * rr * 100 + SP);
    let r = null, k = s.i;
    for (; k < c.length; k++) { const v = c[k]; if (s.d > 0 ? v.l <= sl : v.h >= sl) { r = -stopUsd; break; } if (s.d > 0 ? v.h >= alvo : v.l <= alvo) { r = stopUsd * rr; break; } }
    if (r === null) continue;
    livre = k + 1; doDia += r; usd += r; n++; if (r > 0) w++; topo = Math.max(topo, usd); dd = Math.max(dd, topo - usd);
  }
  return { n, acerto: n ? (100 * w) / n : 0, usd, dd };
}
const todas = [];
for (const g of ['varredura', 'quebra', 'fvg']) for (const per of [200, 600, 2400]) {
  const l = sinais(g, per), ant = l.filter((q) => c[q.i].t < MEIO), ult = l.filter((q) => c[q.i].t >= MEIO);
  for (const stop of [8, 12.5, 20]) for (const rr of [1.3, 2]) todas.push({ nome: `${g} | EMA${per} | stop ${stop} | alvo ${(stop * rr).toFixed(2)}`, tr: simular(ant, stop, rr), te: simular(ult, stop, rr) });
}
const f = (r) => `n ${r.n} acerto ${r.acerto.toFixed(1)}% US$ ${r.usd.toFixed(0)} queda US$ ${r.dd.toFixed(0)}`;
console.log(`RES testadas ${todas.length} | lucraram no ano anterior ${todas.filter((x) => x.tr.usd > 0).length} | no ultimo ${todas.filter((x) => x.te.usd > 0).length} | nos dois ${todas.filter((x) => x.tr.usd > 0 && x.te.usd > 0).length}`);
for (const x of [...todas].sort((p, q) => q.tr.usd / (q.tr.dd || 1) - p.tr.usd / (p.tr.dd || 1)).slice(0, 5)) console.log(`RES ${x.nome} || ANTERIOR ${f(x.tr)} || ULTIMO ${f(x.te)}`);
