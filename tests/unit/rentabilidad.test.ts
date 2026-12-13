// Rentabilidad de una cotización (fase 27): precio por hora propia contra el equilibrio y la utilidad
// del proyecto, margen de contribución y aporte a la meta del mes. Números inventados. Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rentabilidad } from '../../lib/cotizador/rentabilidad.ts';
import { calcular } from '../../lib/cotizador/calculo.ts';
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

test('Margen de contribución, horas que paga y aporte a la meta del mes', () => {
  const r = cotizacion(120000);
  // Venta neta 720.000 + 750.000 + 90.000 = 1.560.000; externos: materiales 600.000 + operación 90.000.
  assert.equal(r.costosExternos, 690000);
  assert.equal(r.contribucion, 870000);
  assert.ok(Math.abs((r.horasQuePaga ?? 0) - 870000 / 12482) < 1e-9);
  assert.ok(Math.abs((r.aporteMeta ?? 0) - 29.04) < 0.01);
  assert.equal(r.tieneOperacion, true);
  assert.equal(r.sinMarcar, 0);
});

test('Sin modelo ni horas propias: sin semáforo y sin dividir por cero', () => {
  const lineas = [linea('mo', { categoria: 'mano_obra', costo: 50000, precio: 80000 })];
  const r = rentabilidad({ resultado: calcular(lineas, partidas(), 'CLP'), lineas, partidas: partidas(), modelo: null, utilidades: U });
  assert.deepEqual([r.precioHoraPropia, r.semaforoHoras, r.horasQuePaga, r.aporteMeta, r.sinMarcar, r.tieneOperacion], [null, null, null, null, 1, false]);
});

test('Compatibilidad: IV-0080 (líneas sin recurso) no cuenta horas propias y calcula igual', () => {
  const r = rentabilidad({ resultado: calcular(IV0080.items, IV0080.partidas, 'CLP'), lineas: IV0080.items, partidas: IV0080.partidas, modelo: MODELO, utilidades: U });
  assert.equal(r.horasPropias, 0);
  assert.equal(Math.round(calcular(IV0080.items, IV0080.partidas, 'CLP').totales.total), 3903591);
});
