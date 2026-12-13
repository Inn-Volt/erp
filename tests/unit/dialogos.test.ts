import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esPeligro, textoAceptar, verboDe } from '@/lib/dialogos';

test('el botón dice lo que hace', () => {
  assert.equal(textoAceptar('¿Eliminar este gasto?'), 'Eliminar');
  assert.equal(textoAceptar('¿Seguro que quieres enviar la cotización?'), 'Enviar');
  assert.equal(textoAceptar('¿Quitar la línea «Cable»?\nNo se puede deshacer.'), 'Quitar');
  assert.equal(textoAceptar('Se va a recalcular todo. ¿Seguir?'), 'Aceptar');
  assert.equal(textoAceptar('¿Eliminar?', 'Sí, borrar'), 'Sí, borrar');
  assert.equal(textoAceptar('¿Cancelar la OT?'), 'Sí, cancelar');
});

test('reconoce las acciones que destruyen', () => {
  assert.equal(esPeligro('¿Eliminar este gasto?'), true);
  assert.equal(esPeligro('¿Anular la factura?'), true);
  assert.equal(esPeligro('¿Enviar la cotización?'), false);
  assert.equal(esPeligro('Hay cambios. ¿Seguir?'), false);
});

test('sin pregunta no hay verbo', () => {
  assert.equal(verboDe('Listo'), null);
  assert.equal(verboDe('¿Es una certificación?'), null);
});
