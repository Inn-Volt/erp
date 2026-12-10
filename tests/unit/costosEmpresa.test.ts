// Costos de la empresa (fase 26): el ejemplo de referencia del programa. Correr: npm test
// Números inventados: 2 personas facturables con líquido $1.000.000, AFP 11,5 %, salud 7 %, cesantía 0,6 %,
// aportes 5 %, sin colación ni movilización, 120 h facturables cada una; gastos fijos $400.000.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costoMensual, modeloCostos, tarifaConUtilidad, type PersonaCosto } from '../../lib/costosEmpresa.ts';
import { sueldoBruto } from '../../lib/manoObra.ts';

const socio = (id: string, extra: Partial<PersonaCosto> = {}): PersonaCosto => ({
  id, nombre: `Socio ${id}`, tipo: 'interno', activo: true, facturable: true, horas_facturables_mes: null,
  sueldo_liquido: 1000000, afp_pct: 11.5, salud_pct: 7, cesantia_pct: 0.6, otros_descuentos: 0,
  aportes_pct: 5, dias_mes: 22, horas_dia: 9, colacion_dia: 0, movilizacion_dia: 0, otros_dia: 0, ...extra,
});
const GASTOS = [{ nombre: 'Contador', monto: 150000 }, { nombre: 'Celulares y software', monto: 250000 }];

test('El ejemplo de referencia: bruto, costo mensual, meta, equilibrio y la hora con 20 % de utilidad', () => {
  assert.equal(sueldoBruto(socio('a')), 1236094);
  assert.equal(costoMensual(socio('a')), 1297899);
  const m = modeloCostos({ personas: [socio('a'), socio('b')], gastos: GASTOS, horasPorOmision: 120 });
  assert.deepEqual([m.costoEquipo, m.gastosFijos, m.metaMes, m.horasFacturables, m.tarifaEquilibrio], [2595798, 400000, 2995798, 240, 12482]);
  assert.equal(tarifaConUtilidad(m.tarifaEquilibrio, 20), 15700);            // 12.482 ÷ 0,8 = 15.602,5 → $15.700
  assert.equal((tarifaConUtilidad(m.tarifaEquilibrio, 20) ?? 0) * 8, 125600); // un día de 8 h
  assert.deepEqual(m.avisos, []);
});

test('Colación y movilización suman al mes; las horas propias de cada uno mandan', () => {
  assert.equal(costoMensual(socio('a', { colacion_dia: 5000, movilizacion_dia: 3000 })), 1297899 + 8000 * 22);
  const m = modeloCostos({ personas: [socio('a', { horas_facturables_mes: 80 }), socio('b')], gastos: [], horasPorOmision: 120 });
  assert.deepEqual(m.porPersona.map(p => [p.horasFacturables, p.costoHoraFacturable]), [[80, 16224], [120, 10816]]);
});

test('Solo cuentan los internos activos y facturables', () => {
  const m = modeloCostos({
    personas: [socio('a'), socio('b', { facturable: false }), socio('c', { activo: false }), socio('d', { tipo: 'externo' })],
    gastos: GASTOS,
  });
  assert.deepEqual([m.porPersona.length, m.horasFacturables, m.metaMes], [1, 120, 1697899]);
});

test('Sin personas facturables ni horas: sin dividir por cero y con aviso', () => {
  const vacio = modeloCostos({ personas: [], gastos: GASTOS });
  assert.equal(vacio.tarifaEquilibrio, null);
  assert.match(vacio.avisos[0], /Nadie está marcado como facturable/);
  assert.equal(tarifaConUtilidad(null, 20), null);
});

test('Avisos: un gasto fijo que parece sueldo (se cobraría dos veces) y horas que no son creíbles', () => {
  const m = modeloCostos({ personas: [socio('a', { horas_facturables_mes: 200 })], gastos: [{ nombre: 'Sueldos fijos', monto: 900000 }] });
  assert.ok(m.avisos.some(a => /parece un sueldo/.test(a)));
  assert.ok(m.avisos.some(a => /200 horas facturables/.test(a)));
  // Un gasto en $0 con ese nombre no avisa (es la lista sugerida sin llenar).
  assert.ok(!modeloCostos({ personas: [socio('a')], gastos: [{ nombre: 'Sueldos fijos', monto: 0 }] }).avisos.length);
});
