// Decide o estado do sistema: BLOQUEADO, ARMADO ou LIBERADO.
//  BLOQUEADO: fora de sessao, noticia vermelha, fonte ruim ou fontes divergentes.
//  ARMADO:    pode operar, mas nenhuma zona aprovada foi tocada agora.
//  LIBERADO:  zona aprovada (RR minimo) tocada AGORA e a favor do vies de tempo maior.
import { janelasAtivas } from './sessions.mjs';

export function decidir({ agoraMs, janelas, bloqueio, calendario = [], divergente = false, fonteOk = true, biasHTF = 'neutro', zonas = [] }) {
  const motivos = [];
  if (!fonteOk) motivos.push('Sem fonte de preco confiavel');
  if (divergente) motivos.push('Fontes de preco divergentes');

  const ativas = janelasAtivas(agoraMs, janelas);
  if (!ativas.length) motivos.push('Fora das janelas de sessao');

  const vermelha = calendario.find((e) =>
    e.impacto === 'High' && agoraMs >= e.t - bloqueio.antes_min * 60000 && agoraMs <= e.t + bloqueio.depois_min * 60000);
  if (vermelha) motivos.push(`Noticia vermelha: ${vermelha.titulo}`);

  if (motivos.length) return { estado: 'BLOQUEADO', motivos, janelas: ativas.map((j) => j.nome), sinais: [] };

  const sinais = zonas.filter((x) => x.tocadaAgora && x.plano?.aprovado && x.zona.direcao === biasHTF);
  return {
    estado: sinais.length ? 'LIBERADO' : 'ARMADO',
    motivos: [], janelas: ativas.map((j) => j.nome), sinais,
  };
}
