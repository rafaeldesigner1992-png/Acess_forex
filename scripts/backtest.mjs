// Backtest das regras de zonas.
//   node scripts/backtest.mjs --fixture            (dados sinteticos: so testa o encanamento)
//   node scripts/backtest.mjs --db [--fonte dukascopy] [--gravar]      (le candles M5 do Neon, de uma fonte so; --gravar salva sinais/resultados com modo=backtest)
import { randomUUID } from 'node:crypto';
import { CONFIG } from '../lib/config.mjs';
import * as db from '../lib/db.mjs';
import { gerarVelasSinteticas } from '../lib/fixtures.mjs';
import { rodarBacktest } from '../lib/backtest/engine.mjs';
import { resumir, agrupar } from '../lib/backtest/metricas.mjs';
import { FILTROS_AMD } from '../lib/smc/amd.mjs';
import { rodarScalp, resumirScalp } from '../lib/backtest/scalp.mjs';
import { janelasAtivas } from '../lib/sessions.mjs';
import { readFileSync } from 'node:fs';

const args = new Set(process.argv.slice(2));
const cfg = JSON.parse(readFileSync(new URL('../config/janelas.json', import.meta.url)));

async function carregar() {
  if (args.has('--fixture')) return gerarVelasSinteticas(6000);
  if (!args.has('--db')) throw new Error('Use --fixture ou --db');
  // Uma fonte so: misturar feeds diferentes duplica velas e distorce o resultado. Padrao: dukascopy. Use --fonte twelvedata etc.
  const i = process.argv.indexOf('--fonte');
  const fonte = i > -1 ? process.argv[i + 1] : 'dukascopy';
  const rows = await db.query(
    "select hora, abertura, maxima, minima, fechamento, volume, fonte from candles where simbolo = $1 and timeframe = 'M5' and fonte = $2 order by hora", [CONFIG.simbolo, fonte]);
  return rows.map((r) => ({ t: new Date(r.hora).getTime(), o: +r.abertura, h: +r.maxima, l: +r.minima, c: +r.fechamento, v: +r.volume || 0, src: r.fonte }));
}

const U = CONFIG.unidades; // US$ por 1 de movimento de preco, com 0,01 lote
const nomeSessao = (t) => CONFIG.ativo.janelas === '24h' ? '24h' : janelasAtivas(t, cfg.janelas.map((j) => ({ ...j, ativa: true }))).map((j) => j.nome).join('+') || 'fora';

async function gravar(sinais) {
  const zonas = [], sin = [], res = [];
  for (const s of sinais) {
    const zid = randomUUID(), sid = randomUUID();
    zonas.push({ id: zid, simbolo: CONFIG.simbolo, tipo: s.tipo, timeframe: s.tf, direcao: s.direcao, faixa_min: s.zonaMin, faixa_max: s.zonaMax, criada_em: new Date(s.t), estado: 'tocada', tocada_em: new Date(s.t) });
    sin.push({ id: sid, zona_id: zid, simbolo: CONFIG.simbolo, hora: new Date(s.t), direcao: s.direcao, entrada: s.entrada, stop: s.stop, alvo: s.alvo, rr_previsto: s.rr, timeframe_entrada: s.tf, vies_htf: s.vies, contexto: { sessao: nomeSessao(s.t), spread: CONFIG.spreadUSD }, modo: 'backtest', versao_regras: CONFIG.versaoRegras });
    res.push({ sinal_id: sid, resultado: s.resultado, minutos_ate_desfecho: s.minutos, rr_real: s.rrReal });
  }
  await db.insertMany('zonas', zonas, { conflict: 'id' });
  await db.insertMany('sinais', sin, { conflict: 'id' });
  await db.insertMany('resultados', res, { conflict: 'sinal_id', update: true });
}

const velas = await carregar();
console.log(`Ativo: ${CONFIG.simbolo} | spread ${CONFIG.spreadUSD} | US$ por 1 de preco com 0,01 lote: ${U}`);
console.log(`Velas: ${velas.length} (${args.has('--fixture') ? 'SINTETICAS: resultado sem significado' : 'banco'})`);

// --varrer-spread 0.3,0.7,1,2,3.5 : roda o mesmo historico com varios spreads e mostra so o resumo de cada um.
const iv = process.argv.indexOf('--varrer-spread');
if (iv > -1) {
  const lista = String(process.argv[iv + 1] || '').split(',').map(Number).filter((x) => x >= 0);
  console.log('\nSPREAD (USD) | sinais | acerto% | RR previsto medio | expectativa R | fator lucro | pior sequencia R');
  for (const sp of lista) {
    const r = resumir(rodarBacktest(velas, { minRR: CONFIG.minRR, spread: sp }));
    console.log(`${String(sp).padEnd(12)} | ${r.fechados} | ${r.taxaAcertoPct} | ${r.rrPrevistoMedio} | ${r.expectativaR} | ${r.fatorLucro} | ${r.drawdownMaxR}`);
  }
  process.exit(0);
}

// --validar : (1) duas metades do historico, sem ajustar nada entre elas; (2) chance de quebrar por tamanho de banca.
if (args.has('--validar')) {
  const corte = Date.parse('2026-07-01T00:00:00Z');
  const todos = rodarBacktest(velas, { minRR: CONFIG.minRR, spread: CONFIG.spreadUSD });
  const linha = (nome, sn) => { const r = resumir(sn); return `${nome} | ${r.fechados} | ${r.taxaAcertoPct} | ${r.expectativaR} | ${r.fatorLucro} | ${r.drawdownMaxR}`; };
  console.log('\nFORA DA AMOSTRA (regras fixas, nada foi ajustado) | fechados | acerto% | expectativa R | fator lucro | pior sequencia R');
  console.log(linha('1o semestre (jan-jun)', todos.filter((x) => x.t < corte)));
  console.log(linha('2o semestre (jul-dez)', todos.filter((x) => x.t >= corte)));
  console.log(linha('tudo', todos));
  const ate = (cap) => (cap ? rodarBacktest(velas, { minRR: CONFIG.minRR, spread: CONFIG.spreadUSD, filtro: ({ plano }) => (plano.risco + CONFIG.spreadUSD) * U <= cap }) : todos);
  let sem = 11; const rnd = () => (sem = (sem * 1664525 + 1013904223) % 4294967296) / 4294967296;
  console.log('\nBANCA | limite de stop | operacoes | expectativa R | quebra em 100 | quebra em 250 | saldo mediano em 250 (quem sobrevive) | risco mediano % da banca');
  for (const cap of [0, 4]) {
    const sn = ate(cap);
    const ops = sn.filter((x) => x.rrReal !== null && x.rrReal !== undefined).map((x) => ({ risco: (x.risco + CONFIG.spreadUSD) * U, pnl: x.rrReal * (x.risco + CONFIG.spreadUSD) * U }));
    const rs = ops.map((o) => o.risco).sort((a, b) => a - b); const med = rs[Math.floor(rs.length / 2)];
    const r = resumir(sn);
    for (const banca of [30, 80, 150, 300]) {
      const sim = (n) => { let q = 0; const fin = []; for (let k = 0; k < 3000; k++) { let b = banca, morreu = false; for (let j = 0; j < n; j++) { b += ops[Math.floor(rnd() * ops.length)].pnl; if (b <= 0) { morreu = true; break; } } if (morreu) q++; else fin.push(b); } fin.sort((a, c) => a - c); return { q: Math.round(100 * q / 3000), med: fin.length ? fin[Math.floor(fin.length / 2)] : 0 }; };
      const a = sim(100), b = sim(250);
      console.log(`US$${banca} | ${cap ? 'ate US$' + cap : 'sem limite'} | ${ops.length} | ${r.expectativaR} | ${a.q}% | ${b.q}% | ${b.med.toFixed(0)} | ${(100 * med / banca).toFixed(1)}%`);
    }
  }
  process.exit(0);
}

// --varrer-stop 2,3,4,6 [--banca 30] : limita o stop (US$ por 0,01 lote, spread incluso) e mostra expectativa e chance de quebrar a banca.
const ist = process.argv.indexOf('--varrer-stop');
if (ist > -1) {
  const lista = String(process.argv[ist + 1] || '').split(',').map(Number).filter((x) => x > 0);
  const ib2 = process.argv.indexOf('--banca');
  const banca0 = ib2 > -1 ? Number(process.argv[ib2 + 1]) : 30;
  console.log(`\nBanca US$${banca0}, lote 0.01 | LIMITE DE STOP US$ | operacoes | acerto% | expectativa R | fator lucro | risco mediano US$ | quebra em 50 | em 100 | em 250 operacoes`);
  for (const cap of lista) {
    const sn = rodarBacktest(velas, { minRR: CONFIG.minRR, spread: CONFIG.spreadUSD, filtro: ({ plano }) => (plano.risco + CONFIG.spreadUSD) * U <= cap });
    const r = resumir(sn);
    const ops = sn.filter((x) => x.rrReal !== null && x.rrReal !== undefined).map((x) => ({ risco: (x.risco + CONFIG.spreadUSD) * U, pnl: x.rrReal * (x.risco + CONFIG.spreadUSD) * U }));
    if (ops.length < 20) { console.log(`cap ${cap} | ${ops.length} operacoes: amostra pequena demais`); continue; }
    const rs = ops.map((o) => o.risco).sort((a, b) => a - b);
    let sem = 7; const rnd = () => (sem = (sem * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const quebra = (n) => { let q = 0; for (let k = 0; k < 3000; k++) { let b = banca0; for (let j = 0; j < n; j++) { b += ops[Math.floor(rnd() * ops.length)].pnl; if (b <= 0) { q++; break; } } } return Math.round(100 * q / 3000); };
    console.log(`${cap} | ${ops.length} | ${r.taxaAcertoPct} | ${r.expectativaR} | ${r.fatorLucro} | ${rs[Math.floor(rs.length / 2)].toFixed(2)} | ${quebra(50)}% | ${quebra(100)}% | ${quebra(250)}%`);
  }
  process.exit(0);
}

// --scalp-acumulacao : scalps de US$ 1 dentro da faixa de acumulacao (regras fixas, lote 0,01 = US$ 1 por US$ 1 de movimento).
if (args.has('--scalp-acumulacao')) {
  const meio = velas[Math.floor(velas.length / 2)].t;
  console.log('\nCASO | operacoes | acerto% | acerto de equilibrio% | ganho medio | perda media | total US$ | US$ por operacao | pior queda US$ | pior sequencia de perdas | alvos/stops/expirados');
  for (const [nome, sp] of [['spread 0,30', 0.3], ['spread 0,50', 0.5]]) {
    const sn = rodarScalp(velas, { spread: sp });
    for (const [rot, lista] of [['tudo', sn], ['1a metade', sn.filter((x) => x.t < meio)], ['2a metade', sn.filter((x) => x.t >= meio)]]) {
      const r = resumirScalp(lista);
      console.log(`${nome} ${rot} | ${r.operacoes} | ${r.acertoPct} | ${r.acertoEquilibrioPct} | ${r.ganhoMedio} | ${r.perdaMedia} | ${r.totalUSD} | ${r.porOperacaoUSD} | ${r.drawdownUSD} | ${r.piorSequenciaPerdas} | ${r.alvos}/${r.stops}/${r.expirados}`);
    }
  }
  process.exit(0);
}

// --comparar-amd : o AMD (acumulacao > manipulacao > distribuicao) melhora o resultado? Regras fixas, uma rodada por variante, com meio-ano separado.
if (args.has('--comparar-amd')) {
  const meio = velas[Math.floor(velas.length / 2)].t;
  const casos = [['sem filtro', null], ['AMD alinhado (M ou D)', FILTROS_AMD.alinhado], ['so manipulacao (M)', FILTROS_AMD.so_M], ['so distribuicao (D)', FILTROS_AMD.so_D], ['AMD CONTRA a zona (controle)', FILTROS_AMD.contra], ['tudo menos AMD alinhado', FILTROS_AMD.sem_amd]];
  console.log('\nVARIANTE | fechados | acerto% | expectativa R | fator lucro | pior sequencia R | exp. 1a metade | exp. 2a metade (fechados)');
  for (const [nome, filtro] of casos) {
    const sn = rodarBacktest(velas, { minRR: CONFIG.minRR, spread: CONFIG.spreadUSD, filtro });
    const r = resumir(sn), a = resumir(sn.filter((x) => x.t < meio)), b = resumir(sn.filter((x) => x.t >= meio));
    console.log(`${nome} | ${r.fechados} | ${r.taxaAcertoPct} | ${r.expectativaR} | ${r.fatorLucro} | ${r.drawdownMaxR} | ${a.expectativaR} (${a.fechados}) | ${b.expectativaR} (${b.fechados})`);
  }
  process.exit(0);
}

// --comparar-saida : compara a saida original com protecao no breakeven (com e sem realizacao parcial).
if (args.has('--comparar-saida')) {
  const casos = [
    ['original (stop ou alvo)', null],
    ['50% em 3R + stop na entrada', { nivelR: 3, fracao: 0.5 }],
    ['so stop na entrada em 3R (sem parcial)', { nivelR: 3, fracao: 0 }],
    ['so stop na entrada em 2R (sem parcial)', { nivelR: 2, fracao: 0 }],
    ['so stop na entrada em 1R (sem parcial)', { nivelR: 1, fracao: 0 }],
  ];
  console.log('\nSAIDA | fechados | acerto% | expectativa R | fator lucro | pior sequencia R | % operacoes que fecharam em ~zero (parcial)');
  for (const [nome, saida] of casos) {
    const sn = rodarBacktest(velas, { minRR: CONFIG.minRR, spread: CONFIG.spreadUSD, saida });
    const r = resumir(sn);
    const par = sn.filter((x) => x.resultado === 'parcial').length;
    console.log(`${nome} | ${r.fechados} | ${r.taxaAcertoPct} | ${r.expectativaR} | ${r.fatorLucro} | ${r.drawdownMaxR} | ${par}`);
  }
  process.exit(0);
}

// --varrer-rr 3,4,6,8 : mesmo historico com varios RR minimos (spread fixo da configuracao).
const ir = process.argv.indexOf('--varrer-rr');
if (ir > -1) {
  const lista = String(process.argv[ir + 1] || '').split(',').map(Number).filter((x) => x > 0);
  console.log(`\nRR MINIMO | fechados | acerto% | acerto de equilibrio% | RR medio | expectativa R | fator lucro | pior sequencia R | maior seq. de stops (media 1 em 20 vezes)`);
  for (const rr of lista) {
    const sn = rodarBacktest(velas, { minRR: rr, spread: CONFIG.spreadUSD });
    const r = resumir(sn);
    let atual = 0; const seqs = [];
    for (const x of sn) { if (x.resultado === 'stop') atual++; else if (x.resultado === 'alvo') { seqs.push(atual); atual = 0; } }
    seqs.push(atual); seqs.sort((a, b) => a - b);
    const eq = (100 / (1 + r.rrPrevistoMedio)).toFixed(1);
    console.log(`${String(rr).padEnd(9)} | ${r.fechados} | ${r.taxaAcertoPct} | ${eq} | ${r.rrPrevistoMedio} | ${r.expectativaR} | ${r.fatorLucro} | ${r.drawdownMaxR} | ${seqs[Math.floor(seqs.length * 0.95)] ?? 0} (max ${seqs.at(-1) ?? 0})`);
  }
  process.exit(0);
}

const sinais = rodarBacktest(velas, { minRR: CONFIG.minRR, spread: CONFIG.spreadUSD });

// --banca 30 [--lote 0.01] : converte cada operacao em dolares (0,01 lote de ouro = 1 oz = US$1 por US$1 de movimento).
const ib = process.argv.indexOf('--banca');
if (ib > -1) {
  const banca0 = Number(process.argv[ib + 1]);
  const il = process.argv.indexOf('--lote');
  const oz = (il > -1 ? Number(process.argv[il + 1]) : 0.01) * 100 * U; // unidades do ativo na posicao
  const ops = sinais.filter((s) => s.rrReal !== null && s.rrReal !== undefined)
    .map((s) => ({ t: s.t, risco: (s.risco + CONFIG.spreadUSD) * oz, pnl: s.rrReal * (s.risco + CONFIG.spreadUSD) * oz }));
  if (!ops.length) { console.log('Nenhuma operacao fechada para simular.'); process.exit(0); }
  const riscos = ops.map((o) => o.risco).sort((a, b) => a - b);
  const q = (p) => riscos[Math.min(riscos.length - 1, Math.floor(p * riscos.length))];
  console.log(`\n${CONFIG.simbolo} | BANCA US$${banca0}, lote ${oz / 100 / U}: ${ops.length} operacoes`);
  console.log(`Risco por operacao (US$ perdido se der stop): mediano ${q(0.5).toFixed(2)} | 90% ate ${q(0.9).toFixed(2)} | maximo ${riscos.at(-1).toFixed(2)}`);
  console.log(`Em % da banca inicial: mediano ${(100 * q(0.5) / banca0).toFixed(0)}% | 90% ate ${(100 * q(0.9) / banca0).toFixed(0)}%`);
  // Historia real, na ordem
  let b = banca0, min = banca0, quebrou = null;
  for (const o of ops) { b += o.pnl; min = Math.min(min, b); if (b <= 0 && !quebrou) { quebrou = new Date(o.t).toISOString().slice(0, 10); } }
  console.log(`Na ordem real: saldo final ${b.toFixed(2)}, minimo ${min.toFixed(2)}${quebrou ? `, QUEBROU em ${quebrou}` : ''}`);
  // Ordens aleatorias das mesmas operacoes (mostra o quanto a sorte da sequencia pesa)
  let sem = 42; const rnd = () => (sem = (sem * 1664525 + 1013904223) % 4294967296) / 4294967296;
  for (const n of [50, 100, 250]) {
    let quebra = 0; const fin = [];
    for (let k = 0; k < 3000; k++) {
      let s2 = banca0, morreu = false;
      for (let j = 0; j < n; j++) { s2 += ops[Math.floor(rnd() * ops.length)].pnl; if (s2 <= 0) { morreu = true; break; } }
      if (morreu) quebra++; else fin.push(s2);
    }
    fin.sort((a, c) => a - c);
    console.log(`Apos ${n} operacoes (3000 sorteios): quebra ${(100 * quebra / 3000).toFixed(0)}% | saldo mediano dos que sobrevivem ${fin.length ? fin[Math.floor(fin.length / 2)].toFixed(2) : '-'}`);
  }
  process.exit(0);
}
console.log('\nGERAL', resumir(sinais));
console.log('\nPOR TIPO', agrupar(sinais, (s) => s.tipo));
console.log('\nPOR SESSAO', agrupar(sinais, (s) => nomeSessao(s.t)));
const porMes = agrupar(sinais, (s) => new Date(s.t).toISOString().slice(0, 7));
console.log('\nPOR MES (mes | fechados | acerto% | expectativa R | fator lucro)');
for (const [mes, r] of Object.entries(porMes).sort()) console.log(`${mes} | ${r.fechados} | ${r.taxaAcertoPct} | ${r.expectativaR} | ${r.fatorLucro}`);

if (args.has('--gravar')) { await gravar(sinais); console.log(`\nGravados ${sinais.length} sinais no Neon (modo=backtest).`); }
