// Calculadora HH (fase 23): tarifas en UF y USD, la tarifa propia de la persona, el piso según
// costos, las líneas con apoyo y multiplicador, la urgencia, los redondeos, lo que ve el cliente y
// la UF del día (mindicador o boostr, con el respaldo si las dos se caen). Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PARAMETROS_INICIALES, calcularLinea, calcularTotales, costoHoraCLP, entregablesCliente, enUF, equilibrioCLP, estadoTarifa, formatoUF, pisoCLP,
  posicionMercado, precioConUtilidad, redondear, rentabilidadDe, repartirResiduo, tarifaEfectiva, tarifaHoyCLP, utilidadDe, type CargoHH,
} from '../../lib/hh/calculo.ts';
import { cotizacionDesdeCalculo, trabajoParaCotizar } from '../../lib/hh/aCotizacion.ts';
import { calcularLinea as calcularLineaCot } from '../../lib/cotizador/calculo.ts';
import { elegirIndicadores, fechaReciente, hoyEnChile, valorBoostr, valorMindicador, valorSano } from '../../lib/hh/indicadores.ts';
import { faltaEnLinea, filaLinea, hojasCalculo, lineaDesdeFila, lineaVacia, tarifasDeLinea, totalesDe, type LineaHH } from '../../lib/hh/lineas.ts';
import { avisoMinimo, conAjusteMinimo, estadoDeTrabajo } from '../../lib/hh/mercado.ts';
import { BORRADOR_VACIO, armarPropuesta, cuantosMarcados, datosParaAplicar, errorPropuesta, trasAplicar } from '../../lib/hh/propuesta.ts';
import { TRABAJOS_RECOMENDADOS } from '../../lib/hh/recomendados.ts';
import { ayudasCatalogo, conPersona, conTrabajo, esUrgencia, iniciales } from '../../components/hh/catalogo.ts';
import type { CatalogoHH, TrabajoTipoHH } from '../../services/hh.ts';

const P = PARAMETROS_INICIALES;
const IND = { uf: 41350.42, usd: 950 };

const cargo = (c: Partial<CargoHH>): CargoHH => ({
  id: 'c', nombre: 'Cargo', moneda_base: 'UF', tarifa_base: 0.5, mercado_min: null, mercado_max: null,
  sueldo_mercado_clp: null, notas: null, activo: true, orden: 0, ...c,
});
const SEC = cargo({ id: 'sec', nombre: 'Instalador eléctrico SEC', tarifa_base: 0.7, mercado_min: 0.48, mercado_max: 1.21, sueldo_mercado_clp: 1200000 });
const FULL = cargo({ id: 'full', nombre: 'Desarrollador full stack', moneda_base: 'USD', tarifa_base: 35, mercado_min: 27, mercado_max: 48, sueldo_mercado_clp: 2000000 });

test('Redondeos: al múltiplo más cercano (la mitad sube) y sin errores de coma flotante', () => {
  assert.equal(redondear(28945.294, 100), 28900);
  assert.equal(redondear(28950, 100), 29000);
  assert.equal(redondear(1931575, 1000), 1932000);
  assert.equal(redondear(1341500, 1000), 1342000);
  assert.equal(redondear(123.4, 0), 123);                       // paso inválido: a peso entero
  assert.equal(redondear(0.1 * 3 * 1000, 100), 300);            // 300,00000000000006
});

test('Tarifa de hoy en UF: 0,70 UF × $41.350,42 = $28.900 la hora (0,70 UF)', () => {
  const e = estadoTarifa(SEC, IND, P);
  assert.equal(e.clp, 28900);
  assert.equal(e.uf, 0.7);
  assert.equal(formatoUF(e.uf), '0,70 UF');
  assert.equal(e.mercado, 'dentro');
});

test('Cargo en USD: US$35 × $950 = $33.250 → $33.300 (con el respaldo de US$1.000, $35.000)', () => {
  assert.equal(tarifaHoyCLP(35, 'USD', IND, P), 33300);
  assert.equal(estadoTarifa(FULL, { uf: IND.uf, usd: P.usd_respaldo }, P).clp, 35000);
  assert.equal(enUF(33300, IND.uf), 0.81);
});

test('La tarifa propia de la persona manda sobre la del cargo', () => {
  assert.equal(tarifaEfectiva(SEC, null), 0.7);
  assert.equal(tarifaEfectiva(SEC, 0), 0.7);                    // 0 no es una tarifa
  assert.equal(tarifaEfectiva(SEC, 0.6), 0.6);
  assert.equal(estadoTarifa(SEC, IND, P, 0.6).clp, 24800);      // 0,6 × 41.350,42 = 24.810 → 24.800
});

test('Piso según costos y alerta «bajo el piso»; fuera del rango de mercado', () => {
  // La utilidad mínima es margen: 1.200.000 × 1,35 ÷ 140 × 1,25 ÷ (1 − 0,30) = 20.663,27 → 20.700
  assert.equal(pisoCLP(1200000, P), 20700);
  assert.equal(pisoCLP(2000000, P), 34400);
  // Con el piso, de lo que se cobra queda de verdad el 30 % (sobre el costo con gastos generales).
  assert.ok(Math.abs((1 - (1200000 * 1.35 / 140 * 1.25) / (pisoCLP(1200000, P) || 1)) - 0.30) < 0.005);
  assert.equal(pisoCLP(null, P), null);
  assert.equal(estadoTarifa(SEC, IND, P).rentabilidad, 'rentable');
  const barato = estadoTarifa(SEC, IND, P, 0.2);                // 0,2 UF = $8.300 < $20.700
  assert.equal(barato.clp, 8300);
  assert.notEqual(barato.rentabilidad, 'rentable');
  assert.equal(barato.mercado, 'bajo');
  assert.equal(posicionMercado(1.5, 0.48, 1.21), 'sobre');
  assert.equal(posicionMercado(1, null, null), null);
});

test('Línea: el multiplicador va en las horas cobradas, el apoyo no (es terreno)', () => {
  // 8 puntos de red × 1,25 h, técnico a $20.700 y ayudante a $12.400 (1,25 h por punto).
  const base = { cantidad: 8, horas_reales: 1.25, multiplicador: 1, tarifa_clp: 20700, horas_apoyo: 1.25, tarifa_apoyo_clp: 12400, hh_referencia: 1.25 };
  const r = calcularLinea(base);
  assert.deepEqual([r.horasCobradas, r.principal, r.apoyo, r.subtotal], [10, 207000, 124000, 331000]);
  assert.equal(r.diferenciaReferencia, 0);
  const x2 = calcularLinea({ ...base, multiplicador: 2 });
  assert.deepEqual([x2.horasCobradas, x2.principal, x2.apoyo, x2.subtotal], [20, 414000, 124000, 538000]);
  assert.equal(x2.diferenciaReferencia, 207000);
  // Sin cargo de apoyo, las horas de apoyo no cuentan; sin horas reales la línea no suma.
  assert.equal(calcularLinea({ ...base, tarifa_apoyo_clp: null }).subtotal, 207000);
  assert.equal(calcularLinea({ ...base, horas_reales: null, tarifa_apoyo_clp: null }).subtotal, 0);
});

test('Totales: urgencia, materiales con la utilidad del cotizador, operación, gestión de proyecto y el neto redondeado', () => {
  const lineas = [
    { cantidad: 8, horas_reales: 1.25, multiplicador: 1, tarifa_clp: 20700, horas_apoyo: 1.25, tarifa_apoyo_clp: 12400 },
    { cantidad: 1, horas_reales: 8.5, multiplicador: 3, tarifa_clp: 33300, hh_referencia: 25 },   // landing page con IA
  ];
  const cab = { lineas, urgencia: true, materiales_clp: 100000, margen_materiales: 0.25, operacion: [{ descripcion: 'Traslado', monto: 41350 }], gestion_pct: 0.1 };
  const t = calcularTotales(cab, IND, P);
  assert.equal(t.lineas[1].diferenciaReferencia, 849150 - 832500);
  assert.equal(t.subtotalLineas, 1180150);
  assert.equal(t.manoObra, 1770225);                            // × 1,5 por urgencia
  assert.equal(t.recargoUrgencia, 590075);
  assert.equal(t.materialesVenta, 133333);                      // 100.000 ÷ (1 − 25 %), como el cotizador
  assert.equal(Math.round(t.utilidadMateriales! * 100), 25);
  assert.equal(t.operacion, 41350);
  assert.equal(t.gestion, 190356);                              // 10 % de (mano de obra + materiales)
  assert.equal(t.neto, 2135000);                                // 2.135.264 → 2.135.000
  assert.equal(t.netoUF, 51.63);
  assert.equal(t.iva, 405650);
  assert.equal(t.total, 2540650);
  assert.equal(t.horasReales, 28.5);                            // 10 + 10 de apoyo + 8,5
  assert.equal(t.valorHoraReal, 62113);
  const simple = calcularTotales({ ...cab, urgencia: false, gestion_pct: 0 }, IND, P);
  assert.deepEqual([simple.manoObra, simple.gestion, simple.neto], [1180150, 0, 1355000]);
  // Con el precio de los materiales fijo, si salen más caros la utilidad real baja.
  const fijo = calcularTotales({ ...cab, materiales_clp: 110000, materiales_venta_clp: 125000 }, IND, P);
  assert.deepEqual([fijo.materialesVenta, fijo.utilidadMateriales], [125000, 0.12]);
  assert.equal(precioConUtilidad(60000, 0.3), 85714);
  assert.equal(utilidadDe(100000, 125000), 0.2);
  assert.equal(calcularTotales({ lineas: [], urgencia: false, materiales_clp: 0, margen_materiales: 0.25, operacion: [], gestion_pct: 0 }, IND, P).valorHoraReal, null);
  assert.equal(costoHoraCLP(1200000, P), 11571);                // 1.200.000 × 1,35 ÷ 140
});

test('Lo que ve el cliente: entregables con su precio (con urgencia), materiales, operación y gestión que suman exacto el neto', () => {
  const lineas = [
    { cantidad: 8, horas_reales: 1.25, multiplicador: 1, tarifa_clp: 20700, horas_apoyo: 1.25, tarifa_apoyo_clp: 12400 },
    { cantidad: 1, horas_reales: 8.5, multiplicador: 3, tarifa_clp: 33300 },
  ];
  const operacion = [{ descripcion: 'Traslado', monto: 41350 }, { descripcion: 'Peajes', monto: 6000 }];
  const t = calcularTotales({ lineas, urgencia: true, materiales_clp: 100000, margen_materiales: 0.25, operacion, gestion_pct: 0.1 }, IND, P);
  const e = entregablesCliente([{ descripcion: 'Puntos de red', cantidad: 8, unidad: 'punto' }, { descripcion: 'Landing page', cantidad: 1 }], t, IND, operacion);
  assert.deepEqual(e.map(x => x.descripcion), ['Puntos de red', 'Landing page', 'Materiales', 'Traslado', 'Peajes', 'Gestión de proyecto y coordinación']);
  assert.deepEqual(e.map(x => x.clp), [496500, 1273461, 133333, 41350, 6000, 190356]);   // los −$264 del redondeo, al más grande
  assert.equal(e.reduce((s, x) => s + x.clp, 0), t.neto);
  assert.equal(Math.round(e.reduce((s, x) => s + x.uf, 0) * 100), Math.round(t.netoUF * 100));
  assert.deepEqual(repartirResiduo([10, 20, 30], 61), [10, 20, 31]);
  assert.deepEqual(repartirResiduo([100, 300], 0), [0, 0]);              // nunca bajo 0
});

test('Del anteproyecto al cotizador: cada trabajo con su costo real y su precio exacto; materiales, operación y gestión', () => {
  const sueldo: Record<string, number> = { sec: 1200000, ay: 650000 };
  const base = {
    nombre: 'Tablero local', fecha: '2026-11-23', urgencia: false, parametros: P, materiales_costo: 100000, materiales_venta: 133333,
    operacion: [{ descripcion: 'Traslado', monto: 25000 }, { descripcion: 'Vacío', monto: 0 }], gestion_pct: 0.1, gestion_monto: 43893,
    lineas: [{ descripcion: 'Cambio de tablero', unidad: 'tablero', cantidad: 1, horas_reales: 8, horas_apoyo: 6, cargo_id: 'sec', cargo_apoyo_id: 'ay', subtotal: 305600 }],
  };
  const c = cotizacionDesdeCalculo(base, id => sueldo[id] ?? null);
  assert.equal(c.titulo, 'Tablero local');
  assert.match(c.descripcion_general, /anteproyecto «Tablero local» \(Calculadora HH, 23-11-2026\)/);
  assert.deepEqual(c.partidas.map(x => [x.nombre, x.tipo]), [['Tablero local', 'instalacion'], ['Cargos operacionales', 'cargo']]);
  const [obra, mat, traslado, gestion] = c.items;
  // Costo real: 8 h × $11.571 + 6 h de ayudante × $6.268 = $130.176; el cotizador da el mismo precio del cálculo.
  assert.deepEqual([obra.categoria, obra.costo, calcularLineaCot(obra, 'CLP').precio], ['mano_obra', 130176, 305600]);
  assert.equal(Math.round(calcularLineaCot(obra, 'CLP').margenReal!), 57);
  assert.deepEqual([mat.categoria, mat.costo, calcularLineaCot(mat, 'CLP').precio], ['material', 100000, 133333]);
  assert.deepEqual([traslado.categoria, traslado.costo, traslado.ganancia, calcularLineaCot(traslado, 'CLP').precio], ['operacion', 25000, 0, 25000]);
  assert.deepEqual([gestion.descripcion, gestion.cargo], ['Gestión de proyecto y coordinación', { pct: 10, base: 'total' }]);
  assert.equal(c.items.length, 4);                                // el gasto en $0 no entra
  assert.ok(c.items.every(l => l.partidaId === (l.categoria === 'operacion' ? c.partidas[1].id : c.partidas[0].id)));
  // Fase 38: con lo que vale la hora de quien lo hace, el costo es el de la empresa y la línea ya va marcada como propia; el precio no cambia.
  const conEquipo = cotizacionDesdeCalculo(base, id => sueldo[id] ?? null, () => ({ hora: 15000, propia: true, trabajadorId: 't1' })).items[0];
  assert.deepEqual([conEquipo.costo, calcularLineaCot(conEquipo, 'CLP').precio, conEquipo.recurso, conEquipo.horasPorUnidad, conEquipo.trabajadorId],
    [157608, 305600, 'propio', 8, 't1']);                         // 8 h × $15.000 + 6 h de ayudante × $6.268
  // Con urgencia el precio sube; sin sueldo de mercado, entra a precio fijo (costo = precio).
  const urgente = cotizacionDesdeCalculo({ ...base, urgencia: true, operacion: [], gestion_pct: 0 }, () => null);
  assert.equal(urgente.partidas.length, 1);
  assert.deepEqual([urgente.items[0].costo, calcularLineaCot(urgente.items[0], 'CLP').precio], [458400, 458400]);
});

test('La UF del día: internet (mindicador o boostr), lo guardado hoy (manda), el último guardado o el respaldo', () => {
  const respaldo = { uf: 41350.42, usd: 1000, fecha: '2026-11-01' };
  const hoy = '2026-11-23';
  assert.equal(valorMindicador('uf', { serie: [{ valor: 41402.1 }, { valor: 41390 }] }), 41402.1);
  assert.equal(valorMindicador('uf', { serie: [{ valor: 0 }] }), null);
  assert.equal(valorMindicador('usd', { serie: [{ valor: 3000 }] }), null);   // fuera de rango
  assert.equal(valorMindicador('uf', {}), null);
  assert.equal(valorMindicador('uf', { serie: [{ valor: 41402.1, fecha: '2026-11-23T03:00:00.000Z' }] }, hoy), 41402.1);
  assert.equal(valorMindicador('uf', { serie: [{ valor: 41000, fecha: '2026-10-01T03:00:00.000Z' }] }, hoy), null);   // vieja
  const boostr = { status: 'success', data: { uf: { date: '2026-11-23', value: 41398.57 }, dolar: { date: '2026-11-21', value: 1017.66 } } };
  assert.equal(valorBoostr('uf', boostr, hoy), 41398.57);
  assert.equal(valorBoostr('usd', boostr, hoy), 1017.66);                     // el dólar del viernes sirve el lunes
  assert.equal(valorBoostr('uf', { status: 'error' }, hoy), null);
  assert.equal(valorSano('usd', '948.5'), 948.5);
  assert.deepEqual([fechaReciente('2026-11-16', hoy), fechaReciente('2026-11-15', hoy), fechaReciente(undefined, hoy)], [true, false, true]);

  const ok = elegirIndicadores({ hoy, deHoy: null, consultado: [{ fuente: 'mindicador', uf: 41402.1, usd: 948.5 }], ultimo: null, respaldo });
  assert.deepEqual([ok.uf.valor, ok.uf.fuente, ok.usd.valor, ok.guardar], [41402.1, 'mindicador', 948.5, true]);

  // mindicador caído: lo da boostr y se guarda.
  const otra = elegirIndicadores({ hoy, deHoy: null, consultado: [{ fuente: 'boostr', uf: 41398.57, usd: 1017.66 }], ultimo: null, respaldo });
  assert.deepEqual([otra.uf.valor, otra.uf.fuente, otra.usd.fuente, otra.uf.anterior, otra.guardar], [41398.57, 'boostr', 'boostr', false, true]);

  // Cada fuente dio un valor distinto: se usan los dos, pero no se guarda (vuelve a consultar).
  const mezcla = elegirIndicadores({ hoy, deHoy: null, ultimo: null, respaldo,
    consultado: [{ fuente: 'mindicador', uf: 41402.1, usd: null }, { fuente: 'boostr', uf: null, usd: 1017.66 }] });
  assert.deepEqual([mezcla.uf.fuente, mezcla.usd.fuente, mezcla.usd.valor, mezcla.guardar], ['mindicador', 'boostr', 1017.66, false]);

  const manual = elegirIndicadores({ hoy, deHoy: { fecha: hoy, uf: 41000, usd: 900, fuente: 'manual' }, consultado: [], ultimo: null, respaldo });
  assert.deepEqual([manual.uf.valor, manual.uf.fuente, manual.guardar], [41000, 'manual', false]);

  // UF caída en las dos fuentes sin nada guardado: el respaldo (y no se guarda, para volver a consultar).
  const caida = elegirIndicadores({ hoy, deHoy: null, ultimo: null, respaldo,
    consultado: [{ fuente: 'mindicador', uf: null, usd: 948.5 }, { fuente: 'boostr', uf: null, usd: null }] });
  assert.deepEqual([caida.uf.valor, caida.uf.fuente, caida.uf.fecha, caida.uf.anterior], [41350.42, 'respaldo', '2026-11-01', true]);
  assert.equal(caida.usd.fuente, 'mindicador');
  assert.equal(caida.guardar, false);

  // Nada en internet con un valor guardado antes: ese valor, con su fecha.
  const ultimo = { fecha: '2026-11-20', uf: 41380, usd: 951, fuente: 'boostr' as const };
  const conUltimo = elegirIndicadores({ hoy, deHoy: null, consultado: [], ultimo, respaldo });
  assert.deepEqual([conUltimo.uf.valor, conUltimo.uf.fecha, conUltimo.uf.fuente, conUltimo.usd.valor, conUltimo.guardar], [41380, '2026-11-20', 'boostr', 951, false]);

  // En Chile todavía es el 23 aunque en UTC ya sea el 24.
  assert.equal(hoyEnChile(new Date('2026-11-24T02:00:00Z')), '2026-11-23');
});

test('Una línea guardada vuelve igual (con la foto de la tarifa) y el Excel trae las dos hojas', () => {
  const l: LineaHH = {
    ...lineaVacia(), descripcion: 'Cambio de tablero', unidad: 'tablero', persona_id: 'p1', persona_nombre: 'Joaquín',
    cargo_id: 'sec', cargo_nombre: SEC.nombre, cargo_moneda: 'UF', cargo_tarifa_base: 0.6, tipo_tarea_clave: 'terreno',
    cantidad: 1, horas_reales: 8, cargo_apoyo_id: 'ay', cargo_apoyo_nombre: 'Ayudante eléctrico', cargo_apoyo_moneda: 'UF',
    cargo_apoyo_tarifa_base: 0.3, horas_apoyo: 6, hh_referencia: 8, trabajo_tipo_id: 't1',
  };
  assert.deepEqual(tarifasDeLinea(l, IND, P), { principal: 24800, apoyo: 12400 });
  const cab = { urgencia: false, materiales_clp: 0, margen_materiales: 0.25, operacion: [], gestion_pct: 0 };
  const t = totalesDe([l], cab, IND, P);
  assert.equal(t.lineas[0].subtotal, 8 * 24800 + 6 * 12400);
  const fila = filaLinea(l, t.lineas[0], IND, P, 0);
  assert.equal(fila.cargo_tarifa_clp, 24800);
  assert.equal(fila.subtotal_clp, 272800);
  const vuelta = lineaDesdeFila(fila);
  assert.deepEqual({ ...vuelta, key: '' }, { ...l, key: '' });
  assert.equal(faltaEnLinea(l), null);
  assert.equal(faltaEnLinea({ ...l, horas_reales: null }), 'faltan las horas reales');
  assert.equal(faltaEnLinea({ ...l, cargo_id: '' }), 'elige el cargo');
  const hojas = hojasCalculo({ nombre: 'Prueba', cliente: 'Cliente', lineas: [l], cab, nombreTipo: () => 'Ejecución en terreno' }, t, IND, P);
  assert.deepEqual(hojas.map(h => h.nombre), ['Cálculo', 'Totales']);
  assert.equal(hojas[0].filas[0]['Subtotal CLP'], 272800);
});

// ─── Agregar un trabajo (components/hh/catalogo.ts) ─────────────────────────
const CAT: CatalogoHH = {
  parametros: { ...P, updated_at: null },
  cargos: [
    cargo({ id: 'ay', nombre: 'Ayudante eléctrico', tarifa_base: 0.3 }),
    cargo({ id: 'red', nombre: 'Técnico redes', tarifa_base: 0.5 }),
    SEC, FULL,
  ],
  tipos: [
    { clave: 'terreno', nombre: 'Ejecución en terreno', multiplicador: 1, descripcion: null, activo: true, orden: 1 },
    { clave: 'interfaz', nombre: 'Interfaces', multiplicador: 3, descripcion: null, activo: true, orden: 2 },
  ],
  trabajos: [
    { id: 'punto', categoria: 'Redes', nombre: 'Punto de red Cat6', unidad: 'punto', hh_referencia: 1.25, cargo_principal_id: 'red', cargo_apoyo_id: 'ay', hh_apoyo: 1.25, tipo_tarea_clave: 'terreno', precio_mercado_ref: null, duracion_equipo: null, notas: null, activo: true, orden: 1 },
    { id: 'landing', categoria: 'Software', nombre: 'Landing page', unidad: 'proyecto', hh_referencia: 25, cargo_principal_id: 'full', cargo_apoyo_id: null, hh_apoyo: 0, tipo_tarea_clave: 'interfaz', precio_mercado_ref: null, duracion_equipo: null, notas: null, activo: true, orden: 2 },
    { id: 'tablero', categoria: 'Electricidad', nombre: 'Cambio de tablero', unidad: 'tablero', hh_referencia: 8, cargo_principal_id: 'sec', cargo_apoyo_id: 'ay', hh_apoyo: 6, tipo_tarea_clave: 'terreno', precio_mercado_ref: null, duracion_equipo: null, notas: null, activo: true, orden: 3 },
  ],
  personas: [
    { id: 'pedro', nombre: 'Pedro Soto', profile_id: null, jefe_id: 'joaquin', activo: true },
    { id: 'joaquin', nombre: 'Joaquín', profile_id: 'u-joaquin', jefe_id: 'cesar', activo: true },
    { id: 'cesar', nombre: 'César', profile_id: 'u-cesar', jefe_id: null, activo: true },
  ],
  personaCargos: [
    { id: 'a1', persona_id: 'cesar', cargo_id: 'full', tarifa_base_propia: 40, predeterminado: true, activo: true },
    { id: 'a2', persona_id: 'joaquin', cargo_id: 'sec', tarifa_base_propia: null, predeterminado: true, activo: true },
    { id: 'a3', persona_id: 'pedro', cargo_id: 'ay', tarifa_base_propia: 0.25, predeterminado: true, activo: true },
  ],
};

test('Un trabajo tipo trae las horas de mercado ya listas: en terreno las mismas; con IA (× 3) un tercio y se cobran las de mercado', () => {
  const ay = ayudasCatalogo(CAT, 'u-joaquin');
  const punto = conTrabajo(lineaVacia(), 'punto', ay);
  assert.deepEqual([punto.horas_reales, punto.multiplicador, punto.cargo_id, punto.persona_id, punto.cargo_apoyo_id, punto.horas_apoyo], [1.25, 1, 'red', null, 'ay', 1.25]);
  assert.equal(punto.descripcion, 'Punto de red Cat6');
  const landing = conTrabajo(lineaVacia(), 'landing', ay);
  assert.deepEqual([landing.horas_reales, landing.multiplicador], [8.333333, 3]);
  assert.equal(totalesDe([landing], { urgencia: false, materiales_clp: 0, margen_materiales: 0.25, operacion: [], gestion_pct: 0 }, IND, P).lineas[0].horasCobradas, 25);   // se cobran las 25 de mercado, exactas
  // El tablero lo hace quien tiene el cargo (Joaquín, el usuario conectado, primero).
  const tablero = conTrabajo(lineaVacia(), 'tablero', ay);
  assert.deepEqual([tablero.persona_id, tablero.cargo_id, tablero.horas_reales, tablero.horas_apoyo], ['joaquin', 'sec', 8, 6]);
});

test('El equipo va en orden de jerarquía y cada persona entra con su cargo y su tarifa propia', () => {
  const ay = ayudasCatalogo(CAT, 'u-cesar');
  assert.deepEqual(ay.arbol.map(x => [x.p.nombre, x.nivel]), [['César', 0], ['Joaquín', 1], ['Pedro Soto', 2]]);
  assert.equal(ay.miPersona?.id, 'cesar');
  const conPedro = conPersona(lineaVacia(), 'pedro', ay);
  assert.deepEqual([conPedro.cargo_id, conPedro.cargo_tarifa_base], ['ay', 0.25]);
  const conCesar = conPersona(lineaVacia(), 'cesar', ay);
  assert.deepEqual([conCesar.cargo_id, conCesar.cargo_tarifa_base, conCesar.cargo_moneda], ['full', 40, 'USD']);
  // Sin hh.configurar la base solo manda su persona y su equipo: Joaquín queda arriba.
  const soloJoaquin = ayudasCatalogo({ ...CAT, personas: CAT.personas.filter(p => p.id !== 'cesar') }, 'u-joaquin');
  assert.deepEqual(soloJoaquin.arbol.map(x => [x.p.nombre, x.nivel]), [['Joaquín', 0], ['Pedro Soto', 1]]);
  assert.equal(iniciales('Pedro Soto'), 'PS');
  assert.equal(iniciales('  joaquín '), 'J');
});

// ─── Mercado vs InnVolt (fase 35) ────────────────────────────────────────────

const P100 = { ...P, horas_facturables_mes: 100 };
const MAESTRO = cargo({ id: 'maestro', nombre: 'Maestro electricista', tarifa_base: 0.5, mercado_min: 0.3, mercado_max: 1, sueldo_mercado_clp: 800000 });
const AYUDANTE = cargo({ id: 'ayudante', nombre: 'Ayudante eléctrico', tarifa_base: 0.3, mercado_min: 0.1, mercado_max: 0.3, sueldo_mercado_clp: 650000 });
const trabajoTipo = (t: Partial<TrabajoTipoHH>): TrabajoTipoHH => ({
  id: 't', categoria: 'Electricidad', nombre: 'Trabajo', unidad: 'punto', hh_referencia: 1, cargo_principal_id: 'maestro', cargo_apoyo_id: null, hh_apoyo: 0,
  tipo_tarea_clave: 'terreno', precio_mercado_ref: null, duracion_equipo: null, notas: null, activo: true, orden: 0, ...t,
});
const VISTA = trabajoTipo({ id: 'vista', nombre: 'Punto nuevo enchufe/interruptor a la vista', cargo_apoyo_id: 'ayudante', hh_apoyo: 1 });
const catalogo35 = (c: Partial<CatalogoHH> = {}): CatalogoHH => ({
  cargos: [MAESTRO, AYUDANTE, SEC, FULL], personas: [], personaCargos: [], trabajos: [VISTA],
  tipos: [{ clave: 'terreno', nombre: 'Terreno', multiplicador: 1, descripcion: null, activo: true, orden: 1 }],
  parametros: { ...P, updated_at: null }, utilidadMateriales: 0.25, conTarifasMercado: true, ...c,
} as CatalogoHH);

test('Piso con 100 horas facturables: maestro $19.300, ayudante $15.700 y SEC $28.900', () => {
  assert.equal(pisoCLP(800000, P100), 19300);
  assert.equal(pisoCLP(650000, P100), 15700);
  assert.equal(pisoCLP(1200000, P100), 28900);
  assert.equal(equilibrioCLP(1200000, P100), 20250);            // 1.200.000 × 1,35 ÷ 100 × 1,25
});

test('Rentabilidad: pierde bajo el equilibrio, gana menos de lo mínimo hasta el piso y desde ahí es rentable', () => {
  assert.equal(rentabilidadDe(20249, 20250, 28900), 'pierde');
  assert.equal(rentabilidadDe(20250, 20250, 28900), 'bajo');
  assert.equal(rentabilidadDe(28899, 20250, 28900), 'bajo');
  assert.equal(rentabilidadDe(28900, 20250, 28900), 'rentable');
  assert.equal(rentabilidadDe(28900, null, null), null);         // sin sueldo de mercado no se inventa un piso
});

test('Trabajo con ayudante: 1 h de maestro + 1 h de ayudante con las tarifas nuevas', () => {
  const e = estadoDeTrabajo({
    hh: 1, hhApoyo: 1, mercadoMin: 15000, mercadoMax: 30000, multiplicador: 1,
    cargo: { ...MAESTRO, tarifa_base: 0.55 }, apoyo: { ...AYUDANTE, tarifa_base: 0.4 },
  }, IND, P100);
  assert.equal(e.precio, 39200);                                 // 22.700 + 16.500
  assert.equal(e.piso, 35000);                                   // 19.300 + 15.700
  assert.equal(e.rentabilidad, 'rentable');
  assert.equal(e.mercado, 'sobre');
  assert.equal(e.mercadoBajoPiso, true);                         // el mercado llega a $30.000: no se baja el precio
});

test('Software: la hora queda bajo el piso, pero con multiplicador el trabajo es rentable', () => {
  const e = estadoTarifa(FULL, { uf: IND.uf, usd: 1000 }, P100);
  assert.equal(e.piso, 48200);
  assert.equal(e.multiplicadorMinimo, 1.38);                     // 48.200 ÷ 35.000 = 1,377…
  assert.equal(estadoTarifa(SEC, IND, P100).multiplicadorMinimo, null);
  const landing = estadoDeTrabajo({ hh: 25, hhApoyo: 0, mercadoMin: null, mercadoMax: null, multiplicador: 3, cargo: FULL, apoyo: null }, { uf: IND.uf, usd: 1000 }, P100);
  assert.equal(landing.precio, 875000);
  assert.equal(landing.piso, 401667);                            // 8,33 h reales × 48.200
  assert.equal(landing.rentabilidad, 'rentable');
});

test('Sin referencia de mercado: no se inventa un rango', () => {
  const e = estadoDeTrabajo({ hh: 2, hhApoyo: 0, mercadoMin: null, mercadoMax: null, multiplicador: 1, cargo: MAESTRO, apoyo: null }, IND, P100);
  assert.equal(e.mercado, null);
  assert.equal(e.mercadoBajoPiso, false);
});

test('Mínimo por salida: avisa solo en terreno y bajo el mínimo; el ajuste se propone y se retira', () => {
  const minimo = 62000;                                          // 1,5 UF × 41.350,42 = 62.026
  assert.deepEqual(avisoMinimo({ terreno: true, manoObra: 22700, operacion: [] }, IND, P), { minimo, diferencia: 39300 });
  assert.equal(avisoMinimo({ terreno: false, manoObra: 22700, operacion: [] }, IND, P), null);
  assert.equal(avisoMinimo({ terreno: true, manoObra: 90000, operacion: [] }, IND, P), null);
  assert.equal(avisoMinimo({ terreno: true, manoObra: 22700, operacion: [] }, IND, { ...P, minimo_salida_uf: 0 }), null);
  const traslado = { descripcion: 'Traslado', monto: 15000 };
  const ajustada = conAjusteMinimo([traslado], 39300);
  assert.equal(ajustada.length, 2);
  assert.equal(avisoMinimo({ terreno: true, manoObra: 22700, operacion: ajustada }, IND, P), null);   // ya está en el mínimo
  assert.deepEqual(avisoMinimo({ terreno: true, manoObra: 90000, operacion: ajustada }, IND, P), { minimo, diferencia: 0 });
  assert.deepEqual(conAjusteMinimo(ajustada, 0), [traslado]);
});

test('Propuesta: parte de lo recomendado, avisa lo que falta y crea los trabajos nuevos', () => {
  const x = armarPropuesta(catalogo35(), BORRADOR_VACIO, IND, '2026-12-22');
  assert.deepEqual([x.horas.hoy, x.horas.nueva, x.horas.marcada], [140, 100, true]);
  const maestro = x.cargos.find(f => f.clave === 'maestro')!;
  assert.deepEqual([maestro.nueva, maestro.marcada, maestro.estado.piso], [0.55, true, 19300]);
  const vista = x.trabajos.find(f => f.clave === 'vista')!;
  assert.deepEqual([vista.antes!.precio, vista.despues.precio], [33100, 39200]);
  assert.match(vista.fuente!, /duplos\.cl/);
  const nuevo = x.trabajos.find(f => !f.trabajo)!;
  assert.deepEqual([nuevo.nombre, nuevo.despues.precio, nuevo.despues.mercado], ['Punto a la vista, 10 o más en la misma visita', 26264, 'dentro']);
  assert.ok(x.faltan.includes('Técnico instalador solar FV') && x.faltan.includes('Recableado casa ~80 m²'));
  const datos = datosParaAplicar(x);
  assert.equal(datos.horas_facturables_mes, 100);
  assert.deepEqual(datos.trabajos.map(t => [t.id, t.hh_apoyo, t.cargo_apoyo_id, t.mercado_max_clp, t.mercado_fecha]), [['vista', 1, 'ayudante', 30000, '2026-12-21']]);
  assert.equal(datos.nuevos[0].cargo_principal_id, 'maestro');
});

test('Propuesta: lo editado manda, lo desmarcado no se aplica y perder plata se avisa', () => {
  const b = { ...BORRADOR_VACIO, cargos: { maestro: 0.2 }, trabajos: { vista: { hh: 1, hhApoyo: 0, mercadoMin: 10000, mercadoMax: 20000 } }, sinMarcar: ['ayudante', 'horas'] };
  const x = armarPropuesta(catalogo35(), b, IND, '2026-12-22');
  assert.deepEqual(datosParaAplicar(x).cargos.map(c => [c.id, c.tarifa_base]), [['maestro', 0.2], ...x.cargos.filter(f => f.marcada && f.clave !== 'maestro').map(f => [f.clave, f.nueva])]);
  assert.equal('horas_facturables_mes' in datosParaAplicar(x), false);
  assert.equal(x.cargos.find(f => f.clave === 'maestro')!.estado.piso, pisoCLP(800000, P));           // sin las horas nuevas, el piso de hoy
  assert.ok(x.pierden.includes('Maestro electricista') && x.pierden.includes(VISTA.nombre));
  const t = datosParaAplicar(x).trabajos[0];
  assert.deepEqual([t.cargo_apoyo_id, t.mercado_fuente, t.mercado_fecha], [null, 'Ingresado a mano', '2026-12-22']);
  assert.match(errorPropuesta(armarPropuesta(catalogo35(), { ...b, trabajos: { vista: { hh: 1, hhApoyo: 0, mercadoMin: 9, mercadoMax: 3 } } }, IND, '2026-12-22'))!, /mínimo de mercado/);
});

test('Propuesta: después de aplicar no queda nada pendiente, ni siquiera lo creado', () => {
  const b = { ...BORRADOR_VACIO, trabajos: { [TRABAJOS_RECOMENDADOS.find(t => t.nuevo)!.nombre]: { hh: 0.5, hhApoyo: 0.5, mercadoMin: null, mercadoMax: null } } };
  const x = armarPropuesta(catalogo35(), b, IND, '2026-12-22');
  const d = datosParaAplicar(x);
  const cat = catalogo35({
    cargos: catalogo35().cargos.map(c => ({ ...c, tarifa_base: d.cargos.find(y => y.id === c.id)?.tarifa_base ?? c.tarifa_base })),
    trabajos: [{ ...VISTA, ...d.trabajos[0] }, ...d.nuevos.map((n, i) => trabajoTipo({ ...n, id: `n${i}` }))],
    parametros: { ...P100, updated_at: null },
  });
  assert.equal(cuantosMarcados(armarPropuesta(cat, trasAplicar(b, x), IND, '2026-12-23')), 0);
});

test('Una tarifa propia no se cambia: se muestra con su estado', () => {
  const cat = catalogo35({
    personas: [{ id: 'p', nombre: 'Persona de prueba', profile_id: null, jefe_id: null, activo: true }],
    personaCargos: [{ id: 'a', persona_id: 'p', cargo_id: 'maestro', tarifa_base_propia: 0.45, predeterminado: true, activo: true }],
  } as unknown as Partial<CatalogoHH>);
  const x = armarPropuesta(cat, BORRADOR_VACIO, IND, '2026-12-22');
  assert.deepEqual(x.propias.map(p => [p.persona, p.estado.clp, p.estado.rentabilidad]), [['Persona de prueba', 18600, 'bajo']]);
  assert.equal(JSON.stringify(datosParaAplicar(x)).includes('0.45'), false);
});

test('Los cálculos guardados no cambian: usan su foto de tarifas y parámetros, sin el mínimo por salida', () => {
  const guardado = { ...P } as Partial<typeof P>;
  delete guardado.minimo_salida_uf;                              // así están los guardados antes de la fase 35
  assert.equal(avisoMinimo({ terreno: true, manoObra: 1000, operacion: [] }, IND, guardado as typeof P), null);
  const l = { ...lineaVacia(), cargo_id: 'maestro', cargo_tarifa_base: 0.5, horas_reales: 2, cantidad: 1 };
  assert.equal(totalesDe([l], { urgencia: false, materiales_clp: 0, margen_materiales: 0, operacion: [], gestion_pct: 0 }, IND, guardado as typeof P).lineas[0].subtotal, 41400);
});

test('Al cotizador: un trabajo HH entra con su precio exacto y el costo real de sus horas', () => {
  const l = { descripcion: 'Punto', unidad: 'punto', cantidad: 3, horas_reales: 1, horas_apoyo: 1, cargo_id: 'maestro', cargo_apoyo_id: 'ayudante', subtotal: 99300 };
  const sueldo: Record<string, number> = { maestro: 800000, ayudante: 650000 };
  const t = trabajoParaCotizar(l, 1.5, id => sueldo[id], P);
  assert.equal(t.cantidad, 3);
  assert.equal(Math.round(t.costo * (1 + t.ganancia / 100)), 49650);   // 33.100 con +50 % de urgencia
  assert.equal(t.costo, Math.round(costoHoraCLP(800000, P)! + costoHoraCLP(650000, P)!));
});

test('Agregar una «Urgencia eléctrica» activa el recargo', () => {
  const ay = ayudasCatalogo(catalogo35({ trabajos: [VISTA, trabajoTipo({ id: 'u', nombre: 'Urgencia eléctrica (falla, sin luz)' })] }), null);
  assert.equal(esUrgencia(conTrabajo(lineaVacia(), 'u', ay), ay), true);
  assert.equal(esUrgencia(conTrabajo(lineaVacia(), 'vista', ay), ay), false);
});
