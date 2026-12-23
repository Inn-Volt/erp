// Finanzas del mes (fase 41): npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ENTRADA_VACIA, PARAMETROS_VIGENTES } from '../../lib/remuneraciones.ts';
import { hojasFinanzas, loQueCuenta, mesDelMovimiento, mesesFinanzas, sueldoDeFicha, vencimientosPendientes, venceF29, vencePrevired, type DatosFinanzas, type Movimiento } from '../../lib/finanzas.ts';

const minimo = sueldoDeFicha({ remuneracion: { ...ENTRADA_VACIA, modo: 'minimo' } } as Parameters<typeof sueldoDeFicha>[0], PARAMETROS_VIGENTES);
const persona = (id: string, nombre: string) => ({ id, nombre, activa: true, desde: '2026-10', ...minimo });
const mov = (m: Partial<Movimiento> & Pick<Movimiento, 'tipo' | 'monto'>): Movimiento => ({
  id: `m-${m.tipo}-${m.monto}`, estado: 'hecho', periodo: '2026-12-01', fecha: '2026-12-20', con_iva: false, completo: true,
  concepto: null, trabajador_id: null, cotizacion_id: null, compra_id: null, nota: null, ...m,
});
const vacio: DatosFinanzas = {
  hoy: '2026-12-23', ajustes: { ppmPct: 0.125, tasaRentaPct: 12.5, desde: '2026-12', dia: '2026-12-01', fijosDesde: '2026-12', fuera: [] }, porDocumentos: false,
  abonos: [], documentos: [], compras: [], gastos: [], externos: [], personas: [], fijos: [], movimientos: [],
};
const abono = { id: 'a1', cotizacion_id: 'c1', fecha: '2026-12-10', monto: 3570000, ivaRatio: 0.19 / 1.19, nombre: 'Cliente de prueba', detalle: 'IV-0001' };
const notebook = { id: 'k1', cotizacion_id: null, fecha: '2026-12-12', nombre: 'Tienda de prueba', detalle: 'Factura 10', neto: 647059, iva: 122941, total: 770000, signo: 1 as const, credito: true, pagada: true, vencimiento: null };
const ejemplo: DatosFinanzas = { ...vacio, abonos: [abono], compras: [notebook], personas: [persona('p1', 'Ana'), persona('p2', 'Beto')] };
const mesDe = (d: DatosFinanzas, mes = '2026-12') => mesesFinanzas(d, mes).at(-1)!;
const cuadra = (m: ReturnType<typeof mesDe>) => assert.equal(m.entra.total + m.aportes - m.sale - m.sii.total - m.reserva, m.queda);

test('El mes completo: un abono con IVA, una compra con factura y dos sueldos mínimos', () => {
  assert.deepEqual(minimo, { liquido: 566976, previred: 172225, impuesto: 0 });
  const m = mesDe(ejemplo);
  assert.deepEqual(m.entra, { total: 3570000, neto: 3000000, iva: 570000 });
  assert.deepEqual(m.gastos, { total: 770000, neto: 647059, iva: 122941 });
  assert.deepEqual(m.sueldos, { liquidos: 1133952, previred: 344450, total: 1478402 });
  assert.equal(m.sale, 2248402);
  assert.equal(m.sii.ivaAPagar, 447059);
  assert.equal(m.sii.ppm, 3750);
  assert.equal(m.sii.total, 450809);
  assert.equal(m.resultado, 874539);
  assert.equal(m.reserva, 105567);
  assert.equal(m.queda, 765222);
  cuadra(m);
});

test('Los vencimientos: Previred el 13 aunque sea feriado; el F29 el 20 o el día hábil siguiente', () => {
  assert.equal(vencePrevired('2026-12'), '2027-01-13');
  assert.equal(vencePrevired('2027-01'), '2027-02-13');   // sábado
  assert.equal(venceF29('2026-12'), '2027-01-20');
  assert.equal(venceF29('2027-01'), '2027-02-22');        // el 20 es sábado
});

test('Lo pagado toma el lugar de lo esperado, y una parte deja el resto por pagar', () => {
  const parcial = mesDe({ ...ejemplo, movimientos: [mov({ tipo: 'sueldo', monto: 200000, completo: false, trabajador_id: 'p1', concepto: 'Ana' })] });
  assert.equal(parcial.sueldos.liquidos, 1133952);
  assert.deepEqual(parcial.filas.filter(f => f.nombre.startsWith('Ana')).map(f => [f.estado, f.total]), [['listo', 200000], ['pendiente', 366976]]);

  const completo = mesDe({ ...ejemplo, movimientos: [
    mov({ tipo: 'sueldo', monto: 566976, trabajador_id: 'p1', concepto: 'Ana' }), mov({ tipo: 'previred', monto: 350000 }), mov({ tipo: 'impuesto', monto: 451000 })] });
  assert.equal(completo.sueldos.previred, 350000);
  assert.equal(completo.sii.total, 451000);
  assert.ok(completo.sii.pagado);
  assert.deepEqual(completo.filas.filter(f => f.estado === 'pendiente').map(f => f.nombre), ['Beto']);
  cuadra(completo);
});

test('«No va este mes»: sin el sueldo tampoco hay Previred de esa persona', () => {
  const m = mesDe({ ...ejemplo, movimientos: [mov({ tipo: 'sueldo', monto: 0, trabajador_id: 'p2', concepto: 'Beto' })] });
  assert.deepEqual(m.sueldos, { liquidos: 566976, previred: 172225, total: 739201 });
  cuadra(m);
});

test('Un bono suma sus cotizaciones en proporción; el planificado también cuenta', () => {
  const m = mesDe({ ...ejemplo, personas: [persona('p1', 'Ana')], movimientos: [mov({ tipo: 'bono', monto: 566976, estado: 'previsto', trabajador_id: 'p1', concepto: 'Ana' })] });
  assert.equal(m.sueldos.previred, 344450);
  assert.equal(m.filas.find(f => f.grupo === 'sueldos' && f.estado === 'previsto')?.total, 566976);
  cuadra(m);
});

test('Los planes con y sin factura mueven el IVA y lo que queda', () => {
  const base = mesDe(vacio);
  assert.equal(base.queda, 0);
  assert.deepEqual(base.filas.map(f => [f.nombre, f.total, f.estado]), [['F29: IVA, PPM y retenciones', 0, 'pendiente']]);
  const m = mesDe({ ...vacio, movimientos: [
    mov({ tipo: 'venta', monto: 1190000, estado: 'previsto', con_iva: true, concepto: 'Obra' }),
    mov({ tipo: 'compra', monto: 238000, estado: 'previsto', con_iva: true, concepto: 'Taladro' }),
    mov({ tipo: 'compra', monto: 50000, estado: 'previsto', concepto: 'Sin factura' })] });
  assert.equal(m.sii.ivaAPagar, 190000 - 38000);
  assert.equal(m.resultado, 1000000 - 200000 - 50000);
  cuadra(m);
});

test('Un plan que no se cumplió pasa solo al mes de hoy', () => {
  const p = mov({ tipo: 'venta', monto: 100000, estado: 'previsto', concepto: 'Obra' });
  assert.equal(mesDelMovimiento(p, '2027-02-03'), '2027-02');
  assert.equal(mesDelMovimiento({ ...p, estado: 'hecho' }, '2027-02-03'), '2026-12');
  const meses = mesesFinanzas({ ...vacio, hoy: '2027-02-03', movimientos: [p] }, '2027-02');
  assert.deepEqual(meses.map(m => m.entra.total), [0, 0, 100000]);
});

test('El IVA a favor pasa al mes siguiente y el impuesto anual se acumula por año', () => {
  const d: DatosFinanzas = { ...vacio, hoy: '2027-02-10',
    compras: [notebook], abonos: [{ ...abono, monto: 1190000, fecha: '2027-01-05' }, { ...abono, id: 'a2', monto: 119000, fecha: '2027-02-05' }],
    movimientos: [mov({ tipo: 'otro', monto: 500000, periodo: '2027-02-01', concepto: 'Capacitación' })] };
  const [dic, ene, feb] = mesesFinanzas(d, '2027-02');
  assert.equal(dic.sii.remanente, 122941);
  assert.equal(dic.reserva, 0);   // con pérdida no se reserva
  assert.equal(ene.sii.ivaAPagar, 190000 - 122941);
  assert.equal(ene.anual.resultado, 1000000);   // enero parte de cero: es otro año
  assert.equal(ene.reserva, 125000 - 1250);
  assert.equal(feb.anual.resultado, 600000);
  assert.equal(feb.reserva, 75000 - 1375 - (125000 - 1250));   // la pérdida de febrero libera parte de lo reservado
  [dic, ene, feb].forEach(cuadra);
});

test('Con la facturación activa, el IVA sale de los documentos y de lo cobrado sin factura', () => {
  const doc = { tipo: 33 as const, fecha: '2026-12-11', neto: 1000000, exento: 0, iva: 190000, total: 1190000, cotizacion_id: 'c1' };
  const m = mesDe({ ...vacio, porDocumentos: true, abonos: [abono], documentos: [doc] });
  assert.equal(m.sii.sinFactura, 2380000);
  assert.equal(m.sii.debito, 570000);
  // Facturado antes de cobrar: el IVA se debe aunque no haya entrado la plata.
  const antes = mesDe({ ...vacio, porDocumentos: true, documentos: [doc] });
  assert.equal(antes.entra.total, 0);
  assert.equal(antes.sii.total, 190000 + 1250);
  // Lo cobrado en diciembre y sin factura en enero se cuenta en enero, no dos veces.
  const [dic, ene] = mesesFinanzas({ ...vacio, hoy: '2027-01-08', porDocumentos: true, abonos: [abono] }, '2027-01');
  assert.equal(dic.sii.debito, 0);
  assert.equal(ene.sii.debito, 570000);
});

test('Nada de antes de llevar la cuenta entra, ni sueldos de quien todavía no estaba', () => {
  const d = { ...ejemplo, abonos: [{ ...abono, fecha: '2026-11-30' }], compras: [{ ...notebook, fecha: '2026-11-02' }],
    personas: [{ ...persona('p1', 'Ana'), desde: '2027-01' }, { ...persona('p2', 'Beto'), activa: false }] };
  const [dic, ene] = mesesFinanzas(d, '2027-01');
  assert.deepEqual([dic.entra.total, dic.sale, dic.sii.total], [0, 0, 0]);
  assert.equal(ene.sueldos.liquidos, 566976);
});

test('Gastos fijos: se esperan solos, y el que llegó con factura cuenta una vez', () => {
  const fijos = [{ nombre: 'Contador', monto: 60000 }, { nombre: 'Internet', monto: 23800 }, { nombre: 'Arriendo', monto: 300000, desde: '2027-01' }];
  const m = mesDe({ ...vacio, fijos });
  assert.deepEqual(m.filas.filter(f => f.grupo === 'gastos').map(f => [f.nombre, f.total, f.estado]), [['Contador', 60000, 'pendiente'], ['Internet', 23800, 'pendiente']]);
  const compra = { ...notebook, id: 'k2', nombre: 'Compañía de internet', neto: 20000, iva: 3800, total: 23800 };
  const con = mesDe({ ...vacio, fijos, compras: [compra], movimientos: [
    mov({ tipo: 'gasto_fijo', monto: 23800, concepto: 'Internet', compra_id: 'k2' }), mov({ tipo: 'gasto_fijo', monto: 40000, concepto: 'Gasto que ya no está' })] });
  assert.equal(con.gastos.total, 60000 + 23800 + 40000);
  assert.equal(con.gastos.iva, 3800);
  assert.match(con.filas.find(f => f.clave === 'compra-k2')!.origen, /^Gasto fijo: Internet/);
});

test('El gasto rendido que también se ingresó en Compras cuenta una vez', () => {
  const m = mesDe({ ...vacio, compras: [notebook], gastos: [{ id: 'g1', cotizacion_id: null, fecha: '2026-12-13', monto: 770000 }, { id: 'g2', cotizacion_id: null, fecha: '2026-12-13', monto: 770000 }, { id: 'g3', cotizacion_id: null, fecha: '2026-12-14', monto: 5000 }] });
  assert.equal(m.gastos.total, 770000 + 770000 + 5000);
  assert.deepEqual(m.repetidos, { cuantos: 1, total: 770000 });
});

test('Externos con boleta: sale lo líquido y la retención va al SII; nota de crédito resta', () => {
  const m = mesDe({ ...vacio, externos: [{ id: 'e1', cotizacion_id: null, fecha: '2026-12-15', nombre: 'Externo', liquido: 84750, retencion: 15250, pagado: false }],
    compras: [notebook, { ...notebook, id: 'k3', neto: 100000, iva: 19000, total: 119000, signo: -1 }] });
  assert.equal(m.gastos.total, 84750 + 770000 - 119000);
  assert.equal(m.sii.credito, 122941 - 19000);
  assert.equal(m.sii.retenciones, 15250);
  assert.equal(m.resultado, -(84750 + 15250 + 547059));
  cuadra(m);
});

test('Socios: retiros y aportes mueven lo que queda, no el resultado', () => {
  const m = mesDe({ ...ejemplo, movimientos: [mov({ tipo: 'retiro', monto: 300000, concepto: 'Ana' }), mov({ tipo: 'aporte', monto: 100000, concepto: 'Beto' })] });
  assert.equal(m.resultado, 874539);
  assert.equal(m.queda, 765222 - 300000 + 100000);
  cuadra(m);
});

test('Lo que queda pasa al mes siguiente, también cuando falta', () => {
  const [dic, ene, feb] = mesesFinanzas(ejemplo, '2027-02');
  assert.deepEqual([dic.anterior, dic.disponible], [0, 765222]);
  // Enero solo tiene los sueldos: parte con lo de diciembre y queda en rojo.
  assert.equal(ene.anterior, 765222);
  assert.equal(ene.queda, -1478402);
  assert.equal(ene.disponible, 765222 - 1478402);
  assert.equal(feb.anterior, ene.disponible);
  // Lo que viene de antes no es una venta: no paga IVA ni PPM, ni cambia la ganancia.
  assert.deepEqual([ene.entra.total, ene.sii.total, ene.resultado], [0, 0, -1478402]);
});

test('El impuesto anual sale de lo reservado: solo la diferencia cambia lo disponible', () => {
  const con = (...montos: number[]) => mesesFinanzas({ ...vacio, abonos: [abono], hoy: '2027-05-03',
    movimientos: montos.map((monto, i) => mov({ id: `r${i}`, tipo: 'renta', monto, periodo: `2027-0${4 + i}-01`, fecha: `2027-0${4 + i}-28` })) }, '2027-05').at(-1)!.disponible;
  const reservado = mesDe({ ...vacio, abonos: [abono] }).anual.porPagar, base = con();
  assert.equal(reservado, 371250);
  assert.equal(con(reservado), base);
  assert.equal(con(reservado + 10000), base - 10000);
  assert.equal(con(reservado - 10000), base + 10000);
  assert.equal(con(200000, reservado - 200000), base);
  // Sin nada reservado, se paga con lo disponible.
  assert.equal(mesDe({ ...vacio, movimientos: [mov({ tipo: 'renta', monto: 90000 })] }).disponible, -90000);
});

test('Facturar todo y cobrar la mitad: el IVA completo es del mes de la factura, y la otra mitad llega sin IVA', () => {
  const mitad = 1785000, factura = { tipo: 33 as const, fecha: '2026-12-28', neto: 3000000, exento: 0, iva: 570000, total: 3570000, cotizacion_id: 'c1' };
  const d: DatosFinanzas = { ...vacio, hoy: '2026-12-28', porDocumentos: true, abonos: [{ ...abono, fecha: '2026-12-28', monto: mitad }], documentos: [factura],
    compras: [{ ...notebook, fecha: '2026-12-28' }], fijos: [{ nombre: 'Contador', monto: 60000 }] };
  const otraMitad = mov({ tipo: 'venta', estado: 'previsto', periodo: '2027-01-01', fecha: '2027-01-15', monto: mitad, con_iva: true, concepto: 'La otra mitad', cotizacion_id: 'c1' });
  const [dic, ene] = mesesFinanzas({ ...d, movimientos: [otraMitad] }, '2027-01');
  assert.deepEqual([dic.sii.debito, dic.sii.ivaAPagar, dic.sii.ppm], [570000, 570000 - 122941, 3750]);
  assert.deepEqual(dic.sii.porCobrar, { total: mitad, iva: 285000 });
  assert.equal(dic.sii.sinFactura, 0);
  assert.equal(dic.disponible, mitad - 770000 - 60000 - (447059 + 3750) - dic.reserva);
  cuadra(dic);
  assert.deepEqual([ene.anterior, ene.entra.total, ene.sii.debito, ene.sii.ppm], [dic.disponible, mitad, 0, 0]);
  assert.match(ene.filas[0].origen, /ya facturado/);
  // Al llegar de verdad, da lo mismo que planificada.
  const cobrada = mesesFinanzas({ ...d, hoy: '2027-01-15', abonos: [...d.abonos, { ...abono, id: 'a2', fecha: '2027-01-15', monto: mitad }] }, '2027-01').at(-1)!;
  assert.deepEqual([cobrada.sii.total, cobrada.disponible, cobrada.sii.porCobrar.total], [ene.sii.total, ene.disponible, 0]);
  // Si se planifica más de lo facturado, el IVA de la diferencia sí se suma.
  const demas = mesesFinanzas({ ...d, movimientos: [{ ...otraMitad, monto: mitad + 1190000 }] }, '2027-01').at(-1)!;
  assert.equal(demas.sii.debito, 190000);
});

test('La ficha sin calculadora también da su líquido y su Previred', () => {
  const f = sueldoDeFicha({ sueldo_liquido: 809000, afp_pct: 11.5, salud_pct: 7, cesantia_pct: 0.6, otros_descuentos: 0, aportes_pct: 5, dias_mes: 20, horas_dia: 8, colacion_dia: 1000, movilizacion_dia: 500, otros_dia: 0 }, PARAMETROS_VIGENTES);
  assert.deepEqual(f, { liquido: 839000, previred: 241000, impuesto: 0 });
});

test('El Excel: un mes por columna, con su total, y cada movimiento', () => {
  const meses = mesesFinanzas(ejemplo, '2027-01');
  const [resumen, movimientos] = hojasFinanzas(meses, ejemplo.ajustes);
  assert.deepEqual(Object.keys(resumen.filas[0]), ['Concepto', 'diciembre 2026', 'enero 2027', 'Total']);
  assert.equal(resumen.filas.at(-1)!['diciembre 2026'], 765222);
  assert.equal(movimientos.filas.length, meses.reduce((s, m) => s + m.filas.length, 0));
  assert.equal(movimientos.filas[0].Total, 3570000);
});

test('Qué avisar en el Inicio: desde cinco días antes, sin lo pagado ni lo de antes de llevar la cuenta', () => {
  const ver = (hoy: string, pagados: { tipo: 'previred' | 'impuesto'; periodo: string }[] = [], conSueldos = true, fijosDesde = '2026-12') =>
    vencimientosPendientes({ hoy, desde: '2026-12', fijosDesde, pagados, conSueldos }).map(v => `${v.tipo} ${v.mes}`);
  assert.deepEqual(ver('2026-12-31'), []);
  assert.deepEqual(ver('2027-01-07'), []);
  assert.deepEqual(ver('2027-01-08'), ['previred 2026-12']);
  assert.deepEqual(ver('2027-01-16'), ['previred 2026-12', 'impuesto 2026-12']);
  assert.deepEqual(ver('2027-01-16', [{ tipo: 'previred', periodo: '2026-12-01' }]), ['impuesto 2026-12']);
  assert.deepEqual(ver('2027-01-16', [], false), ['impuesto 2026-12']);
  assert.deepEqual(ver('2027-01-16', [], true, '2027-01'), ['impuesto 2026-12'], 'sin sueldos en diciembre no hay Previred que avisar');
  assert.deepEqual(ver('2027-02-08', [{ tipo: 'previred', periodo: '2026-12-01' }]), ['impuesto 2026-12', 'previred 2027-01']);
});

test('Finanzas desde cero: ni lo de antes ni los trabajos de fuera; los sueldos, desde su mes', () => {
  const d: DatosFinanzas = { ...ejemplo, hoy: '2026-12-28',
    ajustes: { ...vacio.ajustes, dia: '2026-12-24', fijosDesde: '2027-01', fuera: ['c9'] },
    abonos: [{ ...abono, id: 'viejo', fecha: '2026-12-10' }, { ...abono, id: 'de-fuera', cotizacion_id: 'c9', fecha: '2026-12-26' }, { ...abono, id: 'nuevo', fecha: '2026-12-26' }],
    compras: [notebook, { ...notebook, id: 'k9', cotizacion_id: 'c9', fecha: '2026-12-27' }],
    gastos: [{ id: 'g1', cotizacion_id: null, fecha: '2026-12-23', monto: 5000 }],
    externos: [{ id: 'e1', cotizacion_id: 'c9', fecha: '2026-12-26', nombre: 'Externo', liquido: 84750, retencion: 15250, pagado: true }],
    fijos: [{ nombre: 'Contador', monto: 60000 }, { nombre: 'Internet', monto: 20000 }],
    movimientos: [mov({ tipo: 'gasto_fijo', monto: 60000, concepto: 'Contador' })],
  };
  const [dic, ene] = mesesFinanzas(d, '2027-01');
  assert.deepEqual(dic.filas.filter(f => f.grupo !== 'sii').map(f => f.clave), ['abono-nuevo', 'm-gasto_fijo-60000']);
  assert.deepEqual([dic.entra.total, dic.sale, dic.sii.ivaAPagar, dic.sii.ppm, dic.sueldos.total], [3570000, 60000, 570000, 3750, 0]);
  cuadra(dic);
  assert.deepEqual(ene.filas.filter(f => f.estado === 'pendiente' && f.grupo !== 'sii').map(f => f.nombre), ['Contador', 'Internet', 'Ana', 'Beto', 'Previred']);
  // La factura de un gasto fijo que se enlazó a mano cuenta aunque sea de antes.
  const enlazada = { ...d, movimientos: [mov({ tipo: 'gasto_fijo', monto: 770000, concepto: 'Contador', compra_id: 'k1' })] };
  assert.deepEqual(loQueCuenta(enlazada).compras.map(c => c.id), ['k1']);
});

test('Facturando por abono, lo de fuera no se pide facturar', () => {
  const d: DatosFinanzas = { ...vacio, porDocumentos: true, ajustes: { ...vacio.ajustes, fuera: ['c9'] }, abonos: [abono, { ...abono, id: 'a9', cotizacion_id: 'c9' }] };
  assert.equal(mesDe(d).sii.sinFactura, 3570000);
});
