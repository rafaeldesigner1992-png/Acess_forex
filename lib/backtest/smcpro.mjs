// Porte do indicador "SMC Pro [Rafael] v5" (TradingView) para o backtest, em M5.
// corrigido=false: replica o Pine COMO ESTA ESCRITO (inclui a janela do sweep que impede o MSS de existir).
// corrigido=true : so corrige as janelas do sweep (excluindo a propria vela) e a liquidez (pivo confirmado), para medir o que o indicador PRETENDIA fazer.
// Vies D1/H4/H1 usa so a ultima barra FECHADA (sem olhar o futuro). Entrada a mercado no fechamento da vela do sinal.
import { resample } from '../candles.mjs';
import { resolver } from './engine.mjs';

function emaArr(v, n) {
  const out = new Array(v.length).fill(NaN);
  if (v.length < n) return out;
  const k = 2 / (n + 1);
  let e = v.slice(0, n).reduce((a, b) => a + b, 0) / n;
  out[n - 1] = e;
  for (let i = n; i < v.length; i++) { e = v[i] * k + e * (1 - k); out[i] = e; }
  return out;
}

function atrRMA(c, n = 14) {
  const out = new Array(c.length).fill(NaN);
  if (c.length < n) return out;
  const tr = c.map((x, i) => (i === 0 ? x.h - x.l : Math.max(x.h - x.l, Math.abs(x.h - c[i - 1].c), Math.abs(x.l - c[i - 1].c))));
  let r = tr.slice(0, n).reduce((a, b) => a + b, 0) / n;
  out[n - 1] = r;
  for (let i = n; i < c.length; i++) { r = (r * (n - 1) + tr[i]) / n; out[i] = r; }
  return out;
}

function tfInfo(velas, tfMin) {
  const barras = resample(velas, tfMin);
  return { barras, e200: emaArr(barras.map((b) => b.c), 200), fech: barras.map((b) => b.t + tfMin * 60000) };
}

function ultima(info, ms) {
  let lo = 0, hi = info.fech.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (info.fech[m] <= ms) { r = m; lo = m + 1; } else hi = m - 1; }
  return r;
}

export function rodarSmcPro(c, { corrigido = false, minRR = 2, spread = 0.3, maxVelas = 96, tfMin = 5, folga = 12 } = {}) {
  const n = c.length;
  const atr = atrRMA(c);
  const D = tfInfo(c, 1440), H4 = tfInfo(c, 240), H1 = tfInfo(c, 60);
  const low10 = (i) => { let m = Infinity; for (let k = Math.max(0, i - 9); k <= i; k++) m = Math.min(m, c[k].l); return m; };
  const high10 = (i) => { let m = -Infinity; for (let k = Math.max(0, i - 9); k <= i; k++) m = Math.max(m, c[k].h); return m; };

  const bullFvg = new Array(n).fill(false), bearFvg = new Array(n).fill(false);
  const obBull = new Array(n).fill(false), obBear = new Array(n).fill(false);
  const bFvgHi = new Array(n).fill(NaN), bFvgLo = new Array(n).fill(NaN), sFvgHi = new Array(n).fill(NaN), sFvgLo = new Array(n).fill(NaN);

  const diag = { barras: 0, mssAlta: 0, mssBaixa: 0, poi: 0, desconto: 0, premio: 0, sinaisBrutos: 0 };
  const bslList = [], sslList = [];
  const sinais = [];
  let ultLong = -1e9, ultShort = -1e9;

  for (let i = 0; i < n; i++) {
    const x = c[i];
    const a = atr[i];
    if (i >= 2 && !Number.isNaN(a)) {
      bFvgHi[i] = x.l; bFvgLo[i] = c[i - 2].h; sFvgHi[i] = c[i - 2].l; sFvgLo[i] = x.h;
      bullFvg[i] = x.l - c[i - 2].h > 0.3 * a;
      bearFvg[i] = c[i - 2].l - x.h > 0.3 * a;
    }
    if (i >= 5) {
      const r = c[i - 5];
      obBull[i] = r.c < r.o && x.c > r.l && x.c < r.h * 1.003;
      obBear[i] = r.c > r.o && x.c < r.h && x.c > r.l * 0.997;
    }
    if (i < 220 || Number.isNaN(a)) continue;

    // liquidez (so no corrigido): pivo de 10 velas, confirmado 10 velas depois; remove os varridos
    if (corrigido) {
      for (let k = bslList.length - 1; k >= 0; k--) if (x.h > bslList[k]) bslList.splice(k, 1);
      for (let k = sslList.length - 1; k >= 0; k--) if (x.l < sslList[k]) sslList.splice(k, 1);
      const j = i - 10;
      let ph = true, pl = true;
      for (let k = 1; k <= 10; k++) {
        if (!(c[j].h > c[j - k].h && c[j].h > c[j + k].h)) ph = false;
        if (!(c[j].l < c[j - k].l && c[j].l < c[j + k].l)) pl = false;
      }
      if (ph) bslList.push(c[j].h);
      if (pl) sslList.push(c[j].l);
      if (bslList.length > 50) bslList.shift();
      if (sslList.length > 50) sslList.shift();
    }

    const ifvgBull = bullFvg[i - 1] && x.l <= (bFvgHi[i - 1] + bFvgLo[i - 1]) / 2 && x.c >= bFvgLo[i - 1];
    const ifvgBear = bearFvg[i - 1] && x.h >= (sFvgHi[i - 1] + sFvgLo[i - 1]) / 2 && x.c <= sFvgHi[i - 1];
    const bbBull = obBear[i - 5] && x.c > c[i - 10].h;
    const bbBear = obBull[i - 5] && x.c < c[i - 10].l;
    const poiBull = obBull[i] || bullFvg[i] || ifvgBull || bbBull;
    const poiBear = obBear[i] || bearFvg[i] || ifvgBear || bbBear;
    const confBull = (obBull[i] + bullFvg[i] + ifvgBull + bbBull) >= 2;
    const confBear = (obBear[i] + bearFvg[i] + ifvgBear + bbBear) >= 2;

    // MSS: sweep de swing (10 velas) seguido de fechamento alem da maxima/minima anterior.
    // Como escrito: a janela inclui a propria vela varrida, entao "low < minimo da janela" nunca acontece.
    const sl1 = corrigido ? low10(i - 2) : low10(i - 1), sh1 = corrigido ? high10(i - 2) : high10(i - 1);
    const sl2 = corrigido ? low10(i - 3) : low10(i - 2), sh2 = corrigido ? high10(i - 3) : high10(i - 2);
    const bullSweep = (c[i - 1].l < sl1 && c[i - 1].c > sl1) || (c[i - 2].l < sl2 && c[i - 2].c > sl2);
    const bearSweep = (c[i - 1].h > sh1 && c[i - 1].c < sh1) || (c[i - 2].h > sh2 && c[i - 2].c < sh2);
    const mssBull = bullSweep && x.c > c[i - 1].h;
    const mssBear = bearSweep && x.c < c[i - 1].l;

    // vies (ultima barra FECHADA de cada timeframe)
    const ms = x.t + tfMin * 60000;
    const id = ultima(D, ms), i4 = ultima(H4, ms), i1 = ultima(H1, ms);
    if (id < 1 || i4 < 0 || i1 < 0) continue;
    const bd = D.barras[id], e1 = H1.e200[i1], e4 = H4.e200[i4], ed = D.e200[id];
    const bullD = bd.c > ed, bearD = bd.c < ed;
    const bull4 = H4.barras[i4].c > e4, bear4 = H4.barras[i4].c < e4;
    const bull1 = H1.barras[i1].c > e1, bear1 = H1.barras[i1].c < e1;
    if (Number.isNaN(ed)) continue; // sem 200 dias de historico: indicador ainda "cego"
    diag.barras++;
    const rng = bd.h - bd.l;
    const emDesc = x.c <= bd.l + rng * 0.382, emPrem = x.c >= bd.l + rng * 0.618;
    if (poiBull || poiBear) diag.poi++;
    if (emDesc) diag.desconto++;
    if (emPrem) diag.premio++;
    if (mssBull) diag.mssAlta++;
    if (mssBear) diag.mssBaixa++;

    const scoreL = bullD + bull4 + bull1 + (bd.c > bd.o) + emDesc + poiBull + confBull + mssBull;
    const scoreS = bearD + bear4 + bear1 + (bd.c < bd.o) + emPrem + poiBear + confBear + mssBear;
    const sigL = scoreL >= 6 && mssBull && poiBull && emDesc;
    const sigS = scoreS >= 6 && mssBear && poiBear && emPrem;
    if (!sigL && !sigS) continue;
    diag.sinaisBrutos++;

    const dir = sigL ? 'alta' : 'baixa';
    if (dir === 'alta' ? i - ultLong < folga : i - ultShort < folga) continue;
    const stop = dir === 'alta' ? c[i - 1].l - 0.5 * a : c[i - 1].h + 0.5 * a;
    const risco = Math.abs(x.c - stop);
    if (!(risco > 0)) continue;
    let alvo = dir === 'alta' ? x.c + risco * minRR : x.c - risco * minRR;
    if (dir === 'alta' && bslList.length) alvo = Math.max(alvo, bslList.at(-1) - 0.3 * a);
    if (dir === 'baixa' && sslList.length) alvo = Math.min(alvo, sslList.at(-1) + 0.3 * a);
    const ganho = Math.abs(alvo - x.c);
    const rr = (ganho - spread) / (risco + spread);
    if (!(rr > 0)) continue;
    if (dir === 'alta') ultLong = i; else ultShort = i;
    const p = { entrada: x.c, stop, alvo, risco, ganho, rr };
    sinais.push({ direcao: dir, tipo: 'SMCPRO', idx: i, t: x.t, ...p, ...resolver(c, i, dir, p, { maxVelas, spread, tfMin, mercado: true }) });
  }
  return { sinais, diag };
}
