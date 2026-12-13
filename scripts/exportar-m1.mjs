// Imprime velas M1 de XAUUSD (Dukascopy, bid, UTC) no log, so para conferencia de precos. Nao grava nada.
//   node scripts/exportar-m1.mjs --de 2026-11-29 --ate 2026-12-09
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { CONFIG } from '../lib/config.mjs';
const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : undefined; };
const de = arg('de'), ate = arg('ate');
if (!/^\d{4}-\d{2}-\d{2}$/.test(de || '') || !/^\d{4}-\d{2}-\d{2}$/.test(ate || '')) throw new Error('Use --de AAAA-MM-DD --ate AAAA-MM-DD');
const dir = mkdtempSync(join(tmpdir(), 'duka-'));
execFileSync('npx', ['--yes', 'dukascopy-node', '-i', CONFIG.ativo.dukascopy, '-from', de, '-to', ate, '-t', 'm1', '-f', 'csv', '-dir', dir], { stdio: 'ignore' });
const f = readdirSync(dir).find((x) => x.endsWith('.csv'));
console.log('M1CSV_INICIO');
console.log(readFileSync(join(dir, f), 'utf8').trim());
console.log('M1CSV_FIM');
