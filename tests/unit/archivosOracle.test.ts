import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';

// La puerta de los archivos del servidor propio (ops/oracle/archivos): con un antivirus, un login y un
// Storage de mentira, y el supabase-js de verdad subiendo como lo hace la ERP.
const VIRUS = 'VIRUS-DE-PRUEBA';
const SERVICIO = 'clave-del-servidor';
type Pedido = { metodo: string; url: string; cab: http.IncomingHttpHeaders; cuerpo: Buffer };
let pedidos: Pedido[] = [];
let antivirusVivo = true;
const escuchar = (s: net.Server) => new Promise<number>(ok => s.listen(0, '127.0.0.1', () => ok((s.address() as AddressInfo).port)));

const clam = net.createServer(s => {
  if (!antivirusVivo) { s.destroy(); return; }
  let b = Buffer.alloc(0), listo = false;
  s.on('error', () => {});
  s.on('data', d => {
    b = Buffer.concat([b, d]);
    if (listo) return;
    if (b.toString('latin1').startsWith('zPING\0')) { listo = true; s.end('PONG\0'); return; }
    // INSTREAM: tramos con su largo (4 bytes) hasta uno de largo 0.
    let i = 10; const partes: Buffer[] = [];
    while (b.length >= i + 4) {
      const n = b.readUInt32BE(i);
      if (n === 0) { listo = true; s.end(Buffer.concat(partes).includes(VIRUS) ? 'stream: Prueba.Virus FOUND\0' : 'stream: OK\0'); return; }
      if (b.length < i + 4 + n) return;
      partes.push(b.subarray(i + 4, i + 4 + n)); i += 4 + n;
    }
  });
});
const auth = http.createServer((q, r) => { r.writeHead(q.headers.authorization === 'Bearer sesion-buena' ? 200 : 401).end('{}'); });
const storage = http.createServer(async (q, r) => {
  const p: Buffer[] = []; for await (const x of q) p.push(x as Buffer);
  pedidos.push({ metodo: q.method!, url: q.url!, cab: q.headers, cuerpo: Buffer.concat(p) });
  const firma = q.url!.startsWith('/object/sign/');
  r.writeHead(200, { 'content-type': 'application/json' }).end(firma ? JSON.stringify([{ path: 'a.pdf', signedURL: '/object/sign/x', error: null }]) : JSON.stringify({ Id: '1', Key: 'k' }));
});

let puerta: http.Server, base = '';
before(async () => {
  Object.assign(process.env, {
    NODE_ENV: 'test', MAXIMO_MB: '1', A_LA_VEZ: '2',
    CLAMAV: `127.0.0.1:${await escuchar(clam)}`, AUTH_URL: `http://127.0.0.1:${await escuchar(auth)}`, STORAGE_URL: `http://127.0.0.1:${await escuchar(storage)}`,
    SERVICE_ROLE_SHA256: createHash('sha256').update(SERVICIO).digest('hex'),
  });
  puerta = (await import('../../ops/oracle/archivos/servidor.mjs' as string)).servidor;
  base = `http://127.0.0.1:${await escuchar(puerta)}`;
});
after(() => { for (const s of [puerta, auth, storage]) { s.closeAllConnections(); s.close(); } clam.close(); });
beforeEach(() => { pedidos = []; antivirusVivo = true; });

const PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const ZIP = (dentro: string) => Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.from(`[Content_Types].xml ${dentro}`)]);
const OLE = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(600)]);

/** Como el navegador: un formulario con el archivo adentro. */
async function subir(ruta: string, datos: Buffer | string, o: { token?: string; tipo?: string; crudo?: boolean } = {}) {
  const h: Record<string, string> = { authorization: `Bearer ${o.token ?? 'sesion-buena'}` };
  let body: BodyInit;
  if (o.crudo) { h['content-type'] = o.tipo ?? 'application/octet-stream'; body = new Uint8Array(Buffer.from(datos as Buffer)); }
  else { const f = new FormData(); f.append('cacheControl', '3600'); f.append('', new Blob([new Uint8Array(Buffer.from(datos as Buffer))], { type: o.tipo })); body = f; }
  const r = await fetch(`${base}/object/${ruta}`, { method: 'POST', headers: h, body });
  return { estado: r.status, ...(await r.json() as { message?: string }) };
}

test('lo que la ERP sube hoy pasa, con el tipo que ES y no el que dice', async () => {
  const casos: [string, Buffer | string, string][] = [
    ['compras/2026/a-boleta.pdf', PDF, 'application/pdf'],
    ['compras/2026/a-boleta.jpg', PNG, 'image/png'],
    ['logos/logo.png', PNG, 'image/png'],
    ['dte/sii/2026/a-factura.xml', '<?xml version="1.0"?><DTE/>', 'text/plain; charset=utf-8'],
    ['cotizaciones/x/respuesta_1_oc.msg', OLE, 'application/octet-stream'],
    ['cotizaciones/x/respuesta_1_oc.eml', 'From: a@b.cl\r\nSubject: OC\r\n\r\n<html><body>ok</body></html>', 'application/octet-stream'],
    ['levantamientos-fotos/x/adjuntos/1_plano.dwg', 'AC1032 plano \0\0', 'application/octet-stream'],
    ['levantamientos-fotos/x/adjuntos/1_plano.dxf', '0\nSECTION\n2\nHEADER\n', 'text/plain; charset=utf-8'],
    ['levantamientos-fotos/x/adjuntos/1_lista.xlsx', ZIP('xl/workbook.xml'), 'application/octet-stream'],
    ['levantamientos-fotos/x/adjuntos/1_carta.docx', ZIP('word/document.xml'), 'application/octet-stream'],
    ['levantamientos-fotos/x/adjuntos/1_lista.csv', 'a;b\n1;ñandú\n', 'text/plain; charset=utf-8'],
  ];
  for (const [ruta, datos, tipo] of casos) {
    pedidos = [];
    const r = await subir(ruta, datos, { tipo: 'text/html' });
    assert.equal(r.estado, 200, `${ruta}: ${r.message}`);
    assert.equal(pedidos[0].cab['content-type'], tipo, ruta);
    assert.equal(pedidos[0].cab['cache-control'], 'max-age=3600');
    assert.equal(pedidos[0].cab.authorization, 'Bearer sesion-buena', 'Storage aplica los permisos de la persona');
    assert.deepEqual(pedidos[0].cuerpo, Buffer.from(datos as Buffer), 'llega igual, byte a byte');
  }
});

test('lo peligroso no pasa, aunque venga disfrazado', async () => {
  const casos: [string, Buffer | string][] = [
    ['compras/a.pdf', '<!DOCTYPE html><script>alert(1)</script>'],
    ['compras/a.html', '<html></html>'],
    ['logos/a.svg', '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'],
    ['dte/a.xml', '<?xml version="1.0"?><svg onload="x"/>'],
    ['compras/a.jpg', Buffer.from('MZ\x90\0\x03\0\0\0programa', 'latin1')],
    ['compras/a.pdf', Buffer.concat([Buffer.from('MZ\0'), PDF])],
    ['levantamientos-fotos/a.exe', PDF],
    ['levantamientos-fotos/a.pdf.html', PDF],
    ['levantamientos-fotos/a', PDF],
    ['levantamientos-fotos/a.xlsx', ZIP('xl/vbaProject.bin')],
    ['levantamientos-fotos/a.doc', Buffer.concat([OLE, Buffer.from('_VBA_PROJECT', 'utf16le')])],
    ['levantamientos-fotos/a.docx', Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.from('programa.exe')])],
    ['compras/a.xlsx', ZIP('xl/workbook.xml')],      // ese depósito no recibe planillas
    ['compras/a.pdf', ''],
    ['otro-deposito/a.pdf', PDF],
    ['constructor/a.pdf', PDF],
    ['upload/sign/compras/a.pdf', PDF],
  ];
  for (const [ruta, datos] of casos) {
    const r = await subir(ruta, datos);
    assert.equal(r.estado, 422, `${ruta} → ${r.estado}`);
    assert.ok(r.message);
  }
  assert.equal(pedidos.length, 0, 'nada llegó a Storage');
});

test('con virus no se guarda; sin antivirus, tampoco', async () => {
  const conVirus = Buffer.concat([PDF, Buffer.alloc(200_000, 32), Buffer.from(VIRUS)]);
  assert.equal((await subir('compras/a.pdf', conVirus)).estado, 422);
  assert.equal((await subir('compras/a.pdf', conVirus, { crudo: true })).estado, 422);
  antivirusVivo = false;
  assert.equal((await subir('compras/a.pdf', PDF)).estado, 503);
  assert.equal((await fetch(`${base}/salud`)).status, 502);
  assert.equal(pedidos.length, 0);
});

test('sin sesión no se sube nada; con la clave del servidor, sí', async () => {
  assert.equal((await subir('compras/a.pdf', PDF, { token: 'falsa' })).estado, 401);
  assert.equal(pedidos.length, 0);
  assert.equal((await subir('dte/a.pdf', PDF, { token: SERVICIO, crudo: true })).estado, 200);
});

test('ni más grande que el máximo ni dos archivos juntos', async () => {
  const grande = Buffer.concat([PDF, Buffer.alloc(1024 * 1024)]);
  assert.equal((await subir('compras/a.pdf', grande, { crudo: true })).estado, 413);
  const f = new FormData(); f.append('a', new Blob([new Uint8Array(PDF)])); f.append('b', new Blob(['MZ']));
  assert.equal((await fetch(`${base}/object/compras/a.pdf`, { method: 'POST', headers: { authorization: 'Bearer sesion-buena' }, body: f })).status, 400);
  assert.equal(pedidos.length, 0);
});

test('las rutas con trucos no pasan', async () => {
  const pedir = (path: string) => new Promise<number>((ok, mal) => {
    const u = new URL(base);
    http.request({ host: u.hostname, port: u.port, path, method: 'POST', headers: { authorization: 'Bearer sesion-buena', 'content-type': 'application/pdf' } }, r => { r.resume(); ok(r.statusCode!); }).on('error', mal).end(PDF);
  });
  for (const p of ['/object/compras/../logos/a.pdf', '/object/compras/%2e%2e/a.pdf', '/object/compras/x%2Fa.pdf', '/object/compras/a%E2%80%AEfdp.pdf', '/object/compras/a%00.pdf', '/object/compras//a.pdf', '/bucket', '/object/move', '/upload/resumable', '/object/%zz/a.pdf']) {
    assert.equal(await pedir(p), 404, p);
  }
  assert.equal(pedidos.length, 0);
});

test('el supabase-js de la ERP funciona a través de la puerta', async () => {
  const { StorageClient } = await import('@supabase/storage-js');
  const s = new StorageClient(base, { Authorization: 'Bearer sesion-buena' });
  const sube = await s.from('compras').upload('2026/a b ñ.pdf', new Blob([new Uint8Array(PDF)]), { contentType: 'application/pdf', upsert: true });
  assert.equal(sube.error, null);
  assert.equal(pedidos[0].cab['x-upsert'], 'true');
  const firma = await s.from('compras').createSignedUrls(['a.pdf'], 3600);
  assert.equal(firma.error, null);
  assert.equal(pedidos[1].url, '/object/sign/compras');
  assert.deepEqual(JSON.parse(pedidos[1].cuerpo.toString()), { expiresIn: 3600, paths: ['a.pdf'] });
  const malo = await s.from('compras').upload('a.pdf', new Blob(['<html></html>']));
  assert.match(malo.error!.message, /no se puede subir/);   // la persona ve el motivo
});
