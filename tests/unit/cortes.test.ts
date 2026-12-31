import assert from 'node:assert/strict';
import { test } from 'node:test';
import { desglosarCobro } from '../../lib/contabilidad.ts';
import { faltaEnBase, noDisponible, respuestaDeFase } from '../../lib/faltaEnBase.ts';

const cot = (afecto: number, exento = 0) => { const iva = Math.round(afecto * 0.19); return { subtotal: afecto + exento, iva, total: afecto + exento + iva }; };

test('Un trabajo todo afecto nunca deja una línea exenta por el redondeo del IVA', () => {
  assert.deepEqual(desglosarCobro(3600416, cot(3025560)), { neto: 3025560, exento: 0, iva: 574856, total: 3600416 });
  for (let i = 0; i < 20000; i++) {
    const c = cot(20000 + i * 437);
    const d = desglosarCobro(c.total, c);
    assert.equal(d.exento, 0);
    assert.equal(d.neto, c.subtotal);
    assert.equal(desglosarCobro(Math.round(c.total / 2), c).exento, 0);
  }
});

test('Lo exento de verdad se mantiene, en pesos y en UF', () => {
  const d = desglosarCobro(1290000, cot(1000000, 100000));
  assert.deepEqual(d, { neto: 1000000, exento: 100000, iva: 190000, total: 1290000 });
  assert.equal(desglosarCobro(500000, { subtotal: 500000, iva: 0, total: 500000 }).exento, 500000);
  // 10 UF afectas + 0,5 UF exentas.
  assert.ok(desglosarCobro(496000, { subtotal: 10.5, iva: 1.9, total: 12.4 }).exento > 19000);
  // UF todo afecto, con el IVA redondeado al centésimo.
  assert.equal(desglosarCobro(400000, { subtotal: 10.53, iva: 2, total: 12.53 }).exento, 0);
});

test('Un corte de internet no es un SQL que falta', () => {
  assert.equal(respuestaDeFase({ error: null, status: 200 }), true);
  assert.equal(respuestaDeFase({ error: null, status: 206 }), true);
  assert.equal(respuestaDeFase({ error: null, status: 204 }), false, 'HEAD a una tabla que no existe');
  assert.equal(respuestaDeFase({ error: { message: '' }, status: 400 }), false, 'HEAD a una columna que no existe');
  assert.equal(respuestaDeFase({ error: { code: 'PGRST202' }, status: 404 }), false);
  for (const status of [0, 401, 500, 503]) assert.equal(respuestaDeFase({ error: { message: 'Failed to fetch' }, status }), null);
  assert.equal(faltaEnBase({ code: '42703' }), true);
  assert.equal(faltaEnBase(new TypeError('Failed to fetch')), false);
  assert.equal(noDisponible({ code: '42501' }), true);
  assert.equal(noDisponible({ code: '57014' }), false);
});
