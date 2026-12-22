// Valor de la hora propia, cierre y aprendizaje (fase 29). Números inventados. Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aprendizaje, horasPropiasCotizadas, resumenCierre, valorHoraPropia } from '../../lib/horaPropia.ts';
import type { Movimiento } from '../../lib/controlProyecto.ts';
import { semaforoHora } from '../../lib/cotizador/rentabilidad.ts';
import type { Linea } from '../../lib/cotizador/tipos.ts';

const mov = (id: string, extra: Partial<Movimiento>): Movimiento => ({
  origen: 'compra', id, fecha: '2026-12-01', fechaCaja: '2026-12-01', documento: '', quien: '', detalle: '', partidaId: '',
  tipo: 'material', monto: 0, pagable: false, pagada: true, detallado: false, presupuestoLineaId: null, cantidad: null,
  trabajadorId: null, horas: null, jornadas: null, ...extra,
});
const PROPIOS = new Map([['socio', { horasDia: 9 }]]);

test('6 jornadas de un socio de 9 h: contribución ÷ 54 h; su pago no es costo externo', () => {
  const movs = [
    mov('c1', { monto: 400000 }),                                                                     // materiales
    mov('m1', { origen: 'mano_obra', tipo: 'mano_obra', trabajadorId: 'socio', jornadas: 6, monto: 300000 }),  // pago al socio
    mov('m2', { origen: 'mano_obra', tipo: 'mano_obra', trabajadorId: 'ayudante', jornadas: 2, monto: 90000 }), // externo
  ];
  const h = valorHoraPropia({ venta: 1500000, movimientos: movs, propios: PROPIOS });
  assert.deepEqual([h.horas, h.externos, h.pagadoPropios, h.contribucion, h.valor], [54, 490000, 300000, 1010000, 18704]);
  assert.deepEqual(h.horasDe, [{ id: 'socio', horas: 54 }]);
});

test('Las horas registradas mandan; las horas de antes de un usuario propio también cuentan', () => {
  const movs = [
    mov('m1', { origen: 'mano_obra', tipo: 'mano_obra', trabajadorId: 'socio', horas: 4, monto: 50000 }),
    mov('h1', { origen: 'hora', tipo: 'mano_obra', quien: 'usuario-socio', horas: 6, monto: 60000 }),
    mov('h2', { origen: 'hora', tipo: 'mano_obra', quien: 'otro', horas: 3, monto: 30000 }),
  ];
  const h = valorHoraPropia({ venta: 300000, movimientos: movs, propios: PROPIOS, usuariosPropios: new Set(['usuario-socio']) });
  assert.deepEqual([h.horas, h.externos, h.valor], [10, 30000, 27000]);
});

test('Sin horas propias registradas: no divide por cero', () => {
  const h = valorHoraPropia({ venta: 500000, movimientos: [mov('c', { monto: 100000 })], propios: PROPIOS });
  assert.deepEqual([h.horas, h.valor, h.contribucion], [0, null, 400000]);
});

test('Horas propias cotizadas y el resumen del cierre', () => {
  const items = [
    { recurso: 'propio', cantidad: 6, horasPorUnidad: 8 }, { recurso: 'externo', cantidad: 2, horasPorUnidad: 8 }, { cantidad: 1 },
  ] as Linea[];
  assert.equal(horasPropiasCotizadas(items), 48);
  const hora = { horasDe: [{ id: 'socio', horas: 54 }], horas: 54, horasCotizadas: 48, pagadoPropios: 300000, externos: 490000, contribucion: 1010000, valor: 18704 };
  const r = resumenCierre({
    venta: 1500000, costoCotizado: 1000000, tipoTrabajo: 'Electricidad', hora,
    porTipo: { material: { presupuesto: 312500, gastado: 400000 }, mano_obra: { presupuesto: 600000, gastado: 390000 }, operacion: { presupuesto: 0, gastado: 45000 } },
  });
  assert.deepEqual([r.costoReal, r.utilidadReal, r.utilidadCotizada, r.desvioMateriales, r.operacionNoPresupuestada, r.valorHoraPropia],
    [835000, 44.3, 33.3, 28, 45000, 18704]);
});

test('Lo aprendido de los trabajos cerrados: promedios', () => {
  const a = aprendizaje([
    { desvioMateriales: 28, horasPropiasCotizadas: 48, horasPropiasReales: 54, valorHoraPropia: 18704 },
    { desvioMateriales: 10, horasPropiasCotizadas: 40, horasPropiasReales: 36, valorHoraPropia: 15000 },
  ]);
  assert.deepEqual(a, { trabajos: 2, materiales: 19, horasPropias: 1.3, valorHoraPropia: 16852 });
  assert.equal(aprendizaje([]), null);
});

test('Semáforo de la hora propia: equilibrio 12.482 y utilidad de mano de obra 20 %', () => {
  assert.deepEqual([15000, 11000, 16000].map(v => semaforoHora(v, 12482, 20)), ['ambar', 'rojo', 'verde']);
  assert.equal(semaforoHora(null, 12482, 20), null);
  assert.equal(semaforoHora(15000, null, 20), null);
});
