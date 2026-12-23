import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pendientes, saludo, type DatosPendientes } from '@/lib/pendientes';
import { enlaceCotizacion } from '@/lib/enlaces';

const hoy = '2026-12-21';
const base: DatosPendientes = { hoy, atrasados: [], visitas: [], tareas: [], cotizaciones: [], solicitudes: [], informes: [], gastosObservados: 0 };
const visita = (x: Partial<DatosPendientes['visitas'][0]>) => ({ id: 'v', titulo: 'Levantamiento', fecha: hoy, hora_inicio: '10:30:00', direccion: 'Calle 1', estado: 'Pendiente', cliente: 'Uno', mia: true, responsable: null, ...x });
const cot = (x: Partial<DatosPendientes['cotizaciones'][0]>) => ({ id: 'c', folio: 84, titulo: 'LED', cliente: 'Dos', total: 1000, valida_hasta: '2027-01-10', vista_at: null, dias: 2, seguir: false, ...x });
const sol = (x: Partial<DatosPendientes['solicitudes'][0]>) => ({ id: 's', folio: 3, descripcion: 'Cambiar focos', cliente: null, estado: 'NUEVA', dias: 1, ...x });

test('sin nada pendiente, la lista va vacía', () => assert.deepEqual(pendientes(base), []));

test('primero la plata atrasada (la más grande), luego lo de hoy por hora y al final lo que puede esperar', () => {
  const l = pendientes({ ...base,
    atrasados: [{ id: 'a', folio: 1, titulo: null, cliente: 'Chico', atrasado: 1000 }, { id: 'b', folio: 2, titulo: null, cliente: 'Grande', atrasado: 900000 }],
    visitas: [visita({ id: 'tarde', hora_inicio: '16:00:00' }), visita({ id: 'temprano', hora_inicio: '09:00:00' })],
    tareas: [{ id: 't', titulo: 'Vencida', descripcion: null, fecha_limite: '2026-12-19' }],
    cotizaciones: [cot({ valida_hasta: '2026-12-22' })], solicitudes: [sol({ id: 'l', estado: 'LISTA_COTIZAR' }), sol({ id: 'n' })],
    informes: [{ id: 'i', folio: 7, titulo: 'Tablero', cliente: 'Uno' }] });
  assert.deepEqual(l.map(p => p.clave), ['cobro-b', 'cobro-a', 'tarea-t', 'visita-temprano', 'visita-tarde', 'cot-c', 'sol-l', 'sol-n', 'inf-i']);
  assert.equal(l[0].href, '/trabajos/b?ver=cobranza');
});

test('visitas: hoy todas; la de ayer sin cerrar, solo si es mía; ni las realizadas ni las de mañana', () => {
  const l = pendientes({ ...base, visitas: [visita({ id: 'hoy', mia: false, responsable: 'Ana' }), visita({ id: 'ayer', fecha: '2026-12-20' }),
    visita({ id: 'ajena', fecha: '2026-12-20', mia: false }), visita({ id: 'lista', estado: 'Realizada' }), visita({ id: 'manana', fecha: '2026-12-22' })] });
  assert.deepEqual(l.map(p => [p.clave, p.tono]), [['visita-ayer', 'urgente'], ['visita-hoy', 'hoy']]);
  assert.match(l[1].detalle, /Ana/);
});

test('cotizaciones: por vencer, vencida o que pide seguimiento; las recién enviadas no molestan', () => {
  const de = (x: Partial<DatosPendientes['cotizaciones'][0]>) => pendientes({ ...base, cotizaciones: [cot(x)] })[0]?.detalle;
  assert.equal(de({}), undefined);
  assert.match(de({ valida_hasta: hoy })!, /vence hoy/);
  assert.match(de({ valida_hasta: '2026-12-22' })!, /vence mañana/);
  assert.match(de({ valida_hasta: '2026-12-10' })!, /ya venció/);
  assert.match(de({ seguir: true, dias: 9, vista_at: 'x' })!, /la abrió · enviada hace 9 días/);
  assert.match(de({ seguir: true, dias: 9, valida_hasta: null })!, /enviada hace 9 días/);
});

test('tareas: la de seguimiento abre su cotización; las de más adelante no aparecen', () => {
  const id = '0123abcd-0000-4000-8000-000000000000';
  const l = pendientes({ ...base, tareas: [{ id: '1', titulo: 'Llamar', descripcion: `Pregunta. /cotizador?edit=${id}`, fecha_limite: hoy }, { id: '2', titulo: 'Después', descripcion: null, fecha_limite: '2026-12-30' }, { id: '3', titulo: 'Sin fecha', descripcion: null, fecha_limite: null }] });
  assert.deepEqual(l.map(p => p.href), [`/cotizador?edit=${id}`, '/tareas']);
});

test('una solicitud con visita agendada ya está en la agenda, no se repite', () => {
  assert.equal(pendientes({ ...base, solicitudes: [sol({ estado: 'VISITA_AGENDADA' })] }).length, 0);
  assert.equal(pendientes({ ...base, solicitudes: [sol({ estado: 'LISTA_COTIZAR' })] })[0].href, '/cotizador?solicitud=s');
});

test('saludo y enlaces', () => {
  assert.deepEqual([8, 13, 21].map(saludo), ['Buenos días', 'Buenas tardes', 'Buenas noches']);
  assert.equal(enlaceCotizacion({ id: 'x', estado: 'Aprobada' }), '/trabajos/x');
  assert.equal(enlaceCotizacion({ id: 'x', estado: 'Enviada' }), '/cotizador?edit=x');
});

test('Los impuestos del mes cerrado: urgente si venció o vence mañana, y lleva a su mes', () => {
  const con = (hoy: string) => pendientes({ ...base, hoy, impuestos: [{ tipo: 'previred', mes: '2026-12', vence: '2027-01-13' }, { tipo: 'impuesto', mes: '2026-12', vence: '2027-01-20' }] });
  const [previred, f29] = con('2027-01-14');
  assert.deepEqual([previred.titulo, previred.tono, previred.href], ['Pagar Previred de diciembre', 'urgente', '/finanzas?mes=2026-12']);
  assert.match(previred.detalle, /^Venció el 13 de enero/);
  assert.deepEqual([f29.titulo, f29.tono, f29.detalle], ['Declarar y pagar el F29 de diciembre', 'hoy', 'Vence el 20 de enero']);
  assert.equal(con('2027-01-20').find(p => p.titulo.includes('F29'))?.detalle, 'Vence hoy');
});
