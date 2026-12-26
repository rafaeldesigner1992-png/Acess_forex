// Regra enviada pelo usuario. BTCUSD M1: varredura da maxima/minima de 30 velas (pavio passa e fecha de volta), compra na minima e vende na maxima.
// Stop 1,5x ATR14, alvo 2x ATR14, fecha (e inverte) no sinal contrario, stop vai para a entrada apos andar 0,5x o stop (vale a partir da vela seguinte).
// Lote 0,15 (US$ 0,15 por ponto), 1 posicao, para de abrir apos perder US$ 30 no dia, 24h. Spread 6,4. Empate na vela: stop.
// Uso: node btc-sweep30.mjs <ano>  (o ano N vai de 25/12/N-1 a 24/12/N)
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
const ANO = Number(process.argv[2]), DIA = 86400000, INI = Date.parse(`${ANO - 1}-12-25T00:00:00Z`), FIM = Date.parse(`${ANO}-12-25T00:00:00Z`), LOTE = 0.15, BANCA = 7000 / 5.667;
const m = new Map();
for (let a = INI - 2 * DIA; a < FIM; a += 15 * DIA) {
  const b = Math.min(a + 15 * DIA, FIM), de = new Date(a).toISOString().slice(0, 10), ate = new Date(b).toISOString().slice(0, 10); let ok = false;
  for (let t = 0; t < 3 && !ok; t++) { try { const dir = mkdtempSync(join(tmpdir(), 'duka-')); execFileSync('npx', ['--yes', 'dukascopy-node', '-i', 'btcusd', '-from', de, '-to', ate, '-t', 'm1', '-f', 'csv', '-dir', dir], { stdio: 'ignore', timeout: 600000 }); const f = readdirSync(dir).find((x) => x.endsWith('.csv')); if (f) { for (const l of readFileSync(join(dir, f), 'utf8').trim().split(/\r?\n/).slice(1)) { const p = l.split(','); m.set(+p[0], { t: +p[0], o: +p[1], h: +p[2], l: +p[3], c: +p[4] }); } ok = true; } } catch { console.log(`${de}: falha ${t + 1}/3`); } }
  if (!ok) throw new Error(`sem dados ${de}`);
}
const c = [...m.values()].sort((x, y) => x.t - y.t);
const atr = new Array(c.length).fill(0); { let a = c[0].h - c[0].l; for (let i = 1; i < c.length; i++) { const tr = Math.max(c[i].h - c[i].l, Math.abs(c[i].h - c[i - 1].c), Math.abs(c[i].l - c[i - 1].c)); a = (a * 13 + tr) / 14; atr[i] = a; } }
const sinal = new Int8Array(c.length);
for (let i = 30; i < c.length; i++) {
  let max = -Infinity, min = Infinity; for (let j = i - 30; j < i; j++) { if (c[j].h > max) max = c[j].h; if (c[j].l < min) min = c[j].l; }
  const compra = c[i].l < min && c[i].c > min, venda = c[i].h > max && c[i].c < max;
  sinal[i] = compra && !venda ? 1 : venda && !compra ? -1 : 0;
}
function rodar(sp) {
  let pos = null, total = 0, dia = '', doDia = 0, n = 0, g = 0, z = 0, p = 0, ganho = 0, perda = 0, topo = 0, dd = 0, zerou = null; const dias = new Set(), travados = new Set(), motivos = { stop: 0, alvo: 0, entrada: 0, contrario: 0 };
  const fechar = (preco, motivo, quando) => {
    const usd = (preco - pos.ent) * pos.d * LOTE; total += usd; doDia += usd; n++; motivos[motivo]++;
    if (usd > 0.005) { g++; ganho += usd; } else if (usd < -0.005) { p++; perda -= usd; } else z++;
    topo = Math.max(topo, total); dd = Math.max(dd, topo - total); if (!zerou && BANCA + total <= 0) zerou = { data: new Date(quando).toISOString().slice(0, 10), n }; pos = null;
  };
  for (let i = 31; i < c.length; i++) {
    const v = c[i]; if (v.t < INI) continue;
    const hoje = new Date(v.t).toISOString().slice(0, 10); if (hoje !== dia) { dia = hoje; doDia = 0; dias.add(hoje); }
    const s = sinal[i - 1];
    // na abertura: sinal contrario fecha
    if (pos && s && s !== pos.d) fechar(pos.d > 0 ? v.o : v.o + sp, 'contrario', v.t);
    if (!pos && s) {
      if (doDia <= -30) travados.add(hoje);
      else { const ent = s > 0 ? v.o + sp : v.o, a = atr[i - 1]; pos = { d: s, ent, sl: ent - s * 1.5 * a, tp: ent + s * 2 * a, gatilho: ent + s * 0.75 * a, be: false }; }
    }
    if (!pos) continue;
    // compra sai no bid (grafico); venda sai no ask (grafico + spread)
    const alto = pos.d > 0 ? v.h : v.h + sp, baixo = pos.d > 0 ? v.l : v.l + sp, abre = pos.d > 0 ? v.o : v.o + sp;
    if (pos.d > 0 ? baixo <= pos.sl : alto >= pos.sl) fechar((pos.d > 0 ? abre < pos.sl : abre > pos.sl) ? abre : pos.sl, pos.be ? 'entrada' : 'stop', v.t);
    else if (pos.d > 0 ? alto >= pos.tp : baixo <= pos.tp) fechar(pos.tp, 'alvo', v.t);
    else if (!pos.be && (pos.d > 0 ? alto >= pos.gatilho : baixo <= pos.gatilho)) { pos.be = true; pos.sl = pos.ent; }
  }
  return { n, g, z, p, total, dd, zerou, pf: perda ? ganho / perda : 0, medioG: g ? ganho / g : 0, medioP: p ? perda / p : 0, motivos, dias: dias.size, travados: travados.size };
}
const brl = (x) => (x * 5.667).toFixed(0), f = (x) => x.toFixed(2);
const atrs = atr.filter((_, i) => c[i].t >= INI).sort((a, b) => a - b);
console.log(`RES ${ANO} | velas ${c.length} | ATR mediano ${f(atrs[atrs.length >> 1])} pontos | stop tipico US$ ${f(atrs[atrs.length >> 1] * 1.5 * LOTE)} | custo do spread por operacao US$ ${f(6.4 * LOTE)}`);
for (const sp of [6.4, 0]) {
  const r = rodar(sp);
  console.log(`RES ${ANO} | spread ${sp} | n ${r.n} (${f(r.n / r.dias)}/dia) ganhos ${(100 * r.g / r.n).toFixed(1)}% zero ${(100 * r.z / r.n).toFixed(1)}% perdas ${(100 * r.p / r.n).toFixed(1)}% | ganho medio ${f(r.medioG)} perda media ${f(r.medioP)} PF ${f(r.pf)} | total US$ ${r.total.toFixed(0)} (R$ ${brl(r.total)}) queda US$ ${r.dd.toFixed(0)} | dias travados ${r.travados}/${r.dias} | ${r.zerou ? `R$ 7000 zera em ${r.zerou.data} apos ${r.zerou.n} operacoes` : 'nao zera'} | saidas stop ${r.motivos.stop} alvo ${r.motivos.alvo} entrada ${r.motivos.entrada} contrario ${r.motivos.contrario}`);
}
