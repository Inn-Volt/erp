// Rentabilidad de una cotización (fase 27): precio por hora propia contra el equilibrio y la utilidad
// del proyecto, margen de contribución y aporte a la meta del mes. Números inventados. Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { horaDelGrupo, horasPorUnidad, marcarPropias, rentabilidad, semaforoHora, textoSemaforo } from '../../lib/cotizador/rentabilidad.ts';
import { calcular } from '../../lib/cotizador/calculo.ts';
import { horasPropiasCotizadas } from '../../lib/horaPropia.ts';
import type { Linea, PartidaCot } from '../../lib/cotizador/tipos.ts';
import { IV0080 } from './fixture_iv0080.ts';

const MODELO = { tarifaEquilibrio: 12482, metaMes: 2995798 };
const U = { material: 20, mano_obra: 20, servicio: 30, operacion: 0 };
const linea = (id: string, extra: Partial<Linea>): Linea => ({
  id, partidaId: 'p1', descripcion: id, categoria: 'material', unidad: 'un', cantidad: 1, costo: 0, imprevistos: 0, margen: 0,
  precio: 0, iva: 19, descuento: 0, ...extra,
});
const partidas = (descuento = 0): PartidaCot[] => [
  { id: 'p1', nombre: 'Instalación', cantidad: 1, unidad: 'global', tipo: 'instalacion', descuento },
  { id: 'p2', nombre: 'Cargos operacionales', cantidad: 1, unidad: 'global', tipo: 'cargo' },
];
// 2 socios × 3 días de 8 h = 48 h propias, más materiales y 3 días de operación.
const cotizacion = (precioDia: number, descuento = 0) => {
  const lineas = [
    linea('socios', { categoria: 'mano_obra', unidad: 'día', cantidad: 6, costo: 99856, precio: precioDia, recurso: 'propio', horasPorUnidad: 8 }),
    linea('materiales', { costo: 600000, precio: 750000 }),
    linea('operacion', { partidaId: 'p2', categoria: 'operacion', cantidad: 3, costo: 30000, precio: 30000 }),
  ];
  const ps = partidas(descuento);
  return rentabilidad({ resultado: calcular(lineas, ps, 'CLP'), lineas, partidas: ps, modelo: MODELO, utilidades: U });
};

test('48 h propias a $15.000 la hora: ámbar (sobre el equilibrio, bajo la utilidad del proyecto)', () => {
  const r = cotizacion(120000);                               // 6 días × $120.000 = $720.000 ÷ 48 h
  assert.equal(r.horasPropias, 48);
  assert.equal(Math.round(r.precioHoraPropia ?? 0), 15000);
  assert.equal(Math.round(r.horaObjetivo ?? 0), 15603);       // 12.482 ÷ 0,8
  assert.equal(r.semaforoHoras, 'ambar');
  assert.equal(cotizacion(88000).semaforoHoras, 'rojo');      // $11.000/h: bajo el equilibrio, se pierde
  assert.equal(cotizacion(128000).semaforoHoras, 'verde');    // $16.000/h
});

test('El descuento de la partida baja el precio por hora propia', () => {
  const r = cotizacion(133334, 10);                           // 6 × 133.334 = 800.004 − 10 %
  assert.ok(Math.abs((r.precioHoraPropia ?? 0) - 15000) < 1);
});

test('Margen de contribución, horas de cada uno y aporte a la meta del mes', () => {
  const r = cotizacion(120000);
  // Venta neta 720.000 + 750.000 + 90.000 = 1.560.000; externos: materiales 600.000 + operación 90.000.
  assert.equal(r.costosExternos, 690000);
  assert.equal(r.contribucion, 870000);
  assert.deepEqual(r.horasDe, [{ id: null, horas: 48 }]);
  assert.ok(Math.abs((r.aporteMeta ?? 0) - 29.04) < 0.01);
  assert.equal(r.tieneOperacion, true);
  assert.equal(r.sinMarcar, 0);
});

test('Sin modelo ni horas propias: sin semáforo y sin dividir por cero', () => {
  const lineas = [linea('mo', { categoria: 'mano_obra', costo: 50000, precio: 80000 })];
  const r = rentabilidad({ resultado: calcular(lineas, partidas(), 'CLP'), lineas, partidas: partidas(), modelo: null, utilidades: U });
  assert.deepEqual([r.precioHoraPropia, r.semaforoHoras, r.aporteMeta, r.sinMarcar, r.tieneOperacion], [null, null, null, 1, false]);
});

test('Fase 38: las horas de cada persona a lo que vale su hora, y el rojo solo bajo los sueldos de hoy', () => {
  const lineas = [
    linea('a', { categoria: 'mano_obra', unidad: 'día', cantidad: 3, costo: 160000, precio: 120000, recurso: 'propio', horasPorUnidad: 8, trabajadorId: 'a' }),
    linea('b', { categoria: 'mano_obra', unidad: 'día', cantidad: 1, costo: 80000, precio: 120000, recurso: 'propio', horasPorUnidad: 8, trabajadorId: 'b' }),
  ];
  const r = rentabilidad({
    resultado: calcular(lineas, partidas(), 'CLP'), lineas, partidas: partidas(), utilidades: U,
    modelo: { ...MODELO, tarifaReal: 9000 }, valorHora: new Map([['a', 20000], ['b', 10000]]),
  });
  assert.deepEqual(r.horasDe, [{ id: 'a', horas: 24 }, { id: 'b', horas: 8 }]);
  assert.deepEqual([r.horaPresupuestada, r.horaReal, r.precioHoraPropia], [17500, 9000, 15000]);   // (24 × 20.000 + 8 × 10.000) ÷ 32
  assert.equal(r.semaforoHoras, 'ambar');
  assert.match(textoSemaforo(r), /sueldos de hoy, pero no los presupuestados/);
  assert.deepEqual([8000, 9500, 17600, 22000].map(v => semaforoHora(v, 17500, 20, 9000)), ['rojo', 'ambar', 'ambar', 'verde']);
  // Quien no está en la lista (o nadie en particular) va a la hora promedio.
  assert.equal(horaDelGrupo([{ id: null, horas: 5 }, { id: 'x', horas: 5 }], new Map(), 12482), 12482);
  assert.deepEqual([horaDelGrupo([], undefined, 12482), horaDelGrupo([{ id: 'a', horas: 5 }], undefined, null)], [12482, null]);
});

test('«La hacemos nosotros»: marca la mano de obra que no lo decía, con sus horas si la unidad las dice', () => {
  const m = marcarPropias([
    linea('dia', { categoria: 'mano_obra', unidad: 'día' }), linea('hh', { categoria: 'servicio', unidad: 'HH' }), linea('global', { categoria: 'mano_obra', unidad: 'global' }),
    linea('externo', { categoria: 'mano_obra', unidad: 'día', recurso: 'externo' }), linea('cable', { unidad: 'día' }), linea('cargo', { partidaId: 'p2', categoria: 'mano_obra', unidad: 'día' }),
  ], partidas());
  assert.deepEqual(m.map(l => [l.recurso ?? null, l.horasPorUnidad ?? null]), [['propio', 8], ['propio', 1], ['propio', null], ['externo', null], [null, null], [null, null]]);
});

test('Lo que se cobra por hora cuenta 1 a 1, diga lo que diga la línea; lo demás, lo que se escribió', () => {
  const h = (unidad: string, horas?: number | null) => horasPorUnidad({ unidad, horasPorUnidad: horas });
  assert.deepEqual([h('Hora'), h('hr', null), h('HH', 8), h('punto', 2), h('punto'), h('día', 9), h('día')], [1, 1, 1, 2, null, 9, null]);
  const ls = [linea('mo', { categoria: 'mano_obra', unidad: 'Hora', cantidad: 5, costo: 9000, precio: 12000, recurso: 'propio' })];
  const r = rentabilidad({ resultado: calcular(ls, partidas(), 'CLP'), lineas: ls, partidas: partidas(), modelo: null, utilidades: { material: 20, mano_obra: 20, servicio: 20, operacion: 0 } });
  assert.deepEqual([r.horasPropias, r.precioHoraPropia, r.propiasSinHoras], [5, 12000, 0]);
  assert.equal(horasPropiasCotizadas(ls), 5);
});

test('Compatibilidad: IV-0080 (líneas sin recurso) no cuenta horas propias y calcula igual', () => {
  const r = rentabilidad({ resultado: calcular(IV0080.items, IV0080.partidas, 'CLP'), lineas: IV0080.items, partidas: IV0080.partidas, modelo: MODELO, utilidades: U });
  assert.equal(r.horasPropias, 0);
  assert.equal(Math.round(calcular(IV0080.items, IV0080.partidas, 'CLP').totales.total), 3903591);
});
