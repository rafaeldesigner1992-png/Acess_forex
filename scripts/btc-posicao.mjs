// Posicionamento no futuro BTCUSDT (Binance) antecipa o preco? Criterios fixados antes de ver o resultado.
// Decisao a cada hora cheia, so com dados ja publicados; entrada na abertura de 5m seguinte; saida apos 1h, 4h ou 24h.
// Variaveis: retorno 4h/24h, contratos em aberto 4h/24h, financiamento, agressao compradora 4h, comprados/vendidos (contas e grandes).
// Extremo = 10% mais altos/baixos dos ultimos 30 dias. Testa cada extremo e cada par. Proxy de liquidacao: OI e preco 4h nos 5% extremos.
// Uma posicao por vez. Custo: spread de 6,4 pontos. Descoberta 2022-2024: n>=60, liquido>0, t>=2, acima da media do periodo na mesma direcao.
// Confirmacao jan/2025-nov/2026: n>=30, liquido>0 e acima da media do periodo. Controle: 200 deslocamentos no tempo dos sinais.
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
// uma linha por hora: decisao na vela de indice i (abertura da hora); usa dados ate i-1 (metricas ate i-2)
const H = Math.floor(N / 12), nomes = ['ret4h', 'ret24h', 'oi4h', 'oi24h', 'financiamento', 'agressao4h', 'compr/vend contas', 'compr/vend grandes'];
const V = nomes.map(() => new Float64Array(H).fill(NaN));
for (let h = 26; h < H; h++) {
  const i = h * 12;
  V[0][h] = cl[i - 1] / cl[i - 49] - 1; V[1][h] = cl[i - 1] / cl[i - 289] - 1;
  V[2][h] = oi[i - 2] / oi[i - 50] - 1; V[3][h] = oi[i - 2] / oi[i - 290] - 1;
  V[4][h] = fund[i - 1]; let a = 0, b = 0; for (let j = i - 48; j < i; j++) { if (vol[j] > 0) { a += tb[j]; b += vol[j]; } } V[5][h] = b ? a / b : NaN;
  V[6][h] = rc[i - 2]; V[7][h] = rg[i - 2];
}
const rank = V.map((v) => { const r = new Float64Array(H).fill(NaN); for (let h = 720; h < H; h++) { const x = v[h]; if (Number.isNaN(x)) continue; let menor = 0, igual = 0, q = 0; for (let j = h - 720; j < h; j++) { const y = v[j]; if (Number.isNaN(y)) continue; q++; if (y < x) menor++; else if (y === x) igual++; } if (q > 500) r[h] = (menor + igual / 2) / q; } return r; });
const alto = (k, q = 0.9) => (h) => rank[k][h] >= q, baixo = (k, q = 0.1) => (h) => rank[k][h] <= q;
const conds = [];
nomes.forEach((n, k) => conds.push([`${n} muito alto`, alto(k)], [`${n} muito baixo`, baixo(k)]));
for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) for (const [ra, fa] of [['alto', alto], ['baixo', baixo]]) for (const [rb, fb] of [['alto', alto], ['baixo', baixo]]) { const x = fa(a), y = fb(b); conds.push([`${nomes[a]} muito ${ra} + ${nomes[b]} muito ${rb}`, (h) => x(h) && y(h)]); }
const proxy = [['PROXY liquidacao de comprados (oi4h e preco4h desabam)', (h) => rank[2][h] <= 0.05 && rank[0][h] <= 0.05], ['PROXY liquidacao de vendidos (oi4h desaba, preco4h dispara)', (h) => rank[2][h] <= 0.05 && rank[0][h] >= 0.95]];
conds.push(...proxy);
const sinais = conds.map(([nome, fn]) => { const s = []; for (let h = 720; h < H; h++) if (fn(h)) s.push(h); return { nome, s }; });
const horaDe = (d) => (Date.parse(d) - T0) / 3600000, INI = horaDe('2022-01-01'), CORTE = horaDe('2025-01-01'), FIM = H - 25;
const HZ = [1, 4, 24], bruto = HZ.map((z) => { const r = new Float64Array(H).fill(NaN); for (let h = 0; h < H - z - 1; h++) r[h] = o[(h + z) * 12] / o[h * 12] - 1; return r; });
const custo = (h) => 6.4 / o[h * 12];
const base = (zi, a, b) => { let s = 0, q = 0; for (let h = a; h < b; h++) { const x = bruto[zi][h]; if (!Number.isNaN(x)) { s += x; q++; } } return s / q; };
const bases = HZ.map((_, zi) => [base(zi, INI, CORTE), base(zi, CORTE, FIM)]);
function medir(lista, zi, a, b, d, desloc) {
  let livre = 0, q = 0, s = 0, s2 = 0, ac = 0; const z = HZ[zi];
  const usar = desloc ? lista.filter((h) => h >= a && h < b).map((h) => a + ((h - a + desloc) % (b - a))).sort((x, y) => x - y) : lista;
  for (const h of usar) { if (h < a || h >= b || h < livre) continue; const x = bruto[zi][h]; if (Number.isNaN(x)) continue; const y = d * x - custo(h); q++; s += y; s2 += y * y; if (y > 0) ac++; livre = h + z; }
  const med = q ? s / q : 0, dp = Math.sqrt(Math.max(1e-12, s2 / (q || 1) - med * med));
  return { n: q, med, t: q ? med / (dp / Math.sqrt(q)) : 0, ac: q ? ac / q : 0 };
}
let semente = 11; const rnd = () => ((semente = (semente * 48271) % 2147483647) / 2147483647);
function avaliar(desl) {
  const sel = [];
  sinais.forEach((c) => HZ.forEach((z, zi) => {
    let m = null;
    for (const d of [1, -1]) { const r = medir(c.s, zi, INI, CORTE, d, desl && desl[0]); if (r.n >= 60 && r.med > 0 && r.t >= 2 && r.med > d * bases[zi][0] && (!m || r.t > m.r.t)) m = { d, r }; }
    if (!m) return;
    const v = medir(c.s, zi, CORTE, FIM, m.d, desl && desl[1]);
    sel.push({ c, z, zi, d: m.d, r: m.r, v, ok: v.n >= 30 && v.med > 0 && v.med > m.d * bases[zi][1] });
  }));
  return sel;
}
const pc = (x) => (100 * x).toFixed(3) + '%';
console.log(`RES arquivos ${urls.length}, faltando ${faltas} | horas com dados ${V[2].filter((x) => !Number.isNaN(x)).length} | custo medio ${pc(6.4 / o.filter((x) => !Number.isNaN(x)).reduce((a, x, _, l) => a + x / l.length, 0))}`);
HZ.forEach((z, zi) => console.log(`RES movimento medio do periodo ${z}h: 2022-24 ${pc(bases[zi][0])} | 2025-26 ${pc(bases[zi][1])}`));
const sel = avaliar(), ok = sel.filter((x) => x.ok);
const S = 200, nsel = [], nok = [];
for (let k = 0; k < S; k++) { const d = [720 + Math.floor(rnd() * (CORTE - INI - 1440)), 720 + Math.floor(rnd() * (FIM - CORTE - 1440))]; const s = avaliar(d); nsel.push(s.length); nok.push(s.filter((x) => x.ok).length); }
const med = (a) => a.reduce((x, y) => x + y, 0) / a.length;
console.log(`RES hipoteses ${sinais.length * 3} | passaram na descoberta ${sel.length} (embaralhado ${med(nsel).toFixed(1)}) | confirmadas ${ok.length} (embaralhado ${med(nok).toFixed(1)}) | embaralhados com tantas ou mais confirmadas: ${(100 * nok.filter((x) => x >= ok.length).length / S).toFixed(0)}%`);
const anos = (x) => [2022, 2023, 2024, 2025, 2026].map((a) => { const r = medir(x.c.s, x.zi, horaDe(`${a}-01-01`), Math.min(FIM, horaDe(`${a + 1}-01-01`)), x.d); return `${a}:${pc(r.med)}(${r.n})`; }).join(' ');
for (const x of ok.sort((a, b) => b.v.t - a.v.t).slice(0, 20)) console.log(`RES CONFIRMADA ${x.d > 0 ? 'compra' : 'venda'} ${x.z}h | ${x.c.nome} | desc n${x.r.n} ${pc(x.r.med)} t${x.r.t.toFixed(1)} | conf n${x.v.n} ${pc(x.v.med)} t${x.v.t.toFixed(1)} acerto ${(100 * x.v.ac).toFixed(0)}% | ${anos(x)}`);
for (const c of sinais.slice(-2)) HZ.forEach((z, zi) => { const a = medir(c.s, zi, INI, CORTE, 1), b = medir(c.s, zi, CORTE, FIM, 1); console.log(`RES ${c.nome} | compra ${z}h | 2022-24 n${a.n} ${pc(a.med)} t${a.t.toFixed(1)} | 2025-26 n${b.n} ${pc(b.med)} t${b.t.toFixed(1)}`); });
