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
