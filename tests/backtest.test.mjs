import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rodarBacktest } from '../lib/backtest/engine.mjs';
import { resumir } from '../lib/backtest/metricas.mjs';
import { gerarVelasSinteticas } from '../lib/fixtures.mjs';

const assinatura = (s) => `${s.chave}|${s.t}|${s.entrada.toFixed(4)}|${s.stop.toFixed(4)}|${s.alvo.toFixed(4)}`;

test('sem vazamento do futuro: sinais ate o ponto M nao mudam se cortarmos as velas depois de M', () => {
  const c = gerarVelasSinteticas(2500, 7);
  const opts = { usarVies: false, minRR: 2 };
  const cheio = rodarBacktest(c, opts);
  const corte = 1800;
  const parcial = rodarBacktest(c.slice(0, corte), opts);
  const limiteT = c[corte - 1].t;
  const a = cheio.filter((s) => s.t <= limiteT).map(assinatura);
  const b = parcial.filter((s) => s.t <= limiteT).map(assinatura);
  assert.ok(a.length > 0, 'a fixture deveria gerar sinais para o teste valer');
  assert.deepEqual(a, b);
});

test('com vies de tempo maior ligado, o teste tambem nao vaza o futuro', () => {
  const c = gerarVelasSinteticas(4000, 11);
  const opts = { usarVies: true, minRR: 2 };
  const cheio = rodarBacktest(c, opts);
  const corte = 3000;
  const parcial = rodarBacktest(c.slice(0, corte), opts);
  const limiteT = c[corte - 1].t;
  assert.deepEqual(
    cheio.filter((s) => s.t <= limiteT).map(assinatura),
    parcial.filter((s) => s.t <= limiteT).map(assinatura));
});

test('metricas: acerto, expectativa e fator de lucro', () => {
  const s = [
    { resultado: 'alvo', rrReal: 3, rr: 3, t: 1 },
    { resultado: 'stop', rrReal: -1, rr: 3, t: 2 },
    { resultado: 'stop', rrReal: -1, rr: 3, t: 3 },
  ];
  const m = resumir(s);
  assert.equal(m.taxaAcertoPct, 33.33);
  assert.equal(m.expectativaR, 0.33);
  assert.equal(m.fatorLucro, 1.5);
  assert.equal(m.amostraSuficiente, false);
});

test('saida com parcial em 3R e stop na entrada', async () => {
  const { resolver } = await import('../lib/backtest/engine.mjs');
  const p = { entrada: 100, stop: 99, alvo: 106, risco: 1, rr: 6 };
  const o = { maxVelas: 10, spread: 0, tfMin: 5, saida: { nivelR: 3, fracao: 0.5 } };
  const v = (h, l) => ({ t: 0, o: 100, h, l, c: 100 });
  // toque, depois bate 3R (103), depois volta a entrada: 0,5*3 + 0,5*0 = 1,5
  assert.equal(resolver([v(100.5, 100.1), v(103.5, 100.2), v(101, 99.9)], 0, 'alta', p, o).rrReal, 1.5);
  // toque, 3R, depois alvo (106): 0,5*3 + 0,5*6 = 4,5
  assert.equal(resolver([v(100.5, 100.1), v(103.5, 100.2), v(106.5, 102)], 0, 'alta', p, o).rrReal, 4.5);
  // stop antes de 3R: -1
  assert.equal(resolver([v(100.5, 100.1), v(101, 98.5)], 0, 'alta', p, o).rrReal, -1);
  // sem saida especial continua igual: alvo = +6
  assert.equal(resolver([v(100.5, 100.1), v(106.5, 100.2)], 0, 'alta', p, { ...o, saida: null }).rrReal, 6);
});
