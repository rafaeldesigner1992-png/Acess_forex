# Sistema de Probabilidade do Ouro — leia primeiro

Esta branch (`feat/estrutura-probabilidade`) adiciona, **sem alterar o painel que está no ar**, toda a estrutura para:

1. **Alertar no Telegram** quando o estado mudar (LIBERADO / BLOQUEADO / zona armada / preço perto da zona).
2. **Mapear zonas** (OB, FVG, IFVG, Breaker) com faixa, stop, alvo e RR, mesmo quando o painel está bloqueado.
3. **Medir a taxa de acerto real** de cada tipo de zona num banco **Neon** (Postgres), por sessão, hora e timeframe.
4. **Classificar notícias** com Claude Haiku e medir a reação do ouro, do dólar e do petróleo depois de cada uma.

> **Tudo vem desligado.** Nenhuma API nova é chamada até você ligar cada chave em `ENABLE_*`.
> Os testes offline passam (13/13) e as migrações SQL foram aplicadas num Postgres 16 de teste.

## Mapa de pastas

| Pasta | O que é |
|---|---|
| `lib/smc/` | Detecção objetiva de zonas, plano de trade (entrada/stop/alvo/RR) e viés D1/H4/H1 |
| `lib/backtest/` | Backtest vela a vela, sem olhar o futuro, com spread; métricas |
| `lib/providers/` | Fontes de preço com reserva e conferência (Twelve Data → goldprice.dev → Yahoo) |
| `lib/noticias/` | Classificador Haiku (desligado), reação do preço, dedupe |
| `lib/` (raiz) | Neon (`db.mjs`), Telegram, semáforo, estado, textos dos alertas, sessões |
| `db/migrations/` | `0001_base.sql` (tabelas) e `0002_views.sql` (estatísticas) |
| `scripts/` | `alerta`, `backtest`, `backfill`, `migrar`, `classificar-noticias`, `testar-conexao` |
| `config/janelas.json` | Sessões em que o sistema pode liberar entrada (você edita) |
| `api/estatisticas.js` + `public/probabilidade.html` | Página nova de estatísticas (não mexe no painel atual) |
| `.github/workflows/` | `manutencao.yml` (roda tudo por botão) e `alerta.yml` (agendamento, desligado) |
| `docs/` | Este guia, regras das zonas e auditoria do código atual |

## Testar agora, offline (sem chave nenhuma)

```
node --test tests/*.test.mjs          # 13 testes
node scripts/alerta.mjs --fixture     # simula um ciclo de alerta com velas SINTÉTICAS
node scripts/backtest.mjs --fixture   # backtest em velas SINTÉTICAS (resultado sem significado)
```

## Passo a passo de amanhã (ordem importa; ligue uma coisa por vez)

Os tempos são estimativas minhas.

**1. Revisar a branch (15 min).** Abra o preview da Vercel dessa branch e confira: o painel atual continua igual e `/probabilidade.html` abre mostrando "Banco ainda não conectado". Só então faça o merge.

**2. Criar o banco no Neon (5 min).**
- [ ] Criar projeto no Neon e copiar a *connection string* **pooled** (`...-pooler...neon.tech...`).
- [ ] No GitHub: Settings > Secrets and variables > Actions > **Secrets**: `DATABASE_URL`.
- [ ] Mesmo lugar, aba **Variables**: `ENABLE_DB` = `1`.
- [ ] Na Vercel: Environment Variables: `DATABASE_URL` e `ENABLE_DB=1`.

**3. Criar as tabelas (5 min).**
- [ ] Neon > SQL Editor: colar `db/migrations/0001_base.sql` e rodar; depois `0002_views.sql`.
- [ ] GitHub > Actions > **Manutencao** > Run workflow > `testar-conexao`. Deve mostrar `OK Neon` e `tabelas do sistema encontradas: 5 de 5`.
- ⚠️ O acesso ao Neon (`lib/db.mjs`) usa SQL por HTTP e **ainda não foi testado num banco real**. Se der erro aqui, o plano B é trocar só esse arquivo por um driver `pg`.

**4. Bot do Telegram (5 min).**
- [ ] No Telegram, falar com `@BotFather`, `/newbot`, copiar o token.
- [ ] Mandar "oi" para o seu bot.
- [ ] Secrets: `TELEGRAM_BOT_TOKEN`. Variables: `ENABLE_TELEGRAM=1`.
- [ ] Actions > Manutencao > `descobrir-telegram-chat-id`, copiar o número e salvar em Secrets como `TELEGRAM_CHAT_ID`.
- [ ] Rodar `testar-conexao` de novo: deve mostrar `OK Telegram`.

**5. Twelve Data (5 min).**
- [ ] Criar conta gratuita, copiar a chave: Secrets `TWELVEDATA_API_KEY`, Variables `ENABLE_TWELVEDATA=1`.
- [ ] `testar-conexao`: o ponto crítico é se `XAU/USD` responde no plano gratuito. Se não, ver o plano Grow (a partir de US$29/mês, inclui commodities).

**6. Histórico (1 a 3 dias, por causa do limite diário gratuito).**
- [ ] Manutencao > `backfill-1-lote` (traz até 5.000 velas M5 por vez, cerca de 17 dias).
- [ ] Repetir nos dias seguintes para formar alguns meses. Depois fazer o mesmo para H1, H4 e D1 (hoje o viés usa M5 agregado; ver pendências).

**7. Primeiro backtest real (10 min).**
- [ ] Manutencao > `backtest-banco-e-gravar`.
- [ ] Abrir `/probabilidade.html`. Linhas apagadas têm menos de 30 operações: não conclua nada delas.
- [ ] Antes de confiar no número: conferir spread (`SPREAD_USD`) com o da sua conta Exness.

**8. Notícias (outro dia).** Falta escolher e plugar a fonte de manchetes (ver documento do mapa de construção). O classificador já está pronto: `ENABLE_HAIKU=1` + `ANTHROPIC_API_KEY`.

**9. Agendar o alerta (só depois de 3 e 4 funcionando).** Em `.github/workflows/alerta.yml`, descomentar o bloco `schedule`. O GitHub atrasa agendamentos; para disparo exato no instante do evento será preciso um servidor sempre ligado.

## O que você precisa decidir

- **Fim de cada janela** em `config/janelas.json`. Coloquei Tóquio 09:00–12:00, Hong Kong 09:30–12:30, Londres 08:00–11:30 (horário local de cada bolsa). Nova York está desligada. São sugestões minhas.
- **Spread real da Exness** (`SPREAD_USD`, hoje 0,30). Spread subestimado infla o resultado.
- **Preço da corretora:** a execução acontece no feed da Exness, que difere das APIs. Uma ponte com o MetaTrader 5 é o próximo passo natural, mas não está nesta branch.

## O que ficou de fora de propósito

- Coleta de manchetes e de ativos correlacionados (DXY, Nasdaq, petróleo etc.) por candle: a tabela `contexto` e `noticias` já existem, falta plugar as fontes.
- Viés D1/H4/H1 vindo de velas próprias de cada timeframe (hoje é derivado do M5 por agregação).
- Qualquer ordem automática na corretora. O sistema só avisa.

## Limites que você precisa saber

- Resultado de backtest não garante resultado futuro. Só vale com **amostra grande** (30 fechadas é o mínimo para a página parar de apagar a linha, não para provar algo).
- Os dados sintéticos de `--fixture` são inventados: servem para testar o encanamento, não a estratégia.
- Ferramenta de apoio, não recomendação de investimento.
