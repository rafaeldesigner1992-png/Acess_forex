// Backtest vela a vela SEM olhar o futuro: no passo i so existem velas 0..i.
// Resolucao pessimista: se stop e alvo caem na mesma vela, conta stop.
import { construirZonas, chave } from '../smc/detect.mjs';
import { planejar } from '../smc/plano.mjs';
import { criarViesMultiTF } from '../smc/vies.mjs';

export function resolver(c, i, dir, p, { maxVelas, spread, tfMin, saida = null, mercado = false }) {
  const stopHit = (x) => (dir === 'alta' ? x.l <= p.stop : x.h >= p.stop);
  const alvoHit = (x) => (dir === 'alta' ? x.h >= p.alvo : x.l <= p.alvo);
  const sgn = dir === 'alta' ? 1 : -1;

  // Vela do toque: ordem interna desconhecida, so vale o stop (pessimista).
  // mercado = entrada a mercado no fechamento da vela i: a vela i ja passou, so valem as seguintes.
  if (!mercado && stopHit(c[i])) return { resultado: 'stop', minutos: 0, rrReal: -1 };

  const fim = Math.min(i + maxVelas, c.length - 1);

  // Saida com protecao: ao atingir saida.nivelR, realiza saida.fracao da posicao (0 = so move o stop) e leva o stop para a entrada.
  if (saida && saida.nivelR < p.rr) {
    const unid = p.risco + spread;                                   // 1 R em preco
    const nivel = p.entrada + sgn * (saida.nivelR * unid + spread);  // preco em que o R liquido = nivelR
    const nivelHit = (x) => (dir === 'alta' ? x.h >= nivel : x.l <= nivel);
    const beHit = (x) => (dir === 'alta' ? x.l <= p.entrada : x.h >= p.entrada);
    const banco = saida.fracao * saida.nivelR;
    const resto = 1 - saida.fracao;
    let k = i + 1;
    for (; k <= fim; k++) {
      if (stopHit(c[k])) return { resultado: 'stop', minutos: (k - i) * tfMin, rrReal: -1 };
      if (nivelHit(c[k])) {
        if (alvoHit(c[k])) return { resultado: 'alvo', minutos: (k - i) * tfMin, rrReal: banco + resto * p.rr };
        break;
      }
    }
    if (k > fim) {
      if (i + maxVelas > c.length - 1) return { resultado: 'em_aberto', minutos: null, rrReal: null };
      const mtm = sgn * (c[fim].c - p.entrada);
      return { resultado: 'expirado', minutos: maxVelas * tfMin, rrReal: (mtm - spread) / unid };
    }
    for (let m = k + 1; m <= fim; m++) {
      if (beHit(c[m])) return { resultado: 'parcial', minutos: (m - i) * tfMin, rrReal: banco - resto * (spread / unid) };
      if (alvoHit(c[m])) return { resultado: 'alvo', minutos: (m - i) * tfMin, rrReal: banco + resto * p.rr };
    }
    if (i + maxVelas > c.length - 1) return { resultado: 'em_aberto', minutos: null, rrReal: null };
    const mtm = sgn * (c[fim].c - p.entrada);
    return { resultado: 'expirado', minutos: maxVelas * tfMin, rrReal: banco + resto * ((mtm - spread) / unid) };
  }

  for (let k = i + 1; k <= fim; k++) {
    if (stopHit(c[k])) return { resultado: 'stop', minutos: (k - i) * tfMin, rrReal: -1 };
    if (alvoHit(c[k])) return { resultado: 'alvo', minutos: (k - i) * tfMin, rrReal: p.rr };
  }
  if (i + maxVelas > c.length - 1) return { resultado: 'em_aberto', minutos: null, rrReal: null };
  const mtm = sgn * (c[fim].c - p.entrada);
  return { resultado: 'expirado', minutos: maxVelas * tfMin, rrReal: (mtm - spread) / (p.risco + spread) };
}

export function rodarBacktest(c, o = {}) {
  const { janela = 300, minRR = 3, spread = 0.3, maxVelas = 96, usarVies = true, tfMin = 5, tf = 'M5', filtro = null, saida = null } = o;
  const vies = o.viesFn ?? (usarVies ? criarViesMultiTF(c) : null);
  const vistos = new Set();
  const sinais = [];

  for (let i = Math.min(60, janela); i < c.length; i++) {
    const w = c.slice(Math.max(0, i - janela + 1), i + 1);
    const ultimo = w.length - 1;
    for (const z of construirZonas(w, o)) {
      if (z.toqueIdx !== ultimo) continue;                          // so no 1o toque
      if (z.invalidIdx !== null && z.invalidIdx <= z.toqueIdx) continue; // fechou alem da zona: nao e entrada
      const k = chave(z);
      if (vistos.has(k)) continue;
      vistos.add(k);

      const agoraMs = c[i].t + tfMin * 60000;
      const v = vies ? vies(agoraMs) : { final: z.direcao };
      if (v.final !== z.direcao) continue;                           // so a favor do vies de tempo maior

      const p = planejar(z, w, ultimo, { minRR, spread, alvoRR: o.alvoRR ?? null, alvoFixoRR: o.alvoFixoRR ?? null, alvoFixoPreco: o.alvoFixoPreco ?? null });
      if (!p || !p.aprovado) continue;
      if (filtro && !filtro({ t: c[i].t, zona: z, plano: p, velas: w })) continue;

      sinais.push({
        chave: k, tipo: z.tipo, direcao: z.direcao, tf, idx: i, t: c[i].t, zonaIdx: i - (ultimo - z.idx),
        zonaMin: z.min, zonaMax: z.max, ...p, vies: v,
        ...resolver(c, i, z.direcao, p, { maxVelas, spread, tfMin, saida }),
      });
    }
  }
  return sinais;
}
