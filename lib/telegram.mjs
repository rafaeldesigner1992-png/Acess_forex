// Envio de mensagens ao Telegram. Desligado por padrao: sem ENABLE_TELEGRAM=1 + token + chat id,
// apenas imprime a mensagem no terminal (modo seco).
import { CONFIG } from './config.mjs';

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function telegramPronto() {
  return CONFIG.flags.telegram && !!CONFIG.telegram.token && !!CONFIG.telegram.chatId;
}

export async function enviar(texto, { seco = false } = {}) {
  if (seco || !telegramPronto()) {
    console.log('[telegram:seco]\n' + texto.replace(/<[^>]+>/g, '') + '\n');
    return { enviado: false };
  }
  const r = await fetch(`https://api.telegram.org/bot${CONFIG.telegram.token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: CONFIG.telegram.chatId,
      text: texto,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    }),
  });
  if (!r.ok) throw new Error(`Telegram ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return { enviado: true };
}
