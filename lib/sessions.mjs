// Janelas de sessao em horario LOCAL de cada bolsa (a conversao e feita por Intl, com horario de verao).
export function partesLocais(ms, tz) {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, hour12: false, weekday: 'short', hour: '2-digit', minute: '2-digit',
  });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const dia = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[p.weekday];
  let h = Number(p.hour);
  if (h === 24) h = 0;
  return { dia, minutos: h * 60 + Number(p.minute) };
}

const paraMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

export function janelasAtivas(ms, janelas) {
  return janelas.filter((j) => j.ativa).filter((j) => {
    const p = partesLocais(ms, j.tz);
    return j.dias.includes(p.dia) && p.minutos >= paraMin(j.inicio) && p.minutos < paraMin(j.fim);
  });
}

export function formatarBRT(ms) {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  }).format(new Date(ms));
}
