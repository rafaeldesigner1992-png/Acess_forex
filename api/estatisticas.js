// Vercel Serverless Function — /api/estatisticas
// Le as views do Neon e devolve JSON para public/probabilidade.html.
// Sem DATABASE_URL / ENABLE_DB=1 devolve { enabled: false } e NAO quebra nada.
// Arquivo autocontido (sem imports) de proposito: nao depende de como a Vercel resolve modulos .mjs.
// A mesma logica de acesso esta em lib/db.mjs (usada pelos scripts).

const DATABASE_URL = process.env.DATABASE_URL || '';
const ENABLED = process.env.ENABLE_DB === '1' && !!DATABASE_URL;

async function query(sql) {
  const host = new URL(DATABASE_URL.replace(/^postgres(ql)?:/, 'https:')).host;
  const r = await fetch(`https://${host}/sql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Neon-Connection-String': DATABASE_URL },
    body: JSON.stringify({ query: sql, params: [] }),
  });
  if (!r.ok) throw new Error(`Neon HTTP ${r.status}`);
  return (await r.json()).rows ?? [];
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=30');
  if (!ENABLED) return res.status(200).json({ enabled: false });
  try {
    const [tipo, sessao, hora, noticias] = await Promise.all([
      query('select * from v_desempenho_por_tipo order by modo, tipo'),
      query('select * from v_desempenho_por_sessao order by modo, sessao'),
      query('select * from v_desempenho_por_hora_brt order by modo, hora_brt'),
      query('select * from v_reacao_noticias order by noticias desc limit 50'),
    ]);
    res.status(200).json({ enabled: true, atualizado: new Date().toISOString(), tipo, sessao, hora, noticias });
  } catch (e) {
    res.status(500).json({ enabled: true, erro: 'Falha ao ler o banco', detalhe: e.message });
  }
}
