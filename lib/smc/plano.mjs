// Plano de trade para uma zona: entrada, stop, alvo (proxima liquidez) e RR liquido de spread.
import { atrSeries } from '../candles.mjs';

// Swing high/low com k velas de cada lado. So "existe" (confirmaIdx) k velas depois.
export function swings(c, k = 3) {
  const altos = [], baixos = [];
  for (let i = k; i < c.length - k; i++) {
    let alto = true, baixo = true;
    for (let j = 1; j <= k; j++) {
      if (!(c[i].h > c[i - j].h && c[i].h > c[i + j].h)) alto = false;
      if (!(c[i].l < c[i - j].l && c[i].l < c[i + j].l)) baixo = false;
    }
    if (alto) altos.push({ idx: i, preco: c[i].h });
    if (baixo) baixos.push({ idx: i, preco: c[i].l });
  }
  return { altos, baixos };
}

// Usa SOMENTE velas ate agoraIdx.
export function planejar(z, c, agoraIdx, o = {}) {
  const { minRR = 3, spread = 0.3, bufferATR = 0.1, swingK = 3, alvoRR = null } = o;
  const cc = c.slice(0, agoraIdx + 1);
  const atr = atrSeries(cc).at(-1);
  const sw = swings(cc, swingK);
  const alta = z.direcao === 'alta';
  const entrada = alta ? z.max : z.min;
  const stop = alta ? z.min - bufferATR * atr : z.max + bufferATR * atr;
  const risco = Math.abs(entrada - stop);
  const rrDe = (a) => (Math.abs(a - entrada) - spread) / (risco + spread);

  // TP fixo em preco: ganho LIQUIDO de spread exatamente igual a alvoFixoPreco (em unidades de preco), qualquer que seja o stop.
  if (o.alvoFixoPreco) {
    const g = o.alvoFixoPreco + spread;
    return { entrada, stop, alvo: alta ? entrada + g : entrada - g, risco, ganho: g, rr: o.alvoFixoPreco / (risco + spread), atr, aprovado: true };
  }

  // TP fixo: o alvo fica exatamente a alvoFixoRR (liquido de spread) da entrada, sem olhar para swings.
  if (o.alvoFixoRR) {
    const g = o.alvoFixoRR * (risco + spread) + spread;
    return { entrada, stop, alvo: alta ? entrada + g : entrada - g, risco, ganho: g, rr: o.alvoFixoRR, atr, aprovado: true };
  }

  // Candidatos a alvo: swings alem da entrada, do mais proximo ao mais distante.
  const alvos = (alta ? sw.altos.map((s) => s.preco).filter((p) => p > entrada).sort((a, b) => a - b)
    : sw.baixos.map((s) => s.preco).filter((p) => p < entrada).sort((a, b) => b - a));
  // Padrao: o mais proximo. Com alvoRR: o mais proximo cujo RR liquido ja chega em alvoRR (liquidez seguinte).
  const alvo = alvoRR === null ? alvos[0] : alvos.find((a) => rrDe(a) >= alvoRR);
  if (alvo === undefined) return null;

  const ganho = Math.abs(alvo - entrada);
  // Spread entra como custo: reduz o ganho e aumenta a perda.
  const rr = (ganho - spread) / (risco + spread);
  return { entrada, stop, alvo, risco, ganho, rr, atr, aprovado: rr >= minRR };
}
