import test from 'node:test';
import assert from 'node:assert/strict';
import { calcular } from '../api/fluxo-btc.js';

const agora = 1798140400000;
const taker = (b, s, n = 13) => Array.from({ length: n }, (_, i) => [String(i), String(s), String(b)]);

test('fluxo comprador: 60% de compra agressiva em 15 min', () => {
  const r = calcular({ taker: taker(60, 40) }, agora);
  assert.equal(r.leitura.vies, 'compra');
  assert.ok(Math.abs(r.taker.compra_pct_15m - 0.6) < 1e-9);
});
test('fluxo vendedor com longs liquidados', () => {
  const liqs = [{ details: [{ posSide: 'long', sz: '1000', bkPx: '48000', ts: String(agora - 120000) }] }];
  const r = calcular({ taker: taker(40, 60), liqs }, agora);
  assert.equal(r.leitura.vies, 'venda');
  assert.equal(r.liquidacoes.long_usd_30m, 1000 * 0.01 * 48000);
});
test('liquidacoes com mais de 30 min sao ignoradas e sem dados fica neutro', () => {
  const liqs = [{ details: [{ posSide: 'short', sz: '5000', bkPx: '48000', ts: String(agora - 31 * 60000) }] }];
  const r = calcular({ liqs }, agora);
  assert.equal(r.liquidacoes.short_usd_30m, 0);
  assert.equal(r.leitura.vies, 'neutro');
});
test('a leitura nunca se declara validada', () => {
  assert.equal(calcular({}, agora).leitura.validada, false);
});
