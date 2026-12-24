import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectarFVG, detectarOB, construirZonas } from '../lib/smc/detect.mjs';
import { resample } from '../lib/candles.mjs';

const v = (i, o, h, l, c) => ({ t: i * 300000, o, h, l, c, v: 1 });
const fillers = (n, base = 100) => Array.from({ length: n }, (_, i) => v(i, base, base + 0.5, base - 0.5, base + 0.1));

test('FVG de alta: vazio entre maxima da vela 1 e minima da vela 3', () => {
  const c = [...fillers(6), v(6, 100, 101, 99.5, 100.5), v(7, 100.5, 104, 100.4, 103.8), v(8, 103.8, 105, 102, 104.5)];
  const z = detectarFVG(c).filter((x) => x.direcao === 'alta');
  assert.equal(z.length, 1);
  assert.equal(z[0].min, 101);
  assert.equal(z[0].max, 102);
  assert.equal(z[0].idx, 8);
});

test('OB de alta: ultima vela vendedora antes de deslocamento que rompe a maxima dela', () => {
  const c = [...fillers(6), v(6, 102, 102.2, 100.8, 101), v(7, 101, 105.2, 100.9, 105)];
  const z = detectarOB(c);
  assert.equal(z.length, 1);
  assert.equal(z[0].direcao, 'alta');
  assert.equal(z[0].min, 100.8);
  assert.equal(z[0].max, 102.2);
});

test('FVG fechado alem da borda vira IFVG de direcao oposta', () => {
  const base = [...fillers(6), v(6, 100, 101, 99.5, 100.5), v(7, 100.5, 104, 100.4, 103.8), v(8, 103.8, 105, 102, 104.5)];
  const c = [...base, v(9, 104.5, 104.6, 99, 99.5)]; // fecha abaixo de 101 (min do FVG)
  const z = construirZonas(c);
  const ifvg = z.find((x) => x.tipo === 'IFVG');
  assert.ok(ifvg, 'deveria existir IFVG');
  assert.equal(ifvg.direcao, 'baixa');
});

test('resample agrupa M5 em M15', () => {
  const c = Array.from({ length: 6 }, (_, i) => v(i, 100 + i, 101 + i, 99 + i, 100.5 + i));
  const r = resample(c, 15);
  assert.equal(r.length, 2);
  assert.equal(r[0].o, 100);
  assert.equal(r[0].c, 102.5);
  assert.equal(r[0].h, 103);
  assert.equal(r[0].l, 99);
});

test('vies D1 usa velas diarias quando fornecidas', async () => {
  const { criarViesMultiTF } = await import('../lib/smc/vies.mjs');
  const dia = 86400000, t0 = Date.UTC(2026, 0, 1);
  const d1 = Array.from({ length: 120 }, (_, i) => ({ t: t0 + i * dia, o: 100 + i, h: 101 + i, l: 99 + i, c: 100 + i, v: 0 }));
  const m5 = [{ t: t0 + 119 * dia, o: 219, h: 220, l: 218, c: 219, v: 0 }];
  const agora = t0 + 121 * dia;
  assert.equal(criarViesMultiTF(m5, { d1 })(agora).D1, 'alta');
  assert.equal(criarViesMultiTF(m5)(agora).D1, 'neutro');
});

test('AMD: faixa, varrida da minima e distribuicao para cima', async () => {
  const { detectarAMD } = await import('../lib/smc/amd.mjs');
  const t0 = Date.UTC(2026, 0, 5), m5 = 300000;
  const v = (i, o, h, l, c) => ({ t: t0 + i * m5, o, h, l, c, v: 0 });
  const c = [];
  // 20 velas de ruido com amplitude maior para ATR estavel, depois 30 velas laterais estreitas
  for (let i = 0; i < 30; i++) c.push(v(i, 100, 101, 99, 100));
  for (let i = 30; i < 60; i++) c.push(v(i, 100, 100.6, 99.4, i % 2 ? 100.2 : 99.8));
  assert.equal(detectarAMD(c)?.fase, 'A');
  c.push(v(60, 99.8, 100, 98.5, 99.9));              // varre a minima e volta para dentro
  const m = detectarAMD(c);
  assert.equal(m.fase, 'M'); assert.equal(m.direcao, 'alta');
  c.push(v(61, 99.9, 101.5, 99.8, 101.2));           // fecha acima do meio da faixa
  assert.equal(detectarAMD(c).fase, 'D');
});

test('AMD: rompimento que nao volta nao e manipulacao', async () => {
  const { detectarAMD } = await import('../lib/smc/amd.mjs');
  const t0 = Date.UTC(2026, 0, 5), m5 = 300000;
  const v = (i, o, h, l, c) => ({ t: t0 + i * m5, o, h, l, c, v: 0 });
  const c = [];
  for (let i = 0; i < 30; i++) c.push(v(i, 100, 101, 99, 100));
  for (let i = 30; i < 60; i++) c.push(v(i, 100, 100.6, 99.4, i % 2 ? 100.2 : 99.8));
  for (let i = 60; i < 66; i++) c.push(v(i, 99, 99.2, 97 - (i - 60), 97.5 - (i - 60)));
  assert.equal(detectarAMD(c), null);
});

import { planejar } from '../lib/smc/plano.mjs';
import { rodarSmcPro } from '../lib/backtest/smcpro.mjs';
test('planejar: alvoRR escolhe o primeiro swing que ja da o RR pedido', () => {
  const v = (i, h, l) => ({ t: i * 300000, o: (h + l) / 2, h, l, c: (h + l) / 2, v: 0 });
  const xs = [100,100,100,101,100,100,100,100,100,103,100,100,100,100,100,112,100,100,100,100,100,100,100,100];
  const c = xs.map((h, i) => v(i, h, h - 1));
  const z = { direcao: 'alta', min: 98, max: 99 };
  const p0 = planejar(z, c, c.length - 1, { minRR: 0, spread: 0 });
  const p3 = planejar(z, c, c.length - 1, { minRR: 3, spread: 0, alvoRR: 3 });
  assert.equal(p0.alvo, 101);   // o mais proximo
  assert.ok(p3.rr >= 3 && p3.alvo > p0.alvo);
});
test('smcpro: nao quebra em dados curtos e devolve estrutura', () => {
  const r = rodarSmcPro([{ t: 0, o: 1, h: 2, l: 0, c: 1, v: 0 }]);
  assert.deepEqual(r.sinais, []);
});

test('planejar com alvoFixoRR coloca o alvo em exatamente 2R liquido', async () => {
  const { planejar } = await import('../lib/smc/plano.mjs');
  const c = Array.from({ length: 40 }, (_, i) => ({ t: i * 300000, o: 100, h: 101 + (i % 3) * 0.1, l: 99 - (i % 3) * 0.1, c: 100, v: 0 }));
  const z = { direcao: 'alta', min: 98, max: 99, idx: 20 };
  const p = planejar(z, c, 39, { spread: 0.3, alvoFixoRR: 2 });
  assert.ok(p.aprovado);
  assert.ok(Math.abs((p.ganho - 0.3) / (p.risco + 0.3) - 2) < 1e-9);
  assert.ok(p.alvo > p.entrada);
});
