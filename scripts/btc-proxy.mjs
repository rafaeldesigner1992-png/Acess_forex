import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
const B = 'https://data.binance.vision/data/futures/um', DIR = '/tmp/pos';
mkdirSync(DIR, { recursive: true });
const urls = [], meses = [];
for (let y = 2021, mm = 12; y < 2026 || (y === 2026 && mm <= 11); mm === 12 ? (y++, mm = 1) : mm++) meses.push(`${y}-${String(mm).padStart(2, '0')}`);
for (const x of meses) urls.push(`${B}/monthly/klines/BTCUSDT/5m/BTCUSDT-5m-${x}.zip`, `${B}/monthly/fundingRate/BTCUSDT/BTCUSDT-fundingRate-${x}.zip`);
for (let t = Date.parse('2021-12-01'); t < Date.parse('2026-12-01'); t += 86400000) urls.push(`${B}/daily/metrics/BTCUSDT/BTCUSDT-metrics-${new Date(t).toISOString().slice(0, 10)}.zip`);
writeFileSync(`${DIR}/urls.txt`, urls.join('\n'));
execSync(`cd ${DIR} && xargs -P 16 -n 1 curl -sfO --retry 3 -m 120 < urls.txt || true`, { stdio: 'inherit' });
let faltas = 0;
function linhas(u) { const p = `${DIR}/${u.split('/').pop()}`; if (!existsSync(p)) { faltas++; return []; } return execSync(`unzip -p ${p}`, { maxBuffer: 1 << 26 }).toString().trim().split(/\r?\n/).filter((l) => /^\d/.test(l)).map((l) => l.split(',')); }
const P = 300000, T0 = Date.parse('2021-12-01'), N = (Date.parse('2026-12-01') - T0) / P;
const nan = () => new Float64Array(N).fill(NaN);
const o = nan(), cl = nan(), vol = nan(), tb = nan(), oi = nan(), rc = nan(), rg = nan(), fund = nan();
for (const u of urls) {
  const tipo = u.includes('klines') ? 'k' : u.includes('funding') ? 'f' : 'm';
  for (const p of linhas(u)) {
    const t = tipo === 'm' ? Date.parse(p[0].replace(' ', 'T') + 'Z') : +p[0], i = Math.floor((t - T0) / P); if (i < 0 || i >= N) continue;
    if (tipo === 'k') { o[i] = +p[1]; cl[i] = +p[4]; vol[i] = +p[5]; tb[i] = +p[9]; }
    else if (tipo === 'f') fund[i] = +p[2];
    else { if (+p[2] > 0) oi[i] = +p[2]; if (+p[6] > 0) rc[i] = +p[6]; if (+p[5] > 0) rg[i] = +p[5]; }
  }
}
const carregar = (a, max) => { let u = NaN, q = 0; for (let i = 0; i < N; i++) { if (Number.isNaN(a[i])) { if (++q <= max) a[i] = u; } else { u = a[i]; q = 0; } } };
carregar(oi, 12); carregar(rc, 12); carregar(rg, 12); carregar(fund, 12 * 9);
// Testa substitutos para o que as plataformas conseguem calcular. Mesma regra: extremo = 10% mais altos de 30 dias, compra, sai em 4h.
const H = Math.floor(N / 12), arr = () => new Float64Array(H).fill(NaN);
const oi4 = arr(), oi4tv = arr(), taker = arr(), dirv = arr(), ret4 = arr(), vol4 = arr();
for (let h = 26; h < H; h++) {
  const i = h * 12; oi4[h] = oi[i - 2] / oi[i - 50] - 1; oi4tv[h] = oi[i - 1] / oi[i - 49] - 1; ret4[h] = cl[i - 1] / cl[i - 49] - 1;
  let a = 0, b = 0, u = 0; for (let j = i - 48; j < i; j++) if (vol[j] > 0) { a += tb[j]; b += vol[j]; u += cl[j] > o[j] ? vol[j] : cl[j] === o[j] ? vol[j] / 2 : 0; }
  if (b) { taker[h] = a / b; dirv[h] = u / b; vol4[h] = b; }
}
const rank = (v) => { const r = arr(); for (let h = 720; h < H; h++) { const x = v[h]; if (Number.isNaN(x)) continue; let m = 0, e = 0, q = 0; for (let j = h - 720; j < h; j++) { const y = v[j]; if (Number.isNaN(y)) continue; q++; if (y < x) m++; else if (y === x) e++; } if (q > 500) r[h] = (m + e / 2) / q; } return r; };
const R = { oi4: rank(oi4), oi4tv: rank(oi4tv), taker: rank(taker), dirv: rank(dirv), ret4: rank(ret4), vol4: rank(vol4) };
const hd = (d) => (Date.parse(d) - T0) / 3600000;
function sinais(a, b) { const s = []; let livre = 0; for (let h = 720; h < H - 25; h++) if (h >= hd('2022-01-01') && h >= livre && R[a][h] >= 0.9 && R[b][h] >= 0.9) { s.push(h); livre = h + 4; } return s; }
function resumo(l) { let q = 0, s = 0, s2 = 0, g = 0; for (const h of l) { const e = o[h * 12], x = o[(h + 4) * 12] / e - 1 - 6.4 / e; if (Number.isNaN(x)) continue; q++; s += x; s2 += x * x; if (x > 0) g++; } const m = s / q; return q ? `n${q} media ${(100 * m).toFixed(3)}% t${(m / Math.sqrt((s2 / q - m * m) / q)).toFixed(1)} acerto ${((100 * g) / q).toFixed(0)}%` : 'n0'; }
const orig = sinais('oi4', 'taker');
for (const [nome, a, b] of [['ORIGINAL', 'oi4', 'taker'], ['TRADINGVIEW oi real + direcao das velas 5m', 'oi4tv', 'dirv'], ['SEM OI direcao das velas + preco4h', 'dirv', 'ret4'], ['SEM OI direcao das velas + volume4h', 'dirv', 'vol4']]) {
  const s = sinais(a, b), comum = s.filter((h) => orig.some((k) => Math.abs(k - h) <= 1)).length;
  const p = (ini, fim) => resumo(s.filter((h) => h >= hd(ini) && h < hd(fim)));
  console.log(`RES ${nome} | sinais ${s.length}, coincidem com o original ${((100 * comum) / s.length).toFixed(0)}% | 2022-24 ${p('2022-01-01', '2025-01-01')} | 2025-26 ${p('2025-01-01', '2027-01-01')} | ` + [2022, 2023, 2024, 2025, 2026].map((y) => `${y} ${p(y + '-01-01', y + 1 + '-01-01')}`).join(' ; '));
}
