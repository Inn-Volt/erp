import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pasosPortal } from '@/lib/portalVisita';

const base = { registrada: '2026-12-23', aceptada: null, porFirmar: true, visita: null, cotizacion: null };
const claves = (x: Partial<Parameters<typeof pasosPortal>[0]>) => pasosPortal({ ...base, ...x }).map(p => `${p.clave}${p.hecho ? ' ✓' : ''}`);

test('el cliente ve lo hecho y lo que falta, en orden', () => {
  assert.deepEqual(claves({}), ['datos ✓', 'firma', 'visita', 'cotizacion']);
  assert.deepEqual(claves({ aceptada: '2026-12-23', visita: { fecha: '2026-12-28', hora_inicio: '10:30:00', estado: 'Realizada' } }), ['datos ✓', 'firma ✓', 'visita ✓', 'cotizacion']);
});

test('la visita dice el día y la hora', () => {
  const visita = (x: object) => pasosPortal({ ...base, visita: { fecha: '2026-12-28', hora_inicio: '10:30:00', estado: 'Agendada', ...x } }).find(p => p.clave === 'visita')!;
  assert.match(visita({}).detalle, /lunes.*28.*diciembre.*10:30$/);
  assert.equal(visita({}).hecho, false);
  assert.doesNotMatch(visita({ hora_inicio: null }).detalle, /a las/);
  assert.match(visita({ estado: 'Realizada' }).detalle, /^Realizada/);
});

test('no se pide lo que ya no corre: la firma vencida ni la visita si se cotizó sin ir', () => {
  assert.deepEqual(claves({ porFirmar: false }), ['datos ✓', 'visita', 'cotizacion']);
  const pasos = pasosPortal({ ...base, aceptada: '2026-12-23', cotizacion: { token_publico: 'abc', estado: 'Enviada' } });
  assert.deepEqual(pasos.map(p => p.clave), ['datos', 'firma', 'cotizacion']);
  assert.equal(pasos[2].enlace, '/c/abc');
});
