// Compara o estado anterior com o atual e devolve SOMENTE o que mudou (evita spam no Telegram).
const dif = (a = [], b = []) => a.filter((x) => !b.includes(x));

export function eventos(prev, atual) {
  const ev = [];
  if (!prev) ev.push({ tipo: 'RESUMO_INICIAL' });
  const p = prev || { estado: null, sinaisChaves: [], zonasChaves: [], proximasChaves: [] };

  const novosSinais = dif(atual.sinaisChaves, p.sinaisChaves);
  if (novosSinais.length) ev.push({ tipo: 'LIBERADO', chaves: novosSinais });

  if (prev && atual.estado === 'BLOQUEADO' && p.estado !== 'BLOQUEADO') ev.push({ tipo: 'BLOQUEADO' });

  if (prev) {
    const novasZonas = dif(atual.zonasChaves, p.zonasChaves);
    if (novasZonas.length) ev.push({ tipo: 'ZONA_ARMADA', chaves: novasZonas });
    const novasProx = dif(atual.proximasChaves, p.proximasChaves);
    if (novasProx.length) ev.push({ tipo: 'ZONA_PROXIMA', chaves: novasProx });
  }
  return ev;
}
