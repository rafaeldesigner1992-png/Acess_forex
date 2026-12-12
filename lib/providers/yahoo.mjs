// Yahoo Finance (ja usado pelo painel atual). Sem chave. Serve como fonte de CONFERENCIA, nao de execucao.
// ATENCAO: GC=F e o FUTURO do ouro, nao o spot XAUUSD da corretora: existe diferenca de base (alguns dolares).
// O Yahoo nao oferece intervalo de 4h: H4 e montado a partir de H1 (resample).
import { resample, TF_MIN } from '../candles.mjs';

const INTERVALO = { M1: '1m', M5: '5m', M15: '15m', M30: '30m', H1: '60m', D1: '1d' };
const ALCANCE = { M1: '5d', M5: '30d', M15: '30d', M30: '30d', H1: '60d', D1: '1y' };

export async function velas({ simbolo = 'GC=F', tf = 'M5', alcance } = {}) {
  const base = tf === 'H4' ? 'H1' : tf;
  const intervalo = INTERVALO[base];
  if (!intervalo) throw new Error(`Yahoo: timeframe ${tf} nao suportado`);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(simbolo)}?interval=${intervalo}&range=${alcance || ALCANCE[base]}`;
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!r.ok) throw new Error(`Yahoo ${simbolo}: HTTP ${r.status}`);
  const res = (await r.json())?.chart?.result?.[0];
  if (!res) throw new Error(`Yahoo ${simbolo}: sem dados`);
  const q = res.indicators?.quote?.[0] || {};
  const out = [];
  (res.timestamp || []).forEach((ts, i) => {
    if ([q.open?.[i], q.high?.[i], q.low?.[i], q.close?.[i]].some((x) => x == null)) return;
    out.push({ t: ts * 1000, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i], v: q.volume?.[i] || 0, src: 'yahoo' });
  });
  return tf === 'H4' ? resample(out, TF_MIN.H4) : out;
}
