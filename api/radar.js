// Vercel Serverless Function — /api/radar
// Variáveis de ambiente necessárias:
//   GOLD_API_KEY  → goldapi.io
//   GITHUB_TOKEN  → Personal Access Token (read:repo)
//   GITHUB_REPO   → ex: "rafaeldesigner1992-png/Acess_forex"

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=270, stale-while-revalidate=30');

  try {
    const [priceData, sessionData, calendarData, biasData] = await Promise.allSettled([
      fetchGoldPrice(),
      getSessionStatus(),
      fetchCalendar(),
      fetchBias()
    ]);

    const session  = sessionData.status  === 'fulfilled' ? sessionData.value  : getSessionFallback();
    const price    = priceData.status    === 'fulfilled' ? priceData.value    : null;
    const calendar = calendarData.status === 'fulfilled' ? calendarData.value : [];
    const bias     = biasData.status     === 'fulfilled' ? biasData.value     : null;

    const semaphore = calculateSemaphore({ session, calendar });

    res.status(200).json({
      timestamp: new Date().toISOString(),
      price,
      session,
      calendar,
      bias,
      semaphore
    });
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar dados', detail: error.message });
  }
}

// ─── GOLD PRICE ───────────────────────────────────────────────────────────────
async function fetchGoldPrice() {
  const apiKey = process.env.GOLD_API_KEY;
  if (!apiKey) return null;

  const r = await fetch('https://www.goldapi.io/api/XAU/USD', {
    headers: { 'x-access-token': apiKey, 'Content-Type': 'application/json' }
  });
  if (!r.ok) throw new Error(`GoldAPI: ${r.status}`);
  const d = await r.json();
  return {
    price:      d.price,
    change_pct: d.ch_percent,
    high_day:   d.high_price,
    low_day:    d.low_price,
    open_price: d.open_price,
    adr:        d.high_price && d.low_price ? (d.high_price - d.low_price).toFixed(2) : null,
    source:     'goldapi.io'
  };
}

// ─── CALENDÁRIO ECONÔMICO (Fair Economy — feed público do Forex Factory) ──────
async function fetchCalendar() {
  // Feed público JSON usado pelo Forex Factory — sem API key, sem custo
  const today = new Date();
  // Formato requerido: MMddYYYY
  const pad = n => String(n).padStart(2, '0');
  const dateStr = `${pad(today.getMonth() + 1)}${pad(today.getDate())}${today.getFullYear()}`;

  const url = `https://nfs.faireconomy.media/ff_calendar_thisweek.json?version=${dateStr}`;

  const r = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; radar-xauusd/1.0)' }
  });
  if (!r.ok) throw new Error(`Calendar: ${r.status}`);

  const events = await r.json();

  // Filtrar: apenas USD, alta + média importância, hoje
  const todayStr = today.toISOString().split('T')[0]; // YYYY-MM-DD

  return events
    .filter(e => {
      const eDate = e.date ? e.date.split('T')[0] : '';
      const isToday = eDate === todayStr;
      const isUSD = e.country === 'USD';
      const isHighMed = e.impact === 'High' || e.impact === 'Medium';
      return isToday && isUSD && isHighMed;
    })
    .map(e => ({
      time:     e.date,
      title:    e.title,
      impact:   e.impact,
      forecast: e.forecast,
      previous: e.previous,
      actual:   e.actual || null,
      isRed:    e.impact === 'High'
    }))
    .sort((a, b) => new Date(a.time) - new Date(b.time));
}

// ─── VIÉS DXY + US10Y → XAUUSD ───────────────────────────────────────────────
async function fetchBias() {
  // Tabela de viés conforme 01-diretivas/vies-e-regime.md
  // DXY e US10Y via Yahoo Finance (público, sem key)
  const [dxy, us10y] = await Promise.allSettled([
    fetchYahoo('DX-Y.NYB'),   // DXY Index
    fetchYahoo('%5ETNX')      // US10Y (TNX)
  ]);

  const dxyData   = dxy.status   === 'fulfilled' ? dxy.value   : null;
  const us10yData = us10y.status === 'fulfilled' ? us10y.value : null;

  // Determinar direção
  const dxyDir   = dxyData   ? (dxyData.change_pct   >= 0 ? 'alta' : 'queda') : null;
  const us10yDir = us10yData ? (us10yData.change_pct >= 0 ? 'alta' : 'queda') : null;

  // Tabela DXY × US10Y → XAUUSD (do arquivo vies-e-regime.md)
  const biasTable = {
    'alta-queda':  { vies: '🟢 COMPRA',    forca: 'Forte',  motivo: 'DXY cai + US10Y cai → ouro sobe' },
    'queda-alta':  { vies: '🔴 VENDA',     forca: 'Forte',  motivo: 'DXY sobe + US10Y sobe → ouro cai' },
    'queda-queda': { vies: '🟢 COMPRA',    forca: 'Médio',  motivo: 'DXY cai + US10Y sobe → ouro levemente comprador' },
    'alta-alta':   { vies: '🟡 NEUTRO',    forca: 'Fraco',  motivo: 'Divergência: aguardar confirmação estrutural' },
  };

  const key = dxyDir && us10yDir ? `${dxyDir}-${us10yDir}` : null;
  const resultado = key ? biasTable[key] : null;

  return {
    dxy:    dxyData,
    us10y:  us10yData,
    vies_xauusd: resultado ? resultado.vies  : '⚪ AGUARDANDO DADOS',
    forca:       resultado ? resultado.forca : '-',
    motivo:      resultado ? resultado.motivo : 'Dados DXY/US10Y indisponíveis',
    regime:      getRegime(dxyDir, us10yDir)
  };
}

async function fetchYahoo(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=2d`;
  const r = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' }
  });
  if (!r.ok) throw new Error(`Yahoo ${symbol}: ${r.status}`);
  const d = await r.json();
  const meta = d?.chart?.result?.[0]?.meta;
  if (!meta) throw new Error(`Yahoo ${symbol}: sem dados`);

  const price      = meta.regularMarketPrice;
  const prevClose  = meta.chartPreviousClose || meta.previousClose;
  const change_pct = prevClose ? ((price - prevClose) / prevClose * 100) : 0;

  return { price: price?.toFixed(3), change_pct: change_pct?.toFixed(2), symbol };
}

function getRegime(dxyDir, us10yDir) {
  if (!dxyDir || !us10yDir) return 'Dados insuficientes';
  if (dxyDir === 'queda' && us10yDir === 'queda') return 'Risk-ON Puro — ouro estruturalmente comprador';
  if (dxyDir === 'alta'  && us10yDir === 'alta')  return 'Risk-OFF / Choque — aguardar estrutura H4';
  if (dxyDir === 'queda' && us10yDir === 'alta')  return 'Misto Comprador — confirmar displacement M15';
  if (dxyDir === 'alta'  && us10yDir === 'queda') return 'Misto Vendedor — confirmar BOS H1';
  return 'Indefinido';
}

// ─── STATUS DA SESSÃO ─────────────────────────────────────────────────────────
function getSessionStatus() {
  const now = new Date();
  const brasiliaOffset = -3 * 60;
  const utcMinutes = now.getTime() / 60000 + now.getTimezoneOffset();
  const brt = new Date((utcMinutes + brasiliaOffset) * 60000);

  const hour = brt.getHours();
  const minute = brt.getMinutes();
  const t = hour + minute / 60;

  let session = '', isOperational = false, warning = null;

  if (t >= 5 && t < 8) {
    session = '🌅 Abertura Londres'; warning = 'Monitorar — sem entrada ainda';
  } else if (t >= 8 && t < 9) {
    session = '⏳ Pré-abertura NY'; warning = 'Aguardar overlap às 09h00';
  } else if (t >= 9 && t < 12.5) {
    session = '🏆 Overlap NY + Londres';
    isOperational = true;
    if ((hour === 7 && minute >= 25 && minute <= 35) || (hour === 12 && minute <= 10))
      warning = '⚠️ Fixing LBMA ativo — cuidado com pico súbito';
    if (hour === 10 && minute >= 25 && minute <= 45)
      warning = '📈 Abertura US30 — possível 2ª onda de volatilidade';
  } else if (t >= 12.5 && t < 17) {
    session = '🌙 Tarde NY'; warning = 'Janela encerrada — sem entradas';
  } else {
    session = '🔴 Fora de horário'; warning = 'BLOQUEADO — sem operações';
  }

  return {
    session, isOperational, warning,
    timeString: `${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')} BRT`,
    nextEvent: getNextEvent(t)
  };
}

function getSessionFallback() {
  return { session: 'Calculando...', isOperational: false, warning: null };
}

function getNextEvent(t) {
  const events = [
    { time: 5.0,  label: 'Abertura Londres' },
    { time: 7.5,  label: 'Fixing LBMA (manhã)' },
    { time: 9.0,  label: '🏆 Janela Principal' },
    { time: 10.5, label: 'Abertura US30' },
    { time: 12.0, label: 'Fixing LBMA (tarde)' },
    { time: 12.5, label: 'Encerramento da janela' },
  ];
  const next = events.find(e => e.time > t);
  if (!next) return { label: 'Abertura Londres amanhã', time: '05:00' };
  const h = Math.floor(next.time), m = Math.round((next.time - h) * 60);
  return { label: next.label, time: `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}` };
}

// ─── SEMÁFORO ─────────────────────────────────────────────────────────────────
function calculateSemaphore({ session, calendar }) {
  if (!session?.isOperational) {
    return {
      color: 'red', label: '🔴 BLOQUEADO',
      sublabel: session?.warning || 'Fora da janela de operação', canTrade: false
    };
  }

  // Evento vermelho nas próximas 2h?
  const now = Date.now();
  const redEvent = calendar.find(e => {
    const diff = (new Date(e.time).getTime() - now) / 60000;
    return e.isRed && diff >= -15 && diff <= 120;
  });

  if (redEvent) {
    return {
      color: 'yellow', label: '⚠️ NOTÍCIA VERMELHA',
      sublabel: `${redEvent.title} — verificar horário`, canTrade: false
    };
  }

  if (session?.warning) {
    return {
      color: 'yellow', label: '⚠️ ATENÇÃO',
      sublabel: session.warning, canTrade: false
    };
  }

  return {
    color: 'green', label: '✅ JANELA ABERTA',
    sublabel: 'Verificar 4 confluências antes de entrar', canTrade: true
  };
}
