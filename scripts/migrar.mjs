// Aplica db/migrations/*.sql no Neon, em ordem. Alternativa: colar os arquivos no SQL Editor do Neon.
// Divide por ';' no fim de linha e ignora comentarios '--': nao use ';' dentro de textos/funcoes nas migracoes.
// NAO TESTADO contra banco real (passo 3 de docs/LEIA-PRIMEIRO.md).
import { readdirSync, readFileSync } from 'node:fs';
import * as db from '../lib/db.mjs';

const dir = new URL('../db/migrations/', import.meta.url);
for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
  const sql = readFileSync(new URL(f, dir), 'utf8').split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
  const comandos = sql.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean);
  for (const c of comandos) await db.query(c);
  console.log(`${f}: ${comandos.length} comandos aplicados`);
}
