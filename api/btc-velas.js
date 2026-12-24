// Vercel Serverless Function — /api/btc-velas?tf=5
// Velas do BTC (OKX, perpetuo BTC-USDT) para o grafico da pagina BTC. SOMENTE LEITURA, sem chave.
const OKX = 'https://www.okx.com';
const TFS = { 1: '1m', 5: '5m', 15: '15m' };

// linhas da OKX: [ts_ms, o, h, l, c, vol_contratos, vol_btc, vol_usd, confirmado], mais recente primeiro
export function normalizar(linhas) {
  const m = new Map();
  for (const x of linhas || []) m.set(+x[0], { t: Math.floor(+x[0] / 1000), o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[6], fechada: x[8] === '1' });
  return [...m.values()].filter((x) => [x.o, x.h, x.l, x.c].every(Number.isFinite)).sort((a, b) => a.t - b.t);
}

async function okx(path) {
  const r = await fetch(OKX + path, { headers: { 'user-agent': 'acess-forex/btc-velas' } });
  if (!r.ok) throw new Error('OKX HTTP ' + r.status);
  const j = await r.json();
  if (j.code !== '0') throw new Error('OKX code ' + j.code);
  return j.data;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=3, stale-while-revalidate=10');
  const tf = Number(req.query?.tf || 5), bar = TFS[tf];
  if (!bar) return res.status(400).json({ error: 'tf deve ser 1, 5 ou 15' });
  try {
    const base = `/api/v5/market/candles?instId=BTC-USDT-SWAP&bar=${bar}&limit=300`;
    const p1 = await okx(base);
    let todas = p1;
    if (p1.length) { try { todas = p1.concat(await okx(base + '&after=' + p1[p1.length - 1][0])); } catch { /* segunda pagina e opcional */ } }
    res.status(200).json({ timestamp: new Date().toISOString(), fonte: 'OKX (BTC-USDT perpetuo)', tf, velas: normalizar(todas) });
  } catch (e) {
    res.status(500).json({ error: 'Erro ao buscar velas', detail: e.message });
  }
}
