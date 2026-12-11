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
  const { minRR = 3, spread = 0.3, bufferATR = 0.1, swingK = 3 } = o;
  const cc = c.slice(0, agoraIdx + 1);
  const atr = atrSeries(cc).at(-1);
  const sw = swings(cc, swingK);
  let entrada, stop, alvo;

  if (z.direcao === 'alta') {
    entrada = z.max;
    stop = z.min - bufferATR * atr;
    const alvos = sw.altos.map((s) => s.preco).filter((p) => p > entrada);
    if (!alvos.length) return null;
    alvo = Math.min(...alvos);
  } else {
    entrada = z.min;
    stop = z.max + bufferATR * atr;
    const alvos = sw.baixos.map((s) => s.preco).filter((p) => p < entrada);
    if (!alvos.length) return null;
    alvo = Math.max(...alvos);
  }

  const risco = Math.abs(entrada - stop);
  const ganho = Math.abs(alvo - entrada);
  // Spread entra como custo: reduz o ganho e aumenta a perda.
  const rr = (ganho - spread) / (risco + spread);
  return { entrada, stop, alvo, risco, ganho, rr, atr, aprovado: rr >= minRR };
}
