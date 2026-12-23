import { test } from 'node:test';
import assert from 'node:assert/strict';
import { faltaEnPropuesta, leerPropuesta, limpiarPropuesta, lineasDe, montosVisita, PROPUESTA_BASE, type PropuestaVisita } from '@/lib/propuestaVisita';

const con = (x: Partial<PropuestaVisita>): PropuestaVisita => ({ ...PROPUESTA_BASE, ...x });
const valor = (neto: number | null, nombre = 'Visita técnica') => ({ id: nombre, nombre, detalle: '', neto });

test('sin nada guardado parte de la base, y lo guardado manda', () => {
  assert.deepEqual(leerPropuesta(null), PROPUESTA_BASE);
  const p = leerPropuesta({ titulo: 'Evaluación', valores: [valor(40000)], se_descuenta: false });
  assert.equal(p.titulo, 'Evaluación');
  assert.equal(p.se_descuenta, false);
  assert.equal(p.valores[0].neto, 40000);
  assert.equal(p.introduccion, PROPUESTA_BASE.introduccion);
  // Un texto que se dejó vacío a propósito no vuelve al de la base.
  assert.equal(leerPropuesta({ condiciones: '' }).condiciones, '');
  assert.deepEqual(leerPropuesta({ valores: [] }).valores, PROPUESTA_BASE.valores);
});

test('no se manda sin valor: el de la base lo escribe la empresa', () => {
  assert.match(faltaEnPropuesta(PROPUESTA_BASE)!, /Falta el valor de «Visita técnica»/);
  assert.equal(faltaEnPropuesta(con({ valores: [valor(40000)] })), null);
  assert.equal(faltaEnPropuesta(con({ valores: [valor(0)] })), null);
  assert.match(faltaEnPropuesta(con({ valores: [valor(40000), valor(null, 'De urgencia')] }))!, /«De urgencia»/);
  assert.match(faltaEnPropuesta(con({ valores: [valor(40000, ' ')] }))!, /nombre/);
  assert.match(faltaEnPropuesta(con({ titulo: '  ', valores: [valor(40000)] }))!, /título/);
});

test('al limpiar se van los espacios, las filas vacías y los días imposibles', () => {
  const p = limpiarPropuesta(con({ titulo: ' Visita ', valores: [valor(40000, ' Visita '), valor(null, ' ')], dias_validez: 999 }));
  assert.equal(p.titulo, 'Visita');
  assert.deepEqual(p.valores.map(v => v.nombre), ['Visita']);
  assert.equal(p.dias_validez, 365);
  assert.equal(limpiarPropuesta(con({ dias_validez: -3 })).dias_validez, 0);
});

test('el IVA se suma al neto, en pesos enteros', () => {
  assert.deepEqual(montosVisita(40000), { neto: 40000, iva: 7600, total: 47600 });
  assert.deepEqual(montosVisita(33333), { neto: 33333, iva: 6333, total: 39666 });
  assert.deepEqual(montosVisita(0), { neto: 0, iva: 0, total: 0 });
});

test('una lista acepta viñetas propias y líneas en blanco', () => {
  assert.deepEqual(lineasDe('Traslado\n\n - Fotos\n• Informe \n'), ['Traslado', 'Fotos', 'Informe']);
});
