# Vários ativos (ouro, BTC...)

A lógica (zonas, viés, plano, AMD, backtest) é a mesma para todos. O que muda mora em `config/ativos.json`: uma ficha por ativo.

## Como usar

- Alerta, backtest e importação leem a variável **ATIVO** (padrão `XAUUSD`).
- Em **Manutencao > Run workflow**, preencha o campo **ativo** (`XAUUSD` ou `BTCUSD`) e escolha o comando.
- Os candles de cada ativo ficam separados no banco (coluna `simbolo`).

## Fichas atuais

| Campo | XAUUSD | BTCUSD |
| --- | --- | --- |
| Fonte do histórico (Dukascopy) | xauusd | btcusd |
| Twelve Data / Yahoo | XAU/USD · GC=F | BTC/USD · BTC-USD |
| Spread (em preço) | 0,30 | 6,40 (estimado do demo) |
| Unidades em 0,01 lote | 1 oz | 0,01 BTC |
| Risco máximo por operação | US$ 4 (= 4 de preço) | US$ 4 (= 400 de preço) |
| Janelas | Tóquio, HK, Londres | 24 horas, inclusive fim de semana |

## Para validar o BTC (nada disto foi feito ainda)

1. **Manutencao** com ativo `BTCUSD` e `testar-conexao`.
2. `importar-dukascopy` com ativo `BTCUSD` (mês a mês; confira o primeiro mês).
3. `backtest-banco`, `backtest-varrer-spread`, `backtest-validar` com ativo `BTCUSD`.
4. Só depois pensar em alerta. O resultado do ouro **não vale** para o BTC.

## Limites

- Spread, janelas e risco do BTC são estimativas: meça na Exness antes de operar.
- O BTC opera 24 horas: sem janelas, o número de sinais e a chance de operar em horário ruim sobem.
- Twelve Data gratuito: ~576 requisições por dia por ativo em 24h. Ouro e BTC juntos passam do limite de 800.
- `SPREAD_USD` e `RISCO_MAX_USD` (variáveis do GitHub) valem só para o ouro. Para outro ativo edite a ficha.

## Adicionar outro ativo

Copie uma ficha em `config/ativos.json`, ajuste símbolos, spread, unidades por 0,01 lote e janelas, e rode a validação acima. Instrumentos do Dukascopy: `npx dukascopy-node --help`.
