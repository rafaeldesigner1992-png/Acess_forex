// BTCUSD, ultimos 60 dias (M5, Dukascopy bid), 6 estrategias de SAIDA sobre os MESMOS sinais do SMC base (RR liquido >= 3, 1o toque, vies D1/H4/H1). Regras fixadas ANTES do resultado. Descritivo: 60 dias e amostra pequena.
// Lote 0,01 BTC (U = 0,01): US$ 1 de lucro LIQUIDO = movimento de preco de 1/U + spread. Spread e custo de ida e volta (reduz o ganho e aumenta a perda), como no motor.
// Saidas: 1 so TP/SL do script (alvo = swing mais proximo com RR>=3) | 2/3/4 sair ao lucro liquido de US$ 1/2/3 (vale o TP do script se estiver mais perto) | 5 sem TP, trailing: SL = melhor preco - 1R (R = risco inicial), so sobe, calculado com velas ja fechadas, max 288 velas |
// 6 ao lucro liquido de US$ 1,5 realiza metade, SL vai para a entrada, TP do script mantido para a outra metade. Em empate de vela vale o stop (pessimista). Maximo de 96 velas (288 no trailing), depois fecha no preco.
// Configs: A BTC ajustado (24h, sem limite de risco, U=0,01, spread 25 e 6,4) | B BTC + janelas do ouro (Toquio/HK/Londres), spread 25 | C CONFIG DO OURO sem ajuste (janelas, spread 0,65, U=1, risco max US$ 4).
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { rodarBacktest } from '../lib/backtest/engine.mjs';
import { janelasAtivas } from '../lib/sessions.mjs';
const cfgJ = JSON.parse(readFileSync(new URL('../config/janelas.json', import.meta.url)));
const emJan = (t) => janelasAtivas(t, cfgJ.janelas.map((j) => ({ ...j, ativa: true }))).some((j) => j.nome !== 'Nova York');
function lerCsv(texto) {
  const linhas = texto.trim().split(/\r?\n/); const cab = linhas.shift().split(',').map((s) => s.trim().toLowerCase());
  const col = (...n) => cab.findIndex((x) => n.includes(x)); const it = col('timestamp', 'time', 'date'), io = col('open'), ih = col('high'), il = col('low'), ic = col('close');
  return linhas.map((l) => { const p = l.split(','); let t = /^\d+(\.\d+)?$/.test(p[it]) ? Number(p[it]) : Date.parse(p[it].includes('Z') ? p[it] : p[it].replace(' ', 'T') + 'Z'); if (t < 1e11) t *= 1000; return { t, o: +p[io], h: +p[ih], l: +p[il], c: +p[ic], v: 0 }; }).filter((x) => x.t && x.c);
}
function baixar(id, de0, ate0) {
  const out = []; let a = new Date(de0); const fim = new Date(ate0);
  while (a < fim) {
    const b = new Date(Math.min(a.getTime() + 30 * 86400000, fim.getTime())); const de = a.toISOString().slice(0, 10), ate = b.toISOString().slice(0, 10);
    for (let tent = 0; tent < 2; tent++) {
      try {
        const dir = mkdtempSync(join(tmpdir(), 'duka-'));
        execFileSync('npx', ['--yes', 'dukascopy-node', '-i', id, '-from', de, '-to', ate, '-t', 'm5', '-f', 'csv', '-dir', dir], { stdio: 'ignore', timeout: 600000 });
        const f = readdirSync(dir).find((x) => x.endsWith('.csv')); if (f) { const v = lerCsv(readFileSync(join(dir, f), 'utf8')); out.push(...v); console.log(`${id} ${de}: ${v.length} velas`); } else console.log(`${id} ${de}: sem arquivo`);
        break;
      } catch (e) { console.log(`${id} ${de}: falha (${tent + 1}/2)`); }
    }
    a = b;
  }
  const m = new Map(out.map((v) => [v.t, v])); return [...m.values()].sort((x, y) => x.t - y.t);
}
const fim = new Date('2026-12-25T00:00:00Z'), ini = new Date(fim.getTime() - 130 * 86400000);
const c = baixar('btcusd', ini, fim);
const tFim = c[c.length - 1].t, t60 = tFim - 60 * 86400000;
console.log(`BTCUSD M5 ${c.length} velas | de ${new Date(c[0].t).toISOString()} a ${new Date(tFim).toISOString()} | janela de teste: ${new Date(t60).toISOString()} a ${new Date(tFim).toISOString()}`);

function sim(s, estr, S, U) {
  const dir = s.direcao === 'alta' ? 1 : -1, E = s.entrada, SL = s.stop, TP = s.alvo, R = s.risco, i = s.idx;
  const slHit = (x, sl) => (dir > 0 ? x.l <= sl : x.h >= sl);
  const favHit = (x, lv) => (dir > 0 ? x.h >= lv : x.l <= lv);
  const tpD = Math.abs(TP - E);
  const maxV = estr === 'trail' ? 288 : 96;
  if (slHit(c[i], SL)) return { pnl: -R - S, res: 'stop' };
  const fim = Math.min(i + maxV, c.length - 1);
  if (i + maxV > c.length - 1) return null; // em aberto no fim dos dados
  const mtm = dir * (c[fim].c - E);
  const X = typeof estr === 'number' ? estr : estr === 'parc' ? 1.5 : null;
  const trig = X !== null ? X / U + S : null;
  if (estr === 'tpsl') {
    for (let k = i + 1; k <= fim; k++) { if (slHit(c[k], SL)) return { pnl: -R - S, res: 'stop' }; if (favHit(c[k], TP)) return { pnl: tpD - S, res: 'alvo' }; }
    return { pnl: mtm - S, res: 'expirou' };
  }
  if (typeof estr === 'number') {
    const lvl = E + dir * trig;
    for (let k = i + 1; k <= fim; k++) {
      if (slHit(c[k], SL)) return { pnl: -R - S, res: 'stop' };
      if (tpD < trig && favHit(c[k], TP)) return { pnl: tpD - S, res: 'alvo' };
      if (favHit(c[k], lvl)) return { pnl: trig - S, res: 'saida' };
    }
    return { pnl: mtm - S, res: 'expirou' };
  }
  if (estr === 'trail') {
    let sl = SL, best = E;
    for (let k = i + 1; k <= fim; k++) {
      if (slHit(c[k], sl)) return { pnl: dir * (sl - E) - S, res: dir * (sl - E) > 0 ? 'trail+' : dir * (sl - E) === 0 ? 'zero' : 'stop' };
      best = dir > 0 ? Math.max(best, c[k].h) : Math.min(best, c[k].l);
      sl = dir > 0 ? Math.max(sl, best - R) : Math.min(sl, best + R);
    }
    return { pnl: mtm - S, res: 'expirou' };
  }
  if (estr === 'parc') {
    const lvl = E + dir * trig; let est = 0;
    const metade = (x) => 0.5 * (trig - S) + 0.5 * (x - S);
    for (let k = i + 1; k <= fim; k++) {
      if (est === 0) {
        if (slHit(c[k], SL)) return { pnl: -R - S, res: 'stop' };
        if (tpD < trig && favHit(c[k], TP)) return { pnl: tpD - S, res: 'alvo' };
        if (favHit(c[k], TP)) return { pnl: metade(tpD), res: 'alvo' };
        if (favHit(c[k], lvl)) est = 1;
      } else {
        if (dir > 0 ? c[k].l <= E : c[k].h >= E) return { pnl: metade(0), res: 'zero' };
        if (favHit(c[k], TP)) return { pnl: metade(tpD), res: 'alvo' };
      }
    }
    return { pnl: est === 0 ? mtm - S : metade(mtm), res: 'expirou' };
  }
}
function stats(list) {
  const v = list.map((x) => x.usd), n = v.length, tot = v.reduce((a, b) => a + b, 0);
  const g = v.filter((x) => x > 0).reduce((a, b) => a + b, 0), p = Math.abs(v.filter((x) => x < 0).reduce((a, b) => a + b, 0));
  let ac = 0, pico = 0, dd = 0; for (const x of v) { ac += x; pico = Math.max(pico, ac); dd = Math.max(dd, pico - ac); }
  return { n, ganhos: v.filter((x) => x > 0).length, tot, med: n ? tot / n : 0, pf: p ? g / p : (g ? 99 : 0), dd };
}
const ESTR = [['1 TP/SL do script', 'tpsl'], ['2 sai em US$ 1', 1], ['3 sai em US$ 2', 2], ['4 sai em US$ 3', 3], ['5 trailing 1R sem TP', 'trail'], ['6 parcial US$ 1,5 + SL na entrada', 'parc']];
function rodar(nome, S, U, filtroExtra) {
  const sn = rodarBacktest(c, { minRR: 3, spread: S, filtro: ({ t, plano }) => filtroExtra(t, plano) }).filter((s) => s.t >= t60);
  console.log(`\n### ${nome} | spread ${S} | U ${U} | sinais com RR>=3 nos 60 dias: ${sn.length} | stop medio US$ ${sn.length ? (sn.reduce((a, s) => a + s.risco, 0) / sn.length * U).toFixed(2) : '-'} | alvo medio US$ ${sn.length ? (sn.reduce((a, s) => a + s.ganho, 0) / sn.length * U).toFixed(2) : '-'}`);
  console.log('estrategia | fechadas | ganhas | total US$ | media US$/op | fator lucro | pior queda US$ | expiraram');
  for (const [rot, e] of ESTR) {
    const L = []; let exp = 0;
    for (const s of sn) { const r = sim(s, e, S, U); if (r) { L.push({ usd: r.pnl * U, t: s.t }); if (r.res === 'expirou') exp++; } }
    L.sort((a, b) => a.t - b.t); const k = stats(L);
    console.log(`${rot} | ${k.n} | ${k.ganhos} | ${k.tot.toFixed(2)} | ${k.med.toFixed(3)} | ${k.pf.toFixed(2)} | ${k.dd.toFixed(2)} | ${exp}`);
  }
}
rodar('A BTC ajustado (24h, sem limite de risco)', 25, 0.01, () => true);
rodar('A BTC ajustado (24h, sem limite de risco)', 6.4, 0.01, () => true);
rodar('B BTC com janelas do ouro', 25, 0.01, (t) => emJan(t));
rodar('C CONFIG DO OURO (janelas, spread 0,65, risco max US$ 4 com U=1)', 0.65, 1, (t, p) => emJan(t) && (p.risco + 0.65) * 1 <= 4);
process.exit(0);
