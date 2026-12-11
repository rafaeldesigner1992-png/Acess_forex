// Formato unico de vela: { t (ms UTC, abertura), o, h, l, c, v, src }
export const TF_MIN = { M1: 1, M5: 5, M15: 15, M30: 30, H1: 60, H4: 240, D1: 1440 };

// Agrupa velas menores em timeframe maior (alinhado a epoch UTC; H4 = 00,04,08... UTC).
// ATENCAO: a corretora pode alinhar H4/D1 diferente (ex.: fechamento de NY). Conferir na Exness.
export function resample(velas, tfMin) {
  const ms = tfMin * 60000;
  const out = [];
  let cur = null;
  for (const x of velas) {
    const b = Math.floor(x.t / ms) * ms;
    if (!cur || cur.t !== b) {
      if (cur) out.push(cur);
      cur = { t: b, o: x.o, h: x.h, l: x.l, c: x.c, v: x.v || 0, src: x.src };
    } else {
      cur.h = Math.max(cur.h, x.h);
      cur.l = Math.min(cur.l, x.l);
      cur.c = x.c;
      cur.v += x.v || 0;
    }
  }
  if (cur) out.push(cur);
  return out;
}

// Remove a vela ainda aberta (nunca decidir com vela incompleta).
export function somenteFechadas(velas, tfMin, agoraMs = Date.now()) {
  return velas.filter((x) => x.t + tfMin * 60000 <= agoraMs);
}

// Media do True Range (ate n velas) em cada posicao. Usa apenas velas ate o indice i.
export function atrSeries(velas, n = 14) {
  const tr = velas.map((x, i) =>
    i === 0 ? x.h - x.l : Math.max(x.h - x.l, Math.abs(x.h - velas[i - 1].c), Math.abs(x.l - velas[i - 1].c)));
  const out = [];
  let soma = 0;
  for (let i = 0; i < tr.length; i++) {
    soma += tr[i];
    if (i >= n) soma -= tr[i - n];
    out.push(soma / Math.min(i + 1, n));
  }
  return out;
}
