import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cambiarMoneda, equivalenteVisita, esPropuestaBase, faltaEnPropuesta, faltaParaAceptar, faltaParaRegistrar, leerPropuesta, limpiarPropuesta, lineasDe, montosVisita,
  PROPUESTA_BASE, totalVisita, venceVisita, type DatosAceptacion, type PropuestaVisita,
} from '@/lib/propuestaVisita';

const con = (x: Partial<PropuestaVisita>): PropuestaVisita => ({ ...PROPUESTA_BASE, ...x });
const valor = (neto: number | null, nombre = 'Visita técnica') => ({ id: nombre, nombre, detalle: '', neto });

test('sin nada guardado parte de la base, y lo guardado manda', () => {
  assert.deepEqual(leerPropuesta(null), PROPUESTA_BASE);
  const p = leerPropuesta({ titulo: 'Evaluación', moneda: 'UF', valores: [valor(2)], se_descuenta: true });
  assert.equal(p.titulo, 'Evaluación');
  assert.equal(p.moneda, 'UF');
  assert.equal(p.se_descuenta, true);
  assert.equal(p.valores[0].neto, 2);
  assert.equal(p.introduccion, PROPUESTA_BASE.introduccion);
  // Un texto que se dejó vacío a propósito no vuelve al de la base.
  assert.equal(leerPropuesta({ condiciones: '' }).condiciones, '');
  assert.deepEqual(leerPropuesta({ valores: [] }).valores, PROPUESTA_BASE.valores);
});

test('las primeras se guardaron sin moneda: eran en pesos', () => {
  const p = leerPropuesta({ titulo: 'Evaluación', valores: [valor(40000)] });
  assert.equal(p.moneda, 'CLP');
  assert.equal(totalVisita(p.valores[0], p.moneda), '$47.600');
});

test('la base se puede mandar tal cual, y se nota si algo cambió', () => {
  assert.equal(faltaEnPropuesta(PROPUESTA_BASE), null);
  assert.equal(esPropuestaBase(leerPropuesta({ ...PROPUESTA_BASE })), true);
  // La visita predeterminada: 2 UF justas con IVA incluido.
  assert.deepEqual(montosVisita(PROPUESTA_BASE.valores[0].neto!, 'UF'), { neto: 1.68, iva: 0.32, total: 2 });
  assert.equal(totalVisita(PROPUESTA_BASE.valores[0], 'UF'), 'UF 2,00');
  assert.equal(esPropuestaBase(con({ valores: [{ ...PROPUESTA_BASE.valores[0], neto: 2 }] })), false);
  assert.equal(esPropuestaBase(con({ con_aclaraciones: false })), false);
});

test('no se manda sin valor, sin nombre o sin título', () => {
  assert.match(faltaEnPropuesta(con({ valores: [valor(null)] }))!, /Falta el valor de «Visita técnica»/);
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

test('el IVA se suma al neto: pesos enteros, UF con dos decimales', () => {
  assert.deepEqual(montosVisita(40000, 'CLP'), { neto: 40000, iva: 7600, total: 47600 });
  assert.deepEqual(montosVisita(33333, 'CLP'), { neto: 33333, iva: 6333, total: 39666 });
  assert.deepEqual(montosVisita(1.47, 'UF'), { neto: 1.47, iva: 0.28, total: 1.75 });
  assert.equal(totalVisita(valor(1.47), 'UF'), 'UF 1,75');
  assert.equal(totalVisita(valor(0), 'UF'), 'Sin costo');
});

test('en UF dice cuánto es en pesos, como la cotización; en pesos o sin la UF del día, no', () => {
  const uf = { valor: 41598.15, fecha: '2026-12-21' };
  assert.equal(equivalenteVisita(valor(1.47), 'UF', uf), 'Equivale a $72.767 (UF 41.598,15 al 21-12-2026)');
  assert.equal(equivalenteVisita(valor(1.47), 'UF', null), null);
  assert.equal(equivalenteVisita(valor(40000), 'CLP', uf), null);
  assert.equal(equivalenteVisita(valor(0), 'UF', uf), null);
});

test('cambiar de moneda convierte los valores; sin la UF quedan por escribir', () => {
  const p = con({ moneda: 'UF', valores: [valor(1.5), valor(0, 'A distancia'), valor(null, 'Nueva')] });
  const enPesos = cambiarMoneda(p, 'CLP', 40000);
  assert.equal(enPesos.moneda, 'CLP');
  assert.deepEqual(enPesos.valores.map(v => v.neto), [60000, 0, null]);
  assert.deepEqual(cambiarMoneda(enPesos, 'UF', 40000).valores.map(v => v.neto), [1.5, 0, null]);
  assert.deepEqual(cambiarMoneda(p, 'CLP', null).valores.map(v => v.neto), [null, 0, null]);
  assert.equal(cambiarMoneda(p, 'UF', 40000), p);
});

test('la validez corre desde que se manda', () => {
  assert.equal(venceVisita(con({ dias_validez: 15 }), '2026-12-23'), '2027-01-07');
  assert.equal(venceVisita(con({ dias_validez: 0 }), '2026-12-23'), null);
});

test('para aceptarla: datos, un valor de la propuesta y la firma', () => {
  const d: DatosAceptacion = { nombre: 'Ana Prueba', empresa: '', rut: '', telefono: '+56 9 1111 1111', correo: '', direccion: 'Calle Uno 123', necesita: 'Se corta la luz', horario: '', valor_id: 'visita', firma: 'x' };
  const falta = (x: Partial<DatosAceptacion>) => faltaParaAceptar({ ...d, ...x }, PROPUESTA_BASE.valores);
  assert.equal(falta({}), null);
  assert.equal(falta({ rut: '76.543.210-K', correo: 'ana@ejemplo.cl' }), falta({ rut: '76.543.210-K' }));
  assert.match(falta({ valor_id: 'otro' })!, /Elige/);
  assert.match(falta({ nombre: ' A ' })!, /nombre/);
  assert.match(falta({ rut: '11.111.111-2' })!, /RUT/);
  assert.match(falta({ telefono: '123' })!, /teléfono/);
  assert.match(falta({ correo: 'ana@' })!, /correo/);
  assert.match(falta({ direccion: '' })!, /dirección/);
  assert.match(falta({ necesita: ' ' })!, /necesitas/);
  assert.match(falta({ firma: '' })!, /firma/);
  // Para registrarse basta con los datos: la firma puede venir después.
  assert.equal(faltaParaRegistrar({ ...d, empresa: 'Panadería Prueba' }), null);
  assert.match(faltaParaRegistrar({ ...d, telefono: '' })!, /teléfono/);
});

test('una lista acepta viñetas propias y líneas en blanco', () => {
  assert.deepEqual(lineasDe('Traslado\n\n - Fotos\n• Informe \n'), ['Traslado', 'Fotos', 'Informe']);
});
