// Acesso ao Neon (Postgres) via "SQL over HTTP", sem nenhuma dependencia npm.
// Usa o endpoint https://<host-do-neon>/sql com o cabecalho Neon-Connection-String.
// ATENCAO: escrito conforme o protocolo do driver serverless da Neon, mas AINDA NAO TESTADO
// contra um banco real. O primeiro teste e o passo 3 de docs/LEIA-PRIMEIRO.md.
// Plano B: trocar por `pg` / `@neondatabase/serverless` (so este arquivo muda).
import { CONFIG } from './config.mjs';

export const enabled = () => CONFIG.flags.db && !!CONFIG.db.url;

const IDENT = /^[a-z_][a-z0-9_]*$/i;
const assertIdent = (s) => { if (!IDENT.test(s)) throw new Error(`Identificador SQL invalido: ${s}`); };

function host(url) {
  return new URL(url.replace(/^postgres(ql)?:/, 'https:')).host;
}

// Regra: objetos e arrays viram JSON (colunas jsonb). Nao usamos colunas text[] no esquema.
function prep(v) {
  if (v === undefined || v === null) return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') return JSON.stringify(v);
  return v;
}

export async function query(sql, params = []) {
  if (!enabled()) throw new Error('Banco desligado: defina ENABLE_DB=1 e DATABASE_URL');
  const r = await fetch(`https://${host(CONFIG.db.url)}/sql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Neon-Connection-String': CONFIG.db.url },
    body: JSON.stringify({ query: sql, params: params.map(prep) }),
  });
  if (!r.ok) throw new Error(`Neon HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = await r.json();
  return j.rows ?? [];
}

// INSERT em lotes. conflict = 'col1,col2' (opcional). update=true faz upsert; senao ignora duplicados.
export async function insertMany(table, rows, { conflict = null, update = false } = {}) {
  if (!rows.length) return 0;
  assertIdent(table);
  const cols = Object.keys(rows[0]);
  cols.forEach(assertIdent);
  const conf = conflict ? conflict.split(',').map((s) => s.trim()) : [];
  conf.forEach(assertIdent);

  let total = 0;
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    const params = [];
    const values = chunk
      .map((row) => '(' + cols.map((c) => { params.push(row[c]); return '$' + params.length; }).join(',') + ')')
      .join(',');
    let sql = `INSERT INTO ${table} (${cols.join(',')}) VALUES ${values}`;
    if (conf.length) {
      const sets = cols.filter((c) => !conf.includes(c)).map((c) => `${c}=EXCLUDED.${c}`);
      sql += ` ON CONFLICT (${conf.join(',')}) ` + (update && sets.length ? `DO UPDATE SET ${sets.join(',')}` : 'DO NOTHING');
    }
    await query(sql, params);
    total += chunk.length;
  }
  return total;
}
