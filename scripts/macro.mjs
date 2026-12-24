// Teste de contexto macro (juros reais, dolar, posicionamento COT) contra o retorno do ouro nas janelas de Toquio/HK/Londres.
// Regras fixadas ANTES de ver os resultados:
//  - sem olhar para o futuro: no dia D so entram dados FRED de datas < D e COT de relatorios com data + 4 dias <= D (liberado sexta, usamos sabado);
//  - estatistica principal: retorno do ouro das 00:00 as 12:00 UTC (janelas Toquio/HK/Londres), diferenca entre dias "altistas" e dias "baixistas" (a tendencia de alta do periodo se cancela), teste de permutacao;
//  - 6 hipoteses => achado so com p < 0,05/6 (unilateral) E diferenca positiva em pelo menos 2 dos 3 anos;
//  - etapa 2 (so informativa): o sinal SMC base (RR 3, janelas) fica melhor quando alinhado ao contexto do que quando contra?
import { CONFIG } from '../lib/config.mjs';
import * as db from '../lib/db.mjs';
import { rodarBacktest } from '../lib/backtest/engine.mjs';
import { resumir } from '../lib/backtest/metricas.mjs';
import { janelasAtivas } from '../lib/sessions.mjs';
import { readFileSync } from 'node:fs';

const cfgJ = JSON.parse(readFileSync(new URL('../config/janelas.json', import.meta.url)));
const emJanela = (t) => janelasAtivas(t, cfgJ.janelas.map((j) => ({ ...j, ativa: true }))).some((j) => j.nome !== 'Nova York');
const SP = CONFIG.spreadUSD;

const rows = await db.query("select hora, abertura, maxima, minima, fechamento, volume from candles where simbolo = $1 and timeframe = 'M5' and fonte = 'dukascopy' order by hora", [CONFIG.simbolo]);
const c = rows.map((r) => ({ t: new Date(r.hora).getTime(), o: +r.abertura, h: +r.maxima, l: +r.minima, c: +r.fechamento, v: +r.volume || 0 }));
console.log(`Ativo ${CONFIG.simbolo} | velas M5: ${c.length} | de ${new Date(c[0].t).toISOString().slice(0, 10)} a ${new Date(c.at(-1).t).toISOString().slice(0, 10)}`);

// ---------- retorno diario (UTC) ----------
const dias = new Map();
for (const x of c) { const d = new Date(x.t).toISOString().slice(0, 10); if (!dias.has(d)) dias.set(d, []); dias.get(d).push(x); }
const D = [];
for (const [d, v] of [...dias].sort()) {
  const wd = new Date(d + 'T00:00:00Z').getUTCDay();
  if (wd < 1 || wd > 5 || v.length < 150) continue;
  const win = v.filter((x) => new Date(x.t).getUTCHours() < 12);
  if (win.length < 100) continue;
  D.push({ d, ano: +d.slice(0, 4), win: win.at(-1).c - v[0].o, dia: v.at(-1).c - v[0].o });
}
console.log(`dias uteis com dados: ${D.length} | retorno medio janela 00-12 UTC: ${(D.reduce((a, x) => a + x.win, 0) / D.length).toFixed(2)} US$/oz (tendencia do periodo)`);

// ---------- series macro ----------
async function fred(id) {
  try {
    const r = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=2023-06-01`);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const out = (await r.text()).trim().split(/\r?\n/).slice(1).map((l) => l.split(',')).filter((p) => p[1] && p[1] !== '.' && !Number.isNaN(+p[1])).map((p) => ({ d: p[0], v: +p[1] }));
    console.log(`FRED ${id}: ${out.length} observacoes (${out[0]?.d} a ${out.at(-1)?.d})`);
    return out;
  } catch (e) { console.log(`FRED ${id}: FALHOU (${e.message})`); return []; }
}
async function cot() {
  try {
    const u = "https://publicreporting.cftc.gov/resource/72hh-3qpy.json?cftc_contract_market_code=088691&$order=report_date_as_yyyy_mm_dd&$limit=5000";
    const r = await fetch(u);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (!j.length) throw new Error('vazio');
    console.log('COT campos de exemplo:', Object.keys(j[0]).filter((k) => /date|m_money|open_interest_all/.test(k)).join(','));
    const out = j.map((x) => ({ d: String(x.report_date_as_yyyy_mm_dd).slice(0, 10), net: +x.m_money_positions_long_all - +x.m_money_positions_short_all, oi: +x.open_interest_all })).filter((x) => Number.isFinite(x.net) && x.oi > 0).sort((a, b) => a.d.localeCompare(b.d));
    console.log(`COT ouro (gerido): ${out.length} relatorios (${out[0].d} a ${out.at(-1).d})`);
    return out;
  } catch (e) { console.log(`COT: FALHOU (${e.message})`); return []; }
}
const real = await fred('DFII10'), dolar = await fred('DTWEXBGS'), cotS = await cot();

// ultimo indice com data < d (dados do dia anterior ou antes)
function idxAntes(s, d) { let lo = 0, hi = s.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (s[m].d < d) { r = m; lo = m + 1; } else hi = m - 1; } return r; }
const somaDias = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const sgn = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);
function deltaSerie(s, d, n) { const i = idxAntes(s, d); return i >= n ? s[i].v - s[i - n].v : null; }
function cotInfo(d) { // relatorios liberados: data + 4 dias <= d
  let i = -1; for (let k = 0; k < cotS.length; k++) if (somaDias(cotS[k].d, 4) <= d) i = k; else break;
  if (i < 1) return null;
  const jan = cotS.slice(Math.max(0, i - 51), i + 1).map((x) => x.net / x.oi);
  const cur = cotS[i].net / cotS[i].oi;
  const pct = jan.filter((x) => x <= cur).length / jan.length;
  return { pct, mom: cotS[i].net - cotS[i - 1].net, n: jan.length };
}
const F = {
  'R5 juros reais 10a: queda em 5 dias => altista': (d) => { const x = deltaSerie(real, d, 5); return x === null ? 0 : -sgn(x); },
  'R1 juros reais 10a: queda no dia anterior => altista': (d) => { const x = deltaSerie(real, d, 1); return x === null ? 0 : -sgn(x); },
  'D5 dolar amplo: queda em 5 dias => altista': (d) => { const x = deltaSerie(dolar, d, 5); return x === null ? 0 : -sgn(x); },
  'RD juros reais E dolar concordam (5 dias)': (d) => { const a = deltaSerie(real, d, 5), b = deltaSerie(dolar, d, 5); if (a === null || b === null) return 0; return sgn(a) === sgn(b) ? -sgn(a) : 0; },
  'C1 COT fundos: posicao liquida extrema (contrarian; >90% baixista, <10% altista)': (d) => { const k = cotInfo(d); if (!k || k.n < 40) return 0; return k.pct > 0.9 ? -1 : k.pct < 0.1 ? 1 : 0; },
  'C2 COT fundos: aumento semanal da posicao liquida => altista': (d) => { const k = cotInfo(d); return k ? sgn(k.mom) : 0; },
};

function permutacao(alt, bai, B = 5000) {
  const todos = [...alt, ...bai]; const na = alt.length;
  const dif = (a, b) => a.reduce((s, x) => s + x, 0) / a.length - b.reduce((s, x) => s + x, 0) / b.length;
  const obs = dif(alt, bai);
  let sem = 17; const rnd = () => (sem = (sem * 1664525 + 1013904223) % 4294967296) / 4294967296;
  let ge = 0;
  for (let b = 0; b < B; b++) {
    const v = todos.slice();
    for (let i = v.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [v[i], v[j]] = [v[j], v[i]]; }
    if (dif(v.slice(0, na), v.slice(na)) >= obs) ge++;
  }
  return { obs, p: ge / B };
}
const media = (v) => (v.length ? v.reduce((a, x) => a + x, 0) / v.length : NaN);

const base = rodarBacktest(c, { minRR: 3, spread: SP, filtro: ({ t }) => emJanela(t) });
console.log(`\nsinais SMC base (RR 3, janelas): ${base.length}`);
const achados = [];
for (const [nome, f] of Object.entries(F)) {
  const sinal = new Map(D.map((x) => [x.d, f(x.d)]));
  const alt = D.filter((x) => sinal.get(x.d) > 0), bai = D.filter((x) => sinal.get(x.d) < 0);
  console.log(`\n== ${nome} ==`);
  if (alt.length < 30 || bai.length < 30) { console.log(`amostra pequena (altistas ${alt.length}, baixistas ${bai.length}): sem teste`); continue; }
  const { obs, p } = permutacao(alt.map((x) => x.win), bai.map((x) => x.win));
  const porAno = [2024, 2025, 2026].map((a) => { const A = alt.filter((x) => x.ano === a).map((x) => x.win), B = bai.filter((x) => x.ano === a).map((x) => x.win); return A.length >= 10 && B.length >= 10 ? media(A) - media(B) : NaN; });
  const acerto = (alt.filter((x) => x.win > 0).length + bai.filter((x) => x.win < 0).length) / (alt.length + bai.length);
  const pnl = (alt.reduce((s, x) => s + x.win - SP, 0) + bai.reduce((s, x) => s + -x.win - SP, 0)) / (alt.length + bai.length);
  console.log(`dias altistas ${alt.length} (retorno medio ${media(alt.map((x) => x.win)).toFixed(2)}) | baixistas ${bai.length} (${media(bai.map((x) => x.win)).toFixed(2)}) | neutros ${D.length - alt.length - bai.length}`);
  console.log(`diferenca altista - baixista: ${obs.toFixed(2)} US$/oz | p unilateral ${p} | por ano 2024/2025/2026: ${porAno.map((x) => (Number.isNaN(x) ? 'n/d' : x.toFixed(2))).join(' / ')} | acerto de direcao ${(100 * acerto).toFixed(1)}% | resultado medio operando o sinal (liquido do spread) ${pnl.toFixed(2)} US$/oz por dia`);
  const ok = p < 0.05 / 6 && porAno.filter((x) => x > 0).length >= 2;
  console.log(`regra: ${ok ? 'ACHADO' : 'NAO atende'}`);
  if (ok) achados.push(nome);
  // etapa 2 (informativa): sinais SMC alinhados x contra o contexto
  const alin = [], contra = [], neutro = [];
  for (const s of base) { const d = new Date(s.t).toISOString().slice(0, 10); const v = sinal.get(d); if (v === undefined || v === 0) neutro.push(s); else if ((v > 0) === (s.direcao === 'alta')) alin.push(s); else contra.push(s); }
  const linha = (n, l) => { const r = resumir(l); return `${n}: ${r.fechados} fechadas, expectativa ${r.expectativaR} R, PF ${r.fatorLucro}`; };
  console.log(`SMC base | ${linha('alinhado', alin)} | ${linha('contra', contra)} | ${linha('neutro', neutro)}`);
}
console.log(`\n== RESUMO == achados: ${achados.length ? achados.join(' ; ') : 'nenhum'}`);
process.exit(0);
