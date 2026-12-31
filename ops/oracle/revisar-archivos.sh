#!/usr/bin/env bash
# Pasa el antivirus por TODO lo guardado (lo que vino de Supabase no pasó por la puerta de los
# archivos, y las firmas nuevas descubren cosas viejas). No borra nada: informa. Domingos a las 02:00.
#
#   sudo -u innvolt bash /opt/innvolt/erp/ops/oracle/revisar-archivos.sh
set -uo pipefail
cd "$(dirname "$0")/../.."
DC=(docker compose -f ops/oracle/docker-compose.yml --env-file ops/oracle/.env)
MARCA=ops/oracle/respaldos/antivirus-encontro; mkdir -p ops/oracle/respaldos
for _ in $(seq 1 90); do "${DC[@]}" exec -T clamav clamdscan --ping 1 >/dev/null 2>&1 < /dev/null && break; sleep 4; done
# --fdpass: el antivirus lee cada archivo sin tener permisos sobre la carpeta.
salida=$("${DC[@]}" exec -T clamav clamdscan --fdpass --multiscan --infected /revisar 2>&1 < /dev/null); estado=$?
echo "$(date -Is) Antivirus:"; echo "$salida"
case $estado in
  0) rm -f "$MARCA"; echo "Todo limpio." ;;
  1) printf '%s\n' "$salida" | grep 'FOUND$' > "$MARCA"; echo "Encontró archivos con problemas (arriba). Bórralos desde la ERP." ;;
  *) echo "No se pudo revisar." ;;
esac
exit $estado
