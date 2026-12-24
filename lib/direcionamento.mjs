// Direcionamento: a MELHOR zona de compra e a MELHOR de venda ao alcance do preco, com entrada, stop, alvo e liquidez.
// "Melhor" = regra objetiva (a mesma do sistema): zona ainda nao tocada, plano aprovado (RR liquido >= minimo e risco dentro do limite),
// no maximo `maxDistATR` x ATR de distancia; entre as candidatas vence o maior RR (empate: a mais proxima).
// Liquidez = swings (maximas acima = BSL, minimas abaixo = SSL). Nada aqui e novo sinal: so reordena o que o sistema ja calcula.
import { swings } from './smc/plano.mjs';

export function direcionamento({ lista, w, preco, atr, vies, spread = 0, unidades = 1, k = 3, maxDistATR = 15 }) {
  const sw = swings(w, k);
  const bsl = [...new Set(sw.altos.map((s) => s.preco).filter((p) => p > preco))].sort((a, b) => a - b);
  const ssl = [...new Set(sw.baixos.map((s) => s.preco).filter((p) => p < preco))].sort((a, b) => b - a);

  const escolher = (dir) => {
    const c = lista.filter((x) => x.zona.direcao === dir && x.zona.estado === 'ativa' && x.plano?.aprovado
      && x.distancia >= 0 && x.distancia <= maxDistATR * atr);
    c.sort((a, b) => b.plano.rr - a.plano.rr || a.distancia - b.distancia);
    const x = c[0];
    if (!x) return null;
    const p = x.plano;
    const alem = dir === 'alta' ? ssl.find((v) => v < p.stop) : bsl.find((v) => v > p.stop); // liquidez logo depois do stop
    return {
      direcao: dir, tipo: x.zona.tipo, zonaMin: x.zona.min, zonaMax: x.zona.max,
      entrada: p.entrada, stop: p.stop, alvo: p.alvo, rr: p.rr,
      riscoUSD: (p.risco + spread) * unidades, distancia: x.distancia,
      liquidezAlemDoStop: alem ?? null,
      aFavorDoVies: vies.final === dir,
      candidatas: c.length,
    };
  };
  return { preco, vies: vies.final, compra: escolher('alta'), venda: escolher('baixa'), bsl: bsl.slice(0, 3), ssl: ssl.slice(0, 3) };
}
