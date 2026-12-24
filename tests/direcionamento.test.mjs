import { test } from 'node:test';
import assert from 'node:assert/strict';
import { direcionamento } from '../lib/direcionamento.mjs';

// candles com swings claros: maximas 110 e 112, minimas 90 e 88
const v = (i, h, l) => ({ t: i * 300000, o: (h + l) / 2, h, l, c: (h + l) / 2, v: 0 });
const w = [];
const alt = [100,101,102,110,102,101,100,101,102,112,102,101,100,99,98,90,98,99,100,101,102,88,102,101,100,100,100];
alt.forEach((x, i) => w.push(v(i, x === 110 || x === 112 ? x : x + 1, x === 90 || x === 88 ? x : x - 1)));

const z = (dir, min, max, rr, dist, estado = 'ativa', aprovado = true) => ({
  zona: { tipo: 'FVG', direcao: dir, min, max, estado }, distancia: dist,
  plano: { entrada: dir === 'alta' ? max : min, stop: dir === 'alta' ? min - 0.5 : max + 0.5, alvo: dir === 'alta' ? 110 : 90, rr, risco: 2, aprovado },
});

test('escolhe maior RR aprovado, ignora tocadas e reprovadas, e aponta liquidez', () => {
  const lista = [z('alta', 96, 97, 3.5, 3), z('alta', 94, 95, 6, 5), z('alta', 93, 94, 9, 6, 'tocada'), z('alta', 92, 93, 9, 7, 'ativa', false), z('baixa', 104, 105, 4.2, 4)];
  const d = direcionamento({ lista, w, preco: 100, atr: 2, vies: { final: 'baixa' }, spread: 0.3, unidades: 1 });
  assert.equal(d.compra.zonaMax, 95);                 // RR 6 vence RR 3.5; tocada e reprovada ficam de fora
  assert.equal(d.compra.aFavorDoVies, false);          // vies baixa: compra e contra
  assert.equal(d.venda.zonaMin, 104);
  assert.equal(d.venda.aFavorDoVies, true);
  assert.ok(d.bsl.includes(110) && d.ssl.includes(90));
  assert.ok(Math.abs(d.compra.riscoUSD - 2.3) < 1e-9);
});

test('sem candidata devolve null e respeita a distancia maxima', () => {
  const d = direcionamento({ lista: [z('alta', 50, 51, 5, 49)], w, preco: 100, atr: 2, vies: { final: 'alta' }, maxDistATR: 15 });
  assert.equal(d.compra, null);
  assert.equal(d.venda, null);
});
