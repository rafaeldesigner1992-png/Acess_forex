# Diretivas de Execução — XAUUSD (SMC + Filtro Macro)
> Versão: 1.0 | Atualizado: 2026-12-07

---

## ✅ JANELA DE OPERAÇÃO PERMITIDA (Horário de Brasília, GMT-3)

| Sessão | Horário | Status |
|--------|---------|--------|
| Abertura Londres | 05h00 – 08h00 | ⚠️ Monitorar |
| Overlap Londres + NY | **09h00 – 12h30** | ✅ **JANELA PRINCIPAL** |
| Fixing LBMA | 07h30 e 12h00 | ⚠️ Pico de volatilidade |
| Abertura NY (US30) | 10h30 | ✅ Segunda onda de volatilidade |
| Fora dessas janelas | 12h30 – 05h00 | 🚫 BLOQUEADO |

---

## 🚫 ANULADORES DE RUÍDO (Quando NÃO operar)

### Bloqueio por Horário
- Proibido abrir ordens entre **17h00 e 04h00** (sessão asiática/rollover)
- Risco de spread alargado e movimentos erráticos sem volume institucional

### Bloqueio por Notícia (USD Alto Impacto)
- **30 minutos ANTES** e **15 minutos APÓS** qualquer dado vermelho:
  - CPI (Inflação)
  - NFP (Payrolls)
  - FOMC / Decisão de Juros do Fed
  - PCE, PMI, Jobless Claims
- Regra: estrutura técnica será varrida pela macro — não entre

### Bloqueio por Divergência Macro
- Se **DXY (Índice Dólar) + US10Y (Yield 10 anos)** ambos subindo forte → **bloquear compras** no ouro
- Se ambos caindo forte → **bloquear vendas** no ouro
- Exigir alinhamento ou neutralidade intermercados antes de entrar

---

## 🎯 GATILHO DE ALTA PROBABILIDADE (4 Confluências Obrigatórias)

Para validar uma entrada, exigir **TODAS as 4**:

1. **Narrativa H4/H1** — Preço atingiu zona de liquidez externa (máx/mín do dia anterior ou da sessão de Londres)
2. **Sweep Confirmado** — Preço varreu essa liquidez com pavio (stop hunt) na abertura de NY (09h30–11h00)
3. **Deslocamento (Displacement)** — Candle de força em M5/M15 quebrando estrutura (MSS/CHoCH) deixando FVG limpo
4. **Confirmação Intermercado** — DXY reagindo na direção OPOSTA ao ouro no mesmo instante

### Pontuação de Entrada
| Confluências | Lote Permitido | Decisão |
|-------------|----------------|---------|
| 4/4 | 0.01 (fase atual) | ✅ Entrar |
| 3/4 | 0.01 reduzido | ⚠️ Aguardar ou skip |
| < 3 | — | 🚫 Não entrar |

---

## 📊 PLANO DE ESCALA DE BANCA

| Fase | Banca | Lote Máx | Risco/Trade | Alvo Diário | Objetivo |
|------|-------|----------|-------------|-------------|---------|
| **1 (Validação)** | $50–$150 | 0.01 | $2,50–$5,00 | $5–$15 | Validar diretivas e sobreviver |
| **2 (Tração)** | $150–$400 | 0.02–0.03 | $10–$15 | $20–$45 | 1–2 setups perfeitos/dia |
| **3 (Escala)** | $400–$800+ | 0.05–0.10 | $25–$40 | $80–$120+ | Meta diária com risco controlado |

> ⚠️ **REGRA ABSOLUTA:** Nunca arriscar mais de 10% da banca em um único trade

---

## 📝 REGISTRO OBRIGATÓRIO PÓS-TRADE

Preencher após CADA operação (gain ou loss):

```
Horário/Sessão:
Contexto Macro (havia notícia?):
Estrutura H4/H1:
Confluências presentes (1–4):
Tipo de entrada (OB / FVG / Sweep):
Resultado:
Classificação: [ ] Acerto estrutural  [ ] Ruído externo  [ ] Erro de execução
Nota de disciplina (1–5):
```
