#!/usr/bin/env bash
# Prueba completa del servidor de InnVolt en una máquina limpia (GitHub Actions, ARM como el Ampere
# de Oracle). Recorre lo mismo que se hará en Oracle, con los scripts de verdad:
#   1. un «Supabase de origen» (el mismo stack, otro proyecto) con datos y fases solo hasta la mínima (34);
#   2. el servidor nuevo: estructura, app construida, todo arriba;
#   3. migrar-desde-supabase.sh → login con la misma contraseña, datos, logo, archivos, campanita, app;
#   3b. seguridad: virus y archivos disfrazados, redes separadas, doble factor, puertas cerradas;
#   4. respaldo.sh (cifrado) → se borra algo → restaurar.sh → todo de vuelta;
#   5. agregar-sitio.sh (un sitio Next mínimo, en una dirección local con HTTPS);
#   6. cambiar-direccion.sh a una dirección con HTTPS (80/443 como en Oracle).
# Necesita Docker, Node 22 y `npm ci` hecho en la raíz. Sale con error al primer fallo.
set -euo pipefail
cd "$(dirname "$0")/../../.."
[[ "${CI:-}" == true ]] || { echo "Solo en una máquina desechable (GitHub Actions): borra ops/oracle/.env y los datos."; exit 1; }
OR=/tmp/origen
DATOS_OR=/tmp/origen-datos
grupo() { echo "::group::$*"; }
fin() { echo "::endgroup::"; }
falla() { echo "::error::$*"; exit 1; }
val() { grep "^$1=" "$2" | head -1 | cut -d= -f2- | tr -d '"'; }   # val CLAVE archivo.env
DC=(docker compose -f ops/oracle/docker-compose.yml --env-file ops/oracle/.env)
sql() { "${DC[@]}" exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -At -c "$1"; }
espera() {   # espera <descripción> <comando…>: hasta 3 minutos
  local que="$1"; shift
  for _ in $(seq 1 90); do "$@" >/dev/null 2>&1 && return 0; sleep 2; done
  falla "No llegó: $que"
}

grupo "0 · Imágenes (Docker Hub o, si limita, el registro público de AWS)"
for i in supabase/postgres:17.6.1.139 supabase/gotrue:v2.191.0 postgrest/postgrest:v14.13 supabase/realtime:v2.148.3 \
         supabase/storage-api:v1.89.12 caddy:2.10 caddy:2.10-builder node:22-alpine clamav/clamav-debian:1.4.5; do
  case "$i" in
    supabase/*) espejo="public.ecr.aws/$i" ;;
    clamav/*) espejo="$i" ;;   # sin espejo
    postgrest/*) espejo="public.ecr.aws/supabase/${i#postgrest/}" ;;
    *) espejo="public.ecr.aws/docker/library/$i" ;;
  esac
  docker pull -q "$i" >/dev/null 2>&1 || { docker pull -q "$espejo" >/dev/null && docker tag "$espejo" "$i"; } || falla "No bajó $i"
  echo "ok $i"
done
echo "127.0.0.1 erp.innvolt.test origen-caddy" | sudo tee -a /etc/hosts >/dev/null
fin

grupo "1 · Supabase de origen (fases hasta la mínima, con datos como la base real)"
rm -rf "$OR" "$DATOS_OR"; mkdir -p "$OR"
cp -r ops supabase_*.sql "$OR/"
rm -f "$OR/ops/oracle/.env"
cp ops/oracle/prueba/origen.Caddyfile "$OR/ops/oracle/Caddyfile"
bash "$OR/ops/oracle/generar-env.sh" origen-caddy --prueba-local >/dev/null
sed -i "s|^URL_PUBLICA=.*|URL_PUBLICA=http://origen-caddy:9088|; s|^CADDY_SITIO=.*|CADDY_SITIO=:9088|; \
        s|^PUBLICAR_HTTP=.*|PUBLICAR_HTTP=9088:9088|; s|^PUBLICAR_HTTPS=.*|PUBLICAR_HTTPS=9443:443|; \
        s|^DATOS=.*|DATOS=$DATOS_OR|" "$OR/ops/oracle/.env"
(
  cd "$OR"; export COMPOSE_PROJECT_NAME=origen
  DCO=(docker compose -f ops/oracle/docker-compose.yml --env-file ops/oracle/.env)
  "${DCO[@]}" up -d db auth rest storage realtime
  "${DCO[@]}" build caddy
  "${DCO[@]}" up -d --no-deps caddy
  bash ops/oracle/migraciones.sh supabase_schema.sql supabase_solicitudes.sql supabase_agenda.sql supabase_mejoras_comerciales.sql
  # Datos «de antes de la fase 1», como en tests/sql/correr.sh: las fases los traspasan.
  "${DCO[@]}" exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -c "
    insert into public.clientes (id, nombre_cliente, rut) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Comercial Andes', '76.543.210-K');
    insert into public.cotizaciones (id, cliente_id, estado, total) values
      ('cccccccc-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Pendiente', 1000000),
      ('cccccccc-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Aceptado', 500000);"
  source ops/oracle/fases.sh
  f=(); while read -r x; do n="${x#supabase_fase}"; n="${n%%_*}"; [[ "$n" =~ ^[0-9]+$ ]] && (( n <= FASE_MINIMA )) && f+=("$x"); done < <(fases_en_orden)
  bash ops/oracle/migraciones.sh "${f[@]}"
  "${DCO[@]}" exec -T db psql -U postgres -d postgres -q -c "update public.push_config set url = 'https://innvolt.netlify.app/api/push', secreto = 'secreto-de-antes'"
)
espera "Storage del origen" curl -fsS http://origen-caddy:9088/storage/v1/status
URL=http://origen-caddy:9088 ANON=$(val ANON_KEY "$OR/ops/oracle/.env") SERVICE=$(val SERVICE_ROLE_KEY "$OR/ops/oracle/.env") \
  node ops/oracle/prueba/cliente.mjs sembrar
fin

grupo "2 · El servidor nuevo: estructura, app y todo arriba"
rm -f ops/oracle/.env; rm -rf ops/oracle/datos ops/oracle/respaldos
bash ops/oracle/generar-env.sh erp.innvolt.test --prueba-local
sudo apt-get install -y -q age >/dev/null
CLAVE_RESPALDO=$(age-keygen 2>/dev/null)
sed -i "s/^RESPALDO_CLAVE_PUBLICA=.*/RESPALDO_CLAVE_PUBLICA=$(printf '%s\n' "$CLAVE_RESPALDO" | sed -n 's/^# public key: //p')/" ops/oracle/.env
CLAVE_RESPALDO=$(printf '%s\n' "$CLAVE_RESPALDO" | grep '^AGE-SECRET-KEY-')
"${DC[@]}" up -d db auth rest storage realtime clamav
bash ops/oracle/migraciones.sh
bash ops/oracle/actualizar.sh
espera "la app sana" sh -c "[ \"\$(${DC[*]} ps --format '{{.Health}}' app)\" = healthy ]"
espera "Caddy → login" curl -fsS http://erp.innvolt.test:8088/auth/v1/health
espera "Caddy → app" curl -fsS -o /dev/null http://erp.innvolt.test:8088/login
fin

grupo "3 · Migrar desde el origen y verificar"
docker network create puente >/dev/null
export RED_ORIGEN=puente   # por donde se le habla al origen (en la vida real, internet)
docker network connect --alias origen-db puente origen-db-1 || falla "No se pudo conectar la base del origen"
# El Caddy del origen no se conecta directo: en dos redes vería dos «storage» (el suyo y el del
# servidor nuevo). Un relevo, que lo busca por su nombre único, lo publica en la red nueva.
docker run -d --name origen-relevo --network origen_web caddy:2.10 \
  caddy reverse-proxy --from :9088 --to origen-caddy-1:9088 >/dev/null || falla "No partió el relevo del origen"
docker network connect --alias origen-caddy innvolt_api origen-relevo || falla "No se pudo conectar el relevo del origen"
echo "Origen conectado a la red del servidor nuevo."
ORIGEN="postgresql://postgres:$(val POSTGRES_PASSWORD "$OR/ops/oracle/.env")@origen-db:5432/postgres"
printf 'MIGRAR\n%s\n%s\n%s\n' "$ORIGEN" "http://origen-caddy:9088" "$(val SERVICE_ROLE_KEY "$OR/ops/oracle/.env")" \
  | bash ops/oracle/migrar-desde-supabase.sh --final
export URL=http://erp.innvolt.test:8088 ANON=$(val ANON_KEY ops/oracle/.env) SERVICE=$(val SERVICE_ROLE_KEY ops/oracle/.env)
echo "Publicación de realtime: $(sql "select string_agg(tablename, ', ' order by tablename) from pg_publication_tables where pubname = 'supabase_realtime'")"
[[ "$(sql "select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'notificaciones'")" == 1 ]] \
  || falla "notificaciones no está en la publicación supabase_realtime"
ws=$(curl -s -o /dev/null -w '%{http_code}' --http1.1 --max-time 5 -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
     -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: SW5uVm9sdFBydWViYQ==' "$URL/realtime/v1/websocket?apikey=$ANON&vsn=1.0.0" || true)
[[ "$ws" == 101 ]] || falla "El websocket de realtime no responde por Caddy (HTTP $ws)"
echo "OK   websocket de realtime por Caddy (101)"
node ops/oracle/prueba/cliente.mjs verificar
[[ "$(sql "select url from public.push_config")" == "$URL/api/push" ]] || falla "push_config.url no quedó en el servidor nuevo"
source ops/oracle/fases.sh
pendientes=$(sql "$(sql_marcas)" | fases_que_faltan) || falla "No se pudo revisar qué fases quedaron"
[[ -z "$pendientes" ]] || falla "Quedaron fases sin correr: $pendientes"
echo "OK   avisos al celular apuntando a $URL/api/push; todas las fases corridas tras migrar"
fin

grupo "3b · Seguridad"
espera "la puerta de los archivos (el antivirus baja sus firmas)" sh -c "[ \"\$(${DC[*]} ps --format '{{.Health}}' archivos)\" = healthy ]"
node ops/oracle/prueba/cliente.mjs seguridad
bash ops/oracle/revisar-archivos.sh || falla "El antivirus no revisó lo guardado"
codigo() { curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$@"; }
for r in storage/v1/bucket storage/v1/s3/x storage/v1/upload/resumable realtime/v1/api/tenants; do
  c=$(codigo "$URL/$r" -H "apikey: $SERVICE" -H "Authorization: Bearer $SERVICE"); [[ "$c" == 404 ]] || falla "$r debería estar cerrado (HTTP $c)"
done
csp=$(curl -sI "$URL/login" | tr -d '\r' | grep -i '^content-security-policy:' || true)
[[ "$csp" == *"'nonce-"* && "$csp" == *"frame-ancestors 'none'"* ]] || falla "La ERP no manda su política de contenido ($csp)"
curl -sI "$URL/login" | grep -qiE '^(x-powered-by|server):' && falla "La ERP dice con qué está hecha"
# Quién ve a quién. La app no llega a la base; la base no sale a internet; nada más que Caddy publica puertos.
"${DC[@]}" exec -T app sh -c 'nc -z -w 3 db 5432' < /dev/null 2>/dev/null && falla "La app llega directo a la base"
"${DC[@]}" exec -T db sh -c 'timeout 4 bash -c "</dev/tcp/1.1.1.1/443"' < /dev/null 2>/dev/null && falla "La base sale a internet"
[[ "$(docker ps --filter label=com.docker.compose.project=innvolt --format '{{.Names}} {{.Ports}}' | grep -E '0\.0\.0\.0|127\.0\.0\.1' | cut -d' ' -f1 | sort -u)" == innvolt-caddy-1 ]] || falla "Hay puertos publicados además de Caddy"
"${DC[@]}" exec -T app sh -c 'touch /app/x' < /dev/null 2>/dev/null && falla "Se puede escribir en el código de la app"
echo "OK   redes separadas, puertas cerradas y app de solo lectura"
fin

grupo "4 · Respaldo, borrar algo y restaurar"
bash ops/oracle/respaldo.sh
DATOS_TGZ=$(ls ops/oracle/respaldos/innvolt-*-datos.tgz.age | tail -1)
head -c 21 "$DATOS_TGZ" | grep -q age-encryption || falla "El respaldo no quedó cifrado"
ARCH_TGZ=$(ls ops/oracle/respaldos/innvolt-*-archivos.tgz.age | tail -1)
sql "delete from public.cotizaciones where total = 500000" >/dev/null
curl -fsS -X DELETE "$URL/storage/v1/object/cotizaciones/cccccccc-0000-0000-0000-000000000001/condiciones.txt" \
  -H "apikey: $SERVICE" -H "Authorization: Bearer $SERVICE" >/dev/null
[[ "$(sql "select count(*) from public.cotizaciones")" == 1 ]] || falla "No se borró la cotización de prueba"
printf 'RESTAURAR\n%s\n' "$CLAVE_RESPALDO" | bash ops/oracle/restaurar.sh "$DATOS_TGZ" "$ARCH_TGZ"
espera "Storage tras restaurar" curl -fsS "$URL/storage/v1/status"
node ops/oracle/prueba/cliente.mjs verificar
fin

grupo "5 · Un sitio Next al lado (el repo innvolt.cl es privado: aquí, uno mínimo) con HTTPS local"
SITIO_PRUEBA=/tmp/sitio-prueba; rm -rf "$SITIO_PRUEBA"; mkdir -p "$SITIO_PRUEBA/app"
version() { node -p "require('./node_modules/$1/package.json').version"; }
cat > "$SITIO_PRUEBA/package.json" <<EOF
{"name":"sitio-prueba","private":true,"scripts":{"build":"next build"},
 "dependencies":{"next":"$(version next)","react":"$(version react)","react-dom":"$(version react-dom)"}}
EOF
echo "export default function L({ children }) { return <html lang='es'><body>{children}</body></html>; }" > "$SITIO_PRUEBA/app/layout.js"
echo "export default function P() { return <h1>InnVolt</h1>; }" > "$SITIO_PRUEBA/app/page.js"
( cd "$SITIO_PRUEBA"; npm install --package-lock-only --no-audit --no-fund >/dev/null
  git init -q -b main; git add -A; git -c user.name=prueba -c user.email=prueba@localhost commit -qm "Sitio de prueba" )
REPO_SITIO="$SITIO_PRUEBA" bash ops/oracle/agregar-sitio.sh sitio.innvolt.localhost
R=(--resolve sitio.innvolt.localhost:8443:127.0.0.1 --resolve www.sitio.innvolt.localhost:8443:127.0.0.1)
espera "el sitio" curl -fsSk "${R[@]}" -o /dev/null https://sitio.innvolt.localhost:8443/
curl -fsSk "${R[@]}" https://sitio.innvolt.localhost:8443/ | grep -qi innvolt || falla "El sitio no muestra InnVolt"
loc=$(curl -sSk "${R[@]}" -o /dev/null -w '%{http_code} %{redirect_url}' https://www.sitio.innvolt.localhost:8443/)
[[ "$loc" == "301 https://sitio.innvolt.localhost/" ]] || falla "www no lleva al sitio sin www ($loc)"
curl -fsS -o /dev/null "$URL/auth/v1/health" || falla "La ERP dejó de responder al sumar el sitio"
"${DC[@]}" exec -T sitio sh -c 'nc -z -w 3 db 5432 || nc -z -w 3 auth 9999 || nc -z -w 3 app 3000' < /dev/null 2>/dev/null && falla "El sitio llega a la ERP o a la base"
echo "OK   sitio con HTTPS, www → sin www, la ERP sigue respondiendo"
fin

grupo "6 · Cambiar la dirección a una con HTTPS en 80/443 (como en Oracle)"
sed -i 's|^PUBLICAR_HTTP=.*|PUBLICAR_HTTP=80:80|; s|^PUBLICAR_HTTPS=.*|PUBLICAR_HTTPS=443:443|' ops/oracle/.env
echo CAMBIAR | bash ops/oracle/cambiar-direccion.sh erp2.innvolt.localhost
N=https://erp2.innvolt.localhost
H=(--resolve erp2.innvolt.localhost:443:127.0.0.1)
espera "HTTPS en la dirección nueva" curl -fsSk "${H[@]}" "$N/auth/v1/health"
logo=$(sql "select logo_url from public.empresas limit 1")
[[ "$logo" == "$N/storage/v1/object/public/logos/"* ]] || falla "El logo no pasó a la dirección nueva ($logo)"
curl -fsSk "${H[@]}" -o /dev/null "$logo" || falla "El logo no se descarga en la dirección nueva"
[[ "$(sql "select url from public.push_config")" == "$N/api/push" ]] || falla "push_config.url no pasó a la dirección nueva"
tok=$(curl -fsSk "${H[@]}" "$N/auth/v1/token?grant_type=password" -H "apikey: $ANON" -H 'Content-Type: application/json' \
      -d '{"email":"cesar@prueba.cl","password":"Prueba-Clave-2026"}' | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p')
[[ -n "$tok" ]] || falla "No se pudo iniciar sesión en la dirección nueva"
n=$(curl -fsSk "${H[@]}" "$N/rest/v1/cotizaciones?select=id" -H "apikey: $ANON" -H "Authorization: Bearer $tok" | grep -o '"id"' | wc -l)
[[ "$n" == 2 ]] || falla "En la dirección nueva no se ven las 2 cotizaciones ($n)"
echo "OK   HTTPS en $N: login, datos, logo y avisos en la dirección nueva"
fin

grupo "7 · Quien prueba contraseñas queda frenado"
c=""; for _ in $(seq 1 25); do c=$(curl -sk "${H[@]}" -o /dev/null -w '%{http_code}' "$N/auth/v1/token?grant_type=password" -H "apikey: $ANON" -H 'Content-Type: application/json' -d '{"email":"cesar@prueba.cl","password":"adivinando"}'); done
[[ "$c" == 429 ]] || falla "Tras 25 intentos el servidor sigue respondiendo (HTTP $c)"
echo "OK   límite de intentos"
fin

"${DC[@]}" ps --format 'table {{.Service}}\t{{.Status}}'
echo "PRUEBA COMPLETA: todo OK"
