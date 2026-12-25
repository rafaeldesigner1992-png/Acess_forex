// XAUUSD M1 (copia do teste do BTC; spread 0,30; 0,01 lote = 1 oz), configuracao da tela enviada pelo usuario: quebra de estrutura (pivo de 3 velas), compra e venda,
// stop 0,5% e alvo 1% do preco, risco 5% por operacao, ate 3 posicoes, sem limite diario, 24h. 12 meses, spread 6,4.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
const DIA = 86400000, FIM = Date.parse('2026-12-25T00:00:00Z'), INI = FIM - 365 * DIA, BANCA = 31.22;
const m1 = []; 
for (let a = INI - 2 * DIA; a < FIM; a += 15 * DIA) {
  const b = Math.min(a + 15 * DIA, FIM), de = new Date(a).toISOString().slice(0, 10), ate = new Date(b).toISOString().slice(0, 10); let ok = false;
  for (let t = 0; t < 3 && !ok; t++) { try {
    const dir = mkdtempSync(join(tmpdir(), 'duka-'));
    execFileSync('npx', ['--yes', 'dukascopy-node', '-i', 'xauusd', '-from', de, '-to', ate, '-t', 'm1', '-f', 'csv', '-dir', dir], { stdio: 'ignore', timeout: 600000 });
    const f = readdirSync(dir).find((x) => x.endsWith('.csv'));
    if (f) { const l = readFileSync(join(dir, f), 'utf8').trim().split(/\r?\n/).slice(1); for (const x of l) { const p = x.split(','); const t0 = +p[0]; if (!m1.length || t0 > m1[m1.length - 1].t) m1.push({ t: t0, o: +p[1], h: +p[2], l: +p[3], c: +p[4] }); } ok = true; }
  } catch { console.log(`${de}: falha ${t + 1}/3`); } }
  if (!ok) throw new Error(`sem dados ${de}`);
}
console.log(`RES velas M1 ${m1.length} | de ${new Date(m1[0].t).toISOString().slice(0, 10)} a ${new Date(m1.at(-1).t).toISOString().slice(0, 10)} | preco ${m1.at(-1).c}`);
const sinais = []; let alto = null, baixo = null;
for (let i = 6; i < m1.length - 1; i++) {
  const p = m1[i - 3]; let ph = true, pl = true;
  for (let j = i - 6; j <= i; j++) { if (j === i - 3) continue; if (!(p.h > m1[j].h)) ph = false; if (!(p.l < m1[j].l)) pl = false; }
  if (ph) alto = p.h; if (pl) baixo = p.l;
  if (m1[i].t < INI) continue;
  if (alto !== null && m1[i].c > alto) { sinais.push({ i: i + 1, d: 1 }); alto = null; }
  else if (baixo !== null && m1[i].c < baixo) { sinais.push({ i: i + 1, d: -1 }); baixo = null; }
}
// resultado de cada sinal (stop vale no empate)
function desfecho(s, spread) {
  const ent = m1[s.i].o, st = ent * (1 - s.d * 0.005), al = ent * (1 + s.d * 0.01);
  // spread: o preco precisa andar menos para bater o stop e mais para bater o alvo
  const stp = st + s.d * spread, alv = al + s.d * spread;
  for (let k = s.i; k < m1.length; k++) { const v = m1[k]; if (s.d > 0 ? v.l <= stp : v.h >= stp) return { k, r: -1, ent }; if (s.d > 0 ? v.h >= alv : v.l <= alv) return { k, r: 2, ent }; }
  return null;
}
function simular(lista, spread, modo) {
  let banca = BANCA, min = BANCA, pico = BANCA, dd = 0, n = 0, w = 0, somaR = 0, zerou = null, somaRisco = 0; const abertas = [];
  const fechar = (ate) => { abertas.sort((a, b) => a.k - b.k); while (abertas.length && abertas[0].k < ate) { const x = abertas.shift(); banca += x.usd; min = Math.min(min, banca); pico = Math.max(pico, banca); dd = Math.max(dd, (pico - banca) / pico); if (modo !== 'R' && banca <= 0.5 && !zerou) zerou = { n, data: new Date(m1[x.k].t).toISOString().slice(0, 10) }; } };
  for (const s of lista) {
    fechar(s.i); if (zerou) break; if (abertas.length >= 3) continue;
    const o = desfecho(s, spread); if (!o) continue;
    const risco = modo === 'min' ? o.ent * 0.005 : modo === 'pct' ? Math.max(banca, 0) * 0.05 : 1;
    n++; if (o.r > 0) w++; somaR += o.r; somaRisco += risco; abertas.push({ k: o.k, usd: o.r * risco });
  }
  if (!zerou) fechar(Infinity);
  return { n, acerto: n ? w / n : 0, somaR, banca, min, dd, zerou, risco: n ? somaRisco / n : 0 };
}
const f = (x) => x.toFixed(2);
console.log(`RES sinais de quebra: ${sinais.length}`);
for (const sp of [0.3, 0]) {
  const R = simular(sinais, sp, 'R'), min = simular(sinais, sp, 'min'), pct = simular(sinais, sp, 'pct');
  console.log(`RES spread ${sp} | sem limite de banca: n ${R.n} acerto ${(R.acerto * 100).toFixed(1)}% total ${R.somaR}R`);
  console.log(`RES spread ${sp} | lote 0,01: n ${min.n} risco medio US$ ${f(min.risco)} final ${f(min.banca)} minima ${f(min.min)} ${min.zerou ? `ZEROU apos ${min.zerou.n} operacoes em ${min.zerou.data}` : 'nao zerou'}`);
  console.log(`RES spread ${sp} | 5% fracionado (teorico): n ${pct.n} final ${f(pct.banca)} minima ${f(pct.min)} queda ${(pct.dd * 100).toFixed(0)}%`);
}
let sem = 4242; const rnd = () => (sem = (sem * 48271) % 2147483647) / 2147483647;
const i0 = m1.findIndex((x) => x.t >= INI), tot = [];
for (let k = 0; k < 20; k++) { const l = sinais.map(() => ({ i: i0 + Math.floor(rnd() * (m1.length - i0 - 1)), d: rnd() < 0.5 ? 1 : -1 })).sort((a, b) => a.i - b.i); const r = simular(l, 0.3, 'R'); tot.push(r.somaR / r.n); }
const real = simular(sinais, 0.3, 'R'); tot.sort((a, b) => a - b);
console.log(`RES aleatorio (20x) R medio por operacao: min ${tot[0].toFixed(3)} mediana ${tot[10].toFixed(3)} max ${tot[19].toFixed(3)} | quebra de estrutura ${(real.somaR / real.n).toFixed(3)}`);
for (let m = 0; m < 12; m++) { const a = INI + m * 30.42 * DIA, b = a + 30.42 * DIA; const r = simular(sinais.filter((s) => m1[s.i].t >= a && m1[s.i].t < b), 0.3, 'R'); console.log(`RES mes ${new Date(a).toISOString().slice(0, 7)} n ${r.n} total ${r.somaR}R`); }
