// Deteccao OBJETIVA de zonas SMC. Regras escritas em docs/REGRAS-ZONAS.md.
// Principio anti-vazamento: cada zona so passa a existir no FECHAMENTO da vela `idx`,
// usando apenas velas com indice <= idx.
import { atrSeries } from '../candles.mjs';

export const PADRAO = { atrN: 14, minGapATR: 0.1, dispATR: 1.5, obLookback: 5 };

export const chave = (z) => `${z.tipo}|${z.direcao}|${z.t}|${z.min.toFixed(3)}|${z.max.toFixed(3)}`;

// FVG: vazio entre a maxima da vela i-1 e a minima da vela i+1 (ou o inverso).
export function detectarFVG(c, o = {}) {
  const { atrN, minGapATR } = { ...PADRAO, ...o };
  const atr = atrSeries(c, atrN);
  const out = [];
  for (let i = 1; i < c.length - 1; i++) {
    const a = c[i - 1], b = c[i + 1], m = atr[i + 1];
    if (!m) continue;
    if (b.l > a.h && b.l - a.h >= minGapATR * m) {
      out.push({ tipo: 'FVG', direcao: 'alta', min: a.h, max: b.l, idx: i + 1, t: b.t });
    } else if (b.h < a.l && a.l - b.h >= minGapATR * m) {
      out.push({ tipo: 'FVG', direcao: 'baixa', min: b.h, max: a.l, idx: i + 1, t: b.t });
    }
  }
  return out;
}

// Order Block: ultima vela de cor oposta antes de uma vela de deslocamento (corpo >= dispATR * ATR)
// que fecha alem da extremidade do bloco.
export function detectarOB(c, o = {}) {
  const { atrN, dispATR, obLookback } = { ...PADRAO, ...o };
  const atr = atrSeries(c, atrN);
  const out = [];
  const usados = new Set();
  for (let d = 1; d < c.length; d++) {
    const corpo = Math.abs(c[d].c - c[d].o);
    if (!atr[d] || corpo < dispATR * atr[d]) continue;
    const alta = c[d].c > c[d].o;
    for (let j = d - 1; j >= Math.max(0, d - obLookback); j--) {
      const oposta = alta ? c[j].c < c[j].o : c[j].c > c[j].o;
      if (!oposta) continue;
      const rompeu = alta ? c[d].c > c[j].h : c[d].c < c[j].l;
      const id = `${j}|${alta}`;
      if (rompeu && !usados.has(id)) {
        usados.add(id);
        out.push({ tipo: 'OB', direcao: alta ? 'alta' : 'baixa', min: c[j].l, max: c[j].h, idx: d, t: c[d].t, origemIdx: j });
      }
      break;
    }
  }
  return out;
}

// Ciclo de vida: ativa -> tocada (1o toque) -> invalidada (fechamento alem da borda distal).
export function evoluirZonas(zonas, c) {
  return zonas.map((z) => {
    const r = { ...z, toqueIdx: null, invalidIdx: null };
    for (let k = z.idx + 1; k < c.length; k++) {
      const x = c[k];
      if (r.toqueIdx === null && x.l <= z.max && x.h >= z.min) r.toqueIdx = k;
      const quebrou = z.direcao === 'alta' ? x.c < z.min : x.c > z.max;
      if (quebrou) { r.invalidIdx = k; break; }
    }
    r.estado = r.invalidIdx !== null ? 'invalidada' : r.toqueIdx !== null ? 'tocada' : 'ativa';
    return r;
  });
}

// Constroi todas as zonas: FVG + OB, e as inversoes (FVG invalidado -> IFVG, OB invalidado -> BREAKER).
export function construirZonas(c, o = {}) {
  const base = evoluirZonas([...detectarFVG(c, o), ...detectarOB(c, o)], c);
  const inversas = base
    .filter((z) => z.estado === 'invalidada')
    .map((z) => ({
      tipo: z.tipo === 'FVG' ? 'IFVG' : 'BREAKER',
      direcao: z.direcao === 'alta' ? 'baixa' : 'alta',
      min: z.min, max: z.max, idx: z.invalidIdx, t: c[z.invalidIdx].t,
    }));
  return [...base, ...evoluirZonas(inversas, c)];
}
