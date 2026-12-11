# Auditoria do código que já estava no ar

Achados ao ler `api/radar.js`, `api/smc.js`, `api/intel.js`, `vercel.json` e o `README.md`. **Nada disso foi alterado nesta branch**: decida o que corrigir.

| # | Onde | O que encontrei | Impacto |
|---|---|---|---|
| 1 | `api/smc.js` | Pede intervalo `4h` ao Yahoo. Pelo que sei, o Yahoo não oferece esse intervalo (só 1h e 1d, entre outros). Como as chamadas usam `allSettled`, a falha vira `NEUTRO` sem aviso | O viés **H4 do painel provavelmente nunca funciona** e o score de confluências fica sempre incompleto. Confirmar abrindo `/api/smc` e olhando `timeframes.H4` |
| 2 | `api/smc.js`, `api/intel.js` | Usam `GC=F` (futuro do ouro) como se fosse o XAUUSD | O futuro tem diferença de base em relação ao spot da corretora; as zonas do painel não batem exatamente com as do seu gráfico |
| 3 | `api/radar.js` | Só considera operacional das 09:00 às 12:30 de Brasília | O semáforo **nunca fica verde** de madrugada (Londres, 05h) nem à noite (Tóquio e Hong Kong). O sistema novo lê as janelas de `config/janelas.json` |
| 4 | `api/radar.js` | O aviso de "Fixing LBMA" testa `hour === 7` dentro de um bloco que só roda entre 9 e 12,5 | Código morto: o aviso nunca dispara |
| 5 | `vercel.json` | `crons` aponta para `/api/update-calendar`, que não existe | Falha 404 todo dia útil às 08:00 UTC (inofensivo, mas sujeira nos logs) |
| 6 | `api/intel.js` | Link do COT tem o ano `2026` fixo e a data é calculada por regra; os números são lidos por posição no texto | Frágil: no ano que vem (ou se a CFTC mudar o formato) cai no fallback "COT indisponível" |
| 7 | `api/intel.js` | Classificação de notícia por lista de palavras-chave, com probabilidades fixas escritas no código (ex.: 30% de anulação) | Esses percentuais não vêm de dados; o banco novo existe justamente para medir isso |
| 8 | `api/radar.js` | Usa goldapi.io, e o README cita 100 requisições/mês no plano gratuito | Com cache de 5 min e a página aberta, são até 288 chamadas por dia: o limite estoura no primeiro dia |
| 9 | `README.md` | Regra 3: até **10% da banca por operação** | Dois stops seguidos tiram cerca de 19% da banca. A decisão é sua, mas vale rever esse número antes de passar para dinheiro real |

## Sobre o "script a cada 5 minutos"

Não encontrei nenhum processo agendado no repositório. Os 5 minutos vêm do **cache de 270 s** das funções da Vercel e do **auto-refresh de 50 s** do navegador (`public/index.html`): o cálculo só roda quando alguém está com a página aberta. Por isso o painel não consegue avisar você quando estiver fechado. É esse buraco que o `scripts/alerta.mjs` e o workflow agendado cobrem.
