// Metodo do video "Faco Scalping Como Se Fosse Idiota" (BELIKETHEALGO), implementado como regras mecanicas, sem olhar o futuro:
//  1) horarios: so as 2 h de abertura de Londres (08:00-10:00 Londres) e 2,5 h de Nova York (08:00-10:30 Nova York); o sweep e o preenchimento acontecem dentro da sessao;
//  2) liquidez: maximas e minimas de swing em H1 e H4 (k=3) ainda nao rompidas;
//  3) sweep: a vela M5 rompe o nivel e FECHA de volta dentro (venda acima de maximas, compra abaixo de minimas);
//  4) confirmacao: mudanca de estrutura = fechamento alem do ultimo swing (k=3) do impulso anterior (sem exigir corpo grande) e FVG ainda nao tocado, o mais recente;
//  5) entrada: ordem limite na borda do FVG; stop alem do extremo do sweep (+0,1 ATR); TP fixo em 2R liquido de spread.
import { resample } from '../candles.mjs';
import { partesLocais } from '../sessions.mjs';

export function gerarSetupsMetodo(c, atr, o = {}) {
  const { spread = 0.3, sessoes = true, meio = false, vies = null, kHTF = 3, kEst = 3, maxMSS = 24, maxFVGdepois = 12, maxFill = 24, fvgMin = 0.1, buf = 0.1, alvoRR = 2 } = o;
  const N = c.length;
  const diag = { sweeps: 0, choch: 0, fvg: 0, tocadas: 0, finais: 0 };
  const em = c.map((x) => {
    if (!sessoes) return true;
    const l = partesLocais(x.t, 'Europe/London'), n = partesLocais(x.t, 'America/New_York');
    return (l.dia <= 5 && l.minutos >= 480 && l.minutos < 600) || (n.dia <= 5 && n.minutos >= 480 && n.minutos < 630);
  });

  // pools de liquidez de H1/H4: entram no M5 so depois de CONFIRMADOS (k barras fechadas depois do pivo)
  const eventos = []; // {conf(ms), n, lado}
  for (const tf of [60, 240]) {
    const b = resample(c, tf);
    for (let j = kHTF; j + kHTF < b.length; j++) {
      let alto = true, baixo = true;
      for (let q = 1; q <= kHTF; q++) { if (!(b[j].h > b[j - q].h && b[j].h > b[j + q].h)) alto = false; if (!(b[j].l < b[j - q].l && b[j].l < b[j + q].l)) baixo = false; }
      const conf = b[j + kHTF].t + tf * 60000;
      if (alto) eventos.push({ conf, n: b[j].h, lado: 'alto' });
      if (baixo) eventos.push({ conf, n: b[j].l, lado: 'baixo' });
    }
  }
  eventos.sort((a, b) => a.conf - b.conf);

  // swings estruturais M5 (k=kEst), conhecidos so em j+kEst
  const slArr = new Array(N).fill(null), shArr = new Array(N).fill(null);
  let cSL = null, cSH = null;
  const ehSw = (j, k, lado) => { for (let q = 1; q <= k; q++) { if (lado === 'h' ? !(c[j].h > c[j - q].h && c[j].h > c[j + q].h) : !(c[j].l < c[j - q].l && c[j].l < c[j + q].l)) return false; } return true; };
  for (let i = 0; i < N; i++) { const j = i - kEst; if (j >= kEst) { if (ehSw(j, kEst, 'l')) cSL = c[j].l; if (ehSw(j, kEst, 'h')) cSH = c[j].h; } slArr[i] = cSL; shArr[i] = cSH; }

  const rr2 = (ent, risco) => alvoRR * (risco + spread) + spread;
  const setups = []; let pAlto = [], pBaixo = []; let ev = 0;

  function montar(s, venda) {
    const nivEst = venda ? slArr[s] : shArr[s];
    if (nivEst === null) return;
    const extremo = venda ? c[s].h : c[s].l;
    let m = -1;
    for (let k = s + 1; k <= Math.min(N - 1, s + maxMSS); k++) {
      if (venda ? c[k].h > extremo : c[k].l < extremo) return;
      if (venda ? c[k].c < nivEst : c[k].c > nivEst) { m = k; break; }
    }
    if (m < 0) return;
    diag.choch++;
    // FVG nao tocado: o mais recente ate m; se nao houver, o primeiro que se forme logo depois
    const fvgEm = (a) => { const gap = venda ? c[a].l - c[a + 2].h : c[a + 2].l - c[a].h; if (!(gap >= fvgMin * atr[a + 2])) return null; return venda ? { lo: c[a + 2].h, hi: c[a].l } : { lo: c[a].h, hi: c[a + 2].l }; };
    const intacto = (f, a, ate) => { for (let k = a + 3; k <= ate; k++) if (venda ? c[k].h >= f.lo : c[k].l <= f.hi) return false; return true; };
    let fvg = null, tc = m;
    for (let a = m - 2; a >= s; a--) { const f = fvgEm(a); if (f && intacto(f, a, m)) { fvg = f; break; } }
    if (!fvg) { for (let n = m + 1; n <= Math.min(N - 1, m + maxFVGdepois); n++) { const f = fvgEm(n - 2); if (f && n - 2 >= s) { fvg = f; tc = n; break; } } }
    if (!fvg) return;
    diag.fvg++;
    const entrada = meio ? (fvg.lo + fvg.hi) / 2 : (venda ? fvg.lo : fvg.hi);
    const stop = venda ? extremo + buf * atr[m] : extremo - buf * atr[m];
    const risco = Math.abs(stop - entrada);
    if (!(risco > 0)) return;
    const g = rr2(entrada, risco);
    const alvo = venda ? entrada - g : entrada + g;
    let f = -1;
    for (let k = tc + 1; k <= Math.min(N - 1, tc + maxFill); k++) {
      if (venda ? c[k].c > stop : c[k].c < stop) return;
      if (venda ? c[k].h >= entrada : c[k].l <= entrada) { f = k; break; }
      if (venda ? c[k].l <= alvo : c[k].h >= alvo) return;
    }
    if (f < 0) return;
    diag.tocadas++;
    if (!em[f]) return;
    if (vies && vies(c[f].t + 300000).final !== (venda ? 'baixa' : 'alta')) return;
    diag.finais++;
    setups.push({ fill: f, dir: venda ? 'baixa' : 'alta', p: { entrada, stop, alvo, risco, rr: alvoRR } });
  }

  for (let s = 60; s < N; s++) {
    while (ev < eventos.length && eventos[ev].conf <= c[s].t) { (eventos[ev].lado === 'alto' ? pAlto : pBaixo).push({ n: eventos[ev].n }); ev++; }
    let sAlto = false, sBaixo = false;
    pAlto = pAlto.filter((p) => { if (c[s].h > p.n) { if (c[s].c < p.n) sAlto = true; return false; } return true; });
    pBaixo = pBaixo.filter((p) => { if (c[s].l < p.n) { if (c[s].c > p.n) sBaixo = true; return false; } return true; });
    if (pAlto.length > 400) pAlto = pAlto.slice(-200);
    if (pBaixo.length > 400) pBaixo = pBaixo.slice(-200);
    if (sAlto !== sBaixo && em[s]) { diag.sweeps++; montar(s, sAlto); }
  }
  return { setups: setups.sort((a, b) => a.fill - b.fill), diag };
}
