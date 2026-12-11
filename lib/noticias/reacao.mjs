// Reacao de um ativo a uma noticia: variacao % do preco conhecido na publicacao ate +5/+15/+60 min.
// Preco "conhecido" = fechamento da ultima vela JA fechada no instante considerado.
export function reacao(velas, publicadoMs, tfMin = 1, minutos = [5, 15, 60]) {
  const ms = tfMin * 60000;
  const fechadaAte = (alvoMs) => {
    let r = null;
    for (const x of velas) { if (x.t + ms <= alvoMs) r = x; else break; }
    return r;
  };
  const base = fechadaAte(publicadoMs);
  if (!base) return null;
  const out = {};
  for (const m of minutos) {
    const fim = fechadaAte(publicadoMs + m * 60000);
    out[`var_${m}min`] = fim && fim.t > base.t ? ((fim.c - base.c) / base.c) * 100 : null;
  }
  return out;
}
