# Template de Registro de Trade — XAUUSD

> Preencher **imediatamente** após fechar cada operação. Tempo médio: 60 segundos.

---

## Trade #[NÚMERO] — [DATA] [HORÁRIO]

### 1. Contexto
- **Sessão:** [ ] Ásia  [ ] Londres  [ ] Overlap NY+LON  [ ] NY  [ ] Pós-fechamento
- **Horário da entrada (GMT-3):** ___:___
- **Havia dado macro nas próximas 2h?** [ ] Sim → Qual: _________  [ ] Não
- **DXY no momento:** ↗️ Subindo / ↘️ Caindo / ↔️ Neutro
- **US10Y no momento:** ↗️ Subindo / ↘️ Caindo / ↔️ Neutro

### 2. Setup SMC
- **Confluências presentes:**
  - [ ] Narrativa H4/H1 alinhada
  - [ ] Sweep confirmado (pavio na liquidez)
  - [ ] Displacement M5/M15 (candle de força + FVG)
  - [ ] DXY na direção oposta
- **Total de confluências:** ___ / 4
- **Tipo de entrada:** [ ] Order Block  [ ] FVG  [ ] Breaker  [ ] Sweep + MSS
- **Timeframe da entrada:** [ ] M5  [ ] M15  [ ] M30

### 3. Execução
- **Lote:** 0.0___
- **Stop (pontos):** ___  |  **Stop ($):** $___
- **Alvo (pontos):** ___  |  **Alvo ($):** $___
- **Resultado:** [ ] Gain $___  [ ] Loss $___  [ ] Break-even

### 4. Classificação do Resultado
- [ ] ✅ **Acerto estrutural** — setup funcionou dentro das regras
- [ ] ⚠️ **Ruído externo** — macro, fixing LBMA, divergência de DXY/índices
- [ ] ❌ **Erro de execução** — entrei antes do fechamento / movi o stop / fora de horário

### 5. Análise Rápida
- **O que funcionou:**
- **O que não funcionou / motivo do stop:**
- **Nova diretiva identificada?** [ ] Sim → adicionar em black-list-ruidos.md  [ ] Não

### 6. Disciplina
- **Nota de disciplina (1–5):** ___
- **Print salvo?** [ ] Sim (pasta `/03-diario-ruidos/[resultado]/`)  [ ] Não

---
*Use este template tanto para Gains quanto para Losses. A IA precisa de AMBOS para identificar padrões.*
