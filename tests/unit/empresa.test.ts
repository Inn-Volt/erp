// La empresa emisora: cuál es la principal y qué se exige al guardarla. Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { datosDe, EMISORA_POR_DEFECTO, emisoraPrincipal, filaEmisora } from '../../lib/empresa.ts';
import { rutValido } from '../../lib/rut.ts';
import { INNVOLT_INFO, type EmpresaInfo } from '../../types/index.ts';

const emp = (x: Partial<EmpresaInfo>): EmpresaInfo => ({ nombre: '', rut: '', email: '', telefono: '', ...x });

test('los datos de la app traen el RUT de la sociedad constituida, y es válido', () => {
  assert.equal(INNVOLT_INFO.rut, '78.577.032-3');
  assert.ok(rutValido(INNVOLT_INFO.rut));
  assert.equal(EMISORA_POR_DEFECTO.rut, INNVOLT_INFO.rut);
});

test('la emisora principal: por RUT, si no por nombre, si no la primera', () => {
  const otra = emp({ id: 'a', nombre: 'Alfa Ltda.', rut: '11.111.111-1' });
  const antigua = emp({ id: 'b', nombre: 'InnVolt SpA', rut: '78.299.986-9' });
  const nueva = emp({ id: 'c', nombre: 'Otra razón', rut: '78577032-3' });
  assert.equal(emisoraPrincipal([otra, antigua, nueva])?.id, 'c');
  assert.equal(emisoraPrincipal([otra, antigua])?.id, 'b');
  assert.equal(emisoraPrincipal([otra])?.id, 'a');
  assert.equal(emisoraPrincipal([]), null);
});

test('datosDe: solo los campos editables, sin nulos; sin emisora, los de la app', () => {
  const d = datosDe(emp({ id: 'x', nombre: 'INNVOLT SpA', rut: '78.577.032-3', giro: undefined, logo_url: 'logo.png' }));
  assert.equal(d.nombre, 'INNVOLT SpA');
  assert.equal(d.giro, '');
  assert.equal('logo_url' in d, false);
  assert.equal('id' in d, false);
  assert.deepEqual(datosDe(null), EMISORA_POR_DEFECTO);
});

test('filaEmisora: formatea el RUT, recorta y deja null lo vacío', () => {
  const f = filaEmisora({ ...EMISORA_POR_DEFECTO, nombre: '  INNVOLT SpA ', rut: '785770323', banco: '  ', direccion: ' Puente Alto ' });
  assert.equal(f.nombre, 'INNVOLT SpA');
  assert.equal(f.rut, '78.577.032-3');
  assert.equal(f.banco, null);
  assert.equal(f.direccion, 'Puente Alto');
});

test('filaEmisora: sin razón social o con RUT malo no guarda', () => {
  assert.throws(() => filaEmisora({ ...EMISORA_POR_DEFECTO, nombre: ' ' }), /razón social/);
  assert.throws(() => filaEmisora({ ...EMISORA_POR_DEFECTO, rut: '78.577.032-4' }), /dígito verificador/);
  assert.throws(() => filaEmisora({ ...EMISORA_POR_DEFECTO, rut: '' }), /dígito verificador/);
});
