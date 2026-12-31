# El servidor de InnVolt en Oracle Cloud (gratis): la ERP y el sitio innvolt.cl

La ERP deja Supabase (EE. UU.) y Netlify, y el sitio innvolt.cl deja Netlify: los dos pasan a un
servidor propio en **Oracle Cloud, región Santiago**, en el plan **Always Free**: US$ 0 al mes. Es la
misma ERP, con las mismas pantallas, la misma base (PostgreSQL) y el mismo login. Cambia dónde corre.

- **Más rápida.** Cada consulta a Supabase tarda hoy unos 0,2 a 0,5 s. El viaje a Oracle Santiago es
  de unos 0,04 s, y la app y la base quedan en la misma máquina.
- **Sin los límites del plan gratuito de Supabase.** 12 GB de RAM y 100 GB de disco solo para
  InnVolt.

## Cómo está armado

| Capa | Qué corre | Qué ve |
|---|---|---|
| Entrada | Caddy: HTTPS, límites de intentos, cabeceras | internet; lo único publicado (80 y 443) |
| Web | el sitio innvolt.cl | **solo** a Caddy: ni la ERP ni la base |
| Frontend | la ERP (Next.js), de solo lectura y sin privilegios | internet (IA, correo) y Caddy |
| Backend | login, API, archivos, campanita, revisión de subidas, antivirus | la base |
| Datos | PostgreSQL | nada: sin internet y sin puertos |

Qué protege cada cosa:
- **Archivos.** El sitio no recibe archivos. En la ERP, cada subida pide sesión, se comprueba que el
  archivo sea lo que dice (PDF, foto, Office sin macros, plano…) y lo revisa **ClamAV**. Si el
  antivirus no responde, el archivo no se guarda. Los domingos se revisa todo lo guardado.
- **Contraseñas.** 20 intentos cada 5 minutos por dirección. Doble factor en *Mi cuenta*: desde que
  alguien lo activa, su contraseña sola no sirve (ni por la ERP ni directo a la base).
- **Código metido en una página.** La política de contenido (CSP) no deja correr nada que no sea de la
  ERP, ni mandar datos a otro servidor.
- **El servidor.** SSH solo con clave, parches automáticos, contenedores sin privilegios y sin acceso a
  los datos internos de Oracle.
- **Respaldos.** Cifrados: la clave para abrirlos no está en el servidor.
- **Avisos.** `vigilancia.sh` mira cada 5 minutos y manda un correo si algo falla o si el antivirus frena algo.
- **El código.** `.github/workflows/seguridad.yml` revisa dependencias, claves olvidadas y fallas conocidas.

Ningún sistema es invulnerable: esto reduce el riesgo y el daño posible. Lo que depende de las personas:
doble factor en **Oracle, GitHub, Netlify (el DNS), Google** y en la ERP para quienes administran.

## Una cuenta de Oracle solo para InnVolt

InnVolt tiene su **propia cuenta** de Oracle. Los paraderos de VSX siguen en la suya: otra cuenta,
otro servidor y otra clave. Desde aquí no se toca nada de VSX.

Al crear la cuenta:
- Usa un correo de InnVolt y activa la verificación en dos pasos.
- **Home Region: Chile Central (Santiago).** Lo gratis solo se puede crear en esa región, así que
  elígela bien desde el comienzo.
- Pide celular y tarjeta para verificar. No se cobra mientras no la pases a pago.
- Los primeros 30 días trae créditos de prueba. Crea solo lo de esta guía: si al terminar hay más
  Ampere que lo gratis (2 OCPU y 12 GB), Oracle deshabilita todas las instancias Ampere.

---

## 1. En la consola de Oracle (una vez)

### 1.1 Compartimento `innvolt`
☰ → **Identity & Security → Compartments → Create compartment**: nombre `innvolt`, descripción
«ERP de InnVolt». Todo lo que sigue se crea **dentro de `innvolt`**: está en el selector
*Compartment* de cada pantalla.

### 1.2 Red `innvolt-vcn`
☰ → **Networking → Virtual cloud networks → Start VCN Wizard → Create VCN with Internet
Connectivity**: nombre `innvolt-vcn`, compartimento `innvolt`, el resto por omisión.

Luego, en la red → **Security Lists → Default Security List for innvolt-vcn → Add Ingress Rules**:

| Source CIDR | IP Protocol | Destination Port Range |
|---|---|---|
| `0.0.0.0/0` | TCP | `80` |
| `0.0.0.0/0` | TCP | `443` |

La regla del puerto `22` (SSH) viene abierta a todos. Si tu internet tiene IP fija, edítala y deja solo
`TU.IP/32`. Con IP variable déjala: solo se entra con la clave.

### 1.3 Servidor `innvolt-erp`
☰ → **Compute → Instances → Create instance** (compartimento `innvolt`):

| Campo | Valor |
|---|---|
| Name | `innvolt-erp` |
| Image | **Canonical Ubuntu 24.04** |
| Shape | *Change shape* → **Ampere → VM.Standard.A1.Flex** → **2 OCPU y 12 GB** (todo lo gratis). Debe decir *Always Free-eligible* |
| Networking | `innvolt-vcn`, subred pública, **Assign a public IPv4 address: Sí** |
| SSH keys | **Generate a key pair for me → Save private key** (guárdala: sin ella no se entra) |
| Boot volume | *Specify a custom size* → **100 GB** (hay 200 GB gratis) |

- **Si sale «Out of capacity»** (pasa con Ampere en Santiago): reintenta más tarde o al día siguiente.
- **Anota la IP pública.** Se mantiene mientras exista la instancia, aunque se apague.
- **Si después la máquina cambia de tamaño** (*Edit → Shape*), vuelve a correr `preparar-servidor.sh`:
  ajusta la base a la nueva memoria.

### 1.4 La dirección
- **Para probar:** `IP-CON-GUIONES.sslip.io`. Por ejemplo, con la IP `152.67.10.20` es
  `152-67-10-20.sslip.io`. Funciona sin configurar nada.
- **Definitiva: `erp.innvolt.cl`** para la app (el sitio sigue en `innvolt.cl`). Es un registro `A`
  llamado `erp` → la IP del servidor, TTL 5 minutos. Como `erp` es nueva, el ensayo se hace directo
  ahí.
- **Dónde se crea:** innvolt.cl está registrado en **NIC Chile**, que solo guarda el dominio. En
  nic.cl, en tu cuenta, mira sus *servidores de nombre*: los registros se crean ahí (al 31-12-2026 son de Netlify: `nsone.net` o
  `netlify` = Netlify → *Domains*; `cloudflare.com` = Cloudflare). No toques los registros `MX` ni
  `TXT` (el correo y Resend).
- Si algún día la app cambia de dirección: `cambiar-direccion.sh` (sección 5).

## 2. Preparar el servidor (unos 15 minutos)

Desde la carpeta del repositorio, en PowerShell. Si la clave «es demasiado abierta», primero:
`icacls "C:\ruta\clave.key" /inheritance:r /grant:r "$($env:USERNAME):R"`.

```powershell
scp -i "C:\ruta\clave.key" ops/oracle/preparar-servidor.sh ubuntu@IP:/tmp/
ssh -i "C:\ruta\clave.key" -t ubuntu@IP "sudo bash /tmp/preparar-servidor.sh erp.innvolt.cl"
```

(o la dirección `sslip.io`). El script:
1. Instala Docker, la swap, el firewall y las actualizaciones de seguridad automáticas.
2. Crea el usuario `innvolt`.
3. Muestra una **clave de solo lectura**: agrégala en GitHub → `Inn-Volt/erp` → *Settings → Deploy
   keys* sin «Allow write access».
4. Genera las claves del servidor en `ops/oracle/.env` (solo quedan en el servidor).
5. Muestra **una sola vez** la clave privada de los respaldos (`AGE-SECRET-KEY-1…`). Guárdala en tu
   gestor de contraseñas y en otro lugar: sin ella los respaldos no se pueden abrir.
6. Crea la base con todas las fases SQL de siempre y programa el respaldo, la vigilancia y el antivirus.

## 3. Completar las claves de Netlify y levantar la ERP

Copia desde Netlify (*Site configuration → Environment variables*) lo que pide `ops/oracle/.env`:
avisos (VAPID, PUSH_SECRET), correo (Resend), IA (también los `GROQ_MODEL_*`) y Google Sheet. Las de Supabase **no**: el servidor
tiene las suyas.

Para «Olvidé mi contraseña» completa también `SMTP_*`. Con Resend es la misma clave:
`SMTP_HOST=smtp.resend.com`, `SMTP_USUARIO=resend`, `SMTP_CLAVE=` (la `RESEND_API_KEY`) y
`SMTP_REMITENTE=` (el mismo correo de `CORREO_REMITENTE`). Sin esto, la ERP funciona igual y la
contraseña se puede reponer con el enlace que genera **Usuarios**.

```bash
sudo -u innvolt nano /opt/innvolt/erp/ops/oracle/.env
sudo -u innvolt bash /opt/innvolt/erp/ops/oracle/actualizar.sh      # la primera vez tarda ~10 minutos
sudo -u innvolt bash /opt/innvolt/erp/ops/oracle/vigilancia.sh --prueba   # debe llegar un correo a AVISO_CORREO
```

El antivirus ocupa ~1,5 GB de memoria y la primera vez baja sus firmas: hasta que termina (unos
minutos), la ERP no acepta archivos.

## 4. Traer los datos de Supabase

```bash
sudo -u innvolt bash /opt/innvolt/erp/ops/oracle/migrar-desde-supabase.sh
```

Pide al comienzo, sin guardarlos:
- la conexión de la base: **Supabase → Connect → Session pooler**;
- la **URL del proyecto** y la **service_role key** (*Project Settings → API*).

Copia todas las tablas, las cuentas con sus mismas contraseñas y los archivos, y deja apuntando a este
servidor lo que en los datos apuntaba a Supabase o a Netlify (el logo de cada empresa y la dirección
de los avisos al celular). Supabase no se toca: queda de respaldo. Se puede repetir: cada vez
reemplaza todo por lo que haya en Supabase en ese momento.

Supabase tiene que ir al menos en la **fase 34**; las que le falten desde ahí se corren solas en el
servidor. Si le falta una intermedia, el script lo dice y no cambia nada. Al terminar comprueba que
cada tabla tenga las mismas filas que en Supabase.

**Primero un ensayo** (mientras el equipo sigue en la ERP de siempre). Los avisos al celular quedan
apagados en el servidor nuevo, para que nadie los reciba dos veces:
1. Entra con tu correo y tu misma contraseña.
2. Revisa una cotización, su PDF (con el logo), una boleta y la campanita.
3. Lo que se haga en el ensayo se pierde el día del cambio: es solo para probar.

## 5. El cambio definitivo (unos 30 minutos, fuera del horario de trabajo)
1. Avisa al equipo que no use la ERP durante ese rato.
2. Vuelve a correr `migrar-desde-supabase.sh`, ahora con `--final`: trae los datos de ese momento y
   deja los avisos encendidos.
   En Supabase, apaga los suyos (*SQL Editor*): `update public.push_config set url = null;`. Si no,
   seguiría mandando recordatorios con los datos viejos.
3. La dirección: la app ya está en `erp.innvolt.cl` desde el ensayo, así que no hay nada que cambiar.
   (Si el ensayo fue con `sslip.io`: apunta `erp` a la IP y corre
   `sudo -u innvolt bash /opt/innvolt/erp/ops/oracle/cambiar-direccion.sh erp.innvolt.cl`, que cambia
   la dirección sin tocar claves ni datos y saca el certificado.)
4. Todos entran a `erp.innvolt.cl` con su misma contraseña. En el celular instalan la app de nuevo y
   activan los avisos (una vez): la dirección es nueva.
5. **No borres el sitio de la ERP en Netlify:** los enlaces ya enviados a clientes
   (`innvolt-erp.netlify.app/c/…`, propuestas y portal) apuntan ahí. Reemplázalo por una redirección:
   en *Deploys*, apaga los automáticos (*Stop builds*) y arrastra una carpeta que tenga un `index.html`
   vacío y un archivo `_redirects` con esta línea:
   ```
   /*  https://erp.innvolt.cl/:splat  302!
   ```
   Prueba un enlace antiguo: debe abrir la misma cotización en `erp.innvolt.cl`.
6. Durante 2 a 4 semanas deja Supabase como estaba. Para volver atrás: en Netlify, *Deploys* →
   publica de nuevo el último despliegue de la ERP, y en Supabase repón la dirección de los avisos (lo
   hecho en Oracle mientras tanto no vuelve solo). Luego se puede pausar o borrar.

## 6. El sitio innvolt.cl (en el mismo servidor)
El sitio (repo `Inn-Volt/innvolt.cl`) corre al lado de la ERP; Caddy lo publica con su certificado.
No tiene base de datos: se puede pasar antes o después que la ERP.
1. Copia desde Netlify (el sitio, *Environment variables*) a `ops/oracle/.env`: `SITIO_GA_ID`
   (= `NEXT_PUBLIC_GA_ID`), `SITIO_EMAILJS_SERVICE`, `SITIO_EMAILJS_TEMPLATE`, `SITIO_EMAILJS_KEY`,
   `SITIO_EMAILJS_AUTOREPLY` (= las `NEXT_PUBLIC_EMAILJS_*`) y `GOOGLE_PLACES_API_KEY`.
   El repositorio del sitio es **privado**: la primera vez, `agregar-sitio.sh` muestra una segunda clave
   de solo lectura para agregar en GitHub → `Inn-Volt/innvolt.cl` → *Settings → Deploy keys*.
2. **Prueba:** `sudo -u innvolt bash /opt/innvolt/erp/ops/oracle/agregar-sitio.sh sitio.IP-CON-GUIONES.sslip.io`
   y revisa el sitio, el formulario de contacto y las reseñas.
3. **Definitiva:** en el DNS de innvolt.cl, cambia el registro `A` de `innvolt.cl` y el de `www` (o su
   `CNAME`) a la IP del servidor. **No toques los registros `MX` ni `TXT`** (el correo y Resend).
   Si el DNS está en Netlify, antes quita innvolt.cl del sitio en Netlify (*Domain management*):
   mientras esté conectado, Netlify no deja cambiar esos registros. No borres el dominio de
   *Domains*: ahí vive tu DNS.
   Después: `sudo -u innvolt bash /opt/innvolt/erp/ops/oracle/agregar-sitio.sh innvolt.cl`
   (queda también `www.innvolt.cl`, que lleva a `innvolt.cl`).
4. Si Google Places limita la clave por dirección o IP, agrega la del servidor en Google Cloud.
5. En Netlify, apaga los despliegues del sitio y, tras unas semanas, bórralo.

`actualizar.sh` trae y reconstruye también el sitio.

## 7. Respaldos fuera del servidor (gratis)
El cron ya guarda cada día, a las 03:30, los datos y los archivos (7 días en el servidor). Para tener
también una copia fuera:
1. ☰ → **Storage → Buckets** (compartimento `innvolt`) → *Create bucket* `innvolt-respaldos`.
2. En el bucket: **Lifecycle Policy Rules** → borrar objetos de más de **7 días**. Cada día sube una copia
   completa: así caben en los 20 GB gratis (si los archivos crecen sobre ~2 GB, baja los días).
3. **Pre-Authenticated Requests → Create**: *Permit object writes*, expiración lejana. Copia la URL
   (termina en `/o/`) en `RESPALDO_PAR_URL` de `ops/oracle/.env`.

Restaurar (aquí o en un servidor nuevo, después de `preparar-servidor.sh`):
`bash ops/oracle/restaurar.sh ops/oracle/respaldos/innvolt-FECHA-datos.tgz.age [innvolt-FECHA-archivos.tgz.age]`.
Pide la clave privada de los respaldos. Un servidor nuevo crea otra clave: para abrir un respaldo sirve la
del servidor que lo hizo. **Prueba una restauración** después de migrar: un respaldo que nadie abrió no es un respaldo.

## 8. Vigía (Oracle apaga los servidores gratis que pasan 7 días sin uso)
Con la base usando más del 20 % de la memoria, lo normal es que no pase. El vigía es la red de
seguridad: un usuario que **solo puede ver y encender** el servidor de InnVolt.
1. **Identity → Domains → Default → Groups → Create**: `vigias-innvolt`.
2. **Users → Create**: `vigia-innvolt`, agregarlo al grupo. En el usuario, **API keys → Add API key**
   (generar el par): guarda la clave privada y anota la *fingerprint*.
3. **Policies** (compartimento **raíz**) → *Create policy* `vigia-innvolt`:
   ```
   Allow group vigias-innvolt to read instances in compartment innvolt
   Allow group vigias-innvolt to use instances in compartment innvolt
   ```
4. En GitHub → `Inn-Volt/erp` → *Settings → Secrets and variables → Actions*:
   - secreto `OCI_VIGIA_CLAVE` (la clave privada);
   - variables `OCI_VIGIA_USUARIO` (OCID del usuario), `OCI_VIGIA_HUELLA`, `OCI_TENANCY` (OCID de la
     cuenta), `OCI_REGION` (`sa-santiago-1`), `OCI_INSTANCIA` (OCID de `innvolt-erp`) y `URL_ERP`.
5. *Actions → Vigía del servidor (Oracle) → Run workflow* con «Comprobar que puede encender».

## 9. El día a día
- **Después de cada cambio** (en la ERP o en el sitio; ya no se publica solo como en Netlify): `sudo -u innvolt bash /opt/innvolt/erp/ops/oracle/actualizar.sh`.
- **Un SQL nuevo** (lo que antes era pegarlo en Supabase):
  `sudo -u innvolt bash /opt/innvolt/erp/ops/oracle/migraciones.sh supabase_faseNN_x.sql`.
- **Al crear una fase SQL**, suma su marca en `ops/oracle/fases.sh` (`npm test` avisa si falta).
- **Cambiar la dirección de la ERP:**
  `sudo -u innvolt bash /opt/innvolt/erp/ops/oracle/cambiar-direccion.sh nueva.innvolt.cl`
  (con el DNS de la nueva ya apuntando al servidor).
- **Ver qué pasa:** `cd /opt/innvolt/erp && sudo -u innvolt docker compose -f ops/oracle/docker-compose.yml --env-file ops/oracle/.env logs -f app`.
- **Prueba completa del kit:** cada cambio del servidor, la app o la base corre
  `.github/workflows/prueba-servidor.yml` (ARM, como el Ampere): origen con datos → migrar → verificar
  → respaldo y restauración → sitio → cambio de dirección. También a mano: *Actions → Prueba del
  servidor (Oracle) → Run workflow*.
- **Ver la base con DBeaver o pgAdmin:** túnel SSH
  hacia la base, que no publica puertos. En el servidor, su dirección interna:
  `sudo docker inspect -f '{{.NetworkSettings.Networks.innvolt_datos.IPAddress}}' innvolt-db-1`. Luego
  `ssh -i clave.key -L 5432:ESA_DIRECCION:5432 ubuntu@IP` y conectar a `localhost:5432`, usuario
  `postgres`, con la clave `POSTGRES_PASSWORD` del `.env`.
- **Alguien perdió su celular (doble factor):** *Usuarios → Quitar doble factor*. Si fue el único
  Administrador, en el servidor (reemplaza el correo):
  `sudo docker exec -it innvolt-db-1 psql -U supabase_admin -d postgres -c "delete from auth.mfa_factors where user_id = (select id from auth.users where email = 'CORREO')"`.
- **El antivirus frenó un archivo bueno:** se ve en `docker compose … logs archivos`. No hay que apagar
  la revisión: convierte el archivo a PDF y súbelo de nuevo.

---

## Costo: US$ 0, siempre

Este servidor usa **solo** lo *Always Free* de Oracle, que no vence:

| Recurso | Gratis por cuenta | InnVolt usa |
|---|---|---|
| Ampere A1 | 2 OCPU y 12 GB | todo |
| Disco | 200 GB | 100 GB |
| Object Storage | 20 GB | respaldos |
| Tráfico de salida | 10 TB al mes | muy poco |

Para que siga en $0:
- **Nunca presionar «Upgrade» ni pasar a *Pay As You Go*.** Sin eso, Oracle no cobra: la tarjeta es
  solo para verificar la cuenta.
- Crear solo lo de esta guía, con la etiqueta *Always Free-eligible*. Nada de *Load Balancer*,
  bases de datos de Oracle ni un segundo servidor. (La red de 1.2 la crea su asistente: déjala tal cual.)
- Si sale «Out of capacity», reintentar otro día. Oracle va a ofrecer pasar a pago: **no aceptar**.
- Los créditos de prueba de los primeros 30 días no hacen falta. Al terminar, lo gratis sigue igual.
- Mirar de vez en cuando *Billing → Cost Analysis*: debe decir $0.
- Entrar a la consola al menos una vez al mes.
