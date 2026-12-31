#!/usr/bin/env bash
# Deja listo el servidor de InnVolt en Oracle Cloud (Ubuntu 24.04, Ampere A1), desde cero y gratis:
# Docker, swap, firewall, actualizaciones de seguridad, el usuario «innvolt», el código (con una
# clave de solo lectura), las claves del servidor, la base con su estructura y el respaldo diario.
# Solo InnVolt: no toca nada de otros sistemas (VSX vive en otro servidor, en otra cuenta de Oracle).
#
# En el servidor, como «ubuntu»:
#   sudo bash preparar-servidor.sh erp.innvolt.cl
#
# Se puede repetir sin romper nada: lo que ya existe (claves, .env, swap, datos) se respeta.
set -euo pipefail
DOMINIO="${1:?Uso: sudo bash preparar-servidor.sh <dominio>   (ej. erp.innvolt.cl o 146-1-2-3.sslip.io)}"
USUARIO=innvolt
BASE=/opt/innvolt
APP=$BASE/erp
REPO=git@github.com:Inn-Volt/erp.git
RAMA=main
paso() { echo; echo "══ $* ══"; }
[[ $EUID -eq 0 ]] || { echo "Ejecutar con sudo."; exit 1; }

paso "Paquetes y actualizaciones de seguridad automáticas"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get -y -q upgrade
apt-get install -y -q docker.io docker-compose-v2 git curl openssl unattended-upgrades cron age
systemctl enable --now docker
dpkg-reconfigure -f noninteractive unattended-upgrades >/dev/null || true
# Los parches del núcleo piden reiniciar: solo cuando hace falta, a las 04:45 (después del respaldo).
cat > /etc/apt/apt.conf.d/52innvolt <<'EOF'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:45";
EOF
timedatectl set-timezone America/Santiago

paso "Entrada por SSH: solo con clave, nunca como root"
cat > /etc/ssh/sshd_config.d/00-innvolt.conf <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
MaxAuthTries 3
LoginGraceTime 30
X11Forwarding no
AllowAgentForwarding no
EOF
mkdir -p /run/sshd
if sshd -t; then systemctl reload ssh 2>/dev/null || systemctl restart ssh; echo "Listo."
else rm /etc/ssh/sshd_config.d/00-innvolt.conf; echo "OJO: no se aplicó (configuración no válida)."; fi

paso "Red del sistema y de los contenedores"
cat > /etc/sysctl.d/91-innvolt-red.conf <<'EOF'
net.ipv4.tcp_syncookies = 1
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.default.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.all.accept_source_route = 0
net.ipv6.conf.all.accept_redirects = 0
kernel.dmesg_restrict = 1
kernel.kptr_restrict = 2
EOF
sysctl -q -p /etc/sysctl.d/91-innvolt-red.conf
# Los contenedores no llegan a los datos internos de la máquina en Oracle (169.254.169.254), salvo el
# DNS, que está en la misma dirección. Se repone cada vez que parte Docker.
cat > /etc/systemd/system/innvolt-red.service <<'EOF'
[Unit]
Description=InnVolt: los contenedores no ven los metadatos de Oracle
After=docker.service
PartOf=docker.service
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/bin/sh -c 'iptables -C DOCKER-USER -d 169.254.0.0/16 -p tcp ! --dport 53 -j DROP 2>/dev/null || iptables -I DOCKER-USER -d 169.254.0.0/16 -p tcp ! --dport 53 -j DROP'
[Install]
WantedBy=docker.service
EOF
systemctl daemon-reload && systemctl enable --quiet innvolt-red && systemctl restart innvolt-red

paso "Swap (memoria de reserva al construir la app)"
if ! swapon --show | grep -q swapfile-innvolt; then
  fallocate -l 4G /swapfile-innvolt && chmod 600 /swapfile-innvolt && mkswap /swapfile-innvolt >/dev/null && swapon /swapfile-innvolt
  grep -q "^/swapfile-innvolt " /etc/fstab || echo "/swapfile-innvolt none swap sw 0 0" >> /etc/fstab
fi
echo 'vm.swappiness=10' > /etc/sysctl.d/90-innvolt.conf && sysctl -q -p /etc/sysctl.d/90-innvolt.conf
swapon --show

paso "Usuario «innvolt»"
id "$USUARIO" >/dev/null 2>&1 || useradd --system --create-home --home-dir "$BASE" --shell /bin/bash "$USUARIO"
usermod -aG docker "$USUARIO"
install -d -o "$USUARIO" -g "$USUARIO" -m 700 "$BASE/.ssh"

paso "Firewall del servidor (80 y 443)"
REGLAS=/etc/iptables/rules.v4
if [[ -f "$REGLAS" ]] && grep -q "icmp-host-prohibited" "$REGLAS"; then
  # Imagen de Oracle: trae reglas que rechazan todo salvo SSH. Se abren 80 y 443 (como en VSX):
  # al archivo se agrega solo esta regla, no las cadenas de Docker.
  for PUERTO in 80 443; do
    iptables -C INPUT -p tcp --dport "$PUERTO" -m conntrack --ctstate NEW -j ACCEPT 2>/dev/null \
      || iptables -I INPUT 1 -p tcp --dport "$PUERTO" -m conntrack --ctstate NEW -j ACCEPT
    grep -Eq -- "--dport $PUERTO .*-j ACCEPT" "$REGLAS" \
      || sed -i "0,/^-A INPUT .*icmp-host-prohibited/s//-A INPUT -p tcp -m tcp --dport $PUERTO -m conntrack --ctstate NEW -j ACCEPT\n&/" "$REGLAS"
  done
  echo "Abiertos. También deben estar abiertos en la Security List de la red de InnVolt (Ingress 0.0.0.0/0, TCP 80 y 443)."
fi

paso "Código (clave de solo lectura en GitHub → Inn-Volt/erp → Settings → Deploy keys)"
[[ -f "$BASE/.ssh/id_ed25519" ]] || sudo -u "$USUARIO" ssh-keygen -q -t ed25519 -N "" -C "innvolt-servidor-lectura" -f "$BASE/.ssh/id_ed25519"
sudo -u "$USUARIO" sh -c "ssh-keyscan -t ed25519 github.com 2>/dev/null >> $BASE/.ssh/known_hosts; sort -u -o $BASE/.ssh/known_hosts $BASE/.ssh/known_hosts"
if [[ ! -d "$APP/.git" ]]; then
  echo "Agrega esta clave en GitHub → Inn-Volt/erp → Settings → Deploy keys → Add deploy key"
  echo "(nombre «servidor oracle», SIN marcar «Allow write access»):"
  echo; cat "$BASE/.ssh/id_ed25519.pub"; echo
  read -r -p "Presiona Enter cuando esté agregada… " _
  sudo -u "$USUARIO" git clone --quiet --branch "$RAMA" "$REPO" "$APP"
else
  sudo -u "$USUARIO" git -C "$APP" pull --quiet --ff-only
fi

paso "Claves del servidor (ops/oracle/.env)"
sudo -u "$USUARIO" bash "$APP/ops/oracle/generar-env.sh" "$DOMINIO"
# La base según la memoria de la máquina: 1/6 para su caché y la mitad como estimación del sistema
# (6 GB → ~1 GB y ~3 GB; 12 GB → ~2 GB y ~6 GB). Si la máquina cambia de tamaño, repetir este script.
RAM_MB=$(awk '/MemTotal/ {print int($2 / 1024)}' /proc/meminfo)
sudo -u "$USUARIO" sed -i "s/^PG_SHARED_BUFFERS=.*/PG_SHARED_BUFFERS=$((RAM_MB / 6))MB/; s/^PG_EFFECTIVE_CACHE=.*/PG_EFFECTIVE_CACHE=$((RAM_MB / 2))MB/" "$APP/ops/oracle/.env"
echo "Memoria: ${RAM_MB} MB → caché de la base $((RAM_MB / 6)) MB."

paso "Clave de los respaldos"
if ! grep -q '^RESPALDO_CLAVE_PUBLICA=age1' "$APP/ops/oracle/.env"; then
  PAR=$(age-keygen 2>/dev/null)
  PUBLICA=$(printf '%s\n' "$PAR" | sed -n 's/^# public key: //p')
  echo "Esta es la clave PRIVADA de los respaldos. Se muestra UNA sola vez y NO queda en el servidor."
  echo "Guárdala en tu gestor de contraseñas y en otro lugar seguro: sin ella ningún respaldo se puede abrir."
  echo; printf '%s\n' "$PAR" | grep '^AGE-SECRET-KEY-'; echo
  ok=""; until [[ "$ok" == GUARDADA ]]; do read -r -p "Cuando la tengas guardada, escribe GUARDADA: " ok; done
  sudo -u "$USUARIO" sed -i "s/^RESPALDO_CLAVE_PUBLICA=.*/RESPALDO_CLAVE_PUBLICA=$PUBLICA/" "$APP/ops/oracle/.env"
  unset PAR; clear || true
fi

paso "Base de datos, login, archivos, API y avisos en vivo"
cd "$APP"
DC="docker compose -f ops/oracle/docker-compose.yml --env-file ops/oracle/.env"
sudo -u "$USUARIO" $DC pull --quiet db auth rest storage realtime clamav
sudo -u "$USUARIO" $DC up -d db auth rest storage realtime clamav
sudo -u "$USUARIO" bash ops/oracle/migraciones.sh

paso "Respaldo diario (03:30), vigilancia (cada 5 minutos) y revisión con el antivirus (domingos)"
cat > /etc/cron.d/innvolt <<EOF
30 3 * * * $USUARIO bash $APP/ops/oracle/respaldo.sh >> $BASE/respaldo.log 2>&1
*/5 * * * * $USUARIO bash $APP/ops/oracle/vigilancia.sh >> $BASE/vigilancia.log 2>&1
0 2 * * 0 $USUARIO bash $APP/ops/oracle/revisar-archivos.sh >> $BASE/vigilancia.log 2>&1
15 4 * * 0 $USUARIO docker image prune -f >/dev/null 2>&1
EOF
chmod 644 /etc/cron.d/innvolt
cat > /etc/logrotate.d/innvolt <<EOF
$BASE/*.log {
  su $USUARIO $USUARIO
  weekly
  rotate 8
  compress
  missingok
  notifempty
}
EOF

echo
echo "Listo el servidor. Falta:"
echo "  1. Completar lo de Netlify y AVISO_CORREO (los avisos de la vigilancia) en $APP/ops/oracle/.env (sudo -u $USUARIO nano $APP/ops/oracle/.env)."
echo "  2. Construir y levantar la app:  sudo -u $USUARIO bash $APP/ops/oracle/actualizar.sh"
echo "  3. Traer los datos de Supabase:  sudo -u $USUARIO bash $APP/ops/oracle/migrar-desde-supabase.sh"
echo "  4. El sitio innvolt.cl:          sudo -u $USUARIO bash $APP/ops/oracle/agregar-sitio.sh <dominio>"
