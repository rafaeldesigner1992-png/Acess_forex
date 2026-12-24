// Spread real do XAUUSD por hora, a partir de ticks bid/ask do Dukascopy (amostra de dias), e em volta do NFP (08:30 Nova York).
// ATENCAO: e o spread do Dukascopy (ECN), nao o da Exness Standard. Serve para o FORMATO (quando alarga), nao para o nivel absoluto.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { partesLocais } from '../lib/sessions.mjs';

const dias = [];
for (let m = 5; m <= 10; m++) { // jun..nov de 2026
  const d1 = new Date(Date.UTC(2026, m, 1));
  let sx = new Date(d1); while (sx.getUTCDay() !== 5) sx.setUTCDate(sx.getUTCDate() + 1); // 1a sexta (NFP)
  dias.push({ d: sx, tipo: 'NFP' });
  for (const off of [10, 17]) { const x = new Date(Date.UTC(2026, m, 1 + off)); while ([0, 5, 6].includes(x.getUTCDay())) x.setUTCDate(x.getUTCDate() + 1); dias.push({ d: x, tipo: 'normal' }); }
}
const iso = (d) => d.toISOString().slice(0, 10);
const pct = (a, p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
const porHora = Array.from({ length: 24 }, () => []);
const nfpMin = new Map(); // minuto relativo -> spreads
for (const { d, tipo } of dias) {
  const de = iso(d), ate = iso(new Date(d.getTime() + 86400000));
  let csv = null;
  for (let t = 0; t < 2 && !csv; t++) {
    try {
      const dir = mkdtempSync(join(tmpdir(), 'tk-'));
      execFileSync('npx', ['--yes', 'dukascopy-node', '-i', 'xauusd', '-from', de, '-to', ate, '-t', 'tick', '-f', 'csv', '-dir', dir], { stdio: 'ignore', timeout: 900000 });
      const f = readdirSync(dir).find((x) => x.endsWith('.csv')); if (f) csv = readFileSync(join(dir, f), 'utf8');
    } catch { console.log(`${de}: falha ${t + 1}`); }
  }
  if (!csv) continue;
  const L = csv.trim().split('\n').slice(1); let n = 0;
  // alvo NFP: 08:30 em Nova York do proprio dia
  let alvo = null;
  if (tipo === 'NFP') { for (let ms = d.getTime(); ms < d.getTime() + 86400000; ms += 60000) { const p = partesLocais(ms, 'America/New_York'); if (p.minutos === 510) { alvo = ms; break; } } }
  for (const l of L) {
    const [ts, ask, bid] = l.split(','); const t = Number(ts); const sp = Number(ask) - Number(bid);
    if (!(sp >= 0) || t < d.getTime() || t >= d.getTime() + 86400000) continue;
    porHora[new Date(t).getUTCHours()].push(sp); n++;
    if (alvo !== null) { const r = Math.floor((t - alvo) / 60000); if (r >= -10 && r <= 15) { if (!nfpMin.has(r)) nfpMin.set(r, []); nfpMin.get(r).push(sp); } }
  }
  console.log(`${de} ${tipo}: ${n} ticks`);
}
console.log('\nSPREAD XAUUSD (US$/oz) por hora UTC | ticks | mediana | p90 | p99 | max');
porHora.forEach((a, h) => { if (!a.length) return; a.sort((x, y) => x - y); console.log(`${String(h).padStart(2, '0')}h | ${a.length} | ${pct(a, .5).toFixed(2)} | ${pct(a, .9).toFixed(2)} | ${pct(a, .99).toFixed(2)} | ${a.at(-1).toFixed(2)}`); });
console.log('\nNFP: minuto relativo a 08:30 NY | ticks | mediana | p90 | max');
[...nfpMin.keys()].sort((a, b) => a - b).forEach((r) => { const a = nfpMin.get(r).sort((x, y) => x - y); console.log(`${r >= 0 ? '+' : ''}${r} | ${a.length} | ${pct(a, .5).toFixed(2)} | ${pct(a, .9).toFixed(2)} | ${a.at(-1).toFixed(2)}`); });
process.exit(0);
