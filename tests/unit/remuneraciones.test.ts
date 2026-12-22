// Remuneraciones en Chile (fase 32): la liquidación y el costo de la empresa, con los valores de
// diciembre de 2026. Los números de cada caso están sacados a mano, línea por línea. Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  asignacionFamiliar, baseParaLiquido, columnasEquivalentes, costoConLiquido, diasEfectivos, elegirParametros, ENTRADA_VACIA, entradaDesdeFicha,
  impuestoUnico, liquidar, normalizarEntrada, PARAMETROS_VIGENTES as P, type EntradaRemuneracion,
} from '../../lib/remuneraciones.ts';
import { costoDia, costoHora, sueldoBruto, type JornadaInterno } from '../../lib/manoObra.ts';
import { costoMensual, modeloCostos } from '../../lib/costosEmpresa.ts';
import { montoGastoCLP, totalGastosFijos } from '../../lib/cotizador/utilidad.ts';

const e = (x: Partial<EntradaRemuneracion>): EntradaRemuneracion => ({ ...ENTRADA_VACIA, ...x });

test('Sueldo mínimo con gratificación legal, AFP Uno, Fonasa e indefinido', () => {
  const l = liquidar(e({ modo: 'minimo' }), P);
  // 553.553 + 25 % (138.388, bajo el tope de 219.115) = 691.941 imponible.
  assert.equal(l.sueldo_base, 553553);
  assert.equal(l.gratificacion, 138388);
  assert.equal(l.tope_gratificacion, 219115);
  assert.equal(l.imponible, 691941);
  // AFP 10,46 % 72.377 · Fonasa 7 % 48.436 · cesantía 0,6 % 4.152 · sin impuesto (bajo 13,5 UTM).
  assert.deepEqual([l.afp, l.salud, l.cesantia, l.impuesto], [72377, 48436, 4152, 0]);
  assert.equal(l.liquido, 566976);
  assert.equal(l.liquido_a_pago, 566976);
  // Empleador: 3,5 % 24.218 + cesantía 2,4 % 16.607 + mutual 0,93 % 6.435 = 47.260.
  assert.deepEqual([l.cotizacion_empleador, l.cesantia_empleador, l.mutual], [24218, 16607, 6435]);
  assert.equal(l.costo_empresa_mes, 739201);
  assert.equal(l.bajo_minimo, false);
  assert.equal(l.sobre_tope, false);
});

test('Con impuesto: la gratificación llega a su tope y paga el 4 %', () => {
  const l = liquidar(e({ sueldo_base: 2000000, afp: 'Habitat' }), P);
  assert.equal(l.gratificacion, 219115);
  assert.equal(l.imponible, 2219115);
  assert.deepEqual([l.afp, l.salud, l.cesantia], [250094, 155338, 13315]);
  assert.equal(l.base_tributable, 1800368);
  // 1.800.368 × 4 % − 0,54 UTM (39.313,08) = 32.701,64 → 32.702.
  assert.equal(l.impuesto, 32702);
  assert.equal(l.liquido, 1767666);
});

test('Sobre el tope de 90 UF: AFP, salud y aportes hasta el tope; cesantía hasta 135,2 UF', () => {
  const l = liquidar(e({ sueldo_base: 4000000, gratificacion: 'ninguna', afp: 'Capital', salud: 'isapre', plan_isapre_uf: 5 }), P);
  assert.equal(l.tope_imponible, 3729590);
  assert.equal(l.sobre_tope, true);
  assert.equal(l.afp, 426665);
  // El plan (5 UF = 207.199) es menos que el 7 % legal: se paga el 7 %.
  assert.deepEqual([l.salud, l.salud_adicional], [261071, 0]);
  assert.equal(l.cesantia, 24000);
  assert.equal(l.impuesto, 136386);
  assert.deepEqual([l.cotizacion_empleador, l.cesantia_empleador, l.mutual], [130536, 96000, 34685]);
});

test('Isapre sobre el 7 %: el adicional se descuenta pero no rebaja impuesto', () => {
  const l = liquidar(e({ sueldo_base: 1000000, gratificacion: 'ninguna', salud: 'isapre', plan_isapre_uf: 4 }), P);
  assert.deepEqual([l.salud_legal, l.salud, l.salud_adicional], [70000, 165760, 95760]);
  assert.equal(l.base_tributable, 1000000 - 104600 - 70000 - 6000);
  assert.equal(l.liquido, 1000000 - 104600 - 165760 - 6000);
});

test('Desde el líquido: el sueldo base justo que lo da', () => {
  assert.equal(baseParaLiquido(566976, e({}), P), 553553);
  assert.equal(baseParaLiquido(1767666, e({ afp: 'Habitat' }), P), 2000000);
  const l = liquidar(e({ modo: 'liquido', liquido_objetivo: 800000, afp: 'Modelo', colacion: 60000 }), P);
  assert.ok(l.liquido >= 800000 && l.liquido <= 800002, `líquido ${l.liquido}`);
  assert.equal(liquidar(e({ modo: 'liquido', liquido_objetivo: 0 }), P).sueldo_base, 0);
});

test('Plazo fijo: sin cesantía del trabajador, 3 % del empleador', () => {
  const l = liquidar(e({ modo: 'minimo', contrato: 'plazo_fijo' }), P);
  assert.equal(l.cesantia, 0);
  assert.equal(l.cesantia_empleador, Math.round(691941 * 0.03));
  assert.equal(liquidar(e({ modo: 'minimo', contrato: 'indefinido_11' }), P).cesantia_empleador, Math.round(691941 * 0.008));
});

test('No imponibles, asignación familiar, otros descuentos e indemnización', () => {
  const l = liquidar(e({ modo: 'minimo', colacion: 50000, movilizacion: 40000, cargas: 2, otros_descuentos: 30000, provision_indemnizacion: true }), P);
  // 691.941 está en el tramo 2 (hasta 947.990): 13.870 por carga. La paga el Estado: no es costo.
  assert.equal(l.asignacion_familiar, 27740);
  assert.equal(l.liquido_a_pago, 566976 + 50000 + 40000 + 27740 - 30000);
  assert.equal(l.provision_indemnizacion, Math.round((691941 + 90000) / 12));
  assert.equal(l.costo_empresa_mes, 691941 + 90000 + 24218 + 16607 + 6435 + 65162);
  assert.equal(asignacionFamiliar(2000000, 1, P), 0);
  assert.equal(asignacionFamiliar(500000, 1, P), 22601);
});

test('Tabla del impuesto: los bordes de los tramos', () => {
  assert.equal(impuestoUnico(982827, P), 0);
  assert.equal(impuestoUnico(2184060, P), Math.round(2184060 * 0.04 - 0.54 * 72802));
  assert.equal(impuestoUnico(30000000, P), Math.round(30000000 * 0.4 - 38.82 * 72802));
});

test('Mutual propia y bajo el sueldo mínimo', () => {
  const l = liquidar(e({ sueldo_base: 400000, gratificacion: 'ninguna', mutual_pct: 2.63 }), P);
  assert.equal(l.mutual, Math.round(400000 * 0.0263));
  assert.equal(l.bajo_minimo, true);
});

test('Costo del día y de la hora con la calculadora (y vacaciones)', () => {
  const ficha: JornadaInterno = {
    sueldo_liquido: 566976, afp_pct: 10.46, salud_pct: 7, cesantia_pct: 0.6, otros_descuentos: 0, aportes_pct: 0,
    dias_mes: 22, horas_dia: 9, colacion_dia: 0, movilizacion_dia: 0, otros_dia: 2000, costo_empresa_mes: 739201,
  };
  assert.equal(costoDia(ficha), Math.round(739201 / 22 + 2000));
  assert.equal(costoHora(ficha), Math.round(costoDia(ficha) / 9));
  assert.equal(costoDia({ ...ficha, descuenta_vacaciones: true }), Math.round(739201 / 20.75 + 2000));
  assert.equal(costoMensual(ficha), 739201 + 2000 * 22);
  assert.equal(diasEfectivos(22, true), 20.75);
  assert.equal(diasEfectivos(1, true), 1);
});

test('Columnas de antes: la fórmula de antes llega al mismo bruto y casi al mismo costo', () => {
  const l = liquidar(e({ modo: 'minimo', colacion: 44000 }), P);
  const cols = columnasEquivalentes(l, 22, P);
  const antes: JornadaInterno = { ...cols, dias_mes: 22, horas_dia: 9, otros_dia: 0 };
  assert.ok(Math.abs(sueldoBruto(antes) - l.imponible) <= 1, `bruto ${sueldoBruto(antes)}`);
  assert.ok(Math.abs(costoDia(antes) - Math.round(l.costo_empresa_mes / 22)) <= 2, `día ${costoDia(antes)}`);
});

test('Ficha de antes → calculadora; entrada guardada incompleta', () => {
  const x = entradaDesdeFicha({ sueldo_liquido: 728100, afp_pct: 11.5, cesantia_pct: 0, colacion_dia: 3000, movilizacion_dia: 2000, dias_mes: 22 }, P);
  assert.equal(x.modo, 'liquido');
  assert.equal(x.afp, 'ProVida');
  assert.equal(x.contrato, 'plazo_fijo');
  assert.deepEqual([x.colacion, x.movilizacion], [66000, 44000]);
  const y = normalizarEntrada({ modo: 'otro', sueldo_base: '900000', afp: '', cargas: 2.7, mutual_pct: null });
  assert.deepEqual([y.modo, y.sueldo_base, y.afp, y.cargas, y.mutual_pct], ['base', 900000, 'Uno', 2, null]);
});

test('Valores legales: los guardados, salvo que la app traiga unos más nuevos', () => {
  assert.equal(elegirParametros(null).p, P);
  const viejos = elegirParametros({ ...P, vigencia: '2026-06', utm: 69000 });
  assert.equal(viejos.p.utm, P.utm);
  assert.equal(viejos.actualizados, true);
  const nuevos = elegirParametros({ ...P, vigencia: '2027-01', utm: 73000, sueldo_minimo: 560000 });
  assert.deepEqual([nuevos.p.utm, nuevos.p.sueldo_minimo, nuevos.actualizados], [73000, 560000, false]);
});

test('El sueldo presupuestado: lo que cuesta un líquido con las mismas condiciones de la ficha', () => {
  const ficha = e({ modo: 'minimo', gratificacion: 'legal', afp: 'Uno' });
  assert.equal(costoConLiquido(566976, ficha, P), 739201);         // el líquido del sueldo mínimo cuesta lo mismo que el mínimo
  const mas = costoConLiquido(1000000, ficha, P);
  assert.equal(liquidar({ ...ficha, modo: 'liquido', liquido_objetivo: 1000000 }, P).liquido, 1000000);
  assert.ok(mas > 1000000 && mas < 1500000, String(mas));
});

test('Gastos fijos en pesos o en UF', () => {
  assert.equal(montoGastoCLP({ nombre: 'Contador', monto: 150000 }, 40000), 150000);
  assert.equal(montoGastoCLP({ nombre: 'Arriendo', monto: 10, moneda: 'UF' }, 41439.89), 414399);
  assert.equal(montoGastoCLP({ nombre: 'Arriendo', monto: 10, moneda: 'UF' }, null), 0);
  const gastos = [{ nombre: 'Contador', monto: 150000 }, { nombre: 'Arriendo', monto: 10, moneda: 'UF' as const }];
  assert.equal(totalGastosFijos(gastos, 41439.89), 564399);
  const m = modeloCostos({ personas: [], gastos, uf: 41439.89 });
  assert.equal(m.gastosFijos, 564399);
});
