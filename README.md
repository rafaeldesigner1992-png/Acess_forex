# XAUUSD System — Radar de Ruídos + Diretivas SMC

Sistema de filtragem de ruído e gestão de diretivas para operação no ouro (XAUUSD) com Smart Money Concepts.

**Stack:** GitHub (cérebro) + Vercel (painel radar) + IA Claude/Gemini (auditoria semanal)

---

## Estrutura do Repositório

```
xauusd-system/
├── 01-diretivas/
│   ├── regras-ativas.md          ← O que seguir hoje
│   ├── black-list-ruidos.md      ← Condições proibidas descobertas pelos stops
│   └── vies-e-regime.md          ← Como classificar tendência e correlações
│
├── 02-dados-mercado/
│   ├── macro-calendario/         ← CPI, NFP, FOMC (CSV diário)
│   ├── correlacoes/              ← DXY, US10Y, US30 registros
│   ├── sessoes-liquidez/         ← Referência de horários
│   └── historico-mt5/            ← Exportações CSV da corretora
│
├── 03-diario-ruidos/
│   ├── template-trade.md         ← Template para registrar cada trade
│   ├── trades-validos/           ← Setups que funcionaram (prints + notas)
│   ├── stops-por-ruido/          ← Stops causados por ruído externo
│   └── afastamentos-padrao/      ← Quando OB/FVG falhou sem motivo claro
│
├── 04-prompts-e-revisoes/
│   ├── prompt-auditor-ia.md      ← Prompt para revisão semanal com IA
│   └── revisao-semanal/          ← Relatórios gerados a cada sexta
│
├── api/
│   └── radar.js                  ← Vercel serverless: cotação + sessão + diretivas
│
├── public/
│   └── index.html                ← Painel radar (atualização a cada 50s)
│
└── vercel.json                   ← Configuração de deploy
```

---

## Como Fazer o Deploy

### 1. GitHub
```bash
git init
git add .
git commit -m "feat: estrutura inicial do sistema XAUUSD"
git remote add origin https://github.com/SEU_USUARIO/xauusd-system.git
git push -u origin main
```

### 2. Vercel
1. Acesse [vercel.com](https://vercel.com) → **New Project**
2. Importe o repositório `xauusd-system` do GitHub
3. Em **Environment Variables**, adicione:
   - `GOLD_API_KEY` → sua chave do [goldapi.io](https://goldapi.io) (free: 100 req/mês)
   - `GITHUB_TOKEN` → Personal Access Token do GitHub (permissão `repo:read`)
   - `GITHUB_REPO` → `SEU_USUARIO/xauusd-system`
4. **Deploy** → URL gerada automaticamente (ex: `xauusd-system.vercel.app`)

### 3. Acesso
- Painel radar: `https://xauusd-system.vercel.app`
- API de dados: `https://xauusd-system.vercel.app/api/radar`

---

## Fluxo de Trabalho Diário

### Antes do Pregão (08h30)
1. Abrir o painel no celular ou segunda tela
2. Marcar os 6 itens do checklist pré-entrada
3. Se semáforo 🔴 → não operar

### Durante o Pregão
- Painel atualiza automaticamente a cada 50 segundos
- Usar apenas como contexto e filtro — nunca como gatilho de entrada
- Registrar cada trade no `template-trade.md` imediatamente após fechar

### Pós-Pregão (Sexta-feira ou Domingo)
1. Coletar 10+ registros de trades
2. Rodar o prompt em `04-prompts-e-revisoes/prompt-auditor-ia.md`
3. Adicionar novas regras ao `black-list-ruidos.md`
4. Versionar mudanças com data

---

## Regras Absolutas (Nunca Negociar)

| # | Regra |
|---|-------|
| 1 | Sem entradas fora de 09h00–12h30 (Brasília) |
| 2 | Sem entradas 30min antes / 15min após dado vermelho USD |
| 3 | Nunca arriscar mais de 10% da banca por trade |
| 4 | Exigir 4 de 4 confluências SMC para entrar |
| 5 | Máximo 2 stops por dia — após isso, encerrar operações |
| 6 | Na Fase 1 (banca $50–$150): apenas 0.01 lote |

---

## Plano de Escala

| Fase | Banca | Lote Máx | Alvo Diário |
|------|-------|----------|-------------|
| 1 Validação | $50–$150 | 0.01 | $5–$15 |
| 2 Tração | $150–$400 | 0.02–0.03 | $20–$45 |
| 3 Escala | $400–$800+ | 0.05–0.10 | $80–$120+ |

---

## Sistema de Probabilidade (em construção, tudo desligado por padrão)

Alertas no Telegram, mapa de zonas (OB/FVG/IFVG/Breaker), banco Neon com taxa de acerto real e classificação de notícias.
Comece por **[docs/LEIA-PRIMEIRO.md](docs/LEIA-PRIMEIRO.md)**. Regras das zonas em [docs/REGRAS-ZONAS.md](docs/REGRAS-ZONAS.md); achados sobre o código atual em [docs/AUDITORIA-CODIGO-ATUAL.md](docs/AUDITORIA-CODIGO-ATUAL.md).

Atenção: as regras acima (janela 09h00–12h30, máximo de 2 stops por dia, 4 de 4 confluências) pertencem ao painel atual. O alerta novo usa as janelas de `config/janelas.json` e **ainda não aplica** o limite de 2 stops por dia.
