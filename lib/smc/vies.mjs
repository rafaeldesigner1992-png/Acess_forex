// Vies de tendencia por timeframe (EMA20 x EMA50), consultavel "no tempo" sem olhar o futuro.
import { resample, TF_MIN } from '../candles.mjs';

function ema(v, n) {
  const k = 2 / (n + 1);
  const out = [];
  let e = v[0];
  v.forEach((x, i) => { e = i === 0 ? x : x * k + e * (1 - k); out.push(e); });
  return out;
}

function viesPorBarra(barras) {
  const fe = barras.map((b) => b.c);
  const e20 = ema(fe, 20), e50 = ema(fe, 50);
  return fe.map((c, i) => {
    if (i < 50) return 'neutro';
    if (c > e20[i] && e20[i] > e50[i]) return 'alta';
    if (c < e20[i] && e20[i] < e50[i]) return 'baixa';
    return 'neutro';
  });
}

// Retorna f(ms) => vies da ultima barra JA FECHADA em `ms`.
function viesTemporal(velas, tfMin) {
  const barras = resample(velas, tfMin);
  const vies = viesPorBarra(barras);
  const fechamentos = barras.map((b) => b.t + tfMin * 60000);
  return (ms) => {
    let lo = 0, hi = fechamentos.length - 1, r = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (fechamentos[mid] <= ms) { r = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return r < 0 ? 'neutro' : vies[r];
  };
}

// Combina D1, H4 e H1: vale a direcao em que pelo menos 2 timeframes concordam e nenhum discorda.
// `d1` (opcional): velas diarias reais. Sem elas, o D1 sai das velas M5 e precisa de ~50 dias de historico (no alerta ao vivo nao ha).
export function criarViesMultiTF(velas, { d1 = null } = {}) {
  const fns = { D1: viesTemporal(d1 && d1.length ? d1 : velas, TF_MIN.D1), H4: viesTemporal(velas, TF_MIN.H4), H1: viesTemporal(velas, TF_MIN.H1) };
  return (ms) => {
    const v = { D1: fns.D1(ms), H4: fns.H4(ms), H1: fns.H1(ms) };
    const lista = Object.values(v).filter((x) => x !== 'neutro');
    const altas = lista.filter((x) => x === 'alta').length;
    const baixas = lista.filter((x) => x === 'baixa').length;
    let final = 'neutro';
    if (altas >= 2 && baixas === 0) final = 'alta';
    else if (baixas >= 2 && altas === 0) final = 'baixa';
    return { ...v, final };
  };
}
