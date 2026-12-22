// Facturación por abono (fase 36): lo cobrado vs lo facturado, el aviso de fin de mes, los montos de
// cada documento, su texto y la nota de crédito en el DTE. Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  estadoFacturacion, facturadoDe, folioValido, montosDocumento, restanteDe, resumenMes, textoDocumento, tipoSugerido, type DocVenta,
} from '@/lib/facturacion';
import { armarDTE, faltantesDTE, type DatosEmision } from '@/lib/dte';
import { pendientes, type DatosPendientes } from '@/lib/pendientes';

// Obra de $3.000.000 con IVA (neto $2.521.008, IVA $478.992).
const COT = { subtotal: 2521008, iva: 478992, total: 3000000 };
const doc = (x: Partial<DocVenta>): DocVenta => ({ id: 'd', tipo: 33, folio: '1', fecha: '2026-12-01', neto: 0, exento: 0, iva: 0, total: 0, referencia_id: null, ...x });

test('Cada abono se factura en su mes: lo facturado cubre los abonos del más antiguo al más nuevo', () => {
  const abonos = [{ fecha: '2026-11-20', monto: 1500000 }, { fecha: '2026-12-03', monto: 500000 }, { fecha: '2026-12-15', monto: 300000 }];
  // Se facturó el abono de noviembre: falta lo de diciembre, nada atrasado.
  const e = estadoFacturacion(abonos, [doc({ total: 1500000 })], '2026-12');
  assert.deepEqual([e.cobrado, e.facturado, e.pendiente, e.atrasado, e.adelantado, e.desde], [2300000, 1500000, 800000, 0, 0, '2026-12-03']);
  // Si no se facturó nada, lo de noviembre está atrasado.
  const sin = estadoFacturacion(abonos, [], '2026-12');
  assert.deepEqual([sin.pendiente, sin.atrasado, sin.desde], [2300000, 1500000, '2026-11-20']);
  // Facturado a medias en noviembre: lo que falta del abono de noviembre también está atrasado.
  assert.equal(estadoFacturacion(abonos, [doc({ total: 1000000 })], '2026-12').atrasado, 500000);
});

test('La nota de crédito resta: lo anulado vuelve a quedar por facturar', () => {
  const docs = [doc({ id: 'f', total: 1000000 }), doc({ id: 'nc', tipo: 61, total: 1000000, referencia_id: 'f' })];
  assert.equal(facturadoDe(docs), 0);
  assert.equal(estadoFacturacion([{ fecha: '2026-12-02', monto: 1000000 }], docs, '2026-12').pendiente, 1000000);
  assert.equal(restanteDe(docs[0], docs), 0);
  assert.equal(restanteDe(docs[0], [docs[0], { ...docs[1], total: 300000 }]), 700000);
});

test('Facturar antes de cobrar: queda como facturado sin pagar, y el abono que llega no se vuelve a facturar', () => {
  const docs = [doc({ total: 1190000 })];
  assert.deepEqual(Object.values(estadoFacturacion([], docs, '2026-12')).slice(0, 5), [0, 1190000, 0, 0, 1190000]);
  const e = estadoFacturacion([{ fecha: '2026-12-20', monto: 1190000 }], docs, '2026-12');
  assert.deepEqual([e.pendiente, e.adelantado], [0, 0]);
});

test('El mes: cobrado y facturado del mes (las notas de crédito restan) y el aviso desde el día 25', () => {
  const abonos = [{ fecha: '2026-11-30', monto: 100 }, { fecha: '2026-12-02', monto: 1000 }, { fecha: '2026-12-10', monto: 500 }];
  const docs = [doc({ fecha: '2026-12-05', total: 1000 }), doc({ tipo: 61, fecha: '2026-12-06', total: 200 }), doc({ fecha: '2026-11-30', total: 100 })];
  const delMes = { pendiente: 700, atrasado: 0 };
  const r = resumenMes({ hoy: '2026-12-20', abonos, docs, estados: [delMes] });
  assert.deepEqual([r.cobrado, r.facturado, r.pendiente, r.diasQuedan, r.aviso], [1500, 800, 700, 11, null]);
  assert.equal(resumenMes({ hoy: '2026-12-25', abonos, docs, estados: [delMes] }).aviso, 'pronto');
  assert.equal(resumenMes({ hoy: '2026-12-31', abonos, docs, estados: [delMes] }).aviso, 'ultimo_dia');
  assert.equal(resumenMes({ hoy: '2027-02-28', abonos, docs, estados: [delMes] }).aviso, 'ultimo_dia');
  // Solo lo atrasado (de meses anteriores) no es aviso de fin de mes: tiene su propio aviso.
  assert.equal(resumenMes({ hoy: '2026-12-31', abonos, docs, estados: [{ pendiente: 100, atrasado: 100 }] }).aviso, null);
  assert.equal(resumenMes({ hoy: '2026-12-31', abonos, docs, estados: [] }).aviso, null);
});

test('Montos de cada documento: en la proporción de la cotización; exenta todo exento; la nota de crédito como su documento', () => {
  assert.deepEqual(montosDocumento(33, 1500000, COT), { neto: 1260504, exento: 0, iva: 239496, total: 1500000 });
  assert.deepEqual(montosDocumento(39, 1190000, null), { neto: 1000000, exento: 0, iva: 190000, total: 1190000 });
  assert.deepEqual(montosDocumento(34, 500000, COT), { neto: 0, exento: 500000, iva: 0, total: 500000 });
  const ref = { neto: 1000000, exento: 100000, iva: 190000, total: 1290000 };
  const nc = montosDocumento(61, 645000, COT, ref);
  assert.deepEqual(nc, { neto: 500000, exento: 50000, iva: 95000, total: 645000 });
});

test('Documento sugerido: exenta si no lleva IVA, boleta a una persona sin giro, si no factura', () => {
  assert.equal(tipoSugerido({ tipo_persona: 'empresa', giro: 'Construcción' }, COT), 33);
  assert.equal(tipoSugerido({ tipo_persona: 'persona', giro: '' }, COT), 39);
  assert.equal(tipoSugerido({ tipo_persona: 'persona', giro: 'Comercio' }, COT), 33);
  assert.equal(tipoSugerido(null, { subtotal: 500000, iva: 0, total: 500000 }), 34);
  assert.ok(folioValido(' 123 ') && !folioValido('F-12') && !folioValido(''));
});

test('Texto del documento: abono N, saldo final con lo facturado antes, o pago total', () => {
  const base = { folio: 'IV-0084', titulo: 'Tablero general', totalContrato: 3000000 };
  const primero = textoDocumento({ ...base, monto: 1500000, anteriores: [] });
  assert.equal(primero.nombre, 'Abono 1 · IV-0084 Tablero general');
  assert.match(primero.descripcion, /total \$3\.000\.000 IVA incluido\. Este documento: \$1\.500\.000\. Queda por facturar: \$1\.500\.000\.$/);
  const saldo = textoDocumento({ ...base, monto: 1500000, anteriores: [doc({ folio: '12', fecha: '2026-11-05', total: 1500000 })] });
  assert.equal(saldo.nombre, 'Saldo final · IV-0084 Tablero general');
  assert.match(saldo.descripcion, /Facturado antes: factura N° 12 del 05-11-2026 por \$1\.500\.000\. Este documento: \$1\.500\.000\.$/);
  assert.equal(textoDocumento({ ...base, monto: 3000000, anteriores: [] }).nombre, 'Pago total · IV-0084 Tablero general');
  assert.ok(textoDocumento({ ...base, titulo: 'x'.repeat(200), monto: 1, anteriores: [] }).nombre.length <= 80);
});

const EMISION: DatosEmision = {
  tipo: 61, fecha: '2026-12-21',
  emisor: { rut: '76.543.210-3', razon: 'Empresa', giro: 'Instalaciones', acteco: '432100', direccion: 'Calle 1', comuna: 'Santiago' },
  receptor: { rut: '11.111.111-1', razon: 'Cliente', giro: 'Comercio', direccion: 'Calle 2', comuna: 'Providencia' },
  item: { nombre: 'Anula el documento: factura N° 12' }, montos: { neto: 1000000, exento: 0, iva: 190000, total: 1190000 },
  referencias: [{ tipo: '33', folio: '12', fecha: '2026-12-01', codigo: 1, razon: 'RUT equivocado' }, { tipo: '801', folio: 'OC-55', fecha: '2026-12-21' }],
};

test('Nota de crédito en el DTE: referencia al documento con su código, y la orden de compra', () => {
  const d = armarDTE(EMISION);
  assert.equal(d.Encabezado.IdDoc.TipoDTE, 61);
  assert.deepEqual(d.Encabezado.Totales, { MntNeto: 1000000, TasaIVA: '19', IVA: 190000, MntTotal: 1190000 });
  assert.deepEqual(d.Referencia, [
    { NroLinRef: 1, TpoDocRef: '33', FolioRef: '12', FchRef: '2026-12-01', CodRef: 1, RazonRef: 'RUT equivocado' },
    { NroLinRef: 2, TpoDocRef: '801', FolioRef: 'OC-55', FchRef: '2026-12-21' },
  ]);
  assert.deepEqual(faltantesDTE(EMISION), []);
  assert.deepEqual(faltantesDTE({ ...EMISION, referencias: [] }), ['el documento que corrige la nota de crédito']);
  // La nota de crédito de una factura exenta va toda exenta; una factura sin referencias no lleva Referencia.
  const exenta = armarDTE({ ...EMISION, montos: { neto: 0, exento: 500000, iva: 0, total: 500000 } });
  assert.deepEqual(exenta.Encabezado.Totales, { MntExe: 500000, MntTotal: 500000 });
  assert.equal('Referencia' in armarDTE({ ...EMISION, tipo: 33, referencias: undefined }), false);
});

test('Inicio: lo cobrado sin factura es urgente si hay atrasado o el mes se acaba; si no, puede esperar', () => {
  const base: DatosPendientes = { hoy: '2026-12-21', atrasados: [], visitas: [], tareas: [], cotizaciones: [], solicitudes: [], informes: [], gastosObservados: 0 };
  const tranquilo = pendientes({ ...base, facturar: { pendiente: 500000, atrasado: 0, diasQuedan: 10, aviso: null } });
  assert.deepEqual(tranquilo.map(p => [p.clave, p.tono, p.monto, p.href]), [['facturar', 'pendiente', 500000, '/facturacion?vista=por_facturar']]);
  assert.equal(pendientes({ ...base, facturar: { pendiente: 500000, atrasado: 0, diasQuedan: 3, aviso: 'pronto' } })[0].tono, 'urgente');
  assert.match(pendientes({ ...base, facturar: { pendiente: 9, atrasado: 9, diasQuedan: 10, aviso: null } })[0].detalle, /meses anteriores/);
  assert.deepEqual(pendientes({ ...base, facturar: { pendiente: 0, atrasado: 0, diasQuedan: 3, aviso: null } }), []);
});
