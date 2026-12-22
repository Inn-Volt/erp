import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leerTodo } from '@/lib/leerTodo';
import { pesos } from '@/lib/pesos';
import { formatCLP } from '@/utils';

test('pesos: miles con punto, el signo delante y nunca «-$0»', () => {
  assert.equal(pesos(1234567), '$1.234.567');
  assert.equal(pesos(9500), '$9.500');
  assert.equal(pesos(-19827), '-$19.827');
  assert.equal(pesos(-0.3), '$0');
  assert.equal(pesos(NaN), '$0');
  assert.equal(pesos(41350.42, 2), '$41.350,42');
  assert.equal(formatCLP(-100000), '-$100.000');
});

test('leerTodo: junta todas las páginas y se detiene en la última', async () => {
  const filas = Array.from({ length: 2300 }, (_, i) => ({ id: i }));
  const pedidas: string[] = [];
  const r = await leerTodo<{ id: number }>(async (a, b) => { pedidas.push(`${a}-${b}`); return { data: filas.slice(a, b + 1), error: null }; });
  assert.equal(r.data.length, 2300);
  assert.equal(r.data[2299].id, 2299);
  assert.deepEqual(pedidas, ['0-999', '1000-1999', '2000-2999']);
});

test('leerTodo: con un error lo devuelve, sin seguir pidiendo', async () => {
  let veces = 0;
  const r = await leerTodo(async () => { veces++; return { data: null, error: { message: 'sin permiso' } }; });
  assert.equal(r.error?.message, 'sin permiso');
  assert.equal(veces, 1);
});
