// Calendario economico: mesmo feed publico que o api/radar.js ja usa (Fair Economy / Forex Factory).
// Nenhuma API nova. Retorna so eventos USD de alto impacto da semana.
export async function buscarCalendarioUSD() {
  const r = await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.json', {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; radar-xauusd/1.0)' },
  });
  if (!r.ok) throw new Error(`Calendario: HTTP ${r.status}`);
  const eventos = await r.json();
  return eventos
    .filter((e) => e.country === 'USD' && e.impact === 'High')
    .map((e) => ({
      t: new Date(e.date).getTime(),
      titulo: e.title,
      impacto: e.impact,
      previsto: e.forecast || null,
      anterior: e.previous || null,
    }))
    .filter((e) => Number.isFinite(e.t))
    .sort((a, b) => a.t - b.t);
}
