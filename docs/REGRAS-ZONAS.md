# Regras objetivas das zonas (versão v0.1)

Tudo que o sistema mede só vale se a regra for **numérica e repetível**. Estas são as definições implementadas em `lib/smc/detect.mjs`. Se você discorda de alguma, mude aqui e no código, e suba a versão (`versaoRegras`) para não misturar resultados de regras diferentes.

**ATR** = média do True Range das últimas 14 velas.

| Zona | Definição | Quando passa a existir |
|---|---|---|
| **FVG de alta** | Mínima da vela 3 acima da máxima da vela 1, com vazio ≥ 0,1 × ATR. Faixa = [máxima da vela 1, mínima da vela 3] | No fechamento da vela 3 |
| **FVG de baixa** | Máxima da vela 3 abaixo da mínima da vela 1, mesma exigência. Faixa = [máxima da vela 3, mínima da vela 1] | No fechamento da vela 3 |
| **OB de alta** | Última vela vendedora (até 5 velas atrás) antes de uma vela compradora de **deslocamento** (corpo ≥ 1,5 × ATR) que fecha acima da máxima do bloco. Faixa = mínima a máxima do bloco | No fechamento do deslocamento |
| **OB de baixa** | Espelho do anterior | No fechamento do deslocamento |
| **IFVG** | FVG que **fechou** além da borda distal vira zona de direção oposta, mesma faixa | No fechamento da vela que quebrou |
| **Breaker** | O mesmo para OB | No fechamento da vela que quebrou |

**Ciclo de vida:** `ativa` → `tocada` (primeira vela cujo range encosta na faixa) → `invalidada` (vela que **fecha** além da borda distal). Só o **primeiro toque** gera sinal.

## Plano de trade

- **Entrada:** borda próxima da zona (ordem limite), `max` em compra e `min` em venda.
- **Stop:** borda distal ± 0,1 × ATR.
- **Alvo:** swing confirmado mais próximo na direção do trade (swing = 3 velas de cada lado; só vale depois das 3 velas de confirmação).
- **RR líquido de spread:** `(ganho − spread) / (risco + spread)`. Só segue se **≥ 3** (`MIN_RR`).
- **Viés:** o sinal só vale a favor do viés de tempo maior. Viés = EMA20 vs EMA50 em D1, H4 e H1; vale a direção em que pelo menos 2 concordam e nenhum discorda.

## Como o backtest resolve cada operação

- No candle do toque só o **stop** conta (ordem interna da vela é desconhecida: pessimista).
- Nas velas seguintes, se stop e alvo caem na mesma vela, conta **stop**.
- Sem desfecho em 96 velas M5 (8 h): `expirado`, medido a mercado.
- 1 R = a perda total da operação (stop + spread). Alvo vale `+RR`.

## Pontos que merecem sua revisão

- O 1,5 × ATR de deslocamento e o 0,1 × ATR de gap são **valores iniciais meus**, não otimizados. Otimizar com poucos dados é a forma mais rápida de enganar a si mesmo: ajuste só depois de ter centenas de sinais e valide fora da amostra.
- A sua leitura de "OB válido" provavelmente tem mais critérios (liquidez varrida antes, premium/desconto, etc.). Cada critério novo vira uma coluna em `sinais.contexto` e um filtro testável no backtest.
