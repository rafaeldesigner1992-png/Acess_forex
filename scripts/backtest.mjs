// Backtest das regras de zonas.
//   node scripts/backtest.mjs --fixture            (dados sinteticos: so testa o encanamento)
//   node scripts/backtest.mjs --db [--fonte dukascopy] [--gravar]      (le candles M5 do Neon, de uma fonte so; --gravar salva sinais/resultados com modo=backtest)
import { randomUUID } from 'node:crypto';
import { CONFIG } from '../lib/config.mjs';
import * as db from '../lib/db.mjs';
import { gerarVelasSinteticas } from '../lib/fixtures.mjs';
import { rodarBacktest } from '../lib/backtest/engine.mjs';
import { resumir, agrupar } from '../lib/backtest/metricas.mjs';
import { janelasAtivas } from '../lib/sessions.mjs';
import { readFileSync } from 'node:fs';

const args = new Set(process.argv.slice(2));
const cfg = JSON.parse(readFileSync(new URL('../config/janelas.json', import.meta.url)));

async function carregar() {
  if (args.has('--fixture')) return gerarVelasSinteticas(6000);
  if (!args.has('--db')) throw new Error('Use --fixture ou --db');
  // Uma fonte so: misturar feeds diferentes duplica velas e distorce o resultado. Padrao: dukascopy. Use --fonte twelvedata etc.
  const i = process.argv.indexOf('--fonte');
  const fonte = i > -1 ? process.argv[i + 1] : 'dukascopy';
  const rows = await db.query(
    "select hora, abertura, maxima, minima, fechamento, volume, fonte from candles where simbolo = $1 and timeframe = 'M5' and fonte = $2 order by hora", [CONFIG.simbolo, fonte]);
  return rows.map((r) => ({ t: new Date(r.hora).getTime(), o: +r.abertura, h: +r.maxima, l: +r.minima, c: +r.fechamento, v: +r.volume || 0, src: r.fonte }));
}

const nomeSessao = (t) => janelasAtivas(t, cfg.janelas.map((j) => ({ ...j, ativa: true }))).map((j) => j.nome).join('+') || 'fora';

async function gravar(sinais) {
  const zonas = [], sin = [], res = [];
  for (const s of sinais) {
    const zid = randomUUID(), sid = randomUUID();
    zonas.push({ id: zid, simbolo: CONFIG.simbolo, tipo: s.tipo, timeframe: s.tf, direcao: s.direcao, faixa_min: s.zonaMin, faixa_max: s.zonaMax, criada_em: new Date(s.t), estado: 'tocada', tocada_em: new Date(s.t) });
    sin.push({ id: sid, zona_id: zid, simbolo: CONFIG.simbolo, hora: new Date(s.t), direcao: s.direcao, entrada: s.entrada, stop: s.stop, alvo: s.alvo, rr_previsto: s.rr, timeframe_entrada: s.tf, vies_htf: s.vies, contexto: { sessao: nomeSessao(s.t), spread: CONFIG.spreadUSD }, modo: 'backtest', versao_regras: CONFIG.versaoRegras });
    res.push({ sinal_id: sid, resultado: s.resultado, minutos_ate_desfecho: s.minutos, rr_real: s.rrReal });
  }
  await db.insertMany('zonas', zonas, { conflict: 'id' });
  await db.insertMany('sinais', sin, { conflict: 'id' });
  await db.insertMany('resultados', res, { conflict: 'sinal_id', update: true });
}

const velas = await carregar();
console.log(`Velas: ${velas.length} (${args.has('--fixture') ? 'SINTETICAS: resultado sem significado' : 'banco'})`);

const sinais = rodarBacktest(velas, { minRR: CONFIG.minRR, spread: CONFIG.spreadUSD });
console.log('\nGERAL', resumir(sinais));
console.log('\nPOR TIPO', agrupar(sinais, (s) => s.tipo));
console.log('\nPOR SESSAO', agrupar(sinais, (s) => nomeSessao(s.t)));

if (args.has('--gravar')) { await gravar(sinais); console.log(`\nGravados ${sinais.length} sinais no Neon (modo=backtest).`); }
