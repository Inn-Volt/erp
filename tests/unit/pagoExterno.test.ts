// Cuánto se le paga a alguien de afuera, por día, con boleta, contrato o factura. Números inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costoDePago, diasDePago, pagoDesdeCosto } from '../../lib/cotizador/pagoExterno.ts';
import { PARAMETROS_VIGENTES } from '../../lib/remuneraciones.ts';

const P = { retencionPct: 16, parametros: PARAMETROS_VIGENTES };

test('Del costo de la línea a lo que recibe: boleta menos retención, factura completa', () => {
  assert.deepEqual(pagoDesdeCosto('honorarios', 100000, 2, P), { porDia: 42000, recibe: 84000, aparte: 16000, bajoMinimo: false });
  assert.deepEqual(pagoDesdeCosto('factura', 100000, 2, P), { porDia: 50000, recibe: 100000, aparte: 0, bajoMinimo: false });
  assert.equal(pagoDesdeCosto('contrato', 0, 2, P).recibe, 0);
});

test('Ida y vuelta: pagar eso por día cuesta lo mismo', () => {
  for (const forma of ['honorarios', 'contrato', 'factura'] as const) for (const porDia of [30000, 45000, 90000]) for (const dias of [1, 3, 12]) {
    const costo = costoDePago(forma, porDia, dias, P);
    assert.ok(costo >= porDia * dias);
    assert.ok(Math.abs(pagoDesdeCosto(forma, costo, dias, P).porDia - porDia) <= 2, `${forma} ${porDia} × ${dias}`);
  }
});

test('Con contrato se queda con menos que el costo, y avisa si es bajo el sueldo mínimo', () => {
  const c = pagoDesdeCosto('contrato', 180000, 3, P);
  assert.ok(c.recibe < 180000 * 0.85 && c.recibe > 180000 * 0.6 && c.recibe + c.aparte === 180000, String(c.recibe));
  assert.equal(c.bajoMinimo, false);
  assert.equal(pagoDesdeCosto('contrato', 15000, 1, P).bajoMinimo, true);
});

test('Los días salen de la cantidad, o los que se escriban', () => {
  const d = (cantidad: number, unidad: string, dias?: number) => diasDePago({ cantidad, unidad, pago: dias ? { forma: 'contrato', dias } : null });
  assert.deepEqual([d(5, 'HH'), d(5, 'Hora'), d(16, 'HH'), d(17, 'h'), d(3, 'día'), d(4, 'un'), d(5, 'HH', 2)], [1, 1, 2, 3, 3, 1, 2]);
});
