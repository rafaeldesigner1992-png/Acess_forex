// Indicador "SMC BTC Hunter" em JavaScript: mesma logica do script Indie da Exness (arquivo "SMC BTC Exness.py").
// Roda no navegador (grafico da pagina BTC) e no Node (testes). Calcula so com velas FECHADAS, sem repintar.
// Descritivo: NAO e prova de vantagem. O motor testado em backtest e outro (zonas D1/H4/H1); este e o indicador do terminal.
export const PADRAO = { ob_len: 10, liq_len: 20, fib_len: 30, bos_len: 12, atr_len: 14, atr_sl: 1.3, min_rr: 3, spread: 6.4, lote: 0.01, parcial_usd: 1.5, risco_max_usd: 0, max_velas: 96, scalp: false };

const media = (a, n, i) => { let s = 0; for (let k = i - n + 1; k <= i; k++) { if (!Number.isFinite(a[k])) return NaN; s += a[k]; } return s / n; };
function ema(a, n) {
  const out = new Array(a.length).fill(NaN), k = 2 / (n + 1);
  for (let i = n - 1; i < a.length; i++) out[i] = i === n - 1 ? media(a, n, i) : a[i] * k + out[i - 1] * (1 - k);
  return out;
}
function atr(h, l, c, n) {
  const tr = h.map((x, i) => (i === 0 ? x - l[i] : Math.max(x - l[i], Math.abs(x - c[i - 1]), Math.abs(l[i] - c[i - 1]))));
  const out = new Array(h.length).fill(NaN);
  for (let i = n - 1; i < h.length; i++) out[i] = i === n - 1 ? media(tr, n, i) : (out[i - 1] * (n - 1) + tr[i]) / n;
  return out;
}
const maxJan = (a, n, i) => { let m = -Infinity; for (let k = i - n + 1; k <= i; k++) m = Math.max(m, a[k]); return m; };
const minJan = (a, n, i) => { let m = Infinity; for (let k = i - n + 1; k <= i; k++) m = Math.min(m, a[k]); return m; };

// velas: [{t, o, h, l, c, v}] em ordem crescente, todas fechadas.
export function indicador(velas, par = {}) {
  const p = { ...PADRAO, ...par }, N = velas.length;
  const o = velas.map((x) => x.o), h = velas.map((x) => x.h), l = velas.map((x) => x.l), c = velas.map((x) => x.c), v = velas.map((x) => x.v);
  const e21 = ema(c, 21), e55 = ema(c, 55), a = atr(h, l, c, p.atr_len);
  const sinais = [], operacoes = [];
  const linhas = { tp: new Array(N).fill(null), sl: new Array(N).fill(null), pb: new Array(N).fill(null) };
  let at = null; // operacao ativa
  const inicio = Math.max(60, p.ob_len + 2, p.fib_len + 2, p.liq_len + 2);

  const fechar = (i, motivo) => {
    const dir = at.dir; let x;
    if (motivo === 'tp') x = at.tpDist; else if (motivo === 'sl') x = at.pbHit ? 0 : -at.slDist; else x = dir * (c[i] - at.entrada);
    const parcial = at.pbHit || motivo === 'tp';
    const pnlPreco = parcial ? 0.5 * (at.pbDist - p.spread) + 0.5 * (x - p.spread) : x - p.spread;
    const op = { dir, tipo: at.tipo, iEntrada: at.i, iSaida: i, entrada: at.entrada, sl: at.slInicial, tp: at.tp, pb: at.pb, motivo: motivo === 'sl' && at.pbHit ? 'be' : motivo, parcial, pnlUsd: pnlPreco * p.lote, t: velas[at.i].t, tSaida: velas[i].t };
    operacoes.push(op); at = null;
  };

  for (let i = inicio; i < N; i++) {
    const avgAtr = media(a, 30, i), atrV = a[i];
    if (!Number.isFinite(avgAtr) || !Number.isFinite(e55[i]) || !Number.isFinite(e21[i - 2])) continue;
    const ativaAntes = at !== null;

    // 1) operacao em andamento
    if (ativaAntes) {
      at.barras++;
      linhas.tp[i] = at.tp; linhas.sl[i] = at.sl; if (!at.pbHit) linhas.pb[i] = at.pb;
      const d = at.dir; const hitSl = d === 1 ? l[i] <= at.sl : h[i] >= at.sl, hitTp = d === 1 ? h[i] >= at.tp : l[i] <= at.tp, hitPb = d === 1 ? h[i] >= at.pb : l[i] <= at.pb;
      if (hitSl) fechar(i, 'sl'); else if (hitTp) fechar(i, 'tp'); else if (at.barras >= p.max_velas) fechar(i, 'exp');
      else if (hitPb && !at.pbHit) { at.pbHit = true; at.sl = at.entrada; }
      continue; // sinais durante operacao ativa sao ignorados (uma por vez)
    }

    // 2) pontuacao (igual ao script)
    const volat = atrV > avgAtr * 0.85;
    const tBull = c[i] > e55[i] && e21[i] > e55[i] && e21[i] > e21[i - 2], tBear = c[i] < e55[i] && e21[i] < e55[i] && e21[i] < e21[i - 2];
    const bosH1 = maxJan(h, p.bos_len, i - 1), bosL1 = minJan(l, p.bos_len, i - 1);
    const bosBull = c[i] > bosH1 && c[i - 1] <= bosH1, bosBear = c[i] < bosL1 && c[i - 1] >= bosL1;
    const swL1 = minJan(l, p.liq_len, i - 1), swH1 = maxJan(h, p.liq_len, i - 1);
    const sweepLow = l[i] < swL1 && c[i] > swL1 && c[i] > o[i], sweepHigh = h[i] > swH1 && c[i] < swH1 && c[i] < o[i];
    const gap = atrV * 0.2;
    const bullFvg = l[i] - h[i - 2] > gap && c[i - 1] > o[i - 1], bearFvg = l[i - 2] - h[i] > gap && c[i - 1] < o[i - 1];
    const fh = maxJan(h, p.fib_len, i), fl = minJan(l, p.fib_len, i), fr = fh - fl, f50 = fl + fr * 0.5;
    const disc = fr > 0 && c[i] < f50, prem = fr > 0 && c[i] > f50;
    const av = media(v, 20, i), volExp = v[i] > av * 1.3, volStr = v[i] > av * 2.0, cBull = c[i] > o[i], cBear = c[i] < o[i];
    const j = i - p.ob_len;
    const obBull = c[j] < o[j] && l[i] <= h[j] && c[i] >= l[j] && cBull, obBear = c[j] > o[j] && h[i] >= l[j] && c[i] <= h[j] && cBear;
    let sb = 0, ss = 0;
    if (tBull) sb += 2; if (tBear) ss += 2; if (bosBull) sb += 2; if (bosBear) ss += 2; if (sweepLow) sb += 2; if (sweepHigh) ss += 2;
    if (bullFvg) sb += 1; if (bearFvg) ss += 1; if (disc && tBull) sb += 1; if (prem && tBear) ss += 1; if (obBull) sb += 1; if (obBear) ss += 1;
    if (volExp && cBull) sb += 1; if (volExp && cBear) ss += 1; if (volStr && cBull) sb += 1; if (volStr && cBear) ss += 1;
    const canBuy = volat && sb > ss, canSell = volat && ss > sb;

    // 3) custos e distancias em USD de preco
    const slDist = atrV * p.atr_sl, tpDist = p.min_rr * (slDist + p.spread) + p.spread, pbDist = p.parcial_usd / p.lote + p.spread;
    const okTrade = p.risco_max_usd <= 0 || (slDist + p.spread) * p.lote <= p.risco_max_usd;

    let sig = 0, tipo = null, score = 0;
    if (canBuy && okTrade && sb >= 8 && tBull) { sig = 1; tipo = 'forte'; score = sb; }
    else if (canBuy && okTrade && sb >= 6 && tBull) { sig = 1; tipo = 'confirma'; score = sb; }
    else if (p.scalp && canBuy && okTrade && sb >= 5 && (sweepLow || bosBull)) { sig = 1; tipo = 'scalp'; score = sb; }
    if (canSell && okTrade && ss >= 8 && tBear) { sig = -1; tipo = 'forte'; score = ss; }
    else if (canSell && okTrade && ss >= 6 && tBear) { sig = -1; tipo = 'confirma'; score = ss; }
    else if (p.scalp && canSell && okTrade && ss >= 5 && (sweepHigh || bosBear)) { sig = -1; tipo = 'scalp'; score = ss; }

    if (sig !== 0) {
      sinais.push({ i, t: velas[i].t, dir: sig, tipo, score });
      at = { dir: sig, tipo, i, entrada: c[i], slDist, tpDist, pbDist, sl: c[i] - sig * slDist, slInicial: c[i] - sig * slDist, tp: c[i] + sig * tpDist, pb: c[i] + sig * pbDist, pbHit: false, barras: 0 };
      linhas.tp[i] = at.tp; linhas.sl[i] = at.sl; linhas.pb[i] = at.pb;
    }
  }
  return { ema21: e21, ema55: e55, sinais, operacoes, linhas, ativa: at ? { dir: at.dir, tipo: at.tipo, entrada: at.entrada, sl: at.sl, tp: at.tp, pb: at.pb, pbHit: at.pbHit, barras: at.barras, iEntrada: at.i } : null };
}

export function resumo(operacoes) {
  const r = { n: operacoes.length, tp: 0, sl: 0, be: 0, exp: 0, usd: 0, ganhas: 0 };
  for (const o of operacoes) { r[o.motivo]++; r.usd += o.pnlUsd; if (o.pnlUsd > 0) r.ganhas++; }
  return r;
}
