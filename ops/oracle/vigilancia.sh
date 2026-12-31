#!/usr/bin/env bash
# Mira cada 5 minutos que todo esté bien y avisa por correo (Resend) SOLO cuando algo cambia: cuando
# aparece un problema y cuando se arregla. Lo corre el cron. Que el servidor entero siga vivo lo mira
# otro, desde fuera (.github/workflows/vigia-oracle.yml): este no puede avisar si está apagado.
#
#   sudo -u innvolt bash /opt/innvolt/erp/ops/oracle/vigilancia.sh            revisar
#   sudo -u innvolt bash /opt/innvolt/erp/ops/oracle/vigilancia.sh --prueba   mandar un correo de prueba
set -uo pipefail
cd "$(dirname "$0")/../.."
exec 9>/tmp/innvolt-vigilancia.lock; flock -n 9 || exit 0
set -a; source ops/oracle/.env; set +a
DC=(docker compose -f ops/oracle/docker-compose.yml --env-file ops/oracle/.env)
ESTADO=ops/oracle/respaldos/vigilancia-estado; mkdir -p ops/oracle/respaldos; touch "$ESTADO"

avisar() {   # avisar <asunto> <texto>
  echo "$(date -Is) $1"; printf '%s\n' "$2"
  [[ -n "${RESEND_API_KEY:-}" && -n "${AVISO_CORREO:-}" && -n "${CORREO_REMITENTE:-}" ]] || { echo "(sin correo: faltan AVISO_CORREO, RESEND_API_KEY o CORREO_REMITENTE)"; return 1; }
  local json; json=$(python3 -c 'import json,sys; print(json.dumps({"from":sys.argv[1],"to":[sys.argv[2]],"subject":sys.argv[3],"text":sys.argv[4]}))' \
    "$CORREO_REMITENTE" "$AVISO_CORREO" "$1" "$2")
  # La llave por la entrada: no queda a la vista en la lista de procesos.
  printf 'header = "Authorization: Bearer %s"\n' "$RESEND_API_KEY" \
    | curl -fsS --max-time 20 -K - -H 'Content-Type: application/json' -d "$json" -o /dev/null https://api.resend.com/emails
}
[[ "${1:-}" != --prueba ]] || { avisar "InnVolt: prueba de la vigilancia" "Si lees esto, los avisos del servidor funcionan."; exit; }

problemas=()
# Una pasada mala no basta (un reinicio, una actualización): se mira dos veces.
revisar_servicios() {
  local s linea estado
  for s in $("${DC[@]}" config --services); do
    linea=$("${DC[@]}" ps -a --format '{{.State}} {{.Health}}' "$s" 2>/dev/null)
    case "$linea" in "running "|"running healthy"|"running starting") ;; *) echo "servicio $s: ${linea:-no está}" ;; esac
  done
  estado=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 "$URL_PUBLICA/login" 2>/dev/null)
  [[ "$estado" == 200 ]] || echo "la ERP no responde en $URL_PUBLICA"
  estado=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 "$URL_PUBLICA/auth/v1/health" 2>/dev/null)
  [[ "$estado" == 200 ]] || echo "el login no responde"
  if [[ -n "${SITIO:-}" && "${COMPOSE_PROFILES:-}" == *sitio* ]]; then
    estado=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 "https://$SITIO/" 2>/dev/null)
    [[ "$estado" == 200 ]] || echo "el sitio no responde en https://$SITIO"
  fi
}
primera=$(revisar_servicios)
if [[ -n "$primera" ]]; then sleep 45; mapfile -t problemas < <(revisar_servicios); fi

uso=$(df --output=pcent . | tail -1 | tr -dc 0-9)
(( uso < 85 )) || problemas+=("queda poco disco (más del 85 % usado)")
libre=$(awk '/MemAvailable/ {print int($2 / 1024)}' /proc/meminfo)
(( libre > 400 )) || problemas+=("queda poca memoria")
ultimo=$(cat ops/oracle/respaldos/ultimo-completo 2>/dev/null || echo 0)
(( $(date +%s) - ultimo < 27 * 3600 )) || problemas+=("no hay un respaldo completo de las últimas 27 horas")
"${DC[@]}" exec -T clamav sh -c 'find /var/lib/clamav -name "daily.c?d" -mtime -3 | grep -q .' < /dev/null 2>/dev/null \
  || problemas+=("el antivirus lleva más de 3 días sin firmas nuevas")
[[ ! -s ops/oracle/respaldos/antivirus-encontro ]] || problemas+=("el antivirus encontró archivos guardados con problemas (revisar-archivos.sh)")

ahora=$(printf '%s\n' "${problemas[@]}" | grep . | sort -u)
antes=$(cat "$ESTADO")
if [[ "$ahora" != "$antes" ]]; then
  if [[ -n "$ahora" ]]; then avisar "InnVolt: hay un problema en el servidor" "$ahora"; else avisar "InnVolt: el servidor está bien de nuevo" "Se arregló:
$antes"; fi
  # Sin correo configurado no se insiste; si Resend falló, se reintenta a la próxima.
  if [[ $? -eq 0 || -z "${AVISO_CORREO:-}" ]]; then printf '%s' "$ahora" > "$ESTADO"; fi
fi
# Archivos rechazados por el antivirus en los últimos 5 minutos: se avisa siempre.
virus=$("${DC[@]}" logs --no-log-prefix --since 5m archivos 2>/dev/null | grep '"rechazado":"virus"')
[[ -z "$virus" ]] || avisar "InnVolt: el antivirus frenó una subida" "$virus"
exit 0
