// Vercel Serverless Function — /api/smc
// Entrega painel SMC: viés D1/H4/H1, MTF, zona, score de confluências
// Fonte de preços: Yahoo Finance (público, sem API key)

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=270, stale-while-revalidate=30');

  try {
    const smcData = await buildSmcPanel();
    res.status(200).json(smcData);
  } catch (error) {
    res.status(500).json({ error: 'Erro SMC', detail: error.message });
  }
}

// ─── BUSCADOR YAHOO FINANCE ───────────────────────────────────────────────────
async function fetchYahooOHLC(symbol, range = '5d', interval = '1h') {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=${interval}&range=${range}`;
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!r.ok) throw new Error(`Yahoo ${symbol}: ${r.status}`);
  const d = await r.json();
  const result = d?.chart?.result?.[0];
  if (!result) throw new Error(`Yahoo ${symbol}: sem dados`);

  const timestamps = result.timestamp || [];
  const q = result.indicators?.quote?.[0] || {};
  const closes  = q.close  || [];
  const highs   = q.high   || [];
  const lows    = q.low    || [];
  const opens   = q.open   || [];

  return { timestamps, closes, highs, lows, opens, meta: result.meta };
}

// ─── DETERMINA VIÉS DE UM TIMEFRAME PELO PREÇO ATUAL ────────────────────────
// Lógica simples mas robusta: EMA20 vs EMA50 do timeframe, confirmado pela vela atual
function calcBias(closes) {
  if (!closes || closes.length < 20) return 'NEUTRO';
  const valid = closes.filter(c => c != null);
  if (valid.length < 20) return 'NEUTRO';

  const ema = (arr, period) => {
    const k = 2 / (period + 1);
    let e = arr[0];
    for (let i = 1; i < arr.length; i++) e = arr[i] * k + e * (1 - k);
    return e;
  };

  const e20 = ema(valid, 20);
  const e50 = valid.length >= 50 ? ema(valid, 50) : e20 * 0.99;
  const last = valid[valid.length - 1];

  if (last > e20 && e20 > e50) return 'BULL';
  if (last < e20 && e20 < e50) return 'BEAR';
  return 'NEUTRO';
}

// ─── ZONA PREMIUM / DESCONTO (Fibonacci 50%) ─────────────────────────────────
function calcZone(highs, lows, currentPrice) {
  if (!highs?.length || !lows?.length) return { zone: 'NEUTRO', eq: null, pct: null };
  const rangeHigh = Math.max(...highs.filter(h => h != null));
  const rangeLow  = Math.min(...lows.filter(l => l != null));
  const eq = (rangeHigh + rangeLow) / 2;
  const pct = ((currentPrice - rangeLow) / (rangeHigh - rangeLow) * 100).toFixed(1);

  let zone = 'EQUILIBRIO';
  if (currentPrice > eq * 1.001) zone = 'PRÊMIO';
  else if (currentPrice < eq * 0.999) zone = 'DESCONTO';

  return { zone, eq: eq.toFixed(2), pct };
}

// ─── DETECTA FVG RECENTE (gap entre 3 velas) ─────────────────────────────────
function detectFVG(highs, lows) {
  if (!highs || highs.length < 3) return null;
  const n = highs.length;
  for (let i = n - 3; i >= Math.max(0, n - 15); i--) {
    const h1 = highs[i], l3 = lows[i + 2];
    if (h1 != null && l3 != null && l3 > h1) {
      return { type: 'BULL FVG', gap: (l3 - h1).toFixed(2) };
    }
    const l1 = lows[i], h3 = highs[i + 2];
    if (l1 != null && h3 != null && h3 < l1) {
      return { type: 'BEAR FVG', gap: (l1 - h3).toFixed(2) };
    }
  }
  return null;
}

// ─── DETECTA ORDER BLOCK (última vela oposta antes de impulso) ───────────────
function detectOB(opens, closes, highs, lows) {
  if (!opens || opens.length < 5) return null;
  const n = closes.length;
  for (let i = n - 2; i >= Math.max(0, n - 10); i--) {
    const c0 = closes[i], o0 = opens[i];
    const c1 = closes[i + 1] || closes[n - 1];
    if (o0 == null || c0 == null || c1 == null) continue;

    const isBullishCandle = c0 < o0; // vela bearish antes de impulso bullish
    const impulse = c1 - c0;
    if (isBullishCandle && impulse > 0 && Math.abs(impulse) > Math.abs(c0 - o0) * 1.5) {
      return { type: 'BULL OB', level: lows[i]?.toFixed(2), candle: i };
    }
    if (!isBullishCandle && impulse < 0 && Math.abs(impulse) > Math.abs(c0 - o0) * 1.5) {
      return { type: 'BEAR OB', level: highs[i]?.toFixed(2), candle: i };
    }
  }
  return null;
}

// ─── SWEEP DE LIQUIDEZ RECENTE ───────────────────────────────────────────────
function detectSweep(highs, lows, closes) {
  if (!highs || highs.length < 10) return null;
  const n = highs.length;
  // Verifica se a última vela rompeu uma máxima/mínima recente e reverteu
  const recentHigh = Math.max(...highs.slice(n - 10, n - 1).filter(h => h != null));
  const recentLow  = Math.min(...lows.slice(n - 10, n - 1).filter(l => l != null));
  const lastHigh   = highs[n - 1];
  const lastLow    = lows[n - 1];
  const lastClose  = closes[n - 1];

  if (lastHigh > recentHigh && lastClose < recentHigh) {
    return { type: 'SWEEP BSL', note: 'Varreu máximas e reverteu — setup SHORT' };
  }
  if (lastLow < recentLow && lastClose > recentLow) {
    return { type: 'SWEEP SSL', note: 'Varreu mínimas e reverteu — setup LONG' };
  }
  return null;
}

// ─── CONSTRUÇÃO DO PAINEL SMC ─────────────────────────────────────────────────
async function buildSmcPanel() {
  // Buscar OHLC em múltiplos timeframes para XAUUSD
  // Yahoo Finance usa GC=F (Gold Futures) como proxy de XAUUSD
  const symbol = 'GC%3DF'; // GC=F encoded

  const [d1Data, h4Data, h1Data] = await Promise.allSettled([
    fetchYahooOHLC(symbol, '60d', '1d'),   // D1
    fetchYahooOHLC(symbol, '20d', '4h'),   // H4
    fetchYahooOHLC(symbol, '5d',  '1h'),   // H1
  ]);

  // Extrair dados válidos
  const d1 = d1Data.status === 'fulfilled' ? d1Data.value : null;
  const h4 = h4Data.status === 'fulfilled' ? h4Data.value : null;
  const h1 = h1Data.status === 'fulfilled' ? h1Data.value : null;

  const currentPrice = h1?.meta?.regularMarketPrice || h1?.closes?.slice(-1)[0] || null;

  // Viés por timeframe
  const biasD1 = d1 ? calcBias(d1.closes) : 'NEUTRO';
  const biasH4 = h4 ? calcBias(h4.closes) : 'NEUTRO';
  const biasH1 = h1 ? calcBias(h1.closes) : 'NEUTRO';

  // MTF convergência
  const biasArr = [biasD1, biasH4, biasH1].filter(b => b !== 'NEUTRO');
  const bullCount = biasArr.filter(b => b === 'BULL').length;
  const bearCount = biasArr.filter(b => b === 'BEAR').length;
  let mtf = 'DIVERGENTE';
  if (bullCount === 3) mtf = 'CONVERGENTE BULL';
  else if (bearCount === 3) mtf = 'CONVERGENTE BEAR';
  else if (bullCount === 2) mtf = 'MAIORIA BULL';
  else if (bearCount === 2) mtf = 'MAIORIA BEAR';

  // Zona Premium/Desconto (usando range D1 dos últimos 20 dias)
  const zoneData = d1 && currentPrice
    ? calcZone(d1.highs.slice(-20), d1.lows.slice(-20), currentPrice)
    : { zone: 'NEUTRO', eq: null, pct: null };

  // Confluências SMC (H1)
  const fvg   = h1 ? detectFVG(h1.highs, h1.lows) : null;
  const ob    = h1 ? detectOB(h1.opens, h1.closes, h1.highs, h1.lows) : null;
  const sweep = h1 ? detectSweep(h1.highs, h1.lows, h1.closes) : null;

  // Score de confluências
  let scoreLong = 0, scoreShort = 0;
  const confluencias = [];

  // Viés macro (pesos maiores)
  if (biasD1 === 'BULL') { scoreLong += 2; confluencias.push('D1 BULL'); }
  if (biasD1 === 'BEAR') { scoreShort += 2; confluencias.push('D1 BEAR'); }
  if (biasH4 === 'BULL') { scoreLong++; confluencias.push('H4 BULL'); }
  if (biasH4 === 'BEAR') { scoreShort++; confluencias.push('H4 BEAR'); }
  if (biasH1 === 'BULL') { scoreLong++; confluencias.push('H1 BULL'); }
  if (biasH1 === 'BEAR') { scoreShort++; confluencias.push('H1 BEAR'); }

  // Zona
  if (zoneData.zone === 'DESCONTO') { scoreLong++; confluencias.push('ZONA DESCONTO'); }
  if (zoneData.zone === 'PRÊMIO')   { scoreShort++; confluencias.push('ZONA PRÊMIO'); }

  // FVG
  if (fvg?.type === 'BULL FVG') { scoreLong++; confluencias.push('BULL FVG'); }
  if (fvg?.type === 'BEAR FVG') { scoreShort++; confluencias.push('BEAR FVG'); }

  // OB
  if (ob?.type === 'BULL OB') { scoreLong++; confluencias.push('BULL OB'); }
  if (ob?.type === 'BEAR OB') { scoreShort++; confluencias.push('BEAR OB'); }

  // Sweep
  if (sweep?.type === 'SWEEP SSL') { scoreLong++; confluencias.push('SWEEP SSL → LONG'); }
  if (sweep?.type === 'SWEEP BSL') { scoreShort++; confluencias.push('SWEEP BSL → SHORT'); }

  const totalMax = 9;

  // Viés resultante SMC
  let viésSMC = 'NEUTRO';
  if (scoreLong > scoreShort && scoreLong >= 3) viésSMC = 'LONG';
  else if (scoreShort > scoreLong && scoreShort >= 3) viésSMC = 'SHORT';

  // Alvo estimado (H1 swing high/low)
  let alvo = null;
  if (h1 && currentPrice) {
    const recentHighs = h1.highs.filter(h => h != null).slice(-20);
    const recentLows  = h1.lows.filter(l => l != null).slice(-20);
    if (viésSMC === 'LONG') {
      alvo = Math.max(...recentHighs).toFixed(2);
    } else if (viésSMC === 'SHORT') {
      alvo = Math.min(...recentLows).toFixed(2);
    }
  }

  return {
    timestamp: new Date().toISOString(),
    price: currentPrice ? currentPrice.toFixed(2) : null,
    timeframes: {
      D1: biasD1,
      H4: biasH4,
      H1: biasH1,
    },
    mtf,
    zone: zoneData,
    confluencias: {
      fvg,
      ob,
      sweep,
      lista: confluencias,
      scoreLong,
      scoreShort,
      totalMax,
    },
    viesSMC: viésSMC,
    alvo,
  };
}
