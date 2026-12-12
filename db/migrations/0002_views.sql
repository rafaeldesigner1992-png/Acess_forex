-- Views de estatistica. Todas trazem o tamanho da amostra: ignore grupos com poucos casos.
-- "amostra_suficiente" = pelo menos 30 operacoes fechadas (alvo ou stop).

create or replace view v_desempenho_por_tipo as
select s.modo, z.tipo, s.timeframe_entrada,
       count(*)                                                   as sinais,
       count(*) filter (where r.resultado in ('alvo','stop'))     as fechados,
       count(*) filter (where r.resultado = 'alvo')               as acertos,
       round(100.0 * count(*) filter (where r.resultado = 'alvo')
             / nullif(count(*) filter (where r.resultado in ('alvo','stop')), 0), 1) as taxa_acerto_pct,
       round(avg(r.rr_real) filter (where r.resultado in ('alvo','stop','expirado')), 3) as expectativa_r,
       round(avg(s.rr_previsto), 2)                               as rr_previsto_medio,
       (count(*) filter (where r.resultado in ('alvo','stop')) >= 30) as amostra_suficiente
from sinais s
join zonas z      on z.id = s.zona_id
join resultados r on r.sinal_id = s.id
group by s.modo, z.tipo, s.timeframe_entrada;

create or replace view v_desempenho_por_sessao as
select s.modo, coalesce(s.contexto->>'sessao', 'n/d') as sessao,
       count(*)                                               as sinais,
       count(*) filter (where r.resultado in ('alvo','stop')) as fechados,
       round(100.0 * count(*) filter (where r.resultado = 'alvo')
             / nullif(count(*) filter (where r.resultado in ('alvo','stop')), 0), 1) as taxa_acerto_pct,
       round(avg(r.rr_real) filter (where r.resultado in ('alvo','stop','expirado')), 3) as expectativa_r,
       (count(*) filter (where r.resultado in ('alvo','stop')) >= 30) as amostra_suficiente
from sinais s
join resultados r on r.sinal_id = s.id
group by s.modo, coalesce(s.contexto->>'sessao', 'n/d');

create or replace view v_desempenho_por_hora_brt as
select s.modo, extract(hour from s.hora at time zone 'America/Sao_Paulo')::int as hora_brt,
       count(*)                                               as sinais,
       count(*) filter (where r.resultado in ('alvo','stop')) as fechados,
       round(100.0 * count(*) filter (where r.resultado = 'alvo')
             / nullif(count(*) filter (where r.resultado in ('alvo','stop')), 0), 1) as taxa_acerto_pct,
       round(avg(r.rr_real) filter (where r.resultado in ('alvo','stop','expirado')), 3) as expectativa_r,
       (count(*) filter (where r.resultado in ('alvo','stop')) >= 30) as amostra_suficiente
from sinais s
join resultados r on r.sinal_id = s.id
group by s.modo, extract(hour from s.hora at time zone 'America/Sao_Paulo')::int;

create or replace view v_reacao_noticias as
select n.tema, n.tom, r.ativo,
       count(*)                      as noticias,
       round(avg(r.var_5min), 4)     as media_5min_pct,
       round(avg(r.var_15min), 4)    as media_15min_pct,
       round(avg(r.var_60min), 4)    as media_60min_pct,
       round(stddev(r.var_15min), 4) as desvio_15min_pct,
       (count(*) >= 30)              as amostra_suficiente
from noticias n
join reacao_noticia r on r.noticia_id = n.id
group by n.tema, n.tom, r.ativo;
