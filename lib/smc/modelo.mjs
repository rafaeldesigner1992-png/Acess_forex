// Modelo SMC "de manual" (sequencia ICT), tudo sem olhar o futuro:
//  1) liquidez: maximas/minimas de swing (k=5) ou do dia anterior / faixa asiatica, ainda nao tocadas;
//  2) varredura (sweep): a vela rompe o nivel e FECHA de volta dentro;
//  3) MSS/CHoCH: em ate 12 velas, uma vela de deslocamento (corpo >= 1 ATR) fecha alem do ultimo swing estrutural (k=3) do outro lado;
//  4) entrada: FVG criado no deslocamento (borda proxima ou 50%), a favor do vies, no premio (venda) ou desconto (compra) da perna;
//  5) stop alem do extremo da varredura (+0,1 ATR); alvo = proxima liquidez (swing ou nivel de sessao) com RR liquido >= minRR;
//  6) ordem limite: so vale se for tocada em ate 24 velas, sem fechar alem do stop nem atingir o alvo antes.
export function gerarSetups(c, atr, o = {}) {
  const { tipos = ['swing'], pd = true, meio = false, minRR = 3, spread = 0.3, vies = null, filtroT = null, kPool = 5, kEst = 3, maxMSS = 12, maxFill = 24, corpoMin = 1.0, fvgMin = 0.1, buf = 0.1 } = o;
  const N = c.length;
  const diag = { varreduras: 0, mss: 0, fvg: 0, premioDesconto: 0, rrOk: 0, tocadas: 0, finais: 0 };
  const dia = c.map((x) => new Date(x.t).toISOString().slice(0, 10));
  const hora = c.map((x) => new Date(x.t).getUTCHours());

  // swings estruturais (k=kEst), "conhecidos" so em j+kEst
  const swL = [], swH = [];
  const slArr = new Array(N).fill(null), shArr = new Array(N).fill(null);
  const ehSwing = (j, k, lado) => { for (let q = 1; q <= k; q++) { if (lado === 'h' ? !(c[j].h > c[j - q].h && c[j].h > c[j + q].h) : !(c[j].l < c[j - q].l && c[j].l < c[j + q].l)) return false; } return true; };
  let cSL = null, cSH = null;
  for (let i = 0; i < N; i++) {
    const j = i - kEst;
    if (j >= kEst) { if (ehSwing(j, kEst, 'l')) { swL.push({ idx: j, p: c[j].l, conf: i }); cSL = c[j].l; } if (ehSwing(j, kEst, 'h')) { swH.push({ idx: j, p: c[j].h, conf: i }); cSH = c[j].h; } }
    slArr[i] = cSL; shArr[i] = cSH;
  }
  // niveis de sessao conhecidos em cada vela: maxima/minima do dia anterior e da faixa asiatica (00-07 UTC) do dia
  const dh = new Map(), dl = new Map();
  for (let i = 0; i < N; i++) { const d = dia[i]; dh.set(d, Math.max(dh.get(d) ?? -1e9, c[i].h)); dl.set(d, Math.min(dl.get(d) ?? 1e9, c[i].l)); }
  const dias = [...dh.keys()];
  const cont = new Map(); for (const d of dia) cont.set(d, (cont.get(d) ?? 0) + 1);
  const ant = new Map(); let ultimoValido = null;
  for (const d of dias) { ant.set(d, ultimoValido); if (cont.get(d) >= 150) ultimoValido = d; } // domingo (poucas velas) nao conta como "dia anterior"
  const asH = new Array(N).fill(null), asL = new Array(N).fill(null), pdh = new Array(N).fill(null), pdl = new Array(N).fill(null);
  let dIni = 0, aH = -1e9, aL = 1e9;
  for (let i = 0; i < N; i++) {
    if (i === 0 || dia[i] !== dia[i - 1]) { dIni = i; aH = -1e9; aL = 1e9; }
    if (hora[i] < 7) { aH = Math.max(aH, c[i].h); aL = Math.min(aL, c[i].l); }
    if (hora[i] >= 7 && aH > -1e9) { asH[i] = aH; asL[i] = aL; }
    const a = ant.get(dia[i]); if (a) { pdh[i] = dh.get(a); pdl[i] = dl.get(a); }
  }

  const rrDe = (a, ent, risco) => (Math.abs(a - ent) - spread) / (risco + spread);
  let pAlto = [], pBaixo = []; // {n, tipo, idx}
  const setups = [];
  const feitos = new Set();

  function montar(s, lado) { // lado 'venda' (varreu maximas) ou 'compra' (varreu minimas)
    const venda = lado === 'venda';
    const nivEst = venda ? slArr[s] : shArr[s];
    if (nivEst === null) return;
    const extremo = venda ? c[s].h : c[s].l;
    let m = -1;
    for (let k = s + 1; k <= Math.min(N - 1, s + maxMSS); k++) {
      if (venda ? c[k].h > extremo : c[k].l < extremo) return;
      const corpo = venda ? c[k].o - c[k].c : c[k].c - c[k].o;
      if ((venda ? c[k].c < nivEst : c[k].c > nivEst) && corpo >= corpoMin * atr[k]) { m = k; break; }
    }
    if (m < 0) return;
    diag.mss++;
    let fvg = null;
    for (let a = s; a + 2 <= m; a++) {
      const gap = venda ? c[a].l - c[a + 2].h : c[a + 2].l - c[a].h;
      if (gap >= fvgMin * atr[m]) fvg = venda ? { lo: c[a + 2].h, hi: c[a].l } : { lo: c[a].h, hi: c[a + 2].l };
    }
    if (!fvg) return;
    diag.fvg++;
    const entrada = meio ? (fvg.lo + fvg.hi) / 2 : (venda ? fvg.lo : fvg.hi);
    let ext2 = venda ? 1e9 : -1e9;
    for (let k = s; k <= m; k++) ext2 = venda ? Math.min(ext2, c[k].l) : Math.max(ext2, c[k].h);
    const meioPerna = (extremo + ext2) / 2;
    if (pd && (venda ? entrada < meioPerna : entrada > meioPerna)) return;
    diag.premioDesconto++;
    const stop = venda ? extremo + buf * atr[m] : extremo - buf * atr[m];
    const risco = Math.abs(stop - entrada);
    if (!(risco > 0)) return;
    // alvos: swings estruturais conhecidos + niveis de sessao
    const cand = [];
    const lista = venda ? swL : swH;
    for (let q = lista.length - 1; q >= 0 && lista[q].idx > m - 600; q--) if (lista[q].conf <= m && (venda ? lista[q].p < entrada : lista[q].p > entrada)) cand.push(lista[q].p);
    for (const v of venda ? [pdl[m], asL[m]] : [pdh[m], asH[m]]) if (v !== null && (venda ? v < entrada : v > entrada)) cand.push(v);
    cand.sort((x, y) => (venda ? y - x : x - y));
    const alvo = cand.find((a) => rrDe(a, entrada, risco) >= minRR);
    if (alvo === undefined) return;
    diag.rrOk++;
    let f = -1;
    for (let k = m + 1; k <= Math.min(N - 1, m + maxFill); k++) {
      if (venda ? c[k].c > stop : c[k].c < stop) return;
      const tocou = venda ? c[k].h >= entrada : c[k].l <= entrada;
      if (tocou) { f = k; break; }
      if (venda ? c[k].l <= alvo : c[k].h >= alvo) return;
    }
    if (f < 0) return;
    diag.tocadas++;
    if (filtroT && !filtroT(c[f].t)) return;
    if (vies && vies(c[f].t + 300000).final !== (venda ? 'baixa' : 'alta')) return;
    diag.finais++;
    setups.push({ fill: f, dir: venda ? 'baixa' : 'alta', varredura: s, mss: m, p: { entrada, stop, alvo, risco, rr: rrDe(alvo, entrada, risco) } });
  }

  for (let s = 60; s < N; s++) {
    // niveis do dia entram como liquidez no inicio do dia / apos a faixa asiatica
    if (tipos.includes('sess')) {
      if (pdh[s] !== null && dia[s] !== dia[s - 1]) { pAlto.push({ n: pdh[s], tipo: 'sess', idx: s }); pBaixo.push({ n: pdl[s], tipo: 'sess', idx: s }); }
      if (asH[s] !== null && asH[s - 1] === null && dia[s] === dia[s - 1]) { pAlto.push({ n: asH[s], tipo: 'sess', idx: s }); pBaixo.push({ n: asL[s], tipo: 'sess', idx: s }); }
    }
    // varredura em s contra niveis que ja existiam
    let varreuAlto = false, varreuBaixo = false;
    pAlto = pAlto.filter((p) => { if (c[s].h > p.n) { if (c[s].c < p.n && tipos.includes(p.tipo)) varreuAlto = true; return false; } return s - p.idx < 600; });
    pBaixo = pBaixo.filter((p) => { if (c[s].l < p.n) { if (c[s].c > p.n && tipos.includes(p.tipo)) varreuBaixo = true; return false; } return s - p.idx < 600; });
    if (varreuAlto !== varreuBaixo && !feitos.has(s)) { feitos.add(s); diag.varreduras++; montar(s, varreuAlto ? 'venda' : 'compra'); }
    // novo swing de liquidez (k=kPool) so entra DEPOIS de conhecido
    if (tipos.includes('swing')) {
      const j = s - kPool;
      if (j >= kPool) { if (ehSwing(j, kPool, 'h')) pAlto.push({ n: c[j].h, tipo: 'swing', idx: s }); if (ehSwing(j, kPool, 'l')) pBaixo.push({ n: c[j].l, tipo: 'swing', idx: s }); }
    }
  }
  return { setups: setups.sort((a, b) => a.fill - b.fill), diag };
}
