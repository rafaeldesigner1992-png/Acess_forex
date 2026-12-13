// Importa historico M5 do ativo escolhido (variavel ATIVO; padrao XAUUSD) (Dukascopy, preco BID, UTC) para o Neon.
//   node scripts/importar-dukascopy.mjs --de 2025-01-01 --ate 2025-03-01
// Baixa mes a mes com `npx dukascopy-node` (precisa de internet livre: rode pelo GitHub Actions, nao no sandbox).
// NAO TESTADO contra a Dukascopy: primeiro rode um intervalo curto (1 mes) e confira os precos.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { CONFIG } from '../lib/config.mjs';
import * as db from '../lib/db.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
const de = arg('de'), ate = arg('ate');
const tf = arg('tf', 'M5');
if (!/^\d{4}-\d{2}-\d{2}$/.test(de || '') || !/^\d{4}-\d{2}-\d{2}$/.test(ate || '')) throw new Error('Use --de AAAA-MM-DD --ate AAAA-MM-DD');
if (!['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1'].includes(tf)) throw new Error('timeframe invalido');
if (!db.enabled()) throw new Error('Banco desligado (ENABLE_DB/DATABASE_URL)');

// Quebra o intervalo em pedacos de ~1 mes
function pedacos(d0, d1) {
  const out = [];
  let a = new Date(d0 + 'T00:00:00Z');
  const fim = new Date(d1 + 'T00:00:00Z');
  while (a < fim) {
    const b = new Date(Math.min(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + 1, 1), fim.getTime()));
    out.push([a.toISOString().slice(0, 10), b.toISOString().slice(0, 10)]);
    a = b;
  }
  return out;
}

// CSV pelo nome das colunas (o formato exato da ferramenta nao foi confirmado por mim)
function lerCsv(texto) {
  const linhas = texto.trim().split(/\r?\n/);
  const cab = linhas.shift().split(',').map((s) => s.trim().toLowerCase());
  const col = (...nomes) => cab.findIndex((c) => nomes.includes(c));
  const it = col('timestamp', 'time', 'date'), io = col('open'), ih = col('high'), il = col('low'), ic = col('close'), iv = col('volume');
  if ([it, io, ih, il, ic].some((i) => i < 0)) throw new Error('Cabecalho inesperado no CSV: ' + cab.join(','));
  return linhas.map((l) => {
    const p = l.split(',');
    let t = /^\d+(\.\d+)?$/.test(p[it]) ? Number(p[it]) : Date.parse(p[it].includes('Z') || /[+-]\d\d:?\d\d$/.test(p[it]) ? p[it] : p[it].replace(' ', 'T') + 'Z');
    if (t < 1e11) t *= 1000; // segundos -> ms
    return { t, o: +p[io], h: +p[ih], l: +p[il], c: +p[ic], v: iv >= 0 ? +p[iv] || 0 : 0 };
  }).filter((v) => Number.isFinite(v.t) && Number.isFinite(v.o) && Number.isFinite(v.c));
}

let total = 0;
for (const [a, b] of pedacos(de, ate)) {
  const dir = mkdtempSync(join(tmpdir(), 'duka-'));
  execFileSync('npx', ['--yes', 'dukascopy-node', '-i', CONFIG.ativo.dukascopy, '-from', a, '-to', b, '-t', tf.toLowerCase(), '-f', 'csv', '-dir', dir], { stdio: 'inherit' });
  const arquivos = readdirSync(dir).filter((f) => f.endsWith('.csv'));
  if (!arquivos.length) { console.log(`${a} a ${b}: sem arquivo`); continue; }
  const velas = lerCsv(readFileSync(join(dir, arquivos[0]), 'utf8'));
  await db.insertMany('candles', velas.map((v) => ({
    simbolo: CONFIG.simbolo, timeframe: tf, hora: new Date(v.t), abertura: v.o, maxima: v.h, minima: v.l, fechamento: v.c, volume: v.v, fonte: 'dukascopy',
  })), { conflict: 'simbolo,timeframe,hora,fonte' });
  total += velas.length;
  console.log(`${a} a ${b}: ${velas.length} velas (primeira ${new Date(velas[0]?.t).toISOString()}, ultima ${new Date(velas.at(-1)?.t).toISOString()}, ultimo fechamento ${velas.at(-1)?.c})`);
}
console.log(`Total importado: ${total} velas ${tf} (fonte dukascopy)`);
