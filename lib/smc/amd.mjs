// Acumulacao -> Manipulacao -> Distribuicao (AMD / Power of 3), com regras OBJETIVAS e sem olhar o futuro.
// Todas as medidas usam so velas ja fechadas, ate a ultima da lista.
//
//  A (acumulacao):  janela de `accN` velas cuja amplitude (maxima - minima) <= `accATR` x ATR.
//  M (manipulacao): depois da faixa, uma vela perfura a maxima ou a minima por >= `varridaATR` x ATR
//                   e o preco FECHA de volta dentro da faixa em ate `retornoN` velas (varrida de liquidez).
//                   Varrer a minima aponta alta; varrer a maxima aponta baixa.
//  D (distribuicao): depois da varrida, uma vela fecha alem do meio da faixa, no sentido oposto ao da varrida.
//  Se o preco fecha fora da faixa e nao volta, e rompimento de verdade: sem AMD.
import { atrSeries } from '../candles.mjs';

export const AMD_PADRAO = { atrN: 14, accN: 24, accATR: 4, varridaATR: 0.1, retornoN: 3, validadeVelas: 60 };

// Retorna null ou { fase: 'A'|'M'|'D', direcao: 'alta'|'baixa'|null, min, max, varridaIdx, idadeVelas }.
export function detectarAMD(c, o = {}) {
  const p = { ...AMD_PADRAO, ...o };
  const ult = c.length - 1;
  if (ult < p.accN + p.atrN) return null;
  const atr = atrSeries(c, p.atrN);

  // Faixa de acumulacao mais recente que terminou dentro da validade.
  let e = -1, lo = 0, hi = 0;
  for (let fim = ult - 1; fim >= Math.max(p.accN + p.atrN - 1, ult - p.validadeVelas); fim--) {
    let mn = Infinity, mx = -Infinity;
    for (let k = fim - p.accN + 1; k <= fim; k++) { if (c[k].l < mn) mn = c[k].l; if (c[k].h > mx) mx = c[k].h; }
    if (!atr[fim] || mx - mn > p.accATR * atr[fim]) continue;
    // a ultima vela da janela nao pode ela mesma perfurar a faixa anterior (seria a varrida, nao a acumulacao)
    let pmn = Infinity, pmx = -Infinity;
    for (let k = fim - p.accN + 1; k < fim; k++) { if (c[k].l < pmn) pmn = c[k].l; if (c[k].h > pmx) pmx = c[k].h; }
    if (c[fim].l < pmn - p.varridaATR * atr[fim] || c[fim].h > pmx + p.varridaATR * atr[fim]) continue;
    e = fim; lo = mn; hi = mx; break;
  }
  if (e < 0) return null;

  const a = atr[e], mid = (lo + hi) / 2;
  let varrida = null; // { idx, dir }
  for (let k = e + 1; k <= ult; k++) {
    const baixou = c[k].l < lo - p.varridaATR * a, subiu = c[k].h > hi + p.varridaATR * a;
    if (!baixou && !subiu) continue;
    const dir = baixou && subiu ? (c[k].c >= mid ? 'alta' : 'baixa') : baixou ? 'alta' : 'baixa';
    // precisa voltar a fechar dentro da faixa em ate retornoN velas (inclui a propria)
    let voltou = false;
    for (let j = k; j <= Math.min(ult, k + p.retornoN); j++) { if (c[j].c >= lo && c[j].c <= hi) { voltou = true; break; } }
    if (!voltou) {
      // so e rompimento se ja deu tempo de voltar e nao voltou
      if (ult >= k + p.retornoN) return null;
    }
    varrida = { idx: k, dir };
    break;
  }
  const base = { min: lo, max: hi, idadeVelas: ult - e };
  if (!varrida) return c[ult].c >= lo && c[ult].c <= hi ? { fase: 'A', direcao: null, ...base, varridaIdx: null } : null;

  let dist = false;
  for (let k = varrida.idx; k <= ult; k++) {
    if (varrida.dir === 'alta' ? c[k].c > mid : c[k].c < mid) { dist = true; break; }
  }
  return { fase: dist ? 'D' : 'M', direcao: varrida.dir, ...base, varridaIdx: varrida.idx };
}

// Filtros para o backtest: recebem { zona, velas } e devolvem true/false.
export const FILTROS_AMD = {
  alinhado: ({ zona, velas }) => { const a = detectarAMD(velas); return !!a && (a.fase === 'M' || a.fase === 'D') && a.direcao === zona.direcao; },
  so_M: ({ zona, velas }) => { const a = detectarAMD(velas); return !!a && a.fase === 'M' && a.direcao === zona.direcao; },
  so_D: ({ zona, velas }) => { const a = detectarAMD(velas); return !!a && a.fase === 'D' && a.direcao === zona.direcao; },
  contra: ({ zona, velas }) => { const a = detectarAMD(velas); return !!a && (a.fase === 'M' || a.fase === 'D') && a.direcao !== zona.direcao; },
  sem_amd: ({ zona, velas }) => { const a = detectarAMD(velas); return !(a && (a.fase === 'M' || a.fase === 'D') && a.direcao === zona.direcao); },
};
