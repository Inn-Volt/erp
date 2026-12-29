import { test } from 'node:test';
import assert from 'node:assert/strict';
import { columnasDestino, destinoDe, destinoInforme, esDeDestino, folioDestino, opcionDe } from '@/lib/destinoGasto';

test('el destino elegido se guarda en su columna y vuelve igual', () => {
  for (const [valor, columna] of [['cot:1', 'cotizacion_id'], ['proy:2', 'proyecto_id'], ['inf:3', 'informe_id'], ['tar:4', 'tarea_id'], ['ot:5', 'ot_id']]) {
    const columnas = columnasDestino(valor, true);
    assert.equal(columnas[columna as 'ot_id'], valor.split(':')[1]);
    assert.equal(Object.values(columnas).filter(Boolean).length, 1);
    assert.equal(destinoDe(columnas), valor);
  }
});

test('sin la fase 44 no se mandan columnas que la base no tiene', () => {
  assert.deepEqual(columnasDestino('cot:1', false), { cotizacion_id: '1', proyecto_id: null, ot_id: null });
});

test('el gasto de un informe de un trabajo es de los dos, y al corregirlo se ve el informe', () => {
  const g = { informe_id: '3', cotizacion_id: '1', informes_servicio: { folio: 21, titulo: 'Tablero' }, cotizaciones: { folio: 80, titulo: 'Bodega' } };
  assert.ok(esDeDestino(g, 'inf:3') && esDeDestino(g, 'cot:1'));
  assert.ok(!esDeDestino(g, 'cot:3') && !esDeDestino(g, ''));
  assert.deepEqual(opcionDe(g), { valor: 'inf:3', etiqueta: 'IT-0021 · Tablero', grupo: 'Informes' });
});

test('el folio corto sirve aunque falte el nombre o se haya borrado el destino', () => {
  assert.equal(folioDestino({ cotizacion_id: '1', cotizaciones: { folio: 80 } }), 'IV-0080');
  assert.equal(folioDestino({ informe_id: '3', informes_servicio: null }), 'Informe');
  assert.equal(folioDestino({ tarea_id: '4', tareas: { titulo: 'Retirar el medidor' } }), 'Tarea');
  assert.equal(folioDestino({}), '—');
  assert.equal(opcionDe({}), null);
});

test('un informe sin título se ofrece por su tipo', () => {
  assert.equal(destinoInforme({ id: '3', folio: 21, titulo: '', tipo: 'correctivo', cliente_nombre: 'Bodega Sur' }).etiqueta.split(' · ').length, 3);
});
