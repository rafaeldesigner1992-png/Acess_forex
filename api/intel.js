// api/intel.js — Sistema Intel Macro para XAUUSD
// Fontes: FXStreet RSS + CFTC COT + Yahoo Finance (DXY, US10Y, GC=F)
// Sem dependência de API paga. 100% público.

export const config = { runtime: 'nodejs' };

// ── Dicionário NLP ──────────────────────────────────────────────────────────
const HAWKISH_TERMS = [
  'rate hike','higher rates','tighten','tightening','inflation concerns',
  'above target','restrictive','hawkish','rate increase','overheat',
  'reduce balance sheet','quantitative tightening','qt','strong dollar',
  'hot inflation','cpi beat','pce beat','nfp beat','jobs beat'
];
const DOVISH_TERMS = [
  'rate cut','lower rates','ease','easing','pivot','dovish','pause',
  'hold rates','soften','slowdown','recession fears','weak jobs',
  'miss','disappoints','below forecast','disinflation','deflation',
  'quantitative easing','qe','emergency cut','emergency rate'
];
const GEOPOLITICAL_TERMS = [
  'war','conflict','tension','sanction','geopolit','attack','military',
  'ukraine','russia','middle east','iran','israel','china taiwan',
  'north korea','terror','crisis','ceasefire','escalat','nato'
];
const RISK_TERMS = [
  'banking crisis','bank failure','contagion','systemic','lehman',
  'collapse','panic','flight to safety','safe haven','uncertainty',
  'volatility spike','vix','recession','default','sovereign debt'
];

// ── Classificador NLP ───────────────────────────────────────────────────────
function classifyText(text) {
  const t = (text || '').toLowerCase();
  let hawkScore = 0, dovScore = 0, geoScore = 0, riskScore = 0;
  HAWKISH_TERMS.forEach(w => { if (t.includes(w)) hawkScore++; });
  DOVISH_TERMS.forEach(w => { if (t.includes(w)) dovScore++; });
  GEOPOLITICAL_TERMS.forEach(w => { if (t.includes(w)) geoScore++; });
  RISK_TERMS.forEach(w => { if (t.includes(w)) riskScore++; });

  if (geoScore >= 2) return 'geopolitico';
  if (riskScore >= 2) return 'risco_sistemico';
  if (hawkScore > dovScore && hawkScore >= 1) return 'hawkish';
  if (dovScore > hawkScore && dovScore >= 1) return 'dovish';
  if (hawkScore === dovScore && hawkScore >= 1) return 'misto';
  return 'neutro';
}

// ── Impacto no ouro por classificação ──────────────────────────────────────
function getGoldImpact(tipo) {
  const map = {
    hawkish: {
      direcao: 'BEARISH',
      magnitude: 'Alta',
      razao: 'Fed mais restritivo → USD sobe → ouro cai',
      anula: 'Risco geopolítico elevado OU dados econômicos decepcionam após comunicado',
      probAnulacao: 30,
      scoreBase: 7,
      cenarioAnulacao: 'Escala 3/10 — improvável no curto prazo sem catalisador externo'
    },
    dovish: {
      direcao: 'BULLISH',
      magnitude: 'Alta',
      razao: 'Fed mais expansionista → USD cai → ouro sobe',
      anula: 'DXY recupera por fluxo de capital OU risco apetite reduz demanda por hedge',
      probAnulacao: 25,
      scoreBase: 8,
      cenarioAnulacao: 'Escala 2/10 — difícil anular pivot dovish sem dado inflacionário surpresa'
    },
    geopolitico: {
      direcao: 'BULLISH',
      magnitude: 'Moderada',
      razao: 'Tensão geopolítica → voo para segurança → demanda por ouro',
      anula: 'De-escalada rápida do conflito OU resolução diplomática surpresa',
      probAnulacao: 40,
      scoreBase: 6,
      cenarioAnulacao: 'Escala 4/10 — conflitos raramente resolvem-se rapidamente'
    },
    risco_sistemico: {
      direcao: 'BULLISH',
      magnitude: 'Muito Alta',
      razao: 'Crise sistêmica → liquidação de ativos de risco → ouro como reserva de valor',
      anula: 'Intervenção de banco central ou governo com liquidez emergencial',
      probAnulacao: 20,
      scoreBase: 9,
      cenarioAnulacao: 'Escala 2/10 — crises sistêmicas se alimentam; intervenção leva tempo'
    },
    misto: {
      direcao: 'NEUTRO',
      magnitude: 'Baixa',
      razao: 'Sinais contraditórios — mercado aguarda clareza direcional',
      anula: 'Próximo dado económico romper ambiguidade em qualquer direção',
      probAnulacao: 60,
      scoreBase: 4,
      cenarioAnulacao: 'Escala 6/10 — ambiguidade resolve-se rapidamente com dados'
    },
    neutro: {
      direcao: 'NEUTRO',
      magnitude: 'Mínima',
      razao: 'Sem catalisador direto identificado para o ouro',
      anula: 'Qualquer dado de alta frequência pode romper a neutralidade',
      probAnulacao: 70,
      scoreBase: 2,
      cenarioAnulacao: 'Escala 7/10 — mercado já precifica, impacto residual baixo'
    }
  };
  return map[tipo] || map.neutro;
}

// ── Peso logarítmico por fonte ──────────────────────────────────────────────
function logWeight(tipo) {
  // Fed/BC → peso 3, Geopolítico → 2.5, Dados econômicos → 2, Risco → 3, Neutro → 1
  const w = { hawkish: 3, dovish: 3, geopolitico: 2.5, risco_sistemico: 3, misto: 1.5, neutro: 1 };
  return w[tipo] || 1;
}

// ── Busca RSS FXStreet ──────────────────────────────────────────────────────
async function fetchFXStreetNews() {
  try {
    const r = await fetch('https://www.fxstreet.com/rss/news', {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; RadarForex/1.0)' }
    });
    if (!r.ok) throw new Error('fxstreet_rss_' + r.status);
    const xml = await r.text();

    // Parse básico de RSS sem dependências
    const items = [];
    const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
    let match;
    while ((match = itemRegex.exec(xml)) !== null && items.length < 20) {
      const block = match[1];
      const title = (block.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/) ||
                     block.match(/<title>(.*?)<\/title>/) || [])[1] || '';
      const desc  = (block.match(/<description><!\[CDATA\[(.*?)\]\]><\/description>/) ||
                     block.match(/<description>(.*?)<\/description>/) || [])[1] || '';
      const link  = (block.match(/<link>(.*?)<\/link>/) || [])[1] || '';
      const pub   = (block.match(/<pubDate>(.*?)<\/pubDate>/) || [])[1] || '';

      if (!title) continue;

      // Filtrar apenas notícias relevantes para ouro/macro
      const goldKeywords = [
        'gold','xau','fed','powell','rate','inflation','dollar','dxy',
        'treasury','bond','yield','cpi','nfp','jobs','gdp','fomc',
        'jerome','central bank','monetary','geopolit','war','sanction',
        'china','russia','iran','ukraine','recession','pivot'
      ];
      const combined = (title + ' ' + desc).toLowerCase();
      const isRelevant = goldKeywords.some(k => combined.includes(k));
      if (!isRelevant) continue;

      const tipo = classifyText(title + ' ' + desc);
      const impacto = getGoldImpact(tipo);

      items.push({
        titulo: title.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim(),
        tipo,
        impacto: impacto.direcao,
        magnitude: impacto.magnitude,
        razao: impacto.razao,
        anula: impacto.anula,
        probAnulacao: impacto.probAnulacao,
        score: impacto.scoreBase,
        cenario: impacto.cenarioAnulacao,
        peso: logWeight(tipo),
        link: link.trim(),
        pub: pub ? new Date(pub).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''
      });
    }

    return items.slice(0, 8); // Top 8 mais relevantes
  } catch (err) {
    console.error('FXStreet RSS error:', err.message);
    return [];
  }
}

// ── Dados de mercado (Yahoo Finance) ───────────────────────────────────────
async function fetchMarketContext() {
  async function yf(sym) {
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=5d&interval=1d`;
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      const j = await r.json();
      const q = j.chart?.result?.[0];
      if (!q) return null;
      const closes = q.indicators?.quote?.[0]?.close?.filter(Boolean) || [];
      const last = closes[closes.length - 1];
      const prev = closes[closes.length - 2];
      const chgPct = prev ? ((last - prev) / prev * 100) : 0;
      return { price: last?.toFixed(2), chgPct: chgPct.toFixed(2) };
    } catch { return null; }
  }

  const [gold, dxy, us10y, sp500] = await Promise.all([
    yf('GC=F'), yf('DX-Y.NYB'), yf('%5ETNX'), yf('%5EGSPC')
  ]);

  return { gold, dxy, us10y, sp500 };
}

// ── COT CFTC (Legacy CSV público) ─────────────────────────────────────────
async function fetchCOT() {
  try {
    // CFTC publica o relatório semanal mais recente no link fixo
    const url = 'https://www.cftc.gov/files/dea/cotarchives/2026/futures/deacmxsf' +
      getLatestCOTDate() + '.htm';
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) throw new Error('cot_' + r.status);
    const html = await r.text();

    // Localizar seção GOLD
    const goldIdx = html.indexOf('GOLD - COMMODITY EXCHANGE');
    if (goldIdx === -1) throw new Error('gold_section_not_found');

    const section = html.slice(goldIdx, goldIdx + 2000);

    // Extrair números de posicionamento (formato fixo CFTC)
    const nums = section.match(/[\d,]+/g)?.map(n => parseInt(n.replace(/,/g, ''), 10)).filter(n => n > 100) || [];

    // Posições típicas: [NonComm Long, NonComm Short, NonComm Spread, Comm Long, Comm Short...]
    const noncommLong  = nums[0] || 0;
    const noncommShort = nums[1] || 0;
    const netPos = noncommLong - noncommShort;
    const sentiment = netPos > 50000 ? 'COMPRADO_LIQUIDO' : netPos < -20000 ? 'VENDIDO_LIQUIDO' : 'NEUTRO';
    const leitura = netPos > 0
      ? `Especuladores NET LONG +${netPos.toLocaleString('pt-BR')} contratos`
      : `Especuladores NET SHORT ${netPos.toLocaleString('pt-BR')} contratos`;
    const impactoCOT = netPos > 60000
      ? 'Forte pressão de compra institucional — suporte estrutural ao preço'
      : netPos < 0
      ? 'Pressão vendedora dominante — risco de queda adicional'
      : 'Posicionamento equilibrado — aguardando catalisador';

    return { noncommLong, noncommShort, netPos, sentiment, leitura, impactoCOT, fonte: 'CFTC COT Semanal' };
  } catch (err) {
    console.error('COT error:', err.message);
    // Fallback: retornar dados indicativos sem número real
    return {
      noncommLong: null, noncommShort: null, netPos: null,
      sentiment: 'INDISPONIVEL',
      leitura: 'COT indisponível nesta semana — CFTC pode ter atrasado publicação',
      impactoCOT: 'Dados COT não carregados. Consulte cftc.gov para posicionamento atual.',
      fonte: 'CFTC COT (erro de leitura)'
    };
  }
}

// Calcula data do COT mais recente (publicado toda sexta, dados de terça)
function getLatestCOTDate() {
  const now = new Date();
  // Volta ao último domingo para achar a última sexta
  const day = now.getUTCDay(); // 0=dom, 5=sex
  const daysToLastFri = day >= 5 ? day - 5 : day + 2;
  const lastFri = new Date(now);
  lastFri.setUTCDate(now.getUTCDate() - daysToLastFri);
  // Dados são de terça (3 dias antes da sexta)
  const dataTue = new Date(lastFri);
  dataTue.setUTCDate(lastFri.getUTCDate() - 3);
  const mm = String(dataTue.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dataTue.getUTCDate()).padStart(2, '0');
  const yy = String(dataTue.getUTCFullYear()).slice(2);
  return `${mm}${dd}${yy}`; // ex: "120326"
}

// ── Motor Bayesiano ────────────────────────────────────────────────────────
function calcProbability(noticias, cot, mercado) {
  let bullWeight = 0, bearWeight = 0, totalWeight = 0;

  // Contribuição de cada notícia (ponderado pelo peso logarítmico)
  noticias.forEach(n => {
    const w = n.peso;
    totalWeight += w;
    if (n.impacto === 'BULLISH') bullWeight += w;
    else if (n.impacto === 'BEARISH') bearWeight += w;
    else { bullWeight += w * 0.5; bearWeight += w * 0.5; }
  });

  // Contribuição do COT
  if (cot.netPos !== null) {
    const cotW = 2.5; // peso alto para institucional
    totalWeight += cotW;
    if (cot.netPos > 30000) bullWeight += cotW;
    else if (cot.netPos < 0) bearWeight += cotW;
    else { bullWeight += cotW * 0.5; bearWeight += cotW * 0.5; }
  }

  // Contribuição do DXY (inversa)
  if (mercado.dxy) {
    const dxyChg = parseFloat(mercado.dxy.chgPct);
    const dxyW = 2;
    totalWeight += dxyW;
    if (dxyChg < -0.3) bullWeight += dxyW; // DXY cai → ouro sobe
    else if (dxyChg > 0.3) bearWeight += dxyW; // DXY sobe → ouro cai
    else { bullWeight += dxyW * 0.5; bearWeight += dxyW * 0.5; }
  }

  // Contribuição do US10Y (inversa)
  if (mercado.us10y) {
    const yldChg = parseFloat(mercado.us10y.chgPct);
    const yldW = 1.5;
    totalWeight += yldW;
    if (yldChg < -0.5) bullWeight += yldW; // yields caem → ouro sobe
    else if (yldChg > 0.5) bearWeight += yldW;
    else { bullWeight += yldW * 0.5; bearWeight += yldW * 0.5; }
  }

  if (totalWeight === 0) return { bull: 50, bear: 30, neutro: 20, score: 5 };

  const rawBull = (bullWeight / totalWeight) * 100;
  const rawBear = (bearWeight / totalWeight) * 100;
  const resto = 100 - rawBull - rawBear;
  const neutro = Math.max(0, Math.min(resto, 25)); // neutro max 25%
  const adj = (100 - neutro) / (rawBull + rawBear + 0.001);

  const bull = Math.round(rawBull * adj);
  const bear = Math.round(rawBear * adj);
  const finalNeutro = 100 - bull - bear;
  const score = Math.round((bull / 100) * 10);

  return { bull, bear, neutro: finalNeutro, score };
}

// ── Calendário de eventos futuros macro (baseado em padrão mensal) ─────────
function getUpcomingEvents() {
  const now = new Date();
  const events = [];

  // Eventos de alto impacto para ouro (recorrentes)
  const templates = [
    { nome: 'FOMC Minutes / Decision', impacto: 'MUITO ALTO', freq: 'Reunião a cada 6 semanas', relevancia: 'Define diretamente a taxa de juros — principal driver do USD e do ouro' },
    { nome: 'CPI (Inflação EUA)', impacto: 'MUITO ALTO', freq: 'Mensal — 2ª semana', relevancia: 'Inflação alta = Fed hawkish = USD sobe = ouro cai; inflação baixa = pivot = ouro sobe' },
    { nome: 'NFP (Payrolls EUA)', impacto: 'MUITO ALTO', freq: 'Primeira sexta do mês', relevancia: 'Emprego forte = Fed sem pressa para cortar = USD sobe = pressão no ouro' },
    { nome: 'PCE (Inflação preferida do Fed)', impacto: 'ALTO', freq: 'Mensal — final do mês', relevancia: 'Fed olha PCE como referência; acima do target = hawkish' },
    { nome: 'Discurso do Powell (Fed Chair)', impacto: 'ALTO', freq: 'Variável — conferências e audiências', relevancia: 'Tom hawkish/dovish move o mercado imediatamente. Ouro reage em segundos' },
    { nome: 'PIB EUA (GDP)', impacto: 'MODERADO', freq: 'Trimestral — final do mês', relevancia: 'PIB forte = USD sobe. PIB fraco = risco de recessão = ouro como hedge' },
    { nome: 'COT Report (CFTC)', impacto: 'MODERADO', freq: 'Toda sexta-feira', relevancia: 'Posicionamento dos grandes players. Excesso de longs = risco de reversão; excesso de shorts = short squeeze' },
    { nome: 'ISM Manufacturing / Services', impacto: 'MODERADO', freq: 'Primeiros dias do mês', relevancia: 'Atividade econômica. Contração (< 50) = recessão = ouro sobe' }
  ];

  return templates;
}

// ── Handler principal ──────────────────────────────────────────────────────
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=120'); // 10min cache

  try {
    const [noticias, mercado, cot] = await Promise.all([
      fetchFXStreetNews(),
      fetchMarketContext(),
      fetchCOT()
    ]);

    const prob = calcProbability(noticias, cot, mercado);
    const eventos = getUpcomingEvents();

    // Label do viés macro
    let viesMacro, viesMacroClass;
    if (prob.bull >= 55) { viesMacro = `BULLISH GOLD ${prob.bull}%`; viesMacroClass = 'bull'; }
    else if (prob.bear >= 55) { viesMacro = `BEARISH GOLD ${prob.bear}%`; viesMacroClass = 'bear'; }
    else { viesMacro = `NEUTRO / INDECISO`; viesMacroClass = 'neutro'; }

    res.status(200).json({
      timestamp: new Date().toISOString(),
      noticias,
      mercado,
      cot,
      probabilidade: { ...prob, viesMacro, viesMacroClass },
      eventos,
      fontes: ['FXStreet RSS', 'CFTC COT', 'Yahoo Finance']
    });
  } catch (err) {
    res.status(500).json({ error: 'Intel Macro error', detail: err.message });
  }
}
