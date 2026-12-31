import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// El servidor propio (ops/oracle) decide qué fases correr al migrar según estas marcas.
test('cada fase de la base desde la 15 tiene su marca en ops/oracle/fases.sh', () => {
  const guion = readFileSync('ops/oracle/fases.sh', 'utf8');
  const bloque = guion.match(/MARCAS_FASES="\r?\n([\s\S]*?)"/)?.[1] ?? '';
  const marcas = bloque.trim().split(/\r?\n/).map(l => Number(l.split(' ')[0]));
  const fases = readdirSync('.')
    .map(f => Number(f.match(/^supabase_fase(\d+)_.*\.sql$/)?.[1] ?? 0))
    .filter(n => n >= 15)
    .sort((a, b) => a - b);
  assert.ok(fases.length > 0);
  assert.deepEqual(marcas, fases);
});
