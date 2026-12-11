import { createHash } from 'node:crypto';

// Hash da manchete normalizada, para nao gravar a mesma noticia vinda de fontes diferentes.
export function hashManchete(manchete) {
  const norm = String(manchete).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  return createHash('sha1').update(norm).digest('hex');
}
