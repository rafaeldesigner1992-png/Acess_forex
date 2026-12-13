import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventos } from '../lib/estado.mjs';
import { decidir } from '../lib/semaforo.mjs';
import { janelasAtivas } from '../lib/sessions.mjs';
import { montarMensagens } from '../lib/alertas.mjs';
import { readFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(new URL('../config/janelas.json', import.meta.url)));

test('janela de Toquio: segunda 09:00 JST = domingo 21:00 em Brasilia', () => {
  const ms = Date.UTC(2026, 0, 5, 0, 0); // segunda 00:00 UTC = 09:00 JST
  assert.deepEqual(janelasAtivas(ms, cfg.janelas).map((j) => j.nome), ['Toquio']);
});

test('fora de qualquer janela: BLOQUEADO', () => {
  const ms = Date.UTC(2026, 0, 5, 20, 0); // 20:00 UTC
  const r = decidir({ agoraMs: ms, janelas: cfg.janelas, bloqueio: cfg.bloqueio_noticia_vermelha });
  assert.equal(r.estado, 'BLOQUEADO');
});

test('noticia vermelha 30 min antes bloqueia mesmo dentro da janela', () => {
  const ms = Date.UTC(2026, 0, 5, 0, 10);
  const cal = [{ t: ms + 20 * 60000, titulo: 'CPI', impacto: 'High' }];
  const r = decidir({ agoraMs: ms, janelas: cfg.janelas, bloqueio: cfg.bloqueio_noticia_vermelha, calendario: cal });
  assert.equal(r.estado, 'BLOQUEADO');
  assert.match(r.motivos[0], /CPI/);
});

test('dentro da janela, sem zona tocada: ARMADO; fontes divergentes: BLOQUEADO', () => {
  const ms = Date.UTC(2026, 0, 5, 0, 10);
  const base = { agoraMs: ms, janelas: cfg.janelas, bloqueio: cfg.bloqueio_noticia_vermelha };
  assert.equal(decidir(base).estado, 'ARMADO');
  assert.equal(decidir({ ...base, divergente: true }).estado, 'BLOQUEADO');
});

test('eventos: so avisa o que mudou', () => {
  const a = { estado: 'ARMADO', sinaisChaves: [], zonasChaves: ['z1'], proximasChaves: [] };
  const b = { estado: 'ARMADO', sinaisChaves: [], zonasChaves: ['z1', 'z2'], proximasChaves: [] };
  assert.deepEqual(eventos(a, a), []);
  assert.deepEqual(eventos(a, b), [{ tipo: 'ZONA_ARMADA', chaves: ['z2'] }]);
  const c = { ...b, estado: 'BLOQUEADO' };
  assert.equal(eventos(b, c)[0].tipo, 'BLOQUEADO');
  assert.equal(eventos(null, a)[0].tipo, 'RESUMO_INICIAL');
});

test('mensagem de LIBERADO traz entrada, stop, alvo e RR', () => {
  const zona = { tipo: 'OB', direcao: 'alta', min: 2650, max: 2652 };
  const plano = { entrada: 2652, stop: 2649.5, alvo: 2662, rr: 3.4, aprovado: true };
  const lib = [{ chave: 'k', zona, plano, distancia: 0 }];
  const [m] = montarMensagens([{ tipo: 'LIBERADO', chaves: ['k'] }], {
    agoraMs: Date.UTC(2026, 0, 5), liberados: lib, mapa: lib, motivos: [], janelas: ['Toquio'],
    vies: { D1: 'alta', H4: 'alta', H1: 'alta', final: 'alta' }, preco: 2652, estado: 'LIBERADO',
  });
  assert.match(m, /LIBERADO: COMPRA/);
  assert.match(m, /Stop: 2649\.50/);
  assert.match(m, /1:3\.40/);
});

test('variavel de ambiente vazia usa o padrao (nao vira 0)', async () => {
  process.env.MIN_RR = '';
  process.env.SPREAD_USD = '';
  const { CONFIG } = await import('../lib/config.mjs?vazio=' + Date.now());
  assert.equal(CONFIG.minRR, 3);
  assert.equal(CONFIG.spreadUSD, 0.3);
  delete process.env.MIN_RR; delete process.env.SPREAD_USD;
});

test('config multi-ativo: ficha do BTC e ouro padrao', async () => {
  const { execFileSync } = await import('node:child_process');
  const rodar = (env) => JSON.parse(execFileSync('node', ['-e', "import('./lib/config.mjs').then(m=>console.log(JSON.stringify({s:m.CONFIG.simbolo,sp:m.CONFIG.spreadUSD,u:m.CONFIG.unidades,rp:m.CONFIG.riscoMaxPreco})))"], { env: { ...process.env, SPREAD_USD: '', RISCO_MAX_USD: '', ...env }, encoding: 'utf8' }));
  assert.deepEqual(rodar({ ATIVO: '' }), { s: 'XAUUSD', sp: 0.3, u: 1, rp: 4 });
  assert.deepEqual(rodar({ ATIVO: 'BTCUSD' }), { s: 'BTCUSD', sp: 6.4, u: 0.01, rp: 400 });
  assert.deepEqual(rodar({ ATIVO: 'BTCUSD', SPREAD_USD: '0.3' }).sp, 6.4); // SPREAD_USD nao contamina outros ativos
});
