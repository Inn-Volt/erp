#!/usr/bin/env bash
# Crea o pone al día la estructura de la base del servidor con los mismos SQL de siempre, en el mismo
# orden que las pruebas (tests/sql/correr.sh). Todos son idempotentes: se pueden volver a correr.
#
#   bash ops/oracle/migraciones.sh                       todas, en orden
#   bash ops/oracle/migraciones.sh supabase_fase20_x.sql una nueva (lo que antes era pegarla en Supabase)
set -uo pipefail
cd "$(dirname "$0")/../.."
DC=(docker compose -f ops/oracle/docker-compose.yml --env-file ops/oracle/.env)

source ops/oracle/fases.sh
mapfile -t ORDEN < <(fases_en_orden)
[[ $# -gt 0 ]] && ORDEN=("$@")

# La base, el login y los archivos tienen que estar arriba: crean sus esquemas (auth, storage) al partir.
for s in db auth storage; do
  for _ in $(seq 1 60); do
    [[ "$("${DC[@]}" ps --format '{{.Health}}' "$s" 2>/dev/null)" == "healthy" ]] && break
    sleep 2
  done
done

fallo=0
for f in "${ORDEN[@]}"; do
  [[ -f "$f" ]] || { echo "No existe $f"; fallo=1; continue; }
  if salida=$("${DC[@]}" exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q < "$f" 2>&1); then
    echo "ok   $f"
  else
    echo "FALLA $f"; echo "$salida" | grep -v "NOTICE\|skipping" | tail -8; fallo=1
  fi
done
# PostgREST relee la estructura (tablas y funciones nuevas).
"${DC[@]}" exec -T db psql -U postgres -d postgres -q -c "NOTIFY pgrst, 'reload schema';" >/dev/null
exit $fallo
