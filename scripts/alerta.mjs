// Ciclo de alerta: busca velas -> zonas -> semaforo -> so o que MUDOU vai para o Telegram.
//   node scripts/alerta.mjs --fixture              (offline, dados sinteticos, so imprime)
//   node scripts/alerta.mjs --seco                 (dados reais, mas nao envia nem grava nada)
//   node scripts/alerta.mjs                        (producao: respeita ENABLE_TELEGRAM / ENABLE_DB)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { CONFIG } from '../lib/config.mjs';
import * as db from '../lib/db.mjs';
import { obterCandlesComConferencia } from '../lib/providers/index.mjs';
import { detectarAMD } from '../lib/smc/amd.mjs';
import * as twelvedata from '../lib/providers/twelvedata.mjs';
import { gerarVelasSinteticas } from '../lib/fixtures.mjs';
import { construirZonas, chave } from '../lib/smc/detect.mjs';
import { planejar } from '../lib/smc/plano.mjs';
import { criarViesMultiTF } from '../lib/smc/vies.mjs';
import { decidir } from '../lib/semaforo.mjs';
import { eventos } from '../lib/estado.mjs';
import { montarMensagens, montarDirecionamento } from '../lib/alertas.mjs';
import { direcionamento } from '../lib/direcionamento.mjs';
import { atrSeries } from '../lib/candles.mjs';
import { enviar } from '../lib/telegram.mjs';
import { buscarCalendarioUSD } from '../lib/calendar.mjs';

const args = new Set(process.argv.slice(2));
const FIXTURE = args.has('--fixture');
const SECO = args.has('--seco') || FIXTURE;
const TF_MIN = 5;
const cfg = JSON.parse(readFileSync(new URL('../config/janelas.json', import.meta.url)));
const ARQ_ESTADO = new URL(`../out/estado-${CONFIG.simbolo}.json`, import.meta.url);

async function lerEstado() {
  if (!SECO && db.enabled()) {
    const r = await db.query("select estado from estado_painel where id = $1", [CONFIG.ativo.estadoId]);
    return r[0]?.estado ?? null;
  }
  return existsSync(ARQ_ESTADO) ? JSON.parse(readFileSync(ARQ_ESTADO, 'utf8')) : null;
}
async function gravarEstado(e) {
  if (FIXTURE) return;
  if (!SECO && db.enabled()) {
    await db.query(
      "insert into estado_painel (id, estado, atualizado_em) values ($2, $1, now()) on conflict (id) do update set estado = excluded.estado, atualizado_em = now()", [e, CONFIG.ativo.estadoId]);
  } else {
    mkdirSync(new URL('../out/', import.meta.url), { recursive: true });
    writeFileSync(ARQ_ESTADO, JSON.stringify(e, null, 2));
  }
}

// Reprova o plano cujo stop (em US$ por 0,01 lote, spread incluso) passa do limite da banca.
function limitarRisco(p) {
  if (!p || !CONFIG.riscoMaxUSD) return p;
  return p.risco + CONFIG.spreadUSD > CONFIG.riscoMaxPreco ? { ...p, aprovado: false, motivoReprovacao: 'stop acima do limite' } : p;
}

async function main() {
  let candles, info = { divergente: false, fonte: 'sintetico', erros: [] };
  if (FIXTURE) candles = gerarVelasSinteticas(2500);
  else { info = await obterCandlesComConferencia('M5'); candles = info.candles; }

  const agoraMs = FIXTURE ? candles.at(-1).t + TF_MIN * 60000 : Date.now();
  candles = candles.filter((c) => c.t + TF_MIN * 60000 <= agoraMs); // nunca decidir com vela aberta
  if (candles.length < 100) { console.log('Poucas velas; abortando.', info.erros); return; }

  let calendario = [];
  if (!FIXTURE && CONFIG.ativo.noticiasUSD) { try { calendario = await buscarCalendarioUSD(); } catch (e) { info.erros.push('calendario: ' + e.message); } }

  const w = candles.slice(-300);
  const ultimo = w.length - 1;
  const preco = w[ultimo].c;
  // D1 precisa de ~50 dias: as velas M5 ao vivo cobrem so ~3 semanas, entao buscamos o diario a parte (1 requisicao).
  let d1 = null;
  if (!FIXTURE && CONFIG.flags.twelvedata) {
    try { d1 = await twelvedata.velas({ simbolo: CONFIG.ativo.twelvedata, tf: 'D1', quantidade: 120 }); } catch (e) { info.erros.push('D1: ' + e.message); }
  }
  const vies = criarViesMultiTF(candles, { d1 })(agoraMs);

  const lista = construirZonas(w)
    .filter((z) => z.estado !== 'invalidada')
    .map((z) => ({
      zona: z, chave: chave(z),
      plano: limitarRisco(planejar(z, w, ultimo, { minRR: CONFIG.minRR, spread: CONFIG.spreadUSD })),
      distancia: z.direcao === 'alta' ? preco - z.max : z.min - preco,
      tocadaAgora: z.toqueIdx === ultimo,
    }));

  const janelas = FIXTURE || args.has('--forcar-janela')
    ? [{ nome: 'TESTE', tz: 'UTC', inicio: '00:00', fim: '23:59', dias: [1, 2, 3, 4, 5, 6, 7], ativa: true }]
    : CONFIG.ativo.janelas === '24h'
      ? [{ nome: '24h', tz: 'UTC', inicio: '00:00', fim: '24:00', dias: [1, 2, 3, 4, 5, 6, 7], ativa: true }]
      : cfg.janelas;

  const sem = decidir({
    agoraMs, janelas, bloqueio: cfg.bloqueio_noticia_vermelha, calendario,
    divergente: info.divergente, fonteOk: candles.length >= 100 && (FIXTURE || agoraMs - candles.at(-1).t <= 20 * 60000), biasHTF: vies.final, zonas: lista,
  });

  const mapa = lista
    .filter((x) => x.zona.estado === 'ativa' && x.plano?.aprovado && x.distancia >= 0)
    .sort((a, b) => a.distancia - b.distancia).slice(0, 5);

  if (args.has('--direcionamento')) {
    const atr = atrSeries(w).at(-1);
    const dir = direcionamento({ lista, w, preco, atr, vies, spread: CONFIG.spreadUSD, unidades: CONFIG.unidades });
    const msg = montarDirecionamento(dir, { ativoNome: CONFIG.ativo.nome, agoraMs, emJanela: sem.janelas.length > 0 });
    console.log(msg.replace(/<[^>]+>/g, ''));
    await enviar(msg, { seco: SECO });
    return;
  }

  const atual = {
    estado: sem.estado,
    sinaisChaves: sem.sinais.map((x) => x.chave),
    zonasChaves: mapa.map((x) => x.chave),
    proximasChaves: mapa.filter((x) => x.distancia <= CONFIG.ativo.zonaProximaPreco).map((x) => x.chave),
    atualizadoEm: new Date(agoraMs).toISOString(),
  };

  const prev = await lerEstado();
  const evs = eventos(prev, atual);
  const msgs = montarMensagens(evs, {
    ativoNome: CONFIG.ativo.nome, agoraMs, preco, vies, estado: sem.estado, motivos: sem.motivos, janelas: sem.janelas, liberados: sem.sinais, mapa,
  });

  if (!FIXTURE && agoraMs - candles.at(-1).t > 20 * 60000) info.erros.push(`ultima vela fechada ha ${Math.round((agoraMs - candles.at(-1).t) / 60000)} min (mercado fechado ou fonte atrasada)`);
  console.log(`Ativo: ${CONFIG.simbolo} | spread ${CONFIG.spreadUSD} | risco max US$ ${CONFIG.riscoMaxUSD} (${CONFIG.riscoMaxPreco} em preco)`);
  console.log(`Diagnostico: ${candles.length} velas M5 de ${new Date(candles[0].t).toISOString()} a ${new Date(candles.at(-1).t).toISOString()} | vies D1=${vies.D1} H4=${vies.H4} H1=${vies.H1} final=${vies.final} | AMD: ${(() => { const a = detectarAMD(candles); return a ? `${a.fase}${a.direcao ? ' ' + a.direcao : ''} (faixa ${a.min.toFixed(2)}-${a.max.toFixed(2)})` : 'nenhum'; })()} | zonas ativas: ${lista.filter((x) => x.zona.estado === 'ativa').length}, aprovadas: ${lista.filter((x) => x.plano?.aprovado).length}`);
  console.log(`Estado: ${sem.estado} | preco ${preco.toFixed(2)} | vies ${vies.final} | fonte ${info.fonte} | zonas no mapa: ${mapa.length} | eventos: ${evs.map((e) => e.tipo).join(',') || 'nenhum'}`);
  if (info.erros.length) console.log('Avisos:', info.erros.join(' | '));
  for (const m of msgs) await enviar(m, { seco: SECO });
  await gravarEstado(atual);
}

main().catch((e) => { console.error('ERRO:', e.message); process.exit(1); });
