import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolverScalp, resumirScalp } from '../lib/backtest/scalp.mjs';

const v = (i, h, l, c) => ({ t: i * 300000, o: c, h, l, c, v: 0 });
const base = { alvoUSD: 1, spread: 0.3, maxVelas: 10 };

test('scalp compra: alvo e stop', () => {
  const c = [v(0, 100, 99, 100), v(1, 101.5, 99.9, 101), v(2, 101, 100, 100.5)];
  assert.equal(resolverScalp(c, 0, 'alta', { ...base, entrada: 100.3, stop: 98.5 }).resultado, 'alvo');
  const d = [v(0, 100, 99, 100), v(1, 100.5, 98, 99), v(2, 102, 99, 101)];
  const r = resolverScalp(d, 0, 'alta', { ...base, entrada: 100.3, stop: 98.5 });
  assert.equal(r.resultado, 'stop'); assert.ok(Math.abs(r.pnl + 1.8) < 1e-9);
});

test('scalp venda paga o spread na saida e stop vence empate', () => {
  const c = [v(0, 100, 99, 100), v(1, 100.2, 98.6, 99)];
  assert.equal(resolverScalp(c, 0, 'baixa', { ...base, entrada: 100, stop: 101.5 }).resultado, 'alvo'); // low 98.6 + 0.3 <= 99
  const e = [v(0, 100, 99, 100), v(1, 101.4, 98, 99)];
  assert.equal(resolverScalp(e, 0, 'baixa', { ...base, entrada: 100, stop: 101.5 }).resultado, 'stop'); // high 101.4 + 0.3 >= 101.5 e alvo na mesma vela
});

test('resumo do scalp', () => {
  const r = resumirScalp([{ t: 1, pnl: 1, resultado: 'alvo' }, { t: 2, pnl: 1, resultado: 'alvo' }, { t: 3, pnl: -2, resultado: 'stop' }]);
  assert.equal(r.operacoes, 3); assert.equal(r.totalUSD, 0); assert.equal(r.acertoEquilibrioPct, 66.67);
});
