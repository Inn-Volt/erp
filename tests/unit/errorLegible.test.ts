import { test } from 'node:test';
import assert from 'node:assert/strict';
import { errorLegible } from '@/lib/errorLegible';

test('traduce los errores técnicos más comunes', () => {
  assert.equal(errorLegible('new row violates row-level security policy for table "gastos"'),
    'No tienes permiso para hacer esto. Pídeselo a quien administra InnVolt.');
  assert.equal(errorLegible('duplicate key value violates unique constraint "uq_x"'), 'Ya existe un registro con esos mismos datos.');
  assert.equal(errorLegible('TypeError: Failed to fetch'), 'No hay conexión con el servidor. Revisa internet e inténtalo de nuevo.');
  assert.equal(errorLegible('JWT expired'), 'Tu sesión expiró. Vuelve a entrar.');
  assert.equal(errorLegible('update or delete on table "clientes" violates foreign key constraint "fk" on table "cotizaciones"'),
    'No se puede borrar: hay otros registros que lo usan.');
  assert.equal(errorLegible('insert or update on table "x" violates foreign key constraint "fk"'), 'Falta un dato relacionado, o ya no existe.');
  assert.equal(errorLegible('invalid input syntax for type numeric: "abc"'), 'Algún dato tiene un formato no válido (un número o una fecha).');
  assert.equal(errorLegible('relation "public.cierres_trabajo" does not exist'), 'Esta parte aún no está activa: falta correr un SQL en Supabase.');
});

test('conserva el prefijo propio y traduce solo el detalle', () => {
  assert.equal(errorLegible('No se pudieron cargar las rendiciones: permission denied for table gastos'),
    'No se pudieron cargar las rendiciones: No tienes permiso para hacer esto. Pídeselo a quien administra InnVolt.');
});

test('los mensajes en español pasan tal cual', () => {
  assert.equal(errorLegible('Solo se puede cerrar un trabajo aprobado'), 'Solo se puede cerrar un trabajo aprobado');
  assert.equal(errorLegible('El monto no puede ser negativo (check)'), 'El monto no puede ser negativo (check)');
  assert.equal(errorLegible('Ese documento ya está ingresado'), 'Ese documento ya está ingresado');
});

test('lo que no conoce lo deja igual, y el vacío tiene un texto', () => {
  assert.equal(errorLegible('Something odd'), 'Something odd');
  assert.equal(errorLegible(''), 'Algo salió mal. Inténtalo de nuevo.');
});
