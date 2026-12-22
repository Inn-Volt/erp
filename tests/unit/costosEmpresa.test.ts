// Costos de la empresa (fases 26 y 38): sueldo real y presupuestado, lo que vale la hora de cada uno, el
// mínimo a facturar y cómo se reparte lo que deja un trabajo. Correr: npm test
// Números inventados: 2 personas que cobran sus horas con líquido $1.000.000, AFP 11,5 %, salud 7 %,
// cesantía 0,6 %, aportes 5 %, sin colación ni movilización, 120 h al mes cada una; gastos fijos $400.000.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  alcance, costoMensual, costoPresupuestado, minimoFacturar, modeloCostos, operacionDelDia, repartoTrabajo, sueldosDelMes, tarifaConUtilidad,
  type ModeloCostos, type PersonaCosto,
} from '../../lib/costosEmpresa.ts';
import { sueldoBruto } from '../../lib/manoObra.ts';

const socio = (id: string, extra: Partial<PersonaCosto> = {}): PersonaCosto => ({
  id, nombre: `Socio ${id}`, tipo: 'interno', activo: true, facturable: true, horas_facturables_mes: null,
  sueldo_liquido: 1000000, afp_pct: 11.5, salud_pct: 7, cesantia_pct: 0.6, otros_descuentos: 0,
  aportes_pct: 5, dias_mes: 22, horas_dia: 9, colacion_dia: 0, movilizacion_dia: 0, otros_dia: 0, ...extra,
});
const GASTOS = [{ nombre: 'Contador', monto: 150000 }, { nombre: 'Celulares y software', monto: 250000 }];
/** Lo que entrega la base a quien no ve los sueldos. */
const resumen = (m: ModeloCostos) => ({ gastosFijos: m.gastosFijos, horasFacturables: m.horas, tarifaEquilibrio: m.presupuestado.tarifa, tarifaReal: m.real.tarifa });
// Redondos, para seguir la cuenta a mano: cuesta 1.080.000 real y 1.680.000 presupuestado; 120 h; fijos 240.000 (1.000 por hora con dos personas).
const redondo = (id: string) => socio(id, { sueldo_liquido: 700000, costo_empresa_mes: 1080000, liquido_presupuestado: 1100000, costo_presupuestado_mes: 1680000 });
const DOS = modeloCostos({ personas: [redondo('a'), redondo('b')], gastos: [{ nombre: 'Contador', monto: 240000 }] });

test('El ejemplo de referencia: bruto, costo mensual, meta, la hora y la hora con 20 % de utilidad', () => {
  assert.equal(sueldoBruto(socio('a')), 1236094);
  assert.equal(costoMensual(socio('a')), 1297899);
  const m = modeloCostos({ personas: [socio('a'), socio('b')], gastos: GASTOS, horasPorOmision: 120 });
  assert.deepEqual([m.gastosFijos, m.horas, m.real], [400000, 240, { costoEquipo: 2595798, metaMes: 2995798, tarifa: 12482 }]);
  assert.deepEqual(m.presupuestado, m.real);                                   // sin sueldo presupuestado, vale el real
  assert.equal(tarifaConUtilidad(m.real.tarifa, 20), 15700);                   // 12.482 ÷ 0,8 = 15.602,5 → $15.700
  assert.deepEqual(m.avisos, []);
});

test('Sueldo real y presupuestado: dos metas del mes y dos valores de la hora', () => {
  assert.deepEqual([costoMensual(redondo('a')), costoPresupuestado(redondo('a'))], [1080000, 1680000]);
  assert.equal(costoPresupuestado({ ...redondo('a'), otros_dia: 1000 }), 1680000 + 22000);   // lo de cada día también se paga
  assert.deepEqual(DOS.real, { costoEquipo: 2160000, metaMes: 2400000, tarifa: 10000 });
  assert.deepEqual(DOS.presupuestado, { costoEquipo: 3360000, metaMes: 3600000, tarifa: 15000 });
  assert.deepEqual([DOS.porPersona[0].horaReal, DOS.porPersona[0].horaPresupuestada], [10000, 15000]);   // 1.080.000 ÷ 120 + 1.000
});

test('Cada uno con su hora; vendiendo las horas de todos se junta justo la meta', () => {
  const m = modeloCostos({ personas: [socio('a', { horas_facturables_mes: 80 }), socio('b')], gastos: GASTOS, horasPorOmision: 120 });
  assert.deepEqual(m.porPersona.map(p => [p.horas, p.horaPresupuestada]), [[80, 18224], [120, 12816]]);
  const junta = m.porPersona.reduce((s, p) => s + p.horas * (p.horaPresupuestada || 0), 0);
  assert.ok(Math.abs(junta - m.presupuestado.metaMes) <= 100);                 // solo el redondeo al peso de cada hora
  assert.equal(costoMensual(socio('a', { colacion_dia: 5000, movilizacion_dia: 3000 })), 1297899 + 8000 * 22);
});

test('Cuentan todos los que tienen contrato; el sueldo de quien no cobra horas se reparte en la de los demás', () => {
  const m = modeloCostos({
    personas: [socio('a'), socio('b', { facturable: false }), socio('c', { activo: false }), socio('d', { tipo: 'externo' })],
    gastos: GASTOS,
  });
  assert.deepEqual([m.horas, m.real.costoEquipo, m.real.metaMes], [120, 2595798, 2995798]);       // sin el que se fue ni el externo
  assert.deepEqual(m.porPersona.map(p => [p.horas, p.horaReal]), [[120, 24965], [0, null]]);     // (1.297.899 × 2 + 400.000) ÷ 120
  assert.equal(repartoTrabajo({ contribucion: 500000, horas: [{ id: 'b', horas: 10 }], modelo: resumen(m), detalle: m })!.sueldosReales, 216317);   // sus horas, a la promedio
});

test('Sin personas ni horas: sin dividir por cero y con aviso', () => {
  const vacio = modeloCostos({ personas: [], gastos: GASTOS });
  assert.deepEqual([vacio.real.tarifa, vacio.presupuestado.tarifa], [null, null]);
  assert.match(vacio.avisos[0], /Agrega a quienes trabajan/);
  assert.equal(tarifaConUtilidad(null, 20), null);
  assert.equal(repartoTrabajo({ contribucion: 100, horas: [{ id: null, horas: 8 }], modelo: resumen(vacio) }), null);
});

test('Avisos: un gasto fijo que parece sueldo, horas que no son creíbles y un presupuestado bajo el real', () => {
  const m = modeloCostos({
    personas: [socio('a', { horas_facturables_mes: 200, liquido_presupuestado: 800000, costo_presupuestado_mes: 1000000 })], gastos: [{ nombre: 'Sueldos fijos', monto: 900000 }],
  });
  for (const r of [/parece un sueldo/, /cobrar 200 horas/, /presupuestado es menor que el real/]) assert.ok(m.avisos.some(a => r.test(a)), String(r));
  // Un gasto en $0 con ese nombre no avisa (es la lista sugerida sin llenar).
  assert.ok(!modeloCostos({ personas: [socio('a')], gastos: [{ nombre: 'Sueldos fijos', monto: 0 }] }).avisos.length);
});

test('Lo mínimo que hay que facturar: la meta del mes ÷ lo que queda de cada peso vendido', () => {
  assert.deepEqual(minimoFacturar(2400000, 0.6), { neto: 4000000, conIva: 4760000 });
  assert.deepEqual(minimoFacturar(2400000, null), { neto: 2400000, conIva: 2856000 });   // sin historia: solo la mano de obra
  assert.equal(minimoFacturar(2400000, 1.4).neto, 2400000);
});

test('Un día en terreno: lo que es por persona se multiplica por los que van', () => {
  const items = [{ nombre: 'Colación', monto: 6000, porPersona: true }, { nombre: 'Bencina', monto: 12000 }];
  assert.deepEqual([1, 3].map(p => operacionDelDia(items, p)), [18000, 30000]);
  assert.deepEqual([operacionDelDia(items, 0), operacionDelDia(null)], [18000, 0]);
});

test('Lo que deja un trabajo: 60 h de una persona pagan medio mes de su sueldo', () => {
  const con = (contribucion: number) => repartoTrabajo({ contribucion, horas: [{ id: 'a', horas: 60 }], modelo: resumen(DOS), detalle: DOS })!;
  // 60 h × $10.000 reales y × $15.000 presupuestadas; $1.000 de cada hora son gastos fijos.
  const alto = con(1000000);
  assert.deepEqual([alto.sueldosReales, alto.sueldosPresupuestados, alto.gastosFijos, alto.sobreReal, alto.utilidad, alto.nivel],
    [540000, 840000, 60000, 400000, 100000, 'presupuestado']);
  assert.deepEqual(alto.personas, [{ id: 'a', nombre: 'Socio a', horas: 60, real: 350000, presupuestado: 550000, alcanza: 550000 }]);
  // A mitad de camino entre lo real y lo presupuestado, el sueldo también queda a mitad de camino.
  const medio = con(750000);
  assert.deepEqual([medio.nivel, medio.avance, medio.sobreReal, medio.utilidad, medio.personas[0].alcanza], ['real', 0.5, 150000, -150000, 450000]);
  const bajo = con(500000);
  assert.deepEqual([bajo.nivel, bajo.sobreReal, bajo.personas[0].alcanza], ['pierde', -100000, 350000]);
});

test('Quien no ve los sueldos recibe la cuenta sin el detalle por persona; sin la fase 38, lo real es lo presupuestado', () => {
  const r = repartoTrabajo({ contribucion: 750000, horas: [{ id: 'a', horas: 40 }, { id: null, horas: 20 }], modelo: resumen(DOS) })!;
  assert.deepEqual([r.horas, r.sobreReal, r.utilidad, r.personas], [60, 150000, -150000, []]);
  const antes = repartoTrabajo({ contribucion: 750000, horas: [{ id: 'a', horas: 60 }], modelo: { ...resumen(DOS), tarifaReal: null } })!;
  assert.deepEqual([antes.sobreReal, antes.utilidad, antes.nivel], [-150000, -150000, 'pierde']);
});

test('Con lo aprobado del mes, a cuánto alcanza el sueldo de cada uno', () => {
  assert.deepEqual(sueldosDelMes(3000000, DOS).personas.map(p => p.alcanza), [900000, 900000]);   // mitad entre 2,4 y 3,6 millones
  assert.equal(sueldosDelMes(1000000, DOS).nivel, 'pierde');
  assert.deepEqual(alcance(500, 500, 500), { nivel: 'presupuestado', avance: 1 });                // sin diferencia entre los dos
});
