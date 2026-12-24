# Indicador do TradingView

Arquivo: `tradingview/ouro-smc.pine` (Pine Script v5). Espelha as regras do sistema.

## Como instalar

1. Abra tradingview.com, entre na sua conta e abra o gráfico do ouro (XAUUSD) em **5 minutos**.
2. Abaixo do gráfico, abra o **Editor de Pine**.
3. Apague o texto de exemplo, cole o conteúdo de `ouro-smc.pine` e clique em **Adicionar ao gráfico**.
4. Se aparecer erro vermelho, copie a mensagem e envie para ajuste.

## O que ele mostra

- Zonas FVG, OB, IFVG e BREAKER (caixas coloridas; apagam depois de tocadas e somem ao serem invalidadas).
- Viés D1, H4 e H1 e o viés final, no painel.
- Janelas de Tóquio, Hong Kong e Londres (fundo amarelo).
- Setas de sinal com linhas de entrada (branca), stop (vermelha) e alvo (verde).
- Fase AMD atual (A, M ou D) com a faixa tracejada.
- Alerta "Ouro SMC: LIBERADO" (menu de alertas do TradingView).

## Limites

- O preço do TradingView vem de outra corretora: pode diferir alguns dólares da Exness. Use para ler a estrutura; a entrada confirme no terminal da Exness.
- Não inclui o filtro de notícias nem a comparação entre fontes.
- O alvo usa os swings que o gráfico carrega, então pode diferir um pouco do alerta do Telegram.
- Nunca foi compilado nem comparado sinal a sinal com o código do sistema. Tratar como versão 0.1.

## Outros ativos (BTC)

No gráfico do BTC, abra as configurações do indicador e ajuste:

- **Spread:** 6.4 (em preço).
- **Unidades em 0,01 lote:** 0.01.
- **Ativo 24h:** ligado (ignora as janelas).

Para o ouro, os padrões já servem (spread 0.30, unidades 1).

## v6 "SMC Pro v6 [Rafael]" (mesmo arquivo `tradingview/ouro-smc.pine`)

O que muda em relacao ao SMC Pro v5 do Rafael:

- Stop **alem da zona** (borda distante + 0,1 ATR), nao na vela anterior.
- OB real (deslocamento >= 1,5 ATR), FVG/OB/IFVG/BREAKER **persistentes** ate serem tocados ou quebrados.
- Vies EMA20/50 em D1/H4/H1 usando so barras **fechadas** (sem olhar o futuro).
- RR liquido de spread, limite de risco e janelas Toquio/HK/Londres que **bloqueiam** o sinal.
- Liquidez BSL/SSL por pivo, removida quando varrida; BOS/CHoCH por fechamento alem do pivo.
- **Direcionamento**: tabela e linhas com a melhor VENDA e a melhor COMPRA (entrada, stop, TP, RR, risco em US$, liquidez logo apos o stop, vies e premio/desconto).
- Correcao: o alvo nao quebra mais quando ainda nao ha pivos.

Use no grafico de **5 minutos** (as regras foram validadas em M5). O direcionamento e leitura: so o Telegram/semaforo libera.
Nao foi compilado fora do TradingView: se aparecer erro vermelho no editor, mande o texto do erro.
