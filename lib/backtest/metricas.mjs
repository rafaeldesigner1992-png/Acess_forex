// Metricas de desempenho. R = perda total de uma operacao (stop + custos). Alvo vale +rr.
export function resumir(sinais) {
  const alvos = sinais.filter((s) => s.resultado === 'alvo' || s.resultado === 'parcial').length;
  const stops = sinais.filter((s) => s.resultado === 'stop').length;
  const expirados = sinais.filter((s) => s.resultado === 'expirado').length;
  const abertos = sinais.filter((s) => s.resultado === 'em_aberto').length;
  const fechados = alvos + stops;
  const contaveis = sinais.filter((s) => s.rrReal !== null && s.rrReal !== undefined);
  const soma = contaveis.reduce((a, s) => a + s.rrReal, 0);
  const ganhos = contaveis.filter((s) => s.rrReal > 0).reduce((a, s) => a + s.rrReal, 0);
  const perdas = Math.abs(contaveis.filter((s) => s.rrReal < 0).reduce((a, s) => a + s.rrReal, 0));

  let pico = 0, acum = 0, dd = 0;
  [...contaveis].sort((a, b) => a.t - b.t).forEach((s) => {
    acum += s.rrReal;
    pico = Math.max(pico, acum);
    dd = Math.max(dd, pico - acum);
  });

  const r2 = (x) => (x === null ? null : Math.round(x * 100) / 100);
  return {
    sinais: sinais.length, fechados, alvos, stops, expirados, abertos,
    taxaAcertoPct: fechados ? r2((alvos / fechados) * 100) : null,
    expectativaR: contaveis.length ? r2(soma / contaveis.length) : null,
    rrPrevistoMedio: sinais.length ? r2(sinais.reduce((a, s) => a + s.rr, 0) / sinais.length) : null,
    fatorLucro: perdas ? r2(ganhos / perdas) : null,
    drawdownMaxR: r2(dd),
    amostraSuficiente: fechados >= 30,
  };
}

export function agrupar(sinais, fn) {
  const g = new Map();
  for (const s of sinais) {
    const k = fn(s);
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(s);
  }
  return Object.fromEntries([...g].map(([k, v]) => [k, resumir(v)]));
}
