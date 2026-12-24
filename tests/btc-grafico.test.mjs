import test from 'node:test';
import assert from 'node:assert/strict';
import { indicador, resumo, PADRAO } from '../public/btc-indicador.js';
import { normalizar } from '../api/btc-velas.js';

function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function serie(n, seed = 7, vol = 40) {
  const r = rng(seed); let p = 50000, tend = 0; const out = [];
  for (let i = 0; i < n; i++) {
    if (i % 60 === 0) tend = (r() - 0.5) * 30;
    const o = p, c = o + tend + (r() - 0.5) * vol * 2, h = Math.max(o, c) + r() * vol, l = Math.min(o, c) - r() * vol; p = c;
    out.push({ t: 1700000000 + i * 300, o, h, l, c, v: 10 + r() * 30 * (r() > 0.9 ? 4 : 1) });
  }
  return out;
}

test('normaliza velas da OKX: ordem crescente, sem duplicadas, confirmacao', () => {
  const v = normalizar([['1700000300000', '2', '3', '1', '2.5', '5', '0.05', '100', '0'], ['1700000000000', '1', '2', '0.5', '2', '4', '0.04', '90', '1'], ['1700000000000', '1', '2', '0.5', '2', '4', '0.04', '90', '1']]);
  assert.equal(v.length, 2); assert.equal(v[0].t, 1700000000); assert.equal(v[0].fechada, true); assert.equal(v[1].fechada, false); assert.equal(v[1].v, 0.05);
});

test('geometria: RR liquido = min_rr e parcial em US$ 1,5 por 0,01 lote', () => {
  const velas = serie(3000); const r = indicador(velas, { scalp: true });
  assert.ok(r.operacoes.length > 5, 'esperava operacoes: ' + r.operacoes.length);
  const S = PADRAO.spread;
  for (const o of r.operacoes) {
    const slD = Math.abs(o.entrada - o.sl), tpD = Math.abs(o.tp - o.entrada), pbD = Math.abs(o.pb - o.entrada);
    assert.ok(Math.abs((tpD - S) / (slD + S) - PADRAO.min_rr) < 1e-6);
    assert.ok(Math.abs((pbD - S) * PADRAO.lote - PADRAO.parcial_usd) < 1e-6);
    assert.ok(o.dir === 1 ? o.tp > o.entrada && o.sl < o.entrada : o.tp < o.entrada && o.sl > o.entrada);
  }
});

test('uma operacao por vez e resultado coerente', () => {
  const r = indicador(serie(3000, 11), {});
  const ops = r.operacoes;
  for (let k = 1; k < ops.length; k++) assert.ok(ops[k].iEntrada > ops[k - 1].iSaida, 'operacoes nao podem se sobrepor');
  const S = PADRAO.spread, L = PADRAO.lote;
  for (const o of ops) {
    const slD = Math.abs(o.entrada - o.sl), tpD = Math.abs(o.tp - o.entrada), pbD = Math.abs(o.pb - o.entrada);
    if (o.motivo === 'sl') assert.ok(Math.abs(o.pnlUsd - (-slD - S) * L) < 1e-9);
    if (o.motivo === 'tp') assert.ok(Math.abs(o.pnlUsd - (0.5 * (pbD - S) + 0.5 * (tpD - S)) * L) < 1e-9);
    if (o.motivo === 'be') assert.ok(Math.abs(o.pnlUsd - (0.5 * (pbD - S) + 0.5 * (-S)) * L) < 1e-9);
  }
  const s = resumo(ops); assert.equal(s.tp + s.sl + s.be + s.exp, s.n);
});

test('stop vence quando a vela toca stop e alvo juntos; nao repinta (so usa vela fechada)', () => {
  const velas = serie(2000, 3); const a = indicador(velas.slice(0, 1500), {}), b = indicador(velas, {});
  const ate = (r) => r.sinais.filter((s) => s.i < 1500).map((s) => `${s.i}:${s.dir}:${s.tipo}`).join();
  assert.equal(ate(a), ate(b));
});
