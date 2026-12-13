// Textos dos alertas (HTML do Telegram). Mensagens curtas, com o que e preciso para decidir.
import { esc } from './telegram.mjs';
import { formatarBRT } from './sessions.mjs';

const f = (n) => Number(n).toFixed(2);
const seta = (d) => (d === 'alta' ? 'COMPRA' : 'VENDA');
const rodape = '\n<i>Ferramenta de apoio, nao recomendacao. Valide na demo.</i>';

function linhaZona(x) {
  const { zona: z, plano: p } = x;
  const alvoTxt = p ? ` | alvo ${f(p.alvo)} | RR 1:${f(p.rr)}` : '';
  return `• ${esc(z.tipo)} ${seta(z.direcao)} ${f(z.min)}–${f(z.max)} (a ${f(x.distancia)} do preco)${alvoTxt}`;
}

export function montarMensagens(evs, d) {
  const msgs = [];
  const hora = formatarBRT(d.agoraMs);

  for (const e of evs) {
    if (e.tipo === 'RESUMO_INICIAL') {
      msgs.push(
        `🟡 <b>${esc(d.ativoNome || 'OURO')} — sistema online</b> (${hora} BRT)\n` +
        `Estado: <b>${esc(d.estado)}</b> | Preco: ${f(d.preco)} | Vies: ${esc(d.vies.final)}\n` +
        (d.motivos.length ? `Motivos: ${esc(d.motivos.join('; '))}\n` : '') +
        (d.mapa.length ? `Zonas mapeadas:\n${d.mapa.map(linhaZona).join('\n')}` : 'Nenhuma zona com RR minimo agora.') + rodape);
    }
    if (e.tipo === 'LIBERADO') {
      for (const s of d.liberados.filter((x) => e.chaves.includes(x.chave))) {
        const p = s.plano;
        msgs.push(
          `🟢 <b>${esc(d.ativoNome || 'OURO')} — LIBERADO: ${seta(s.zona.direcao)}</b> (${hora} BRT)\n` +
          `Zona: ${esc(s.zona.tipo)} ${f(s.zona.min)}–${f(s.zona.max)}\n` +
          `Entrada: ${f(p.entrada)} | Stop: ${f(p.stop)} | Alvo: ${f(p.alvo)}\n` +
          `RR liquido de spread: 1:${f(p.rr)}\n` +
          `Vies D1/H4/H1: ${esc(d.vies.D1)}/${esc(d.vies.H4)}/${esc(d.vies.H1)}\n` +
          `Sessao: ${esc(d.janelas.join(', '))}` + rodape);
      }
    }
    if (e.tipo === 'BLOQUEADO') {
      msgs.push(`🔴 <b>${esc(d.ativoNome || 'OURO')} — BLOQUEADO</b> (${hora} BRT)\n${esc(d.motivos.join('; '))}` + rodape);
    }
    if (e.tipo === 'ZONA_ARMADA') {
      const novas = d.mapa.filter((x) => e.chaves.includes(x.chave));
      msgs.push(`🎯 <b>${esc(d.ativoNome || 'OURO')} — zona armada</b> (${hora} BRT)\n${novas.map(linhaZona).join('\n')}\nSe tocar e o vies seguir ${esc(d.vies.final)}, o sistema avisa a entrada.` + rodape);
    }
    if (e.tipo === 'ZONA_PROXIMA') {
      const prox = d.mapa.filter((x) => e.chaves.includes(x.chave));
      msgs.push(`⚠️ <b>${esc(d.ativoNome || 'OURO')} — preco perto da zona</b> (${hora} BRT)\n${prox.map(linhaZona).join('\n')}\nPrepare-se.` + rodape);
    }
  }
  return msgs;
}
