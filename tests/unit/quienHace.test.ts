// Quién hace la mano de obra y lo que cuesta según cómo se le paga. Números inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costoTercero, lineasDeTrabajo } from '../../lib/cotizador/quienHace.ts';
import { PARAMETROS_VIGENTES } from '../../lib/remuneraciones.ts';
import type { Linea } from '../../lib/cotizador/tipos.ts';

const o = { dias: 3, retencionPct: 16, parametros: PARAMETROS_VIGENTES };

test('Honorarios suma la retención; la factura va tal cual; sin monto, cero', () => {
  assert.equal(costoTercero({ ...o, forma: 'honorarios', monto: 84000 }), 100000);
  assert.equal(costoTercero({ ...o, forma: 'factura', monto: 84000 }), 84000);
  assert.equal(costoTercero({ ...o, forma: 'contrato', monto: 0 }), 0);
});

test('El contrato cuesta más que el líquido y crece con los días', () => {
  const tres = costoTercero({ ...o, forma: 'contrato', monto: 40000 });
  assert.ok(tres > 120000 * 1.2 && tres < 120000 * 1.7, String(tres));
  assert.ok(Math.abs(costoTercero({ ...o, forma: 'contrato', monto: 40000, dias: 6 }) - 2 * tres) <= 1);
  assert.equal(costoTercero({ ...o, forma: 'contrato', monto: 40000, dias: 0 }), 0);
});

test('Solo pregunta por la mano de obra y los servicios que se cobran', () => {
  const l = (id: string, x: Partial<Linea>) => ({ id, partidaId: 'p', descripcion: id, categoria: 'mano_obra', unidad: 'un', cantidad: 1, costo: 1, precio: 2, ...x }) as Linea;
  const r = lineasDeTrabajo([l('a', {}), l('b', { categoria: 'servicio' }), l('c', { categoria: 'material' }), l('d', { partidaId: 'q' })],
    [{ id: 'p', nombre: '', cantidad: 1, unidad: 'global' }, { id: 'q', nombre: '', cantidad: 1, unidad: 'global', tipo: 'cargo' }]);
  assert.deepEqual(r.map(x => x.id), ['a', 'b']);
});
