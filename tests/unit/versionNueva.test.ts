// Versión nueva publicada: la pestaña que quedó con una versión anterior se reconoce (y se recarga sola);
// un error de verdad no se confunde con eso. Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esVersionAnterior } from '../../lib/versionNueva.ts';

test('Un archivo de la versión anterior que ya no existe: es la versión, no una falla', () => {
  const e = new Error('Failed to load chunk /_next/static/chunks/0a1b2c.js from module 123');
  e.name = 'ChunkLoadError';
  assert.equal(esVersionAnterior(e), true);
  assert.equal(esVersionAnterior(new Error('Loading chunk 45 failed.')), true);
  assert.equal(esVersionAnterior(new TypeError('Failed to fetch dynamically imported module: https://x/y.js')), true);
});

test('Una falla de verdad se muestra y se anota como siempre', () => {
  assert.equal(esVersionAnterior(new TypeError("Cannot read properties of null (reading 'slice')")), false);
  assert.equal(esVersionAnterior(new Error('Failed to fetch')), false);
  assert.equal(esVersionAnterior('ChunkLoadError'), false);
  assert.equal(esVersionAnterior(null), false);
});
