// Cliente de la prueba completa (ops/oracle/prueba/e2e.sh): hace lo mismo que el navegador y la ERP
// con @supabase/supabase-js. Variables: URL, ANON, SERVICE (las del servidor al que se habla).
//
//   node cliente.mjs sembrar     → en el «Supabase de origen»: cuentas, logo, archivo, aviso
//   node cliente.mjs seguridad   → en el servidor nuevo: subidas peligrosas y doble factor
//   node cliente.mjs verificar   → en el servidor nuevo: login, datos, logo, archivo, campanita, app
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';

const { URL: URL_BASE, ANON, SERVICE } = process.env;
if (!URL_BASE || !ANON || !SERVICE) throw new Error('Faltan URL, ANON o SERVICE');
const ESTADO = new URL('./estado.json', import.meta.url);
const CLAVE = 'Prueba-Clave-2026';
const CUENTAS = [
  { email: 'cesar@prueba.cl', nombre: 'César' },     // la primera cuenta queda de Administrador
  { email: 'tecnico@prueba.cl', nombre: 'Técnico' },
];
// Un PNG de 1×1 (el «logo»): se compara byte a byte al final.
const LOGO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const ARCHIVO = 'cccccccc-0000-0000-0000-000000000001/condiciones.txt';
const TEXTO = 'Archivo privado de la cotización de prueba — ñandú';

const opciones = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL_BASE, SERVICE, opciones);
let fallas = 0;
const ok = (cond, que, detalle = '') => {
  console.log(`${cond ? 'OK   ' : 'FALLA'} ${que}${!cond && detalle ? ` → ${detalle}` : ''}`);
  if (!cond) fallas++;
};
const exigir = (r, que) => { if (r.error) throw new Error(`${que}: ${r.error.message}`); return r.data; };

async function sembrar() {
  const ids = {};
  for (const c of CUENTAS) {
    const d = exigir(await admin.auth.admin.createUser({ email: c.email, password: CLAVE, email_confirm: true, user_metadata: { nombre: c.nombre } }), `crear ${c.email}`);
    ids[c.email] = d.user.id;
  }
  exigir(await admin.storage.from('logos').upload('logo_prueba.png', LOGO, { contentType: 'image/png', upsert: true }), 'subir logo');
  const logoUrl = admin.storage.from('logos').getPublicUrl('logo_prueba.png').data.publicUrl;
  exigir(await admin.from('empresas').update({ logo_url: logoUrl }).not('id', 'is', null), 'empresa con logo');   // la única (fase 33)
  exigir(await admin.storage.from('cotizaciones').upload(ARCHIVO, Buffer.from(TEXTO), { contentType: 'text/plain', upsert: true }), 'subir archivo privado');
  exigir(await admin.from('notificaciones').insert({ usuario_id: ids['cesar@prueba.cl'], tipo: 'prueba', titulo: 'Aviso de antes de migrar' }), 'aviso');
  writeFileSync(ESTADO, JSON.stringify({ ids, logoUrl }, null, 2));
  console.log(`Sembrado: ${CUENTAS.length} cuentas, logo en ${logoUrl}, archivo ${ARCHIVO}`);
}

async function verificar() {
  const { ids } = JSON.parse(readFileSync(ESTADO, 'utf8'));
  const cesar = ids['cesar@prueba.cl'];
  const sb = createClient(URL_BASE, ANON, opciones);

  const login = await sb.auth.signInWithPassword({ email: 'cesar@prueba.cl', password: CLAVE });
  ok(!login.error && login.data.user?.id === cesar, 'login con la misma contraseña y el mismo id', login.error?.message);
  if (login.error) return;
  const token = login.data.session.access_token;
  const login2 = await sb.auth.signInWithPassword({ email: 'cesar@prueba.cl', password: 'otra-clave' });
  ok(!!login2.error, 'una contraseña equivocada no entra');
  await sb.auth.signInWithPassword({ email: 'cesar@prueba.cl', password: CLAVE });

  const cot = await sb.from('cotizaciones').select('id, total').order('total');
  ok(!cot.error && cot.data?.length === 2 && Number(cot.data[0].total) === 500000, 'las 2 cotizaciones (con permisos de la cuenta)', cot.error?.message ?? JSON.stringify(cot.data));
  const anon = await createClient(URL_BASE, ANON, opciones).from('cotizaciones').select('id');
  ok(!anon.error && anon.data?.length === 0, 'sin sesión no se ve ninguna cotización', anon.error?.message ?? `${anon.data?.length} filas`);

  const emp = await sb.from('empresas').select('logo_url').single();
  const logoUrl = emp.data?.logo_url ?? '';
  ok(logoUrl.startsWith(`${URL_BASE}/storage/v1/object/public/logos/`), 'el logo apunta al servidor nuevo', logoUrl);
  const r = await fetch(logoUrl).catch(e => ({ ok: false, status: String(e) }));
  const bytes = r.ok ? Buffer.from(await r.arrayBuffer()) : Buffer.alloc(0);
  ok(r.ok && bytes.equals(LOGO), 'el logo se descarga igual (bucket público)', `HTTP ${r.status}`);

  const arch = await sb.storage.from('cotizaciones').download(ARCHIVO);
  ok(!arch.error && (await arch.data.text()) === TEXTO, 'archivo privado: se descarga con sesión y está igual', arch.error?.message);
  const archAnon = await createClient(URL_BASE, ANON, opciones).storage.from('cotizaciones').download(ARCHIVO);
  ok(!!archAnon.error, 'archivo privado: sin sesión no se descarga');

  const avisos = await sb.from('notificaciones').select('titulo');
  ok(avisos.data?.some(a => a.titulo === 'Aviso de antes de migrar'), 'el aviso de antes de migrar está');

  // La campanita en vivo: lo mismo que hooks/useAvisos.ts. La primera suscripción de un servidor
  // recién encendido tarda unos segundos en empezar a escuchar la base: se manda un aviso cada 2 s
  // (hasta 40 s) y basta con que llegue uno.
  const llego = await new Promise(resolve => {
    let intervalo = null, n = 0;
    const terminar = v => { clearInterval(intervalo); clearTimeout(t); sb.removeChannel(canal); resolve(v); };
    const t = setTimeout(() => terminar(false), 40000);
    const canal = sb.channel(`avisos-${cesar}-prueba`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notificaciones', filter: `usuario_id=eq.${cesar}` }, p => {
        if (String(p.new?.titulo).startsWith('Aviso en vivo')) { console.log(`  llegó «${p.new.titulo}»`); terminar(true); }
      })
      .on('system', {}, m => console.log(`  realtime: ${m?.extension ?? ''} ${m?.status ?? ''} ${m?.message ?? JSON.stringify(m)}`))
      .subscribe(estado => {
        console.log(`  canal: ${estado}`);
        if (estado === 'SUBSCRIBED' && !intervalo) {
          intervalo = setInterval(async () => {
            const ins = await admin.from('notificaciones').insert({ usuario_id: cesar, tipo: 'prueba', titulo: `Aviso en vivo ${++n}` });
            if (ins.error) console.log(`  (no se pudo crear el aviso: ${ins.error.message})`);
          }, 2000);
        } else if (estado === 'CHANNEL_ERROR' || estado === 'TIMED_OUT') terminar(false);
      });
  });
  ok(llego, 'la campanita recibe el aviso en vivo (realtime)');

  // La app: la página de entrada y una ruta que valida la sesión en el servidor (llama al login
  // por la dirección pública, que dentro del servidor llega directo a Caddy) y revisa permisos.
  const pag = await fetch(`${URL_BASE}/login`).catch(e => ({ ok: false, status: String(e) }));
  ok(pag.ok, 'la app responde (/login)', `HTTP ${pag.status}`);
  const api = await fetch(`${URL_BASE}/api/ia-estado`, { headers: { Authorization: `Bearer ${token}` } }).catch(e => ({ ok: false, status: String(e) }));
  const cuerpo = api.ok ? await api.json() : {};
  ok(api.ok && Array.isArray(cuerpo.orden), 'la app valida la sesión y los permisos en el servidor (/api/ia-estado)', `HTTP ${api.status}`);
  const api401 = await fetch(`${URL_BASE}/api/ia-estado`).catch(() => ({ status: 0 }));
  ok(api401.status === 401, 'sin sesión, la API responde 401', `HTTP ${api401.status}`);
}

/** El código de 6 números que mostraría la app del celular (TOTP, RFC 6238). */
function codigoDe(secreto) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secreto].map(c => abc.indexOf(c).toString(2).padStart(5, '0')).join('');
  const clave = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2)));
  const paso = Buffer.alloc(8); paso.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = createHmac('sha1', clave).update(paso).digest(); const i = h[19] & 15;
  return String((h.readUInt32BE(i) & 0x7fffffff) % 1e6).padStart(6, '0');
}

async function seguridad() {
  const sb = createClient(URL_BASE, ANON, opciones);
  exigir(await sb.auth.signInWithPassword({ email: 'cesar@prueba.cl', password: CLAVE }), 'entrar');
  const subir = (nombre, datos) => sb.storage.from('compras').upload(`prueba/${nombre}`, new Blob([datos]), { contentType: 'application/pdf' });
  const pdf = '%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n';
  // EICAR: el archivo de prueba que todo antivirus reconoce (no hace nada). Partido, para que ningún antivirus marque este código.
  const eicar = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}$', 'EICAR-STANDARD-ANTIVIRUS-', 'TEST-FILE!$H+H*'].join('');
  const bueno = await subir('boleta.pdf', pdf);
  ok(!bueno.error, 'un PDF bueno se guarda', bueno.error?.message);
  const baja = await sb.storage.from('compras').download('prueba/boleta.pdf');
  ok(!baja.error && baja.data.type === 'application/pdf' && (await baja.data.text()) === pdf, 'y se descarga igual', baja.error?.message);
  const virus = await sb.storage.from('dte').upload('prueba/factura.txt', new Blob([eicar]));
  ok(/antivirus detectó/.test(virus.error?.message ?? ''), 'el antivirus frena un archivo con virus', virus.error?.message ?? 'se guardó');
  const pagina = await subir('pagina.pdf', '<html><script>alert(1)</script></html>');
  ok(!!pagina.error, 'una página web disfrazada de PDF no entra');
  const directo = await fetch(`${URL_BASE}/storage/v1/object/compras/prueba/x.pdf`, { method: 'POST', body: pdf, headers: { apikey: ANON } });
  ok(directo.status === 401, 'sin sesión no se sube nada', `HTTP ${directo.status}`);
  const fn = await createClient(URL_BASE, ANON, opciones).rpc('cot_ultimo_numero');
  ok(!!fn.error, 'sin sesión no responden las funciones de la base');

  // Doble factor: activarlo y entrar solo con la contraseña.
  const alta = exigir(await sb.auth.mfa.enroll({ factorType: 'totp' }), 'doble factor: alta');
  exigir(await sb.auth.mfa.challengeAndVerify({ factorId: alta.id, code: codigoDe(alta.totp.secret) }), 'doble factor: activar');
  ok((await sb.from('cotizaciones').select('id')).data?.length === 2, 'con el código se ve todo');
  const sola = createClient(URL_BASE, ANON, opciones);
  const s = exigir(await sola.auth.signInWithPassword({ email: 'cesar@prueba.cl', password: CLAVE }), 'entrar con la contraseña sola');
  const cot = await sola.from('cotizaciones').select('id');
  ok(!cot.data?.length, 'con la contraseña sola: ninguna cotización');
  ok(!!(await sola.storage.from('compras').download('prueba/boleta.pdf')).error, 'con la contraseña sola: ningún archivo');
  const api = await fetch(`${URL_BASE}/api/ia-estado`, { headers: { Authorization: `Bearer ${s.session.access_token}` } });
  ok(api.status === 401, 'con la contraseña sola: la app tampoco la atiende', `HTTP ${api.status}`);
  ok(!!(await sola.auth.mfa.unenroll({ factorId: alta.id })).error, 'con la contraseña sola no se puede quitar el doble factor');
  const quita = await sb.auth.mfa.unenroll({ factorId: alta.id });
  ok(!quita.error, 'con el código sí se puede quitar', quita.error?.message);
}

const modo = process.argv[2];
if (modo === 'sembrar') await sembrar();
else if (modo === 'seguridad') await seguridad();
else if (modo === 'verificar') await verificar();
else throw new Error('Uso: node cliente.mjs sembrar|seguridad|verificar');
console.log(fallas ? `${fallas} fallas` : 'Todo OK');
process.exit(fallas ? 1 : 0);
