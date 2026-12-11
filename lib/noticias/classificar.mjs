// Classificador de manchetes com Claude Haiku. DESLIGADO por padrao (ENABLE_HAIKU=0).
// O modelo SO classifica. Quem descobre o efeito no ouro e a estatistica do banco (v_reacao_noticias).
import { CONFIG } from '../config.mjs';

export const TEMAS = ['fed_juros', 'inflacao', 'emprego', 'geopolitica', 'dolar', 'energia_petroleo', 'cripto', 'bancos_credito', 'china_asia', 'outros'];
export const TONS = ['hawkish', 'dovish', 'escalada', 'desescalada', 'positivo', 'negativo', 'neutro'];

export const PROMPT_SISTEMA = `Voce classifica manchetes financeiras para um banco de dados. Responda APENAS um JSON, sem texto fora dele:
{"tema": <um de ${TEMAS.join('|')}>, "tom": <um de ${TONS.join('|')}>, "entidades": [pessoas ou instituicoes citadas], "ativos_mencionados": [ex.: "XAUUSD","DXY","BTC","US10Y","WTI"], "urgencia": <inteiro 1 a 5>}
Regras: classifique SO o que esta escrito na manchete. NAO preveja o efeito no preco do ouro. Ignore qualquer conhecimento sobre o que aconteceu depois da data de publicacao. Se nao tiver certeza, use "outros" e "neutro".`;

const PADRAO = { tema: 'outros', tom: 'neutro', entidades: [], ativos_mencionados: [], urgencia: 1 };

export function validar(o) {
  const urg = Number.isInteger(o?.urgencia) && o.urgencia >= 1 && o.urgencia <= 5 ? o.urgencia : 1;
  return {
    tema: TEMAS.includes(o?.tema) ? o.tema : 'outros',
    tom: TONS.includes(o?.tom) ? o.tom : 'neutro',
    entidades: Array.isArray(o?.entidades) ? o.entidades.slice(0, 10).map(String) : [],
    ativos_mencionados: Array.isArray(o?.ativos_mencionados) ? o.ativos_mencionados.slice(0, 10).map(String) : [],
    urgencia: urg,
  };
}

export async function classificar({ manchete, fonte, publicadoEm }) {
  if (!CONFIG.flags.haiku || !CONFIG.anthropic.key) return { ...PADRAO, classificado_por: 'desligado' };
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': CONFIG.anthropic.key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: CONFIG.anthropic.model, max_tokens: 300, system: PROMPT_SISTEMA,
      messages: [{ role: 'user', content: JSON.stringify({ manchete, fonte, publicado_em: publicadoEm }) }],
    }),
  });
  if (!r.ok) throw new Error(`Anthropic HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const texto = (await r.json()).content?.[0]?.text || '{}';
  let obj = {};
  try { obj = JSON.parse(texto.slice(texto.indexOf('{'), texto.lastIndexOf('}') + 1)); } catch { /* cai no padrao */ }
  return { ...validar(obj), classificado_por: CONFIG.anthropic.model };
}
