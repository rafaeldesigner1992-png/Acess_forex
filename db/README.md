# Banco (Neon / Postgres)

- `migrations/0001_base.sql`: tabelas `candles`, `contexto`, `noticias`, `reacao_noticia`, `zonas`, `sinais`, `resultados`, `estado_painel`, `alertas_enviados`.
- `migrations/0002_views.sql`: `v_desempenho_por_tipo`, `v_desempenho_por_sessao`, `v_desempenho_por_hora_brt`, `v_reacao_noticias`.

Postgres puro, sem recurso exclusivo de nenhum provedor: serve no Neon e, se um dia mudar, em qualquer outro.
Testado em Postgres 16 local (aplicação das duas migrações, inserção de linhas de exemplo e consulta das views).

Como aplicar: colar os dois arquivos, em ordem, no **SQL Editor** do Neon.

Regras do esquema:
- `candles` aceita várias fontes para a mesma vela (a chave inclui `fonte`).
- `noticias.hora_publicacao` é a hora em que a notícia **saiu**, nunca a da coleta; `hash` evita duplicar a mesma manchete.
- `sinais.modo` separa `backtest`, `demo` e `real`: nunca misture os três numa conta.
- `resultados.rr_real` está em R (1 R = perda total da operação).
- O site lê o banco por `api/estatisticas.js` (servidor); o navegador nunca recebe a string de conexão.
