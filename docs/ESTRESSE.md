# Teste de estresse (ouro, M5, Dukascopy 2024-01 a 2026-12, spread 0,30)

Regras e criterio de adocao foram fixados ANTES de rodar (`scripts/estresse.mjs`). Rodar: Actions > "Estresse".

## Resultados (expectativa em R por operacao fechada)

| Variante | 2024 | 2025 | 2026 | Total (IC 95%) |
| --- | --- | --- | --- | --- |
| BASE (alvo = swing mais proximo, RR liq >= 3) | -0,29 (296) | +0,14 (454) | +0,18 (553) | +0,06 [-0,06; +0,19] |
| BASE + stop max US$ 4 | -0,29 | +0,14 | +0,07 | 0,00 |
| BASE com spread 0,60 | -0,48 | +0,09 | +0,17 | +0,02 |
| Alvo = 1o swing que da RR >= 3 | -0,15 | +0,07 | +0,12 | +0,02 (13.329 ops) |
| Mesmo, spread 0,60 | -0,31 | -0,09 | 0,00 | -0,13 [-0,16; -0,10] |
| Alvo = 1o swing que da RR >= 5 | -0,11 | +0,10 | +0,09 | +0,03 |
| SMC Pro v5 como escrito | 0 sinais em 203.100 barras (o MSS nunca dispara) | | | |
| SMC Pro v5 corrigido (RR 2) | +0,32 (70) | +0,03 (187) | +0,06 (140) | +0,09 [-0,04; +0,24] |
| idem, so 12h-17h BRT | +0,46 (11) | +0,27 (32) | +0,16 (26) | +0,27 [-0,01; +0,55] (69 ops) |

## Hipoteses nascidas em 2026, testadas fora da amostra (2024 e 2025)

| Hipotese | 2024 | 2025 | 2026 | Veredito |
| --- | --- | --- | --- | --- |
| RR liquido minimo 5 | -0,38 (103) | +0,16 (161) | +0,33 | NAO confirma |
| RR liquido minimo 6 | -0,63 (67) | -0,12 (95) | +0,44 | NAO confirma |
| So Toquio e Hong Kong | -0,82 (51) | +0,08 (90) | +0,46 | NAO confirma |

## Conclusao

Nao ha vantagem comprovada. A base ganha em 2025 e 2026 e perde forte em 2024; o intervalo de confianca do total inclui zero e o spread dobrado elimina o ganho. Mudar o alvo para a liquidez seguinte nao ajuda. As melhorias de 2026 (RR 5/6, so Toquio/HK) nao se confirmam fora da amostra. O unico sinal que vale acompanhar (SMC Pro corrigido, 12h-17h BRT) tem 69 operacoes: e hipotese, nao prova.

## Alerta de entrada (grupo E): como o sistema opera de fato (so Toquio/HK/Londres)

- Expectativa total +0,03 R (IC 95% -0,17 a +0,24): 2024 -0,65 (93 ops), 2025 +0,06 (159), 2026 +0,30 (216). Sem vantagem provada.
- Frequencia: 0,61 sinal por dia util (3,1 por semana; 3 a 31 por mes). 40 sinais levam ~13 semanas, nao 3-4.
- Por janela (3 anos): Toquio +0,26 (112), Toquio+HK +0,04 (98), HK +0,02 (82), Londres -0,12 (176). Observacao feita depois de ver os dados: hipotese, nao regra.
- Atraso: entrar a mercado depois do toque perde (R por sinal original: 0 min -0,05; 5 min -0,01; 10 min -0,01; 15 min -0,04, contra +0,03 da ordem limite ja posta). Na propria vela do toque, 128 de 468 (27%) ja batem o stop.
- Tempo de aviso: a zona esta armada 0 velas antes do toque em 2% dos casos; >= 15 min em 39%; >= 1 h em 17%; mediana 2 velas (10 min). Idade da zona no toque: mediana 2 velas.

Conclusao: o alerta util e "ARMADA: poe ordem limite", nunca "entre agora". O aviso e curto, entao o atraso de cron do GitHub (5 a 15 min) come boa parte dele.

## RR 2:1 e timeframe M1 (grupos F, G, H)

Regras fixadas antes de ver os numeros: adocao no M5 se 2025 e 2026 tiverem >= 100 fechadas, expectativa > 0, fator de lucro >= 1,15 e R por semana acima da referencia RR 3 (0,09). No M1 (jun-dez/2026, so hipotese): >= 100 fechadas, expectativa > 0, PF >= 1,15, >= 4 meses positivos e expectativa maior que a do M5 no mesmo periodo e RR.

**M5, 3 anos, janelas Toquio/HK/Londres, spread 0,30 (nenhuma variante atende a regra):**

| Variante | Fechadas | Acerto | Expectativa R | RR previsto medio | R/semana |
| --- | --- | --- | --- | --- | --- |
| F0 referencia RR >= 3 | 468 | 18,4% | +0,03 | 5,3 | 0,09 |
| F2 RR >= 2, alvo = swing mais proximo | 914 | 24,7% | +0,05 | 3,9 | 0,30 |
| F3 alvo = 1o swing com RR >= 2 | 5346 | 26,1% | 0,00 | 3,2 | 0,00 |
| F2 com spread 0,60 | 639 | 22,1% | -0,07 | 3,8 | -0,29 |
| **H1 TP fixo em 2R liquido** | 6528 | 31,6% (equilibrio 33,3%) | **-0,05** [-0,09; -0,02] | 2,0 | -2,13 |
| H2 H1 com spread 0,60 | 6526 | 28,0% | -0,16 | 2,0 | -6,81 |

Observacao: "RR minimo 2" com alvo no swing mais proximo NAO e um 2:1: o RR previsto medio fica em 3,9. O 2:1 de verdade e o H1 (TP fixo em 2R), que perde nos 3 anos (2024 -0,18; 2025 -0,02; 2026 +0,05).

**M1 (jun-dez/2026, 233.863 velas), janelas, viés vindo do M5:**

| Variante | Fechadas | Expectativa R | Meses positivos | Stop medio | Spread / stop |
| --- | --- | --- | --- | --- | --- |
| G0 controle M5 RR >= 3 | 125 | +0,27 | 5/7 | US$ 2,30 | 13% |
| G2 M1 RR >= 3 | 491 | +0,19 | 4/7 | US$ 1,11 | 27% |
| G1 controle M5 RR >= 2 | 219 | +0,18 | 7/7 | US$ 2,33 | 13% |
| G3 M1 RR >= 2 | 892 | +0,12 | 5/7 | US$ 1,18 | 25% |
| G4 G3 com spread 0,60 | 582 | -0,09 | 1/7 | US$ 1,25 | 24% |
| G5 M1 RR >= 2, todas as horas | 2428 | -0,02 | 3/7 | US$ 1,24 | 24% |
| H3 controle M5 TP fixo 2R | 1208 | +0,07 | 5/7 | US$ 3,55 | 8% |
| H4 M1 TP fixo 2R | 6557 | -0,09 | 1/7 | US$ 1,52 | 20% |
| H5 H4 com spread 0,60 | 6557 | -0,23 | 0/7 | US$ 1,52 | 20% |

Conclusao: M1 nao bate o M5 no mesmo periodo e RR; o spread e ~25% do stop (contra 13% no M5) e dobrar o spread zera o resultado. A pior sequencia em M1 (RR >= 2) foi ~50 R, cerca de US$ 59 por 0,01 lote: acima de uma banca de US$ 30.

## Zoologico de estrategias classicas (M5, 3 anos, janelas Toquio/HK/Londres)

Regras fixadas antes: entrada a mercado, TP fixo em 2R liquido, 1 operacao por vez, spread 0,30; 8 estrategias => achado so com p < 0,05/8 (Bonferroni) e 2025 e 2026 com >= 100 fechadas, expectativa > 0 e PF >= 1,15. Controle = entradas aleatorias com o mesmo stop e TP.

| Estrategia | Fechadas | Expectativa R | p | Stop medio |
| --- | --- | --- | --- | --- |
| Controle aleatorio | 669 | -0,10 | 0,97 | US$ 5,22 |
| Z1 faixa asiatica na abertura de Londres | 155 | 0,00 | 0,50 | US$ 31,33 |
| Z2 ORB 30 min Londres | 676 | -0,02 | 0,64 | US$ 10,63 |
| Z3 ORB 30 min Toquio | 654 | +0,01 | 0,44 | US$ 11,44 |
| Z4 pullback EMA20 a favor da tendencia | 1496 | -0,03 | 0,82 | US$ 5,37 |
| Z5 Donchian 48 | 2664 | -0,07 | 0,99 | US$ 5,20 |
| Z6 Donchian 48 com vies | 1009 | -0,07 | 0,95 | US$ 5,17 |
| Z7 RSI + Bollinger (reversao) | 357 | -0,13 | 0,96 | US$ 6,48 |
| Z8 reversao ao VWAP | 3630 | -0,10 | 1,00 | US$ 5,41 |

Nenhuma estrategia classica tem vantagem; o melhor resultado (+0,01 R) e indistinguivel de zero. Com spread 0,60 todas ficam negativas ou nulas. O sistema SMC (+0,03 R, IC -0,17 a +0,24) tambem nao se distingue delas. Os stops de varias (US$ 5 a US$ 31 por onca) nem cabem em banca de US$ 30.

## Contexto macro: juros reais, dolar e COT (767 dias uteis, janela 00-12 UTC)

Regras fixadas antes: sem olhar o futuro (FRED de datas < dia; COT liberado data + 4 dias); estatistica = retorno do ouro nas janelas, diferenca entre dias "altistas" e "baixistas" (a tendencia do periodo se cancela), permutacao; 6 hipoteses => achado so com p < 0,05/6 e diferenca positiva em >= 2 de 3 anos.

| Hipotese | Altista - baixista (US$/oz) | p unilateral | Acerto de direcao |
| --- | --- | --- | --- |
| R5 juros reais caindo (5 dias) | +0,26 | 0,46 | 51,6% |
| R1 juros reais, variacao do dia anterior | -4,09 | 0,93 | 47,4% |
| D5 dolar caindo (5 dias) | +0,32 | 0,46 | 48,8% |
| RD juros reais e dolar concordam | +0,78 | 0,42 | 50,8% |
| C1 COT posicao extrema (contrarian) | -2,46 | 0,74 | 47,4% |
| C2 COT aumento semanal | -3,93 | 0,93 | 47,2% |

Nenhum achado. Os sinais invertidos (R1 e C2) tambem nao sao significativos em teste bilateral (p ~ 0,13) e nao serao tratados como achado: viriam de olhar o resultado depois. Etapa 2 (informativa): o SMC base alinhado ao contexto nao fica claramente melhor que o contra (por exemplo R5: +0,02 R alinhado, +0,01 R contra).

## Modelo SMC "de manual": varredura de liquidez -> MSS -> FVG (lib/smc/modelo.mjs)

Definicao fixada antes (sem olhar o futuro): liquidez = maximas/minimas de swing (k=5) ainda nao tocadas, ou dia anterior e faixa asiatica; varredura = vela rompe o nivel e fecha de volta; MSS = em ate 12 velas, vela de deslocamento (corpo >= 1 ATR) fecha alem do ultimo swing estrutural (k=3); entrada = ordem limite na borda do FVG criado no deslocamento (ou 50%), no premio (venda) ou desconto (compra) da perna, a favor do vies de tempo maior; stop alem do extremo da varredura + 0,1 ATR; alvo = proxima liquidez com RR liquido >= minRR.

Funil em 3 anos de M5: 10.085 varreduras -> 812 com MSS/deslocamento -> 459 com FVG -> 192 em premio/desconto -> 162 com RR >= 2 -> 56 tocadas. Com janelas + vies, restam 8 operacoes (0 vitorias) na rodada 1: amostra insuficiente para qualquer conclusao.

Rodada 2 (afrouxa horario e vies; o nucleo SMC permanece):

| Variante | Fechadas | Acerto | Expectativa R | p (<= 0) |
| --- | --- | --- | --- | --- |
| P1 todas as horas, premio/desconto, RR >= 2 | 54 | 13,0% | -0,43 | 0,98 |
| P2 sem premio/desconto, RR >= 2 | 158 | 18,4% | -0,26 | 0,99 |
| P3 sem premio/desconto, RR >= 3 | 147 | 15,7% | -0,20 | 0,94 |

Em P2/P3 o acerto (16-18%) fica abaixo do ponto de equilibrio (~29% para RR 2,45) e abaixo do aleatorio com o mesmo RR; nao e um achado (nao foi uma hipotese fixada antes), apenas uma observacao. A sequencia completa do manual aparece ~0,4 vez por semana, por isso nao da para validar no ouro M5 isolado; o proximo passo e testar o mesmo modelo, com regras fixadas antes, em varios ativos (EURUSD, GBPUSD, USDJPY, BTCUSD) para ter amostra.

## Modelo SMC "de manual" em 5 ativos (M5, 2024-01-01 a 2026-12-10, Dukascopy, todas as horas)

Regras fixadas antes: 4 variantes; achado so com >= 300 fechadas, expectativa > 0, PF >= 1,15, p < 0,05/17 e expectativa > 0 em >= 3 dos 5 ativos. Spreads supostos (Exness Standard): XAUUSD 0,30; EURUSD 0,00012; GBPUSD 0,00015; USDJPY 0,015; BTCUSD 25.

| Variante | Fechadas (5 ativos) | Acerto | Expectativa R | PF | Ativos positivos | p (<= 0) |
| --- | --- | --- | --- | --- | --- | --- |
| Q1 premio/desconto, RR >= 2 | 353 | 20,4% | -0,25 | 0,66 | 0/5 | 0,9995 |
| Q2 sem premio/desconto, RR >= 2 | 909 | 22,1% | -0,18 | 0,75 | 0/5 | 1,0 |
| Q3 sem premio/desconto, RR >= 3 | 761 | 15,8% | -0,14 | 0,81 | 0/5 | 0,99 |
| Q4 com vies, RR >= 2 | 84 | 26,2% | -0,09 | 0,87 | 1/5 | amostra insuficiente |

Nenhum achado. O resultado e negativo nos 5 ativos e nao muda com spread dobrado (-0,18 vs -0,19 em Q2): a perda e bruta, nao de custo. O acerto fica abaixo do ponto de equilibrio em todos os ativos. Limites: e uma leitura mecanica do SMC (ha muitas variantes discricionarias: order blocks, estrutura interna x externa, kill zones, saidas parciais), e os spreads sao suposicoes.

## Metodo do video BELIKETHEALGO (liquidez H1/H4 + sweep + CHoCH + FVG, sessoes, TP 2R)

Regras fixadas antes (lib/smc/metodo-liquidez.mjs): liquidez = swings H1/H4 (k=3) ainda nao rompidos; sweep = vela M5 rompe e fecha de volta; CHoCH = fechamento alem do ultimo swing M5 (k=3), sem exigir corpo; entrada limite na borda do FVG mais recente nao tocado; stop alem do extremo do sweep (+0,1 ATR); TP fixo 2R liquido; so 08:00-10:00 Londres e 08:00-10:30 Nova York. Aceite: >= 300 fechadas, exp > 0, PF >= 1,15, p < 0,05/4, positivo em >= 3 de 5 ativos. 5 ativos, 3 anos, M5 Dukascopy, spreads supostos.

| Variante | Fechadas | Acerto | Exp. R | PF | Ativos + |
|---|---|---|---|---|---|
| B1 replica fiel | 82 | 26,8% | -0,03 | 0,93 | 3/5 |
| B2 entrada a 50% do FVG | 73 | 28,8% | 0,00 | 1,00 | 2/5 |
| B3 com vies H1/H4/D1 | 20 | 30,0% | +0,09 | 1,23 | 3/5 |
| B4 todas as horas | 455 | 24,6% | -0,08 | 0,86 | 1/5 |

Leitura: a replica fiel gera so ~82 operacoes em 5 ativos x 3 anos (~0,1 por dia por ativo), amostra insuficiente (IC de +-0,5 R). Nada a concluir a favor; o unico lote grande (B4) e negativo. EURUSD (ativo do video) B1: 20 operacoes, +0,17 R, sem poder estatistico. Limites: leitura mecanica do metodo; o video nao apresenta backtest.

## Spread real, filtro de noticias e deriva asiatica (XAUUSD)

**Spread (ticks Dukascopy, 18 dias jun-nov/2026, 6,7 mi ticks; e o spread do Dukascopy, nao o da Exness):** mediana 0,65-0,73 US$/oz em Toquio/HK (00-03 UTC), 0,55 em Londres e no resto; NFP: sobe 1 min antes (mediana 0,96), no minuto da divulgacao mediana 1,18 / p90 4,51 / max 14,86. Os testes anteriores assumiam 0,30: o caso realista e o "spread dobrado".

**Filtro de noticias (bloqueio -30/+15 min em NFP/CPI-like por amplitude da vela das 08:30 NY e FOMC; spread 0,60):** as janelas Toquio/HK/Londres terminam antes das 08:30 NY, entao o filtro nao muda nada nelas (0 sinais bloqueados). Resultado com spread 0,60: Toquio/HK/Londres 321 fechadas, +0,01 R (PF 1,01); Nova York 191, +0,24 R (PF 1,32), com filtro 186, +0,24 R; todas as horas 876, +0,02 R. O +0,24 R de Nova York e hipotese a posteriori (1 de 6 variantes, sem validacao fora da amostra): nao e achado.

**Deriva asiatica comprada (custo 0,70):** J1 00-07 UTC liquido +0,04 (p 0,50); J2 Toquio -0,31 (p 0,65); J3 22(ant)-07 UTC bruto +2,91, liquido +2,21 (p 0,036 > 0,0167, nao atende). O resto do dia (07-24) tambem subiu +1,38 bruto: a amostra e de mercado em alta. Swap e spread mais largo das 22-23 UTC nao entram.

## Janela de Nova York (teste pre-registrado) — NAO CONFIRMADA

SMC base, sinal em 08:00-11:30 NY, RR liquido >= 3, M5. Ouro (spread 0,60) por ano: 2024 -0,12 R (41 fechadas), 2025 +0,28 (76), 2026 +0,41 (74); spread 1,20: +0,11 (107). Outros 4 ativos (amostra nova): 537 fechadas, -0,14 R, PF 0,83, p 0,95, 0/4 positivos (BTC -0,25, USDJPY -0,18, GBPUSD -0,07, EURUSD -0,03). Criterios (1) ouro positivo em cada ano: NAO; (2) spread dobrado > 0: SIM; (3) outros ativos: NAO. O +0,24 R era sorte de amostra/regime (2024 negativo), nao um padrao.

## Alvo curto fixo ("consolidacao"): TP liquido de US$ 0,20 a 5 por onca, stop estrutural, Toquio/HK/Londres, spread 0,60

6543 operacoes, 3 anos. Acerto real x acerto de equilibrio (total): P 0,20: 55,4% x 90,8% | 0,30: 54,6% x 87,0% | 0,50: 52,9% x 80,4% | 2: 42,2% x 53,0% | 3: 37,0% x 43,8% | 5: 29,5% x 32,9%. Expectativa por onca: -0,96 / -0,92 / -0,86 / -0,54 / -0,42 / -0,29. Nenhum ano ficou positivo; nenhuma variante atende a regra. Stop estrutural medio: US$ 1,00 (2024), 2,02 (2025), 4,28 (2026) por onca. Alvo curto sobe o acerto mas o acerto exigido sobe mais: o spread (0,60) passa do proprio alvo quando P < 0,60.

## Confluencia SMC + zonas de Elliott (50-78,6% da ultima perna), XAUUSD/BTC/US30/JP225, M5, 3 anos, todas as horas — NAO atende

Interpretacao mecanica minha (a confirmar com o grupo do usuario). Spreads: XAU 0,60 (medido), BTC 25, US30 3, JP225 10 (suposicoes).
Controle C0 (sem confluencia): 4546 fechadas, -0,05 R, PF 0,94. E1 (confluencia 50-78,6): 410 fechadas, +0,10 R, PF 1,13, p 0,19, positivos 2/4 (US30 +0,35 em 95; JP225 +0,16 em 92; XAU -0,03 em 77; BTC -0,04 em 146). E2 (61,8-78,6): 259 fechadas, +0,06, 4/4 positivos, amostra insuficiente. E3 (TP fixo 2R): 8434, -0,14. E1 com spread dobrado: -0,08 (US30 ainda +0,34). Confluencia supera o controle em expectativa mas sem significancia estatistica; US30/JP225 sao hipotese para teste pre-registrado separado.

## Alvo fixo de US$ 1 e US$ 2 por onca (0,01 lote), stop estrutural, Toquio/HK/Londres, M5, 3 anos - NAO atende

Pre-registrado em scripts/alvo-1-2.mjs. 6543 operacoes (599 dias com operacao). Spreads: 0,20 (medido uma vez no Exness demo), 0,40 (decide), 0,60 (conservador). Expectativa por operacao em US$ (0,01 lote), total:
- P=1: spread 0,20 -0,44 (acerto 51,9% x 62,5% de equilibrio) | 0,40 -0,59 | 0,60 -0,74.
- P=2: spread 0,20 -0,21 (acerto 44,6% x 47,5%) | 0,40 -0,37 | 0,60 -0,54.
Nenhum ano positivo em nenhum spread (melhor: 2025, P=2, spread 0,20: -0,06, PF 0,94). Fator de lucro 0,40 a 0,81. p(<=0) = 1. Stop estrutural medio por onca: 1,00 (2024), 2,02 (2025), 4,28 (2026): o stop cresce com o preco e o acerto exigido sobe junto. Alvo menor piora (P=1 pior que P=2). Regra de adocao no spread 0,40: NAO atende nas duas variantes.

## Alvo US$ 1 e 2 com nota >= 3 (porta da nota 0-6 do indicador) e janela aberta - NAO atende

Pre-registrado em scripts/alvo-nota.mjs. Mesmos 6543 sinais do teste anterior (Toquio/HK/Londres, M5, 3 anos); nota >= 3 mantem 4502 (69%): a nota e correlacionada com o vies exigido pelo motor, entao filtra pouco. Spread 0,40 (decisivo), expectativa por operacao em US$ (0,01 lote):
- P=1: todas -0,59 | nota >= 3 -0,60 (2024 -0,34, 2025 -0,44, 2026 -1,06; PF 0,46).
- P=2: todas -0,37 | nota >= 3 -0,37 (PF 0,70).
Por faixa de nota (P=2): 0-2 -0,37 | 3 -0,36 | 4-6 -0,40. P=1: -0,56 | -0,60 | -0,60. Nota alta NAO melhora; a faixa mais alta e a pior em 2024 (4-6, P=2: -0,40). Spread 0,20: B -0,46 (P=1) e -0,22 (P=2); 0,60: -0,75 e -0,53. p(<=0)=1 em todas. Regra de adocao: NAO atende.
Limites: a nota aqui usa os detectores H1/H4 do repo e D1 em UTC, nao os do Pine; o resultado vale para o conceito, nao prova que o painel do TradingView tenha o mesmo desempenho.

## Alvo curto com 0,10 lote (US$ 2/3/5 por operacao ganha), spread 0,20 e 0,40, stop estrutural - descritivo, NAO atende

scripts/alvo-curto-010.mjs. 6543 operacoes, Toquio/HK/Londres, M5, 3 anos. Stop estrutural medio US$ 24 por operacao no 0,10 lote (US$ 2,40/onca). Expectativa por operacao em US$ (0,10 lote): spread 0,20: alvo US$ 2 -7,26 (acerto 58,8% x 87,9% necessario) | US$ 3 -6,83 | US$ 5 -5,98. Spread 0,40: -8,38 | -7,98 | -7,24. PF 0,12 a 0,32. Resultado acumulado de 3 anos no spread 0,20: -US$ 47 mil a -US$ 39 mil. Com spread real menor o resultado melhora um pouco, mas o acerto necessario (76 a 88%) e muito maior que o real (56 a 59%). Margem observada no Exness demo: ~US$ 18,2 por 0,01 lote, ou seja ~US$ 182 por 0,10 lote.

## BTCUSD, ultimos 60 dias (25/10 a 24/12/2026), 6 saidas sobre os mesmos sinais do SMC base (RR liquido >= 3) - descritivo

scripts/btc-saidas.mjs. Lote 0,01 BTC (US$ 1 de lucro liquido = US$ 100 de preco + spread). 24h, sem limite de risco. Spread 25 (suposto): 67 sinais, stop medio US$ 1,00, alvo medio US$ 6,77. Total em US$: TP/SL do script +65,12 (PF 2,16, acerto 28%, pior queda 17,84) | sai em 1: -1,76 | sai em 2: +22,65 | sai em 3: +11,13 | trailing 1R: +7,68 | parcial 1,5 + SL na entrada: +21,60. Spread 6,4: 125 sinais; +76,38 | +5,59 | +31,59 | +16,87 | +33,78 | +34,51. Janelas do ouro (12 sinais, spread 25): TP/SL +6,38, demais negativas. Config do ouro sem ajuste (spread 0,65, U=1, risco max US$ 4): 0 sinais, pois o stop do BTC passa de US$ 4.
Cautela: 60 dias, uma fase de mercado, 67 operacoes (19 ganhas). Em 3 anos o SMC base no BTC deu negativo nos testes anteriores (MTF: 0/4 ativos positivos; Elliott C0 -0,25 R no BTC). Nao e evidencia de vantagem.


## BTC: 10 familias de tecnicas, 12 meses (25/12/2025 a 24/12/2026) - NENHUMA APROVADA

scripts/btc-estrategias.mjs, regras fixadas antes (selecao nos 8 meses iniciais, validacao nos 4 finais). Unico ajuste antes dos dados reais: o filtro de queda saiu da selecao (ficou na aprovacao), apos ensaio com dados artificiais.

```
M5 113652 velas | treino 2025-12-25 a 2026-08-25 | teste ate 2026-12-24

## Variantes testadas: 348 (+ 36 de controle aleatorio), spread 6,4

## 1) Por familia e tempo grafico: PF mediano das 12 variantes (treino | teste | 12 meses) e quantas lucraram nos 12 meses
Pullback na EMA21 (tendencia) | M5 | PF 0.77 | 0.93 | 0.83 | lucro 0/12 | n mediano 1011
Pullback na EMA21 (tendencia) | M15 | PF 0.89 | 1.03 | 0.96 | lucro 3/12 | n mediano 1044
Pullback na EMA21 (tendencia) | M60 | PF 0.89 | 0.95 | 0.92 | lucro 0/12 | n mediano 632
Cruzamento EMA21/55 | M5 | PF 0.92 | 1.05 | 0.95 | lucro 2/12 | n mediano 965
Cruzamento EMA21/55 | M15 | PF 0.81 | 0.69 | 0.77 | lucro 0/12 | n mediano 507
Cruzamento EMA21/55 | M60 | PF 1.16 | 0.96 | 1.09 | lucro 8/12 | n mediano 144
Rompimento 20 velas (Donchian) | M5 | PF 0.86 | 0.99 | 0.89 | lucro 0/12 | n mediano 1022
Rompimento 20 velas (Donchian) | M15 | PF 0.84 | 1.00 | 0.91 | lucro 1/12 | n mediano 1012
Rompimento 20 velas (Donchian) | M60 | PF 0.85 | 1.05 | 0.87 | lucro 0/12 | n mediano 613
Reversao Bollinger 20/2 | M5 | PF 0.86 | 0.94 | 0.87 | lucro 0/12 | n mediano 1040
Reversao Bollinger 20/2 | M15 | PF 1.01 | 1.05 | 1.01 | lucro 7/12 | n mediano 1049
Reversao Bollinger 20/2 | M60 | PF 0.92 | 0.94 | 0.92 | lucro 1/12 | n mediano 504
Reversao RSI 30/70 | M5 | PF 0.95 | 0.81 | 0.90 | lucro 0/12 | n mediano 967
Reversao RSI 30/70 | M15 | PF 0.86 | 0.89 | 0.87 | lucro 0/12 | n mediano 628
Reversao RSI 30/70 | M60 | PF 1.06 | 0.90 | 0.94 | lucro 4/12 | n mediano 242
MACD a favor da EMA200 | M5 | PF 1.00 | 1.07 | 1.04 | lucro 6/12 | n mediano 1065
MACD a favor da EMA200 | M15 | PF 1.01 | 0.92 | 0.98 | lucro 5/12 | n mediano 893
MACD a favor da EMA200 | M60 | PF 0.99 | 0.84 | 0.95 | lucro 1/12 | n mediano 323
Supertrend 10/3 | M5 | PF 0.82 | 0.88 | 0.83 | lucro 0/12 | n mediano 965
Supertrend 10/3 | M15 | PF 0.76 | 1.07 | 0.86 | lucro 0/12 | n mediano 593
Supertrend 10/3 | M60 | PF 0.53 | 1.21 | 0.77 | lucro 1/12 | n mediano 200
Rompimento da faixa da Asia | M5 | PF 0.86 | 0.65 | 0.77 | lucro 0/12 | n mediano 388
Rompimento da faixa da Asia | M15 | PF 0.84 | 0.79 | 0.83 | lucro 0/12 | n mediano 372
SMC: varredura + BOS + FVG | M5 | PF 0.89 | 0.91 | 0.91 | lucro 0/12 | n mediano 777
SMC: varredura + BOS + FVG | M15 | PF 0.97 | 0.87 | 0.96 | lucro 0/12 | n mediano 391
SMC: varredura + BOS + FVG | M60 | PF 0.80 | 0.75 | 0.80 | lucro 0/12 | n mediano 96
SMC: varredura a favor da tendencia | M5 | PF 1.03 | 1.10 | 1.05 | lucro 10/12 | n mediano 1084
SMC: varredura a favor da tendencia | M15 | PF 0.96 | 1.00 | 1.00 | lucro 5/12 | n mediano 751
SMC: varredura a favor da tendencia | M60 | PF 0.73 | 1.05 | 0.83 | lucro 0/12 | n mediano 220
CONTROLE aleatorio | M5 | PF 0.96 | 0.87 | 0.92 | lucro 1/12 | n mediano 1026
CONTROLE aleatorio | M15 | PF 0.94 | 0.82 | 0.88 | lucro 1/12 | n mediano 951
CONTROLE aleatorio | M60 | PF 0.96 | 1.07 | 0.99 | lucro 5/12 | n mediano 415

## 2) Medianas por stop, saida e tempo grafico (PF 12 meses | queda US$)
stop 1: PF 0.79 | queda 92.00 | lucrativas 3/116
stop 2: PF 0.90 | queda 103.39 | lucrativas 23/116
stop 3: PF 0.93 | queda 138.05 | lucrativas 28/116
saida R2: PF 0.89 | queda 106.00 | lucrativas 15/87
saida R2BE: PF 0.87 | queda 107.20 | lucrativas 12/87
saida R3: PF 0.90 | queda 116.69 | lucrativas 16/87
saida R2T24: PF 0.87 | queda 103.86 | lucrativas 11/87
min 5: PF 0.89 | queda 157.23 | lucrativas 18/120
min 15: PF 0.89 | queda 120.77 | lucrativas 21/120
min 60: PF 0.88 | queda 70.58 | lucrativas 15/108

## 3) Sobreajuste: 3 variantes com PF>=1,2 no treino (n>=30); delas 1 seguiram com PF>1 no teste e 0 com PF>=1,2. No total, 109/348 tiveram PF>1 no teste.

## 4) Finalistas (escolhidas SO pelo treino): 5

Reversao RSI 30/70 | M60 | stop US$ 2 | R2T24
  treino: n 170 acerto 42% PF 1.15 total US$ 28.60 queda US$ 33.31
  teste:  n 78 acerto 36% PF 0.90 total US$ -10.02 queda US$ 42.00 | p 0.6746
  12m:    n 248 acerto 40% PF 1.07 total US$ 18.58 queda US$ 42.00
  spread 10: PF 1.01 total 2.68 | spread 15: PF 0.94 total -17.97
  REPROVADA

MACD a favor da EMA200 | M5 | stop US$ 3 | R2BE
  treino: n 816 acerto 28% PF 1.15 total US$ 175.86 queda US$ 89.02
  teste:  n 422 acerto 24% PF 1.00 total US$ -0.41 queda US$ 63.00 | p 0.5032
  12m:    n 1238 acerto 27% PF 1.10 total US$ 175.45 queda US$ 109.95
  spread 10: PF 1.09 total 158.69 | spread 15: PF 1.06 total 104.96
  REPROVADA

MACD a favor da EMA200 | M15 | stop US$ 2 | R2BE
  treino: n 663 acerto 27% PF 1.12 total US$ 78.22 queda US$ 74.00
  teste:  n 331 acerto 24% PF 0.91 total US$ -32.00 queda US$ 78.00 | p 0.7682
  12m:    n 994 acerto 26% PF 1.05 total US$ 46.22 queda US$ 85.78
  spread 10: PF 0.99 total -5.86 | spread 15: PF 0.93 total -75.96
  REPROVADA

MACD a favor da EMA200 | M5 | stop US$ 3 | R3
  treino: n 594 acerto 28% PF 1.12 total US$ 154.29 queda US$ 84.00
  teste:  n 305 acerto 28% PF 1.08 total US$ 55.55 queda US$ 91.29 | p 0.2729
  12m:    n 899 acerto 28% PF 1.11 total US$ 209.85 queda US$ 129.31
  spread 10: PF 1.08 total 149.30 | spread 15: PF 1.07 total 139.50
  REPROVADA

Reversao Bollinger 20/2 | M15 | stop US$ 3 | R2
  treino: n 662 acerto 36% PF 1.12 total US$ 149.87 queda US$ 64.12
  teste:  n 324 acerto 35% PF 1.08 total US$ 47.50 queda US$ 84.00 | p 0.2666
  12m:    n 986 acerto 36% PF 1.10 total US$ 197.36 queda US$ 84.00
  spread 10: PF 1.06 total 123.28 | spread 15: PF 1.03 total 62.73
  REPROVADA

APROVADAS: NENHUMA

## 5) Descritivo (NAO e selecao): 8 maiores totais nos 12 meses com n>=200
MACD a favor da EMA200 | M5 | stop US$ 3 | R3 | 12m n 899 acerto 28% PF 1.11 total US$ 209.85 queda US$ 129.31 | treino PF 1.12 teste PF 1.08
Reversao Bollinger 20/2 | M15 | stop US$ 3 | R2 | 12m n 986 acerto 36% PF 1.10 total US$ 197.36 queda US$ 84.00 | treino PF 1.12 teste PF 1.08
SMC: varredura a favor da tendencia | M5 | stop US$ 2 | R3 | 12m n 943 acerto 28% PF 1.14 total US$ 196.36 queda US$ 74.10 | treino PF 1.07 teste PF 1.30
MACD a favor da EMA200 | M5 | stop US$ 3 | R2BE | 12m n 1238 acerto 27% PF 1.10 total US$ 175.45 queda US$ 109.95 | treino PF 1.15 teste PF 1.00
MACD a favor da EMA200 | M5 | stop US$ 3 | R2 | 12m n 1021 acerto 35% PF 1.06 total US$ 124.47 queda US$ 139.95 | treino PF 1.04 teste PF 1.10
SMC: varredura a favor da tendencia | M5 | stop US$ 3 | R2BE | 12m n 1142 acerto 27% PF 1.07 total US$ 114.03 queda US$ 141.23 | treino PF 0.95 teste PF 1.31
SMC: varredura a favor da tendencia | M5 | stop US$ 2 | R2BE | 12m n 1268 acerto 26% PF 1.09 total US$ 108.00 queda US$ 60.00 | treino PF 1.02 teste PF 1.24
Reversao Bollinger 20/2 | M15 | stop US$ 3 | R2BE | 12m n 1163 acerto 26% PF 1.06 total US$ 96.63 queda US$ 84.00 | treino PF 1.06 teste PF 1.05

Controle aleatorio: melhor total 12m US$ 52.30, melhor PF 1.10, lucrativas 7/36
```
