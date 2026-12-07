// Vercel Serverless Function — /api/radar
// Atualiza dados a cada 50s via polling do frontend
// Variáveis de ambiente necessárias no painel Vercel:
//   GOLD_API_KEY  → goldapi.io (plano free)
//   GITHUB_TOKEN  → Personal Access Token (read:repo)
//   GITHUB_REPO   → ex: "seunome/xauusd-system"

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=45, stale-while-revalidate=10');

  try {
    const [priceData, sessionData, calendarData, directivesData] = await Promise.allSettled([
      fetchGoldPrice(),
      getSessionStatus(),
      fetchCalendar(),
      fetchDirectives()
    ]);

    const response = {
      timestamp: new Date().toISOString(),
      price: priceData.status === 'fulfilled' ? priceData.value : null,
      session: sessionData.status === 'fulfilled' ? sessionData.value : getSessionFallback(),
      calendar: calendarData.status === 'fulfilled' ? calendarData.value : [],
      directives: directivesData.status === 'fulfilled' ? directivesData.value : null,
      semaphore: null // calculado abaixo
    };

    response.semaphore = calculateSemaphore(response);

    res.status(200).json(response);
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar dados', detail: error.message });
  }
}

// --- Cotação do Ouro via GoldAPI.io (free tier: 100 req/mês) ---
async function fetchGoldPrice() {
  const apiKey = process.env.GOLD_API_KEY;
  if (!apiKey) return { price: null, change: null, source: 'sem chave' };

  const r = await fetch('https://www.goldapi.io/api/XAU/USD', {
    headers: { 'x-access-token': apiKey, 'Content-Type': 'application/json' }
  });
  if (!r.ok) throw new Error(`GoldAPI: ${r.status}`);
  const d = await r.json();
  return {
    price: d.price,
    change_pct: d.ch_percent,
    high_day: d.high_price,
    low_day: d.low_price,
    open_price: d.open_price,
    adr: d.high_price && d.low_price ? (d.high_price - d.low_price).toFixed(2) : null,
    source: 'goldapi.io'
  };
}

// --- Status da Sessão (baseado no horário de Brasília GMT-3) ---
function getSessionStatus() {
  const now = new Date();
  // Converter para GMT-3
  const brasiliaOffset = -3 * 60;
  const utcMinutes = now.getTime() / 60000 + now.getTimezoneOffset();
  const brasiliaDate = new Date((utcMinutes + brasiliaOffset) * 60000);

  const hour = brasiliaDate.getHours();
  const minute = brasiliaDate.getMinutes();
  const timeDecimal = hour + minute / 60;

  let session = '';
  let isOperational = false;
  let warning = null;

  if (timeDecimal >= 5 && timeDecimal < 8) {
    session = '🌅 Abertura Londres';
    isOperational = false;
    warning = 'Monitorar — sem entrada ainda';
  } else if (timeDecimal >= 8 && timeDecimal < 9) {
    session = '⏳ Pré-abertura NY';
    isOperational = false;
    warning = 'Aguardar overlap às 09h00';
  } else if (timeDecimal >= 9 && timeDecimal < 12.5) {
    session = '🏆 Overlap NY + Londres (JANELA PRINCIPAL)';
    isOperational = true;
    // Verificar fixing LBMA
    if ((hour === 7 && minute >= 25 && minute <= 35) || (hour === 12 && minute >= 0 && minute <= 10)) {
      warning = '⚠️ Fixing LBMA ativo — cuidado com pico súbito';
    }
    // Verificar abertura US30
    if (hour === 10 && minute >= 25 && minute <= 45) {
      warning = '📈 Abertura US30 — possível segunda onda de volatilidade';
    }
  } else if (timeDecimal >= 12.5 && timeDecimal < 17) {
    session = '🌙 Tarde NY';
    isOperational = false;
    warning = 'Janela encerrada — sem entradas';
  } else {
    session = '🔴 Fora de horário (Ásia/Rollover)';
    isOperational = false;
    warning = 'BLOQUEADO — sem operações';
  }

  return {
    session,
    isOperational,
    warning,
    timeString: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} (Brasília)`,
    nextEvent: getNextEvent(timeDecimal)
  };
}

function getSessionFallback() {
  return { session: 'Calculando...', isOperational: false, warning: null };
}

function getNextEvent(timeDecimal) {
  const events = [
    { time: 5.0, label: 'Abertura Londres' },
    { time: 7.5, label: 'Fixing LBMA (manhã)' },
    { time: 9.0, label: '🏆 Janela Principal (Overlap)' },
    { time: 10.5, label: 'Abertura US30' },
    { time: 12.0, label: 'Fixing LBMA (tarde)' },
    { time: 12.5, label: 'Encerramento da janela' },
  ];

  const next = events.find(e => e.time > timeDecimal);
  if (!next) return { label: 'Abertura Londres amanhã', time: '05:00' };

  const h = Math.floor(next.time);
  const m = Math.round((next.time - h) * 60);
  return { label: next.label, time: `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}` };
}

// --- Calendário Econômico (Investing.com via proxy) ---
async function fetchCalendar() {
  // Implementação simplificada — retorna dados estáticos para hoje
  // Para produção: usar scraping do Forex Factory via GitHub Actions e salvar como JSON no repo
  return [];
}

// --- Diretivas do GitHub ---
async function fetchDirectives() {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPO; // ex: "rafaelXYZ/xauusd-system"

  if (!token || !repo) return null;

  const files = ['01-diretivas/black-list-ruidos.md', '01-diretivas/regras-ativas.md'];
  const results = {};

  for (const file of files) {
    const r = await fetch(`https://api.github.com/repos/${repo}/contents/${file}`, {
      headers: { 'Authorization': `Bearer ${token}`, 'Accept': 'application/vnd.github.v3+json' }
    });
    if (r.ok) {
      const data = await r.json();
      const name = file.split('/').pop().replace('.md', '');
      results[name] = Buffer.from(data.content, 'base64').toString('utf-8').substring(0, 1000);
    }
  }

  return results;
}

// --- Semáforo Principal ---
function calculateSemaphore(data) {
  const { session } = data;

  if (!session?.isOperational) {
    return {
      color: 'red',
      label: '🔴 BLOQUEADO',
      sublabel: session?.warning || 'Fora da janela de operação',
      canTrade: false
    };
  }

  if (session?.warning) {
    return {
      color: 'yellow',
      label: '⚠️ ATENÇÃO',
      sublabel: session.warning,
      canTrade: false
    };
  }

  return {
    color: 'green',
    label: '✅ JANELA ABERTA',
    sublabel: 'Verificar confluências antes de entrar',
    canTrade: true
  };
}
