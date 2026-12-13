// Pruebas de la lógica de dinero (node --test). Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avisoRut, formatearRut, rutValido } from '../../lib/rut.ts';
import { fechaCL, numeroCL, parsearCartola, sugerirCobro, sugerirCompra } from '../../lib/cartola.ts';
import { apartarParaSii, desglosarCobro, f29Estimado, ivaDelMes } from '../../lib/contabilidad.ts';
import { cobroAbierto, cobroAbonado, cobroPagado, saldoCobro } from '../../lib/cobros.ts';

test('RUT: dígito verificador y formato', () => {
  assert.ok(rutValido('12.345.678-5'));
  assert.ok(rutValido('76543210-3'));
  assert.ok(!rutValido('12.345.678-9'));
  assert.ok(!rutValido(''));
  assert.equal(formatearRut('123456785'), '12.345.678-5');
  assert.equal(avisoRut(''), null);
  assert.ok(avisoRut('1-1'));
});

test('Cartola: números y fechas chilenas', () => {
  assert.equal(numeroCL('1.234.567'), 1234567);
  assert.equal(numeroCL('$ 1.234,50'), 1234.5);
  assert.equal(numeroCL('(5.000)'), -5000);
  assert.equal(numeroCL('12,000'), 12000);
  assert.equal(numeroCL(''), null);
  assert.equal(fechaCL('31/01/2026'), '2026-01-31');
  assert.equal(fechaCL('5-2-26'), '2026-02-05');
  assert.equal(fechaCL('Saldo'), null);
});

test('Cartola: cargos y abonos separados, huellas estables', () => {
  const txt = `Cuenta;00-123
Fecha;Descripción;N° Docto;Cargos (CLP);Abonos (CLP);Saldo
02/10/2026;TRANSFERENCIA CLINICA FACT 1520;0;;1.202.983;5.000.000
03/10/2026;PAGO ELECTRO SUR;123;595.000;;4.405.000
03/10/2026;COMISION;0;5.990;;4.399.010
03/10/2026;COMISION;0;5.990;;4.393.020`;
  const r = parsearCartola(txt);
  assert.equal(r.movimientos.length, 4);
  assert.equal(r.movimientos[0].monto, 1202983);
  assert.equal(r.movimientos[1].monto, -595000);
  assert.equal(r.movimientos[0].referencia, null);
  assert.notEqual(r.movimientos[2].huella, r.movimientos[3].huella);
  assert.deepEqual(parsearCartola(txt).movimientos.map(m => m.huella), r.movimientos.map(m => m.huella));
  const cobros = [
    { id: 'a', saldo: 1202983, numero_factura: '1520', cliente: 'Clínica' },
    { id: 'b', saldo: 350000, numero_factura: '1530', cliente: 'Juan Pérez' },
    { id: 'c', saldo: 350000, numero_factura: '1531', cliente: 'María Soto' },
  ];
  assert.equal(sugerirCobro(r.movimientos[0], cobros)?.id, 'a');
  assert.equal(sugerirCobro({ monto: 350000, descripcion: 'Transferencia de Juan Perez' }, cobros)?.id, 'b');
  assert.equal(sugerirCobro({ monto: 350000, descripcion: 'transferencia' }, cobros), null);
  assert.equal(sugerirCompra(r.movimientos[1], [{ id: 'k', total: 595000, folio: '123', proveedor: 'Electro Sur' }])?.id, 'k');
});

test('Libro de ventas: neto, exento e IVA en la proporción de la cotización', () => {
  assert.deepEqual(desglosarCobro(595000, { subtotal: 1000000, iva: 190000, total: 1190000 }), { neto: 500000, exento: 0, iva: 95000, total: 595000 });
  assert.deepEqual(desglosarCobro(1390000, { subtotal: 1200000, iva: 190000, total: 1390000 }), { neto: 1000000, exento: 200000, iva: 190000, total: 1390000 });
  assert.deepEqual(desglosarCobro(119000, null), { neto: 100000, exento: 0, iva: 19000, total: 119000 });
  const h = desglosarCobro(695000, { subtotal: 1200000, iva: 190000, total: 1390000 });
  assert.equal(h.neto + h.exento + h.iva, 695000);
  assert.deepEqual(ivaDelMes(190000, 50000), { debito: 190000, credito: 50000, aPagar: 140000, remanente: 0 });
  assert.equal(ivaDelMes(10000, 50000).remanente, 40000);
});

test('Cobros: el pago va aparte de la factura (un anticipo pagado sin factura queda pagado)', () => {
  const anticipo = { etapa: 'por_revisar', monto: 500000, monto_pagado: 500000 };
  assert.deepEqual([cobroPagado(anticipo), cobroAbierto(anticipo), saldoCobro(anticipo)], [true, false, 0]);
  const abono = { etapa: 'esperando_oc', monto: 500000, monto_pagado: 200000 };
  assert.deepEqual([cobroPagado(abono), cobroAbierto(abono), cobroAbonado(abono), saldoCobro(abono)], [false, true, true, 300000]);
  const facturada = { etapa: 'facturado', monto: '800000', monto_pagado: null };
  assert.deepEqual([cobroPagado(facturada), cobroAbierto(facturada), cobroAbonado(facturada), saldoCobro(facturada)], [false, true, false, 800000]);
  // Garantía o cortesía: ni se cobra ni cuenta como pagada.
  const garantia = { etapa: 'sin_cobro', monto: 120000, monto_pagado: 0 };
  assert.deepEqual([cobroPagado(garantia), cobroAbierto(garantia)], [false, false]);
  assert.equal(cobroPagado({ etapa: 'facturado', monto: 0, monto_pagado: 0 }), false);
  assert.equal(saldoCobro({ etapa: 'facturado', monto: 100, monto_pagado: 150 }), 0);   // pagó de más: saldo 0
});

test('F29 estimado de un mes inventado: 2 ventas afectas, 3 compras con factura, 1 con boleta y 2 boletas de honorarios', () => {
  // Ventas: $1.190.000 y $595.000 con IVA → neto $1.500.000, IVA $285.000.
  const v1 = desglosarCobro(1190000), v2 = desglosarCobro(595000);
  assert.deepEqual([v1.neto + v2.neto, v1.iva + v2.iva], [1500000, 285000]);
  // Compras con factura: IVA $38.000 + $19.000 + $9.500 = $66.500 (la de boleta no da crédito).
  const credito = 38000 + 19000 + 9500;
  // Boletas de honorarios: $100.000 y $50.000 líquidos con 15,25 % → retención $17.994 + $8.997.
  const ret = (liq: number) => Math.round(liq / (1 - 0.1525)) - liq;
  const f = f29Estimado({ debito: 285000, credito, ventasNetas: 1500000, ppmPct: 0.25, retenciones: ret(100000) + ret(50000) });
  assert.deepEqual([f.ivaAPagar, f.ppm, f.retenciones, f.total], [218500, 3750, 26991, 249241]);
  // Con más crédito que débito: remanente y sin IVA a pagar (el PPM y las retenciones igual se pagan).
  const r = f29Estimado({ debito: 50000, credito: 80000, ventasNetas: 263158, ppmPct: 1, retenciones: 0 });
  assert.deepEqual([r.ivaAPagar, r.remanente, r.ppm, r.total], [0, 30000, 2632, 2632]);
  // El remanente del mes anterior se descuenta.
  assert.equal(f29Estimado({ debito: 100000, credito: 20000, ventasNetas: 0, ppmPct: 0, retenciones: 0, remanenteAnterior: 30000 }).ivaAPagar, 50000);
});

test('Aparta para el SII de un abono: su IVA y el PPM de su neto', () => {
  assert.deepEqual(apartarParaSii(1190000, 190000 / 1190000, 0.25), { iva: 190000, ppm: 2500, total: 192500 });
  assert.deepEqual(apartarParaSii(500000, 0, 0), { iva: 0, ppm: 0, total: 0 });   // exenta y sin PPM
});
