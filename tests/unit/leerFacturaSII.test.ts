// El PDF del SII se lee por la posición del texto en la hoja. Datos inventados. Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leerFacturaSII, revisarFactura, type TrozoPdf } from '../../lib/leerFacturaSII.ts';

const T = (texto: string, x: number, y: number): TrozoPdf => ({ texto, x, y, ancho: texto.length * 5 });
const EMISOR = '76.123.456-0', CLIENTE = '11.111.111-1';
/** Una hoja como la del SII: el recuadro a la derecha y, a la misma altura, los datos de la empresa. */
const hoja = (o: { titulo?: string; folio?: string; fecha?: string; pie?: [string, string][]; extra?: TrozoPdf[] } = {}): TrozoPdf[] => [
  // Desordenados a propósito: el orden dentro del PDF no es el de la hoja.
  ...(o.pie ?? [['MONTO NETO', '$ 100.000'], ['I.V.A. 19%', '$ 19.000'], ['IMPUESTO ADICIONAL', '$ 0'], ['TOTAL', '$ 119.000']]).flatMap(([a, b], i) => [T(b, 500, 200 - i * 14), T(a, 380, 200 - i * 14)]),
  T('EMPRESA DE PRUEBA SPA', 40, 800), T(`R.U.T.:${EMISOR}`, 400, 800),
  T('Giro: INSTALACIONES', 40, 786), T(o.titulo ?? 'FACTURA ELECTRONICA', 390, 785),
  T('LOS OLMOS N° 45', 40, 770), T(o.folio ?? 'Nº123', 430, 770), T('S.I.I. - SANTIAGO', 400, 750),
  T(o.fecha ?? 'Fecha Emision: 31 de Diciembre del 2026', 380, 730),
  T('SEÑOR(ES): CLIENTE DE PRUEBA', 40, 710), T(`R.U.T.: ${CLIENTE}`, 40, 696),
  T('IV-0001 abono de un total de $ 1.190.000', 40, 500), ...(o.extra ?? []),
];

test('Factura: N° del recuadro (no el de la dirección), fecha, RUT y montos', () => {
  assert.deepEqual(leerFacturaSII([hoja(), hoja()]), {
    tipo: 33, folio: '123', fecha: '2026-12-31', emisorRut: '761234560', receptorRut: '111111111',
    montos: { neto: 100000, exento: 0, iva: 19000, total: 119000 }, total: 119000,
  });
});

test('Nota de crédito: manda el título de arriba, no la factura que corrige', () => {
  const l = leerFacturaSII([hoja({ titulo: 'NOTA DE CREDITO ELECTRONICA', folio: 'N° 7', extra: [T('- Anula Factura Electrónica N° 123 del 2026-12-30', 40, 300)] })]);
  assert.equal(l.tipo, 61); assert.equal(l.folio, '7'); assert.equal(l.fecha, '2026-12-31');
});

test('Exenta, mixta y boleta con solo el total', () => {
  const ex = leerFacturaSII([hoja({ titulo: 'FACTURA NO AFECTA O EXENTA ELECTRONICA', pie: [['MONTO EXENTO', '$ 50.000'], ['TOTAL', '$ 50.000']] })]);
  assert.equal(ex.tipo, 34); assert.deepEqual(ex.montos, { neto: 0, exento: 50000, iva: 0, total: 50000 });
  const mx = leerFacturaSII([hoja({ pie: [['MONTO NETO', '$ 100.000'], ['MONTO EXENTO', '$ 5.000'], ['I.V.A. 19%', '$ 19.000'], ['TOTAL', '$ 124.000']] })]);
  assert.deepEqual(mx.montos, { neto: 100000, exento: 5000, iva: 19000, total: 124000 });
  const b = leerFacturaSII([hoja({ titulo: 'BOLETA ELECTRONICA', fecha: 'Fecha: 30/12/2026', pie: [['Total', '$ 23.800']] })]);
  assert.deepEqual([b.tipo, b.fecha, b.montos, b.total], [39, '2026-12-30', null, 23800]);
});

test('Si los montos no cuadran no se entregan, y el 19 de «19%» no es el IVA', () => {
  const l = leerFacturaSII([hoja({ pie: [['MONTO NETO', '$ 100.000'], ['I.V.A. 19%', ''], ['TOTAL', '$ 119.000']] })]);
  assert.equal(l.montos, null); assert.equal(l.total, 119000);
});

test('La fecha de vencimiento no es la de emisión; otro papel no se reconoce', () => {
  assert.equal(leerFacturaSII([hoja({ fecha: 'Fecha Vencimiento: 30/01/2027', extra: [T('Fecha Emisión: 31-12-2026', 40, 660)] })]).fecha, '2026-12-31');
  const g = leerFacturaSII([hoja({ titulo: 'GUIA DE DESPACHO ELECTRONICA' })]);
  assert.equal(g.tipo, null); assert.equal(g.folio, null);
  assert.deepEqual(leerFacturaSII([[]]), { tipo: null, folio: null, fecha: null, emisorRut: null, receptorRut: null, montos: null, total: null });
});

test('Revisar: calza, otro tipo, otra empresa, otro cliente y otro monto', () => {
  const l = leerFacturaSII([hoja()]);
  const o = { tipo: 33 as const, total: 119000, clienteRut: CLIENTE, empresas: [EMISOR] };
  assert.deepEqual(revisarFactura(l, o), { error: null, avisos: [], otroMonto: false });
  assert.equal(revisarFactura(l, { ...o, total: 119001 }).otroMonto, false);   // redondeo del SII
  assert.equal(revisarFactura(l, { ...o, total: 120000 }).otroMonto, true);
  assert.match(revisarFactura(l, { ...o, tipo: 39 }).error!, /es una factura/);
  assert.match(revisarFactura(l, { ...o, empresas: ['12.345.678-5'] }).error!, /no lo emitió tu empresa/);
  assert.equal(revisarFactura(l, { ...o, empresas: [] }).error, null);
  assert.match(revisarFactura(l, { ...o, clienteRut: '12.345.678-5' }).avisos[0], /no es el de este trabajo/);
});
