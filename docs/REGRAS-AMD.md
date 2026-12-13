# Regras do AMD (Acumulação, Manipulação, Distribuição)

Código: `lib/smc/amd.mjs`. Tudo usa só velas já fechadas (sem olhar o futuro). Valores padrão em `AMD_PADRAO`.

| Fase | Regra objetiva |
| --- | --- |
| **A** Acumulação | Janela de 24 velas M5 com amplitude (máxima − mínima) ≤ 4 × ATR. A última vela da janela não pode perfurar a faixa. |
| **M** Manipulação | Depois da faixa, uma vela perfura a máxima ou a mínima por ≥ 0,1 × ATR e o preço fecha de volta dentro da faixa em até 3 velas. Varrer a mínima aponta **alta**; varrer a máxima aponta **baixa**. |
| **D** Distribuição | Depois da varrida, uma vela fecha além do meio da faixa, no sentido oposto ao da varrida. |
| Sem AMD | Se o preço fecha fora da faixa e não volta, é rompimento de verdade. |

Validade: a faixa conta se terminou nas últimas 60 velas (5 horas).

## Como entra no sistema

- **Alerta:** a linha de diagnóstico mostra a fase atual. Não bloqueia nem libera nada.
- **Backtest:** `backtest-comparar-amd` compara 6 variantes (sem filtro, AMD alinhado, só M, só D, AMD contra a zona como controle, tudo menos AMD). Só vira regra se melhorar nas duas metades do ano e tiver ≥ 100 operações.

Hipótese H7. Não é regra comprovada.

## Scalp dentro da acumulação (hipótese H8)

Código: `lib/backtest/scalp.mjs`. Teste: `backtest-scalp-acumulacao`. Regras fixas antes do teste:

- Só com fase A detectada e faixa ≥ US$ 2,50.
- Compra no terço inferior da faixa, venda no superior. Nada no meio.
- Alvo de US$ 1 líquido (lote 0,01 de ouro). Stop além do extremo da faixa + 0,1 ATR. Risco máximo de US$ 4.
- No máximo 4 operações por faixa, uma posição por vez, expira em 2 horas.
- Spread de US$ 0,30 e de US$ 0,50 (sensibilidade). Resultado em dólares, com as duas metades do ano.

Só entra no alerta se o resultado ficar positivo nas duas metades e nos dois spreads.
