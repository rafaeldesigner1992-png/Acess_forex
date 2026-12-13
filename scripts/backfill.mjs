// Baixa historico de candles da fonte principal e grava no Neon, em lotes, respeitando limite de requisicoes.
//   node scripts/backfill.mjs --tf M5 --lotes 3
// Exige ENABLE_DB=1, DATABASE_URL, ENABLE_TWELVEDATA=1 e TWELVEDATA_API_KEY.
// NAO TESTADO: roda no passo 6 de docs/LEIA-PRIMEIRO.md, com --lotes 1 primeiro.
import { CONFIG } from '../lib/config.mjs';
import * as db from '../lib/db.mjs';
import * as td from '../lib/providers/twelvedata.mjs';
import { TF_MIN } from '../lib/candles.mjs';

const arg = (nome, d) => { const i = process.argv.indexOf('--' + nome); return i > -1 ? process.argv[i + 1] : d; };
const tf = arg('tf', 'M5');
const lotes = Number(arg('lotes', '1'));
if (!TF_MIN[tf]) throw new Error('timeframe invalido');

let fim = (await db.query('select min(hora) as m from candles where simbolo = $1 and timeframe = $2 and fonte = $3', [CONFIG.simbolo, tf, 'twelvedata']))[0]?.m;
fim = fim ? new Date(fim).toISOString().slice(0, 19).replace('T', ' ') : undefined;

for (let i = 0; i < lotes; i++) {
  const velas = await td.velas({ simbolo: CONFIG.ativo.twelvedata, tf, quantidade: 5000, fim });
  if (!velas.length) { console.log('Sem mais historico.'); break; }
  await db.insertMany('candles', velas.map((v) => ({
    simbolo: CONFIG.simbolo, timeframe: tf, hora: new Date(v.t), abertura: v.o, maxima: v.h, minima: v.l, fechamento: v.c, volume: v.v, fonte: v.src,
  })), { conflict: 'simbolo,timeframe,hora,fonte' });
  fim = new Date(velas[0].t).toISOString().slice(0, 19).replace('T', ' ');
  console.log(`Lote ${i + 1}: ${velas.length} velas, ate ${fim}`);
}
