// Classifica no Haiku as noticias ainda sem tema e grava o resultado.  node scripts/classificar-noticias.mjs [--limite 50]
// Exige ENABLE_DB=1 e ENABLE_HAIKU=1. A COLETA de manchetes (fontes de noticia) entra no passo 8 de docs/LEIA-PRIMEIRO.md.
import * as db from '../lib/db.mjs';
import { classificar } from '../lib/noticias/classificar.mjs';

const i = process.argv.indexOf('--limite');
const limite = i > -1 ? Number(process.argv[i + 1]) : 50;

const pendentes = await db.query('select id, manchete, fonte, hora_publicacao from noticias where classificado_em is null order by hora_publicacao limit $1', [limite]);
for (const n of pendentes) {
  const c = await classificar({ manchete: n.manchete, fonte: n.fonte, publicadoEm: n.hora_publicacao });
  await db.query(
    'update noticias set tema=$2, tom=$3, entidades=$4, ativos_mencionados=$5, urgencia=$6, classificado_por=$7, classificado_em=now() where id=$1',
    [n.id, c.tema, c.tom, c.entidades, c.ativos_mencionados, c.urgencia, c.classificado_por]);
}
console.log(`${pendentes.length} noticias processadas`);
