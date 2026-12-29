import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avisoReceptor, conMontos, facturaLeida, facturaVacia, faltaEnFactura, otrosDe, paraGuardar, sinFactura } from '@/lib/facturaGasto';
import { normalizarDocumento } from '@/lib/leerDocumento';

const proveedor = { proveedor: 'Ferretería de prueba', rut: '76.123.456-0', folio: '1234' };

test('el neto y el IVA salen del total, y lo exento va aparte', () => {
  assert.deepEqual(conMontos(facturaVacia(), 11900, 0), { ...facturaVacia(), neto: 10000, iva: 1900 });
  const bencina = conMontos(facturaVacia(), 40000, 4300);   // con impuesto específico
  assert.deepEqual([bencina.neto, bencina.iva, otrosDe(bencina, 40000)], [30000, 5700, 4300]);
  const exenta = conMontos(facturaVacia(), 5000, 9000);     // más exento que total: todo exento
  assert.deepEqual([exenta.neto, exenta.iva, otrosDe(exenta, 5000)], [0, 0, 5000]);
});

test('lo que leyó la IA se respeta si cuadra; si no, se saca del total', () => {
  const leer = (x: object) => facturaLeida(normalizarDocumento({ tipo_doc: 'factura', folio: '1234', proveedor_nombre: 'Ferretería', proveedor_rut: '761234560', ...x }).doc);
  assert.deepEqual(leer({ neto: 10001, iva: 1901, exento: 0, total: 11902 }), { proveedor: 'Ferretería', rut: '76.123.456-0', folio: '1234', neto: 10001, iva: 1901 });
  assert.deepEqual([leer({ neto: 0, iva: 0, exento: 0, total: 11900 }).neto, leer({ neto: 9000, iva: 1900, exento: 0, total: 11900 }).neto], [10000, 10000]);
  const exenta = leer({ tipo_doc: 'factura_exenta', exento: 5000, total: 5000 });
  assert.deepEqual([exenta.neto, exenta.iva], [0, 0]);
});

test('sin proveedor, RUT válido o número no se rinde', () => {
  assert.equal(faltaEnFactura({ ...facturaVacia(), ...proveedor }), null);
  assert.match(faltaEnFactura({ ...facturaVacia(), ...proveedor, proveedor: ' ' })!, /quién/);
  assert.match(faltaEnFactura({ ...facturaVacia(), ...proveedor, rut: '76.123.456-1' })!, /RUT/);
  assert.match(faltaEnFactura({ ...facturaVacia(), ...proveedor, folio: '' })!, /N°/);
  assert.equal(paraGuardar({ ...facturaVacia(), ...proveedor, rut: '761234560' }).rut, '76.123.456-0');
});

test('avisa si la factura está a nombre de otro', () => {
  const empresa = { nombre: 'Empresa de prueba', rut: '76.123.456-0' };
  assert.equal(avisoReceptor('761234560', empresa), null);
  assert.equal(avisoReceptor('', empresa), null);
  assert.match(avisoReceptor('11.111.111-1', empresa)!, /11\.111\.111-1/);
});

test('un gasto con factura no se suma otra vez como gasto', () => {
  assert.deepEqual(sinFactura([{ id: 1, compra_id: null }, { id: 2, compra_id: 'x' }, { id: 3 }]).map(g => g.id), [1, 3]);
});
