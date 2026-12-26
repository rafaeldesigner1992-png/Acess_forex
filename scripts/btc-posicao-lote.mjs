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
const hi = nan(), lo = nan(), o = nan(), cl = nan(), vol = nan(), tb = nan(), oi = nan(), rc = nan(), rg = nan(), fund = nan();
for (const u of urls) {
  const tipo = u.includes('klines') ? 'k' : u.includes('funding') ? 'f' : 'm';
  for (const p of linhas(u)) {
    const t = tipo === 'm' ? Date.parse(p[0].replace(' ', 'T') + 'Z') : +p[0], i = Math.floor((t - T0) / P); if (i < 0 || i >= N) continue;
    if (tipo === 'k') { o[i] = +p[1]; hi[i] = +p[2]; lo[i] = +p[3]; cl[i] = +p[4]; vol[i] = +p[5]; tb[i] = +p[9]; }
    else if (tipo === 'f') fund[i] = +p[2];
    else { if (+p[2] > 0) oi[i] = +p[2]; if (+p[6] > 0) rc[i] = +p[6]; if (+p[5] > 0) rg[i] = +p[5]; }
  }
}
const carregar = (a, max) => { let u = NaN, q = 0; for (let i = 0; i < N; i++) { if (Number.isNaN(a[i])) { if (++q <= max) a[i] = u; } else { u = a[i]; q = 0; } } };
carregar(oi, 12); carregar(rc, 12); carregar(rg, 12); carregar(fund, 12 * 9);
// Mesma regra, sem mudar nada: oi4h e agressao4h no decil superior de 30 dias -> compra, sai em 4h. Lote 0,15 (0,15 BTC), sem stop.
const H = Math.floor(N / 12), a1 = new Float64Array(H).fill(NaN), a2 = new Float64Array(H).fill(NaN);
for (let h = 26; h < H; h++) { const i = h * 12; a1[h] = oi[i - 2] / oi[i - 50] - 1; let a = 0, b = 0; for (let j = i - 48; j < i; j++) if (vol[j] > 0) { a += tb[j]; b += vol[j]; } a2[h] = b ? a / b : NaN; }
const rank = (v, h) => { const x = v[h]; if (Number.isNaN(x)) return NaN; let m = 0, e = 0, q = 0; for (let j = h - 720; j < h; j++) { const y = v[j]; if (Number.isNaN(y)) continue; q++; if (y < x) m++; else if (y === x) e++; } return q > 500 ? (m + e / 2) / q : NaN; };
const hd = (d) => (Date.parse(d) - T0) / 3600000, ops = []; let livre = 0;
for (let h = 720; h < H - 25; h++) {
  if (h < hd('2022-01-01') || h < livre || !(rank(a1, h) >= 0.9 && rank(a2, h) >= 0.9)) continue;
  const i = h * 12, ent = o[i], sai = o[i + 48]; if (Number.isNaN(ent) || Number.isNaN(sai)) continue;
  let min = ent, max = ent; for (let j = i; j < i + 48; j++) { if (lo[j] < min) min = lo[j]; if (hi[j] > max) max = hi[j]; }
  ops.push({ t: T0 + i * P, usd: (sai - ent - 6.4) * 0.15, pior: (min - ent - 6.4) * 0.15, ent }); livre = h + 4;
}
const banca = 7000 / 5.667, brl = (x) => (x * 5.667).toFixed(0), r = (x) => x.toFixed(0);
function resumo(nome, l) {
  if (!l.length) return;
  let eq = 0, topo = 0, dd = 0, seq = 0, maxseq = 0, zerou = null, ganhos = 0;
  l.forEach((x, k) => { if (!zerou && banca + eq + x.pior <= 0) zerou = `${new Date(x.t).toISOString().slice(0, 10)} (operacao ${k + 1})`; dd = Math.max(dd, topo - (eq + x.pior)); eq += x.usd; topo = Math.max(topo, eq); dd = Math.max(dd, topo - eq); if (x.usd > 0) { ganhos++; seq = 0; } else maxseq = Math.max(maxseq, ++seq); });
  const s = l.map((x) => x.usd).sort((a, b) => a - b), meses = new Set(l.map((x) => new Date(x.t).toISOString().slice(0, 7)));
  const porMes = {}; for (const x of l) { const k = new Date(x.t).toISOString().slice(0, 7); porMes[k] = (porMes[k] || 0) + x.usd; }
  const pm = Object.values(porMes);
  console.log(`RES ${nome} | n ${l.length} | total US$ ${r(eq)} (R$ ${brl(eq)}) | media US$ ${(eq / l.length).toFixed(1)} | acerto ${r((100 * ganhos) / l.length)}% | melhor US$ ${r(s[s.length - 1])} pior fechada US$ ${r(s[0])} pior momento US$ ${r(Math.min(...l.map((x) => x.pior)))} | queda maxima US$ ${r(dd)} (R$ ${brl(dd)}) | perdas seguidas ${maxseq} | meses negativos ${pm.filter((x) => x < 0).length}/${meses.size} | banca R$ 7000 ${zerou ? 'zera em ' + zerou : 'nao zera'} | 3 maiores ganhos somam US$ ${r(s.slice(-3).reduce((a, b) => a + b, 0))} | preco medio ${r(l.reduce((a, x) => a + x.ent, 0) / l.length)} | ultimo preco ${r(l[l.length - 1].ent)}`);
}
for (const a of [2022, 2023, 2024, 2025, 2026]) resumo(String(a), ops.filter((x) => new Date(x.t).getUTCFullYear() === a));
resumo('2025+2026', ops.filter((x) => new Date(x.t).getUTCFullYear() >= 2025));
resumo('2022-2026', ops);
