# Sonda fontes gratuitas de posicionamento do BTC. So verifica se existe e mostra o cabecalho.
B=https://data.binance.vision/data/futures
ver() { c=$(curl -s -m 60 -o /tmp/a.zip -w '%{http_code}' "$1"); if [ "$c" = 200 ]; then echo "RES OK $2 | $(stat -c %s /tmp/a.zip) bytes | $(unzip -p /tmp/a.zip | head -2 | tr '\n' ' ' | cut -c1-260) | linhas $(unzip -p /tmp/a.zip | wc -l)"; else echo "RES FALTA $2 | http $c"; fi; }
for d in 2021-12-01 2023-01-01 2025-01-01 2026-12-20; do ver $B/um/daily/metrics/BTCUSDT/BTCUSDT-metrics-$d.zip "metrics $d"; done
for m in 2020-01 2023-01 2026-11; do ver $B/um/monthly/fundingRate/BTCUSDT/BTCUSDT-fundingRate-$m.zip "funding $m"; done
for m in 2023-01 2026-11; do ver $B/um/monthly/klines/BTCUSDT/5m/BTCUSDT-5m-$m.zip "klines5m $m"; done
for d in 2023-06-01 2024-06-01 2026-12-20; do ver $B/um/daily/liquidationSnapshot/BTCUSDT/BTCUSDT-liquidationSnapshot-$d.zip "liquidacao um $d"; ver $B/cm/daily/liquidationSnapshot/BTCUSD_PERP/BTCUSD_PERP-liquidationSnapshot-$d.zip "liquidacao cm $d"; done
for d in 2023-01-01 2026-12-20; do c=$(curl -s -m 60 -o /tmp/b.gz -w '%{http_code}' https://public.bybit.com/trading/BTCUSDT/BTCUSDT$d.csv.gz); echo "RES bybit negocios $d | http $c | $(stat -c %s /tmp/b.gz 2>/dev/null)"; done
