// Quebra de estrutura (M1, pivo de 3 velas) em horarios fixos. REGRAS FIXADAS ANTES DE VER O RESULTADO.
// Ouro: 07:00-11:30 de Brasilia. US30: 1a hora apos 09:30 de Nova York. JP225: 1a hora apos 09:00 de Toquio.
// Entrada na abertura da vela seguinte ao fechamento que rompe. Stop no ultimo pivo oposto. Alvo 1,3 ou 2 vezes o risco.
// 1 posicao, para apos 2 perdas no dia, sai no maximo em 24h. Variantes: toda quebra | so a favor da EMA20/50 do H1.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
const DIA = 86400000, FIM = Date.parse('2026-12-25T00:00:00Z'), MEIO = FIM - 365 * DIA, INI = FIM - 730 * DIA;
function baixar(id) {
  const m = new Map();
  for (let a = INI - 20 * DIA; a < FIM; a += 30 * DIA) {
    const b = Math.min(a + 30 * DIA, FIM), de = new Date(a).toISOString().slice(0, 10), ate = new Date(b).toISOString().slice(0, 10); let ok = false;
    for (let t = 0; t < 3 && !ok; t++) { try { const dir = mkdtempSync(join(tmpdir(), 'duka-')); execFileSync('npx', ['--yes', 'dukascopy-node', '-i', id, '-from', de, '-to', ate, '-t', 'm1', '-f', 'csv', '-dir', dir], { stdio: 'ignore', timeout: 600000 }); const f = readdirSync(dir).find((x) => x.endsWith('.csv')); if (f) { for (const l of readFileSync(join(dir, f), 'utf8').trim().split(/\r?\n/).slice(1)) { const p = l.split(','); m.set(+p[0], { t: +p[0], o: +p[1], h: +p[2], l: +p[3], c: +p[4] }); } ok = true; } } catch { console.log(`${id} ${de}: falha ${t + 1}/3`); } }
    if (!ok) throw new Error(`sem dados ${id} ${de}`);
  }
  return [...m.values()].sort((x, y) => x.t - y.t);
}
const relogio = (tz) => { const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); return (ms) => { const [h, mi] = f.format(ms).split(':').map(Number); return h * 60 + mi; }; };
function rodar(nome, id, spread, folga, tz, de, ate) {
  const m5 = baixar(id), hora = relogio(tz), dentro = (ms) => { const x = hora(ms); return x >= de && x < ate; };
  console.log(`RES ${nome} | ${m5.length} velas M1`);
  // tendencia H1
  const h1 = []; for (const v of m5) { const k = Math.floor(v.t / 3600000) * 3600000; const b = h1.at(-1); if (!b || b.t !== k) h1.push({ t: k, c: v.c }); else b.c = v.c; }
  const ema = (n) => { const q = 2 / (n + 1); let e = h1[0].c; return h1.map((x, i) => (e = i ? x.c * q + e * (1 - q) : x.c)); };
  const e20 = ema(20), e50 = ema(50); let ih = 0;
  const sinais = []; let alto = null, baixo = null, ultA = null, ultB = null;
  for (let i = 6; i < m5.length - 1; i++) {
    const p = m5[i - 3]; let ph = true, pl = true;
    for (let j = i - 6; j <= i; j++) { if (j === i - 3) continue; if (!(p.h > m5[j].h)) ph = false; if (!(p.l < m5[j].l)) pl = false; }
    if (ph) { alto = p.h; ultA = p.h; } if (pl) { baixo = p.l; ultB = p.l; }
    const x = m5[i], agora = x.t + 60000;
    while (ih + 1 < h1.length && h1[ih + 1].t + 3600000 <= agora) ih++;
    const tend = x.c > e20[ih] && e20[ih] > e50[ih] ? 1 : x.c < e20[ih] && e20[ih] < e50[ih] ? -1 : 0;
    let d = 0; if (alto !== null && x.c > alto) { d = 1; alto = null; } else if (baixo !== null && x.c < baixo) { d = -1; baixo = null; }
    if (!d || x.t < INI || !dentro(m5[i + 1].t)) continue;
    const ref = d > 0 ? ultB : ultA; if (ref === null) continue;
    sinais.push({ i: i + 1, d, stop: ref - d * folga, tend });
  }
  const simular = (lista, rr, sp) => {
    const ops = []; let livre = 0, dia = '', perdas = 0;
    for (const s of lista) {
      if (s.i < livre) continue; const hoje = new Date(m5[s.i].t).toISOString().slice(0, 10); if (hoje !== dia) { dia = hoje; perdas = 0; } if (perdas >= 2) continue;
      const ent = m5[s.i].o, dist = (ent - s.stop) * s.d; if (dist <= 2 * sp) continue;
      const risco = dist + sp, alvo = ent + s.d * (rr * risco + sp); let r = null, k = s.i;
      for (; k < Math.min(s.i + 1440, m5.length); k++) { const v = m5[k]; if (s.d > 0 ? v.l <= s.stop : v.h >= s.stop) { r = -1; break; } if (s.d > 0 ? v.h >= alvo : v.l <= alvo) { r = rr; break; } }
      if (r === null) { if (s.i + 1440 > m5.length) continue; k = s.i + 287; r = ((m5[k].c - ent) * s.d - sp) / risco; }
      if (r < 0) perdas++; livre = k + 1; ops.push({ t: m5[s.i].t, r, dist });
    }
    return ops;
  };
  const est = (o) => { let b = 1, topo = 1, dd = 0, w = 0, R = 0; for (const x of o) { b *= 1 + 0.02 * x.r; topo = Math.max(topo, b); dd = Math.max(dd, 1 - b / topo); if (x.r > 0) w++; R += x.r; } return { n: o.length, acerto: o.length ? (100 * w) / o.length : 0, R, saldo: (7000 * b).toFixed(0), dd: (100 * dd).toFixed(0) }; };
  let sem = 991; const rnd = () => (sem = (sem * 48271) % 2147483647) / 2147483647;
  const pool = []; for (let i = 60; i < m5.length; i++) if (m5[i].t >= INI && dentro(m5[i].t)) pool.push(i);
  for (const [v, lista] of [['toda quebra', sinais], ['a favor do H1', sinais.filter((s) => s.tend === s.d)]]) for (const rr of [1.3, 2]) {
    for (const [ano, a, b] of [['ultimo ano', MEIO, FIM], ['ano anterior', INI, MEIO]]) {
      const doAno = lista.filter((s) => m5[s.i].t >= a && m5[s.i].t < b), ops = simular(doAno, rr, spread), e = est(ops), e2 = est(simular(doAno, rr, spread * 2));
      const po = pool.filter((i) => m5[i].t >= a && m5[i].t < b), base = doAno.map((s) => (m5[s.i].o - s.stop) * s.d), ctl = [];
      for (let k = 0; k < 200; k++) { const l = base.map((dist) => { const i = po[Math.floor(rnd() * po.length)], d = rnd() < 0.5 ? 1 : -1; return { i, d, stop: m5[i].o - d * dist }; }).sort((x, y) => x.i - y.i); const c = simular(l, rr, spread); ctl.push(c.length ? c.reduce((s, x) => s + x.r, 0) / c.length : 0); }
      const medio = e.n ? e.R / e.n : 0;
      console.log(`RES ${nome} | ${v} | alvo ${rr} | ${ano} | n ${e.n} acerto ${e.acerto.toFixed(1)}% (empate ${(100 / (1 + rr)).toFixed(1)}%) R ${e.R.toFixed(1)} | R$ 7000 -> ${e.saldo} queda ${e.dd}% | spread2x R ${e2.R.toFixed(1)} | acima de ${(100 * ctl.filter((x) => x < medio).length / 200).toFixed(0)}% do sorteio`);
    }
  }
}
rodar('OURO 07h-11h30', 'xauusd', 0.3, 0.5, 'America/Sao_Paulo', 420, 690);
rodar('US30 abertura', 'usa30idxusd', 3, 2, 'America/New_York', 570, 630);
rodar('JP225 abertura', 'jpnidxjpy', 10, 5, 'Asia/Tokyo', 540, 600);
