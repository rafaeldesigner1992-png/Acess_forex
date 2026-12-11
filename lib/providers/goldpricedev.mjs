// goldprice.dev: fonte de RESERVA. Ainda sem implementacao: o formato dos endpoints precisa ser
// conferido na documentacao deles antes de codar (nao quero chutar URL). Ver docs/LEIA-PRIMEIRO.md.
import { CONFIG } from '../config.mjs';

export async function velas() {
  if (!CONFIG.flags.goldpricedev || !CONFIG.goldpricedev.key) throw new Error('goldprice.dev desligado');
  throw new Error('goldprice.dev: integracao ainda nao implementada (conferir documentacao dos endpoints)');
}
