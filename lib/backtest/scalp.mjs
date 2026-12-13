// Scalp DENTRO da acumulacao (fase A do AMD), alvo fixo em dolares. Regras decididas antes do teste:
//  - so opera com a faixa detectada (detectarAMD fase 'A'), faixa >= faixaMinUSD (spread nao pode comer o alvo)
//  - compra no terco inferior da faixa, vende no terco superior; nada no meio
//  - alvo = alvoUSD de lucro liquido por onca (0,01 lote de ouro = 1 onca); stop = alem do extremo da faixa + 0,1 ATR
//  - risco maximo riscoMaxUSD (spread incluido); no maximo maxPorFaixa operacoes por faixa; uma posicao por vez
//  - resolucao pessimista (stop vence na mesma vela); expira em maxVelas fechando a mercado
// Custo: compra paga o spread na entrada (ask = fechamento + spread); venda paga na saida (ask = low + spread).
import { atrSeries } from '../candles.mjs';
import { detectarAMD } from '../smc/amd.mjs';

export const SCALP_PADRAO = { alvoUSD: 1, spread: 0.3, riscoMaxUSD: 4, faixaMinUSD: 2.5, maxPorFaixa: 4, maxVelas: 24, janela: 110 };

export function resolverScalp(c, i, dir, { entrada, stop, alvoUSD, spread, maxVelas }) {
  for (let j = i + 1; j <= Math.min(c.length - 1, i + maxVelas); j++) {
    if (dir === 'alta') {
      if (c[j].l <= stop) return { resultado: 'stop', pnl: stop - entrada, saida: j };
      if (c[j].h >= entrada + alvoUSD) return { resultado: 'alvo', pnl: alvoUSD, saida: j };
    } else {
      // vendido: sai comprando no ask = preco + spread
      if (c[j].h + spread >= stop) return { resultado: 'stop', pnl: entrada - stop, saida: j };
      if (c[j].l + spread <= entrada - alvoUSD) return { resultado: 'alvo', pnl: alvoUSD, saida: j };
    }
  }
  const fim = Math.min(c.length - 1, i + maxVelas);
  if (fim <= i || i + maxVelas > c.length - 1) return { resultado: 'em_aberto', pnl: null, saida: fim };
  const pnl = dir === 'alta' ? c[fim].c - entrada : entrada - (c[fim].c + spread);
  return { resultado: 'expirado', pnl, saida: fim };
}

export function rodarScalp(c, o = {}) {
  const p = { ...SCALP_PADRAO, ...o };
  const sinais = [];
  const porFaixa = new Map();
  let livreAte = -1;
  for (let i = p.janela; i < c.length; i++) {
    if (i <= livreAte) continue;
    const w = c.slice(i - p.janela + 1, i + 1);
    const a = detectarAMD(w);
    if (!a || a.fase !== 'A') continue;
    const amp = a.max - a.min;
    if (amp < p.faixaMinUSD) continue;
    const k = `${a.min.toFixed(2)}|${a.max.toFixed(2)}`;
    if ((porFaixa.get(k) || 0) >= p.maxPorFaixa) continue;
    const atr = atrSeries(w, 14).at(-1);
    const px = c[i].c;
    let dir = null;
    if (px <= a.min + amp / 3) dir = 'alta'; else if (px >= a.max - amp / 3) dir = 'baixa';
    if (!dir) continue;
    const entrada = dir === 'alta' ? px + p.spread : px;
    const stop = dir === 'alta' ? a.min - 0.1 * atr : a.max + 0.1 * atr;
    const risco = dir === 'alta' ? entrada - stop : stop - entrada + p.spread;
    if (risco <= 0 || risco > p.riscoMaxUSD) continue;
    porFaixa.set(k, (porFaixa.get(k) || 0) + 1);
    const r = resolverScalp(c, i, dir, { entrada, stop, alvoUSD: p.alvoUSD, spread: p.spread, maxVelas: p.maxVelas });
    livreAte = r.saida;
    sinais.push({ idx: i, t: c[i].t, direcao: dir, entrada, stop, risco, faixa: amp, ...r });
  }
  return sinais;
}

export function resumirScalp(sinais) {
  const f = sinais.filter((s) => s.pnl !== null && s.pnl !== undefined);
  const ganhos = f.filter((s) => s.pnl > 0), perdas = f.filter((s) => s.pnl <= 0);
  const soma = (a) => a.reduce((x, s) => x + s.pnl, 0);
  const r2 = (x) => (x === null ? null : Math.round(x * 100) / 100);
  const mGanho = ganhos.length ? soma(ganhos) / ganhos.length : 0, mPerda = perdas.length ? Math.abs(soma(perdas)) / perdas.length : 0;
  let pico = 0, acum = 0, dd = 0, seq = 0, pior = 0;
  [...f].sort((a, b) => a.t - b.t).forEach((s) => {
    acum += s.pnl; pico = Math.max(pico, acum); dd = Math.max(dd, pico - acum);
    seq = s.pnl > 0 ? 0 : seq + 1; pior = Math.max(pior, seq);
  });
  return {
    operacoes: f.length,
    acertoPct: f.length ? r2((ganhos.length / f.length) * 100) : null,
    ganhoMedio: r2(mGanho), perdaMedia: r2(mPerda),
    acertoEquilibrioPct: mGanho + mPerda ? r2((mPerda / (mGanho + mPerda)) * 100) : null,
    totalUSD: r2(soma(f)), porOperacaoUSD: f.length ? r2(soma(f) / f.length) : null,
    drawdownUSD: r2(dd), piorSequenciaPerdas: pior,
    alvos: f.filter((s) => s.resultado === 'alvo').length, stops: f.filter((s) => s.resultado === 'stop').length, expirados: f.filter((s) => s.resultado === 'expirado').length,
  };
}
