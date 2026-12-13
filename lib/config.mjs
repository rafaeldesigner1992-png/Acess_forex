// Configuracao central. Tudo vem de variaveis de ambiente; nada de chave no codigo.
// Todas as integracoes novas comecam DESLIGADAS (flags ENABLE_*).
// Variavel vazia (ex.: Variable do GitHub nao criada chega como "") vale como ausente, para nao virar 0.
const env = (k, d = '') => process.env[k] || d;
const on = (k) => env(k) === '1';

export const CONFIG = {
  flags: {
    db: on('ENABLE_DB'),
    telegram: on('ENABLE_TELEGRAM'),
    haiku: on('ENABLE_HAIKU'),
    twelvedata: on('ENABLE_TWELVEDATA'),
    goldpricedev: on('ENABLE_GOLDPRICEDEV'),
    yahoo: env('ENABLE_YAHOO', '1') === '1',
  },
  db: { url: env('DATABASE_URL') },
  telegram: { token: env('TELEGRAM_BOT_TOKEN'), chatId: env('TELEGRAM_CHAT_ID') },
  anthropic: { key: env('ANTHROPIC_API_KEY'), model: env('HAIKU_MODEL', 'claude-haiku-5-5') },
  twelvedata: { key: env('TWELVEDATA_API_KEY') },
  goldpricedev: { key: env('GOLDPRICEDEV_API_KEY') },

  simbolo: 'XAUUSD',
  modo: env('MODO', 'demo'), // backtest | demo | real
  minRR: Number(env('MIN_RR', '3')),
  riscoMaxUSD: Number(env('RISCO_MAX_USD', '4')),   // stop maximo em US$ por 0,01 lote (spread incluso); 0 = sem limite
  spreadUSD: Number(env('SPREAD_USD', '0.30')),
  maxDivergenciaPct: Number(env('MAX_DIVERGENCIA_PCT', '0.6')),
  versaoRegras: 'v0.1',
};
