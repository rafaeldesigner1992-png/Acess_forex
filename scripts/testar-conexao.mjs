// Diagnostico das integracoes LIGADAS. Nunca imprime chaves. Uso: node scripts/testar-conexao.mjs [--telegram-chat-id]
//   --telegram-chat-id : lista os chats que falaram com o bot (mande "oi" para o bot antes) para voce pegar o TELEGRAM_CHAT_ID.
import { CONFIG } from '../lib/config.mjs';
import * as db from '../lib/db.mjs';
import * as td from '../lib/providers/twelvedata.mjs';
import * as yahoo from '../lib/providers/yahoo.mjs';

const ok = (nome, msg = '') => console.log(`OK     ${nome} ${msg}`);
const falha = (nome, e) => console.log(`FALHA  ${nome}: ${e.message}`);
const pulado = (nome, por) => console.log(`PULADO ${nome} (${por})`);

if (process.argv.includes('--telegram-chat-id')) {
  if (!CONFIG.telegram.token) { console.log('Defina TELEGRAM_BOT_TOKEN'); process.exit(1); }
  const r = await (await fetch(`https://api.telegram.org/bot${CONFIG.telegram.token}/getUpdates`)).json();
  const chats = new Map();
  for (const u of r.result || []) { const c = u.message?.chat || u.channel_post?.chat; if (c) chats.set(c.id, c.title || c.first_name || c.username || ''); }
  console.log(chats.size ? [...chats].map(([id, nome]) => `chat_id=${id}  (${nome})`).join('\n') : 'Nenhuma conversa encontrada: mande uma mensagem para o bot e rode de novo.');
  process.exit(0);
}

if (db.enabled()) {
  try { const r = await db.query('select now() as agora, current_database() as banco'); ok('Neon', `banco=${r[0].banco}`); } catch (e) { falha('Neon', e); }
  try { const r = await db.query("select count(*)::int as n from information_schema.tables where table_name in ('candles','zonas','sinais','resultados','noticias')"); console.log(`       tabelas do sistema encontradas: ${r[0].n} de 5`); } catch (e) { falha('Neon (tabelas)', e); }
} else pulado('Neon', 'ENABLE_DB/DATABASE_URL');

if (CONFIG.flags.telegram && CONFIG.telegram.token) {
  try { const j = await (await fetch(`https://api.telegram.org/bot${CONFIG.telegram.token}/getMe`)).json(); j.ok ? ok('Telegram', `bot=@${j.result.username}`) : falha('Telegram', new Error(j.description)); } catch (e) { falha('Telegram', e); }
} else pulado('Telegram', 'ENABLE_TELEGRAM/token');

if (CONFIG.flags.twelvedata) {
  try { const v = await td.velas({ simbolo: CONFIG.ativo.twelvedata, tf: 'M5', quantidade: 5 }); ok('Twelve Data ' + CONFIG.ativo.twelvedata, `ultimas velas: ${v.length}, ultimo fechamento ${v.at(-1)?.c}`); } catch (e) { falha('Twelve Data ' + CONFIG.ativo.twelvedata, e); }
} else pulado('Twelve Data', 'ENABLE_TWELVEDATA');

if (CONFIG.flags.yahoo) {
  try { const v = await yahoo.velas({ simbolo: CONFIG.ativo.yahoo, tf: 'M5' }); ok('Yahoo ' + CONFIG.ativo.yahoo, `velas: ${v.length}, ultimo fechamento ${v.at(-1)?.c}`); } catch (e) { falha('Yahoo ' + CONFIG.ativo.yahoo, e); }
} else pulado('Yahoo', 'ENABLE_YAHOO=0');
