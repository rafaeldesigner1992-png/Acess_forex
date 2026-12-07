# Prompt Auditor IA — Revisão Semanal XAUUSD

> Rodar toda **sexta-feira após 18h** ou **domingo antes das 20h**.  
> Cole os trades da semana + este prompt no Claude ou no Gemini.

---

## PROMPT COMPLETO (copiar e colar)

```
Atue como um gestor de risco institucional especialista em XAUUSD e Smart Money Concepts (SMC).

Analise os registros de trades abaixo comparando-os com as regras em [colar conteúdo de regras-ativas.md].

TRADES DA SEMANA:
[colar os templates de trade preenchidos]

Identifique e responda:

1. DIAGNÓSTICO DE FALHAS
   - Qual % dos stops ocorreu por: (a) violação de horário, (b) notícia macro, (c) operação contra tendência maior, (d) erro de execução?
   - Quais padrões SMC (OB, FVG, Breaker, Sweep) tiveram maior taxa de falha e em qual sessão?

2. PADRÕES DE RUÍDO
   - Identifique as 3 condições que mais apareceram nos trades negativos
   - Alguma condição específica (horário, DXY, correlação) aparece repetidamente nos losses?

3. NOVAS DIRETIVAS
   Escreva exatamente 3 novas diretivas no formato:
   "SE [condição de ruído identificada nos logs] → ENTÃO [ação de bloqueio ou ajuste de risco]"

4. VALIDAÇÃO DAS REGRAS ATUAIS
   - Alguma regra atual em regras-ativas.md está travando oportunidades boas? Qual e por quê?
   - Alguma regra atual não teve trades que a testassem? (candidata a remover se continuar sem dados)

5. RESUMO EXECUTIVO
   - Taxa de acerto da semana: X%
   - Principal fonte de ruído identificada
   - Uma única ação prioritária para a semana seguinte
```

---

## Como Usar o Resultado

1. **Novas diretivas** → Copiar para `01-diretivas/black-list-ruidos.md` com a data
2. **Regras a remover** → Mover para a seção "Histórico de Remoções" em `black-list-ruidos.md`
3. **Ajustes em regras-ativas.md** → Versionar com data no arquivo `historico-versoes.md`
4. **Nunca apagar** dados de trades — apenas classificar

---

## Checklist Pré-Mercado (Rodar Todo Dia às 08h30)

```
□ Verificar calendário econômico (Forex Factory) → há dado vermelho antes de 13h?
□ Checar DXY e US10Y: direção + % de variação nas últimas 4h
□ Identificar liquidez do dia anterior: PDH e PDL no gráfico H4
□ Confirmar estrutura H4: uptrend / downtrend / lateral?
□ Verificar se estou dentro do limite de stops do dia (máx. 2 stops)
□ Resultado: [ ] VERDE — janela aberta  [ ] AMARELO — aguardar  [ ] VERMELHO — dia bloqueado
```
