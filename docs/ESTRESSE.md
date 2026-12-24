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
