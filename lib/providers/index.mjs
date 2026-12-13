// Cadeia de fontes de preco com reserva (fallback) e conferencia cruzada.
//  Ordem das fontes principais: Twelve Data -> goldprice.dev -> Yahoo.
//  Se a fonte principal nao for o Yahoo, o Yahoo confere o preco; diferenca acima do limite = BLOQUEADO.
// Cada vela guarda `src`: nunca misturar fontes sem saber qual e qual.
import { CONFIG } from '../config.mjs';
import * as yahoo from './yahoo.mjs';
import * as twelvedata from './twelvedata.mjs';
import * as goldpricedev from './goldpricedev.mjs';

export async function obterCandlesComConferencia(tf = 'M5') {
  const erros = [];
  const principais = [];
  if (CONFIG.flags.twelvedata) principais.push(['twelvedata', () => twelvedata.velas({ simbolo: CONFIG.ativo.twelvedata, tf, quantidade: 5000 })]); // 5000 velas M5 (~3 semanas): o vies H1/H4 precisa de ~50 barras de cada
  if (CONFIG.flags.goldpricedev && CONFIG.simbolo === 'XAUUSD') principais.push(['goldpricedev', () => goldpricedev.velas({ tf })]);
  if (CONFIG.flags.yahoo) principais.push(['yahoo', () => yahoo.velas({ simbolo: CONFIG.ativo.yahoo, tf })]);

  let candles = null, fonte = null;
  for (const [nome, fn] of principais) {
    try { candles = await fn(); fonte = nome; if (candles.length) break; } catch (e) { erros.push(`${nome}: ${e.message}`); }
  }
  if (!candles?.length) return { candles: [], fonte: null, divergente: false, fonteUnica: true, erros };

  let divergente = false, difPct = null, fonteUnica = true;
  if (fonte !== 'yahoo' && CONFIG.flags.yahoo) {
    try {
      const ref = await yahoo.velas({ simbolo: CONFIG.ativo.yahoo, tf: 'M5' });
      if (ref.length) {
        fonteUnica = false;
        difPct = Math.abs(candles.at(-1).c - ref.at(-1).c) / ref.at(-1).c * 100;
        divergente = difPct > CONFIG.maxDivergenciaPct;
      }
    } catch (e) { erros.push(`yahoo(conferencia): ${e.message}`); }
  }
  return { candles, fonte, divergente, difPct, fonteUnica, erros };
}
