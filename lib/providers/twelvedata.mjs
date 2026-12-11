// Twelve Data (REST). Desligado ate ENABLE_TWELVEDATA=1 + TWELVEDATA_API_KEY.
// NAO TESTADO contra a API real. Pontos a confirmar no primeiro teste (docs/LEIA-PRIMEIRO.md, passo 5):
//  - se o simbolo XAU/USD responde no plano gratuito (se nao, o plano Grow inclui commodities);
//  - formato de datetime e limite de outputsize.
// WebSocket completo so existe a partir do plano Pro; aqui usamos apenas REST.
import { CONFIG } from '../config.mjs';

const INTERVALO = { M1: '1min', M5: '5min', M15: '15min', M30: '30min', H1: '1h', H4: '4h', D1: '1day' };

const paraMs = (s) => new Date(s.includes(' ') ? s.replace(' ', 'T') + 'Z' : s + 'T00:00:00Z').getTime();

export async function velas({ simbolo = 'XAU/USD', tf = 'M5', quantidade = 500, fim } = {}) {
  if (!CONFIG.flags.twelvedata || !CONFIG.twelvedata.key) throw new Error('TwelveData desligado');
  const p = new URLSearchParams({
    symbol: simbolo, interval: INTERVALO[tf], outputsize: String(quantidade),
    timezone: 'UTC', order: 'ASC', apikey: CONFIG.twelvedata.key,
  });
  if (fim) p.set('end_date', fim);
  const r = await fetch(`https://api.twelvedata.com/time_series?${p}`);
  if (!r.ok) throw new Error(`TwelveData HTTP ${r.status}`);
  const j = await r.json();
  if (j.status === 'error') throw new Error(`TwelveData: ${j.message}`);
  return (j.values || []).map((x) => ({
    t: paraMs(x.datetime), o: +x.open, h: +x.high, l: +x.low, c: +x.close, v: +(x.volume || 0), src: 'twelvedata',
  }));
}
