// Configuracao central. Tudo vem de variaveis de ambiente; nada de chave no codigo.
// Todas as integracoes novas comecam DESLIGADAS (flags ENABLE_*).
// Variavel vazia (ex.: Variable do GitHub nao criada chega como "") vale como ausente, para nao virar 0.
import { readFileSync } from 'node:fs';
const env = (k, d = '') => process.env[k] || d;
const on = (k) => env(k) === '1';

// Ativo ativo (variavel ATIVO, padrao XAUUSD). As variaveis SPREAD_USD e RISCO_MAX_USD valem so para o ouro: cada ativo tem a sua ficha.
const ATIVO = env('ATIVO', 'XAUUSD').toUpperCase();
const FICHAS = JSON.parse(readFileSync(new URL('../config/ativos.json', import.meta.url), 'utf8'));
const ficha = FICHAS[ATIVO];
if (!ficha || ATIVO.startsWith('_')) throw new Error(`Ativo desconhecido: ${ATIVO}. Fichas: ${Object.keys(FICHAS).filter((k) => !k.startsWith('_')).join(', ')}`);
const ouro = ATIVO === 'XAUUSD';
const spreadUSD = Number((ouro && env('SPREAD_USD')) || ficha.spreadUSD);
const riscoMaxUSD = Number((ouro && env('RISCO_MAX_USD')) || ficha.riscoMaxUSD);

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

  simbolo: ATIVO,
  ativo: { ...ficha, simbolo: ATIVO },
  unidades: ficha.unidadesPor001Lote,            // unidades do ativo em 0,01 lote: US$ = movimento de preco x unidades
  modo: env('MODO', 'demo'), // backtest | demo | real
  minRR: Number(env('MIN_RR', '3')),
  riscoMaxUSD,                                      // perda maxima em US$ por operacao com 0,01 lote (spread incluso); 0 = sem limite
  riscoMaxPreco: riscoMaxUSD / ficha.unidadesPor001Lote, // o mesmo limite em unidades de preco
  spreadUSD,                                        // em unidades de PRECO
  maxDivergenciaPct: Number(env('MAX_DIVERGENCIA_PCT', '0.6')),
  versaoRegras: 'v0.1',
};
