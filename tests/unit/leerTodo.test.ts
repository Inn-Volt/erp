import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leerTodo } from '@/lib/leerTodo';

/** Una tabla de `n` filas que, como Supabase, nunca entrega más de 1.000 por consulta. */
const tabla = (n: number, consultas: [number, number][] = []) => (desde: number, hasta: number) => {
  consultas.push([desde, hasta]);
  const largo = Math.max(0, Math.min(hasta + 1, n, desde + 1000) - desde);
  return Promise.resolve({ data: Array.from({ length: largo }, (_, i) => desde + i), error: null });
};

test('leerTodo junta todas las páginas, sin repetir ni perder filas', async () => {
  const { data, error } = await leerTodo<number>(tabla(2350));
  assert.equal(error, null);
  assert.equal(data.length, 2350);
  assert.equal(new Set(data).size, 2350);
});

test('leerTodo hace una sola consulta si todo cabe en la primera', async () => {
  const consultas: [number, number][] = [];
  assert.equal((await leerTodo<number>(tabla(12, consultas))).data.length, 12);
  assert.deepEqual(consultas, [[0, 999]]);
});

test('leerTodo avisa el error en vez de entregar la lista a medias como si estuviera completa', async () => {
  const falla = { message: 'sin permiso' };
  const { error } = await leerTodo<number>(desde => (desde === 0 ? tabla(5000)(0, 999) : Promise.resolve({ data: null, error: falla })));
  assert.equal(error, falla);
});
