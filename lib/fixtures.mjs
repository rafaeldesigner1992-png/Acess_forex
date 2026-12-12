// Velas SINTETICAS (passeio aleatorio com deslocamentos) so para testar o encanamento offline.
// Resultados em cima disso NAO significam nada sobre o mercado real.
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gerarVelasSinteticas(n = 3000, seed = 42, base = 2650, tfMin = 5) {
  const rnd = mulberry32(seed);
  const t0 = Date.UTC(2026, 0, 5, 0, 0); // segunda-feira
  const out = [];
  let preco = base, deriva = 0;
  for (let i = 0; i < n; i++) {
    if (i % 80 === 0) deriva = (rnd() - 0.5) * 0.25;
    const vol = 0.35 + rnd() * 0.5;
    const desloc = rnd() < 0.04 ? (rnd() < 0.5 ? -1 : 1) * (2 + rnd() * 3) : 0;
    const o = preco;
    const c = o + deriva + (rnd() - 0.5) * 2 * vol + desloc;
    out.push({
      t: t0 + i * tfMin * 60000, o,
      h: Math.max(o, c) + rnd() * vol * 0.8,
      l: Math.min(o, c) - rnd() * vol * 0.8,
      c, v: 100, src: 'sintetico',
    });
    preco = c;
  }
  return out;
}
