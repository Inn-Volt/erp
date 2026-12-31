#!/usr/bin/env bash
# Respaldo diario del servidor de InnVolt (lo corre el cron a las 03:30): los datos de la ERP y las
# cuentas (como en la migración) y los archivos. Va CIFRADO (age): el servidor solo tiene la clave
# pública, así que ni quien entrara al servidor o al bucket podría leer los respaldos.
# Quedan 7 días en el servidor y, si está configurada RESPALDO_PAR_URL, una copia en Object Storage de
# Oracle (bucket «innvolt-respaldos», gratis hasta 20 GB). Se restaura con restaurar.sh.
set -euo pipefail
cd "$(dirname "$0")/../.."
source ops/oracle/comun.sh
[[ "${RESPALDO_CLAVE_PUBLICA:-}" == age1* ]] || { echo "$(date -Is) SIN RESPALDO: falta RESPALDO_CLAVE_PUBLICA en ops/oracle/.env."; exit 1; }
DESTINO=ops/oracle/respaldos
FECHA=$(date +%F)
umask 077
mkdir -p "$DESTINO"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
cifrar() { age -r "$RESPALDO_CLAVE_PUBLICA" -o "$1.parte" && mv "$1.parte" "$1"; }

sacar_datos "$LOCAL" "$TMP" >/dev/null
# Los segundos factores (la app del celular) también: sin ellos, tras restaurar habría que activarlos de nuevo.
cols=$(columnas_comunes "$LOCAL" mfa_factors)
{ echo "COPY auth.mfa_factors ($cols) FROM stdin;"; psql_en "$LOCAL" -c "COPY (SELECT $cols FROM auth.mfa_factors WHERE status = 'verified') TO STDOUT"; echo '\.'; } >> "$TMP/auth.sql"
# El registro de los archivos en la base (qué hay, de quién, con qué versión): sin él, los archivos
# restaurados quedan en el disco pero la ERP no los ve. Sin la tabla de versiones de Storage.
pg_en pg_dump "$LOCAL" --data-only --no-owner --no-privileges -n storage -T storage.migrations < /dev/null > "$TMP/storage.sql"
tar -czf - -C "$TMP" public.sql auth.sql storage.sql | cifrar "$DESTINO/innvolt-$FECHA-datos.tgz.age"
# Los archivos (Storage), completos para restaurar de una vez.
archivos_a_tgz | cifrar "$DESTINO/innvolt-$FECHA-archivos.tgz.age"
find "$DESTINO" -name 'innvolt-*.tgz.age*' -mtime +7 -delete

fallo=0
if [[ -n "${RESPALDO_PAR_URL:-}" ]]; then
  for f in datos archivos; do
    curl -fsS --retry 3 -T "$DESTINO/innvolt-$FECHA-$f.tgz.age" "${RESPALDO_PAR_URL%/}/innvolt-$FECHA-$f.tgz.age" \
      || { echo "$(date -Is) No se pudo subir el respaldo de $f a Object Storage."; fallo=1; }
  done
fi
# vigilancia.sh avisa si esta marca tiene más de un día.
(( fallo )) || date +%s > "$DESTINO/ultimo-completo"
echo "$(date -Is) Respaldo listo: $(du -sh "$DESTINO/innvolt-$FECHA-datos.tgz.age" | cut -f1) de datos, $(du -sh "$DESTINO/innvolt-$FECHA-archivos.tgz.age" | cut -f1) de archivos."
exit $fallo
