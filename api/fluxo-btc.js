// Vercel Serverless Function — /api/fluxo-btc
// Fluxo do BTC em tempo real a partir da API publica da OKX (sem chave). SOMENTE LEITURA.
// A leitura do fluxo e uma HIPOTESE de apoio: ainda NAO foi validada em backtest.
const OKX = 'https://www.okx.com';
const CT_BTC = 0.01; // BTC-USDT-SWAP: 1 contrato = 0,01 BTC

async function okx(path) {
  const r = await fetch(OKX + path, { headers: { 'user-agent': 'acess-forex/fluxo-btc' } });
  if (!r.ok) throw new Error('OKX HTTP ' + r.status + ' em ' + path.split('?')[0]);
  const j = await r.json();
  if (j.code !== '0') throw new Error('OKX code ' + j.code + ' em ' + path.split('?')[0]);
  return j.data;
}
const pegar = (p) => p.status === 'fulfilled' ? p.value : null;

export function calcular({ ticker, funding, oi, taker, liqs, oiHist }, agora = Date.now()) {
  const out = { preco: null, taker: null, funding: null, oi: null, liquidacoes: null, leitura: null };
  if (ticker && ticker[0]) out.preco = { ultimo: +ticker[0].last, abertura24h: +ticker[0].open24h, alta24h: +ticker[0].high24h, baixa24h: +ticker[0].low24h };

  // taker: [ts, sellVol, buyVol] por candle de 5 min, mais recente primeiro
  if (taker && taker.length >= 3) {
    const soma = (arr) => arr.reduce((a, x) => ({ s: a.s + +x[1], b: a.b + +x[2] }), { s: 0, b: 0 });
    const k = (n) => { const t = soma(taker.slice(0, n)); return t.b + t.s ? t.b / (t.b + t.s) : null; };
    out.taker = { compra_pct_5m: k(1), compra_pct_15m: k(3), compra_pct_1h: k(12) };
  }
  if (funding && funding[0]) out.funding = { atual_pct: +funding[0].fundingRate * 100, proximo_pct: funding[0].nextFundingRate ? +funding[0].nextFundingRate * 100 : null };
  if (oi && oi[0]) {
    out.oi = { usd: +oi[0].oiUsd, btc: +oi[0].oiCcy, var_1h_pct: null };
    // rubik open-interest-volume: [ts, oi, vol], mais recente primeiro, 5 min
    if (oiHist && oiHist.length >= 13 && +oiHist[12][1] > 0) out.oi.var_1h_pct = (+oiHist[0][1] / +oiHist[12][1] - 1) * 100;
  }
  if (liqs) {
    const acc = { long30: 0, short30: 0, long5: 0, short5: 0, n: 0 };
    for (const g of liqs) for (const d of (g.details || [])) {
      const usd = +d.sz * CT_BTC * +d.bkPx; const ts = +d.ts; const idade = (agora - ts) / 60000;
      if (idade > 30) continue; acc.n++;
      if (d.posSide === 'long') { acc.long30 += usd; if (idade <= 5) acc.long5 += usd; }
      else if (d.posSide === 'short') { acc.short30 += usd; if (idade <= 5) acc.short5 += usd; }
    }
    out.liquidacoes = { long_usd_30m: acc.long30, short_usd_30m: acc.short30, long_usd_5m: acc.long5, short_usd_5m: acc.short5, eventos_30m: acc.n };
  }

  // Leitura (hipotese): +1 pressao compradora, -1 vendedora
  const votos = []; const notas = [];
  if (out.taker && out.taker.compra_pct_15m !== null) {
    const p = out.taker.compra_pct_15m;
    if (p >= 0.55) { votos.push(1); notas.push('compradores agressivos nos ultimos 15 min'); }
    else if (p <= 0.45) { votos.push(-1); notas.push('vendedores agressivos nos ultimos 15 min'); }
    else votos.push(0);
  }
  if (out.liquidacoes) {
    const { long_usd_30m: L, short_usd_30m: S } = out.liquidacoes;
    if (L + S >= 200000) {
      if (L > 2 * S) { votos.push(-1); notas.push('longs sendo liquidados (pressao vendedora forcada)'); }
      else if (S > 2 * L) { votos.push(1); notas.push('shorts sendo liquidados (pressao compradora forcada)'); }
      else votos.push(0);
    }
  }
  if (out.funding && Math.abs(out.funding.atual_pct) >= 0.03) notas.push(out.funding.atual_pct > 0 ? 'funding alto: compradores alavancados esticados' : 'funding negativo forte: vendedores alavancados esticados');
  if (out.oi && out.oi.var_1h_pct !== null && Math.abs(out.oi.var_1h_pct) >= 1) notas.push(out.oi.var_1h_pct > 0 ? 'open interest subindo (posicoes novas entrando)' : 'open interest caindo (posicoes fechando)');
  const soma = votos.reduce((a, b) => a + b, 0);
  out.leitura = { vies: soma > 0 ? 'compra' : soma < 0 ? 'venda' : 'neutro', votos: votos.length, notas, validada: false };
  return out;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=10, stale-while-revalidate=20');
  try {
    const [ticker, funding, oi, taker, liqs, oiHist] = (await Promise.allSettled([
      okx('/api/v5/market/ticker?instId=BTC-USDT-SWAP'),
      okx('/api/v5/public/funding-rate?instId=BTC-USDT-SWAP'),
      okx('/api/v5/public/open-interest?instType=SWAP&instId=BTC-USDT-SWAP'),
      okx('/api/v5/rubik/stat/taker-volume?ccy=BTC&instType=CONTRACTS&period=5m'),
      okx('/api/v5/public/liquidation-orders?instType=SWAP&uly=BTC-USDT&state=filled'),
      okx('/api/v5/rubik/stat/contracts/open-interest-volume?ccy=BTC&period=5m')
    ])).map(pegar);
    const dados = calcular({ ticker, funding, oi, taker, liqs, oiHist });
    res.status(200).json({ timestamp: new Date().toISOString(), fonte: 'OKX (BTC-USDT perpetuo)', ...dados,
      indisponivel: Object.entries({ ticker, funding, oi, taker, liqs, oiHist }).filter(([, v]) => !v).map(([k]) => k) });
  } catch (e) {
    res.status(500).json({ error: 'Erro ao buscar fluxo', detail: e.message });
  }
}
