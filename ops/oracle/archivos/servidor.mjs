// La puerta de los archivos: todo lo que se sube a la ERP pasa por aquí antes de guardarse (Caddy le
// manda cada POST y PUT de /storage/v1/object). En orden:
//   1. solo con sesión (se pregunta al servicio de login) o la clave del servidor;
//   2. se comprueba qué ES el archivo y si ese depósito lo recibe (reglas.mjs);
//   3. lo revisa el antivirus (ClamAV). Si el antivirus no responde, NO se guarda;
//   4. se le pasa a Storage, que aplica los permisos de siempre de cada persona.
// Storage recibe el archivo ya separado y con su tipo real: nunca lo que mandó el navegador tal cual.
// Sin dependencias: solo Node.
import http from 'node:http';
import net from 'node:net';
import { createHash, timingSafeEqual } from 'node:crypto';
import { revisar, tramos } from './reglas.mjs';

const E = process.env;
const STORAGE = E.STORAGE_URL || 'http://storage:5000';
const AUTH = E.AUTH_URL || 'http://auth:9999';
const [CLAM_HOST, CLAM_PUERTO] = (E.CLAMAV || 'clamav:3310').split(':');
const MAXIMO = Number(E.MAXIMO_MB || 25) * 1024 * 1024;
const A_LA_VEZ = Number(E.A_LA_VEZ || 3);
const EN_ESPERA = 20;
const HUELLA_SERVICIO = Buffer.from(E.SERVICE_ROLE_SHA256 || '', 'hex');
// Lo que supabase-js pide con POST sin subir nada: enlaces firmados y listados.
const CONSULTAS = new Set(['sign', 'list', 'list-v2']);

class Rechazo extends Error { constructor(estado, texto) { super(texto); this.estado = estado; } }
const anotar = o => console.log(JSON.stringify({ hora: new Date().toISOString(), ...o }));

// ── Turnos: pocos archivos a la vez, para no agotar la memoria ──
let activos = 0; const fila = [];
async function turno() {
  if (activos < A_LA_VEZ) { activos++; return; }
  if (fila.length >= EN_ESPERA) throw new Rechazo(503, 'Hay muchos archivos subiendo. Intenta de nuevo en un momento.');
  await new Promise(ok => fila.push(ok));
}
const soltar = () => { const sigue = fila.shift(); if (sigue) sigue(); else activos--; };

async function leer(req, maximo) {
  if (Number(req.headers['content-length'] || 0) > maximo) throw new Rechazo(413, `El archivo supera el máximo de ${Math.floor(maximo / 1048576)} MB.`);
  const partes = []; let total = 0;
  for await (const p of req) {
    total += p.length;
    if (total > maximo) throw new Rechazo(413, `El archivo supera el máximo de ${Math.floor(maximo / 1048576)} MB.`);
    partes.push(p);
  }
  return Buffer.concat(partes);
}

async function conSesion(req) {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
  if (!token) return false;
  const huella = createHash('sha256').update(token).digest();
  if (HUELLA_SERVICIO.length === 32 && timingSafeEqual(huella, HUELLA_SERVICIO)) return true;
  const r = await fetch(`${AUTH}/user`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
  await r.arrayBuffer();
  return r.ok;
}

/** 'limpio', o el nombre de lo que encontró. Cualquier otra respuesta es un error (y no se guarda). */
export function antivirus(datos, orden = 'zINSTREAM\0') {
  return new Promise((ok, mal) => {
    let respuesta = '';
    const s = net.connect(Number(CLAM_PUERTO), CLAM_HOST);
    s.setTimeout(60_000, () => s.destroy(new Error('el antivirus no respondió a tiempo')));
    s.on('error', mal);
    s.on('data', d => { respuesta += d; });
    s.on('close', () => {
      const r = respuesta.replace(/\0/g, '').trim();
      if (r === 'PONG' || /^stream: OK$/.test(r)) ok('limpio');
      else if (/FOUND$/.test(r)) ok(r.replace(/^stream: /, '').replace(/ FOUND$/, ''));
      else mal(new Error(`respuesta del antivirus: ${r.slice(0, 120) || 'ninguna'}`));
    });
    s.on('connect', () => {
      s.write(orden);
      if (!datos) return;
      for (let i = 0; i < datos.length; i += 65536) {
        const p = datos.subarray(i, i + 65536); const largo = Buffer.alloc(4);
        largo.writeUInt32BE(p.length); s.write(largo); s.write(p);
      }
      s.write(Buffer.alloc(4));
    });
  });
}

/** El archivo y su duración de caché, venga suelto o dentro de un formulario (así lo manda supabase-js). */
async function sacarArchivo(req, cuerpo) {
  const tipo = req.headers['content-type'] || '';
  if (!/^multipart\/form-data/i.test(tipo)) return { archivo: cuerpo, cache: req.headers['cache-control'] };
  let campos;
  try { campos = await new Response(cuerpo, { headers: { 'content-type': tipo } }).formData(); }
  catch { throw new Rechazo(400, 'No se pudo leer el archivo enviado.'); }
  const archivos = [...campos.values()].filter(v => typeof v !== 'string');
  if (archivos.length !== 1) throw new Rechazo(400, 'Se sube un archivo a la vez.');
  const segundos = String(campos.get('cacheControl') ?? '');
  return { archivo: Buffer.from(await archivos[0].arrayBuffer()), cache: /^\d{1,8}$/.test(segundos) ? `max-age=${segundos}` : undefined };
}

async function aStorage(req, ruta, metodo, cuerpo, extra) {
  const h = { ...extra };
  for (const k of ['authorization', 'apikey', 'x-client-info', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-forwarded-prefix']) if (req.headers[k]) h[k] = req.headers[k];
  return fetch(STORAGE + ruta, { method: metodo, headers: h, body: cuerpo, redirect: 'manual', signal: AbortSignal.timeout(60_000) });
}

async function atender(req, res) {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/salud') {
    await antivirus(null, 'zPING\0');
    res.writeHead(200).end('ok'); return;
  }
  if (req.method !== 'POST' && req.method !== 'PUT') throw new Rechazo(405, 'Método no permitido.');
  // La ruta se separa del texto original: URL ya habría resuelto los «..».
  const t = tramos(req.url.split('?')[0]);
  if (!t || t[0] !== 'object' || t.length < 3) throw new Rechazo(404, 'No existe.');
  const ruta = '/' + t.map(encodeURIComponent).join('/');
  if (!(await conSesion(req))) throw new Rechazo(401, 'Tu sesión venció. Vuelve a entrar.');

  let r;
  if (CONSULTAS.has(t[1])) {
    if (req.method !== 'POST' || !/^application\/json/i.test(req.headers['content-type'] || '')) throw new Rechazo(400, 'Consulta no válida.');
    r = await aStorage(req, ruta, 'POST', await leer(req, 1048576), { 'content-type': 'application/json' });
  } else {
    await turno();
    try {
      const { archivo, cache } = await sacarArchivo(req, await leer(req, MAXIMO + 65536));
      if (archivo.length > MAXIMO) throw new Rechazo(413, `El archivo supera el máximo de ${MAXIMO / 1048576} MB.`);
      const dicho = revisar(t[1], t.at(-1), archivo);
      if (dicho.error) { anotar({ rechazado: 'tipo', deposito: t[1], bytes: archivo.length }); throw new Rechazo(422, dicho.error); }
      let virus;
      try { virus = await antivirus(archivo); }
      catch (e) { anotar({ error: 'antivirus', detalle: e.message }); throw new Rechazo(503, 'El antivirus no está disponible y el archivo no se guardó. Intenta en unos minutos.'); }
      if (virus !== 'limpio') { anotar({ rechazado: 'virus', virus, deposito: t[1], sha256: createHash('sha256').update(archivo).digest('hex') }); throw new Rechazo(422, 'El antivirus detectó un problema en este archivo y no se guardó.'); }
      const extra = { 'content-type': dicho.tipo };
      if (cache) extra['cache-control'] = cache;
      if (req.headers['x-upsert'] === 'true') extra['x-upsert'] = 'true';
      r = await aStorage(req, ruta, req.method, archivo, extra);
    } finally { soltar(); }
  }
  const cuerpo = Buffer.from(await r.arrayBuffer());
  res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/json' }).end(cuerpo);
}

export const servidor = http.createServer((req, res) => {
  atender(req, res).catch(e => {
    const estado = e instanceof Rechazo ? e.estado : 502;
    if (!(e instanceof Rechazo)) anotar({ error: 'interno', detalle: String(e?.message || e) });
    if (res.headersSent) { res.destroy(); return; }
    // Con la misma forma que Storage: la ERP muestra «message» a la persona.
    const texto = e instanceof Rechazo ? e.message : 'No se pudo guardar el archivo. Intenta de nuevo.';
    res.writeHead(estado, { 'content-type': 'application/json', connection: 'close' }).end(JSON.stringify({ statusCode: String(estado), error: 'Archivo no guardado', message: texto }));
    req.resume();
  });
});
servidor.requestTimeout = 120_000; servidor.headersTimeout = 15_000;
if (E.NODE_ENV !== 'test') servidor.listen(Number(E.PORT || 4000), '0.0.0.0', () => anotar({ listo: true }));
process.on('SIGTERM', () => servidor.close(() => process.exit(0)));
