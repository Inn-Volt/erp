// Informe de servicio: qué se redacta, qué se acepta de la IA, el control de cifras, el dictado y las
// fotos del documento. Datos inventados. Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  avisosPunto, compararCifras, conRedaccion, enLotes, faltaParaTerminar, filasDeFotos, imprimible, limpiarDictado, lineas,
  normalizarCierre, normalizarPuntos, nuevoPunto, porRedactar, sumarDictado, textosPunto, tipoInforme, tituloPunto,
  type InformeServicio, type PuntoInforme,
} from '../../lib/informeServicio.ts';

const punto = (x: Partial<PuntoInforme>): PuntoInforme => ({ ...nuevoPunto('a'), ...x });

test('se redacta lo nuevo y lo que cambió; lo ya redactado no se vuelve a pedir', () => {
  const p = punto({ nota: 'tablero sin tapa' });
  assert.ok(porRedactar(p));
  const [r] = normalizarPuntos({ puntos: [{ n: 1, titulo: 'Tablero sin tapa.', observacion: 'El tablero no tiene tapa.', prioridad: 'alta' }] }, 1);
  const listo = conRedaccion(p, r!);
  assert.equal(listo.titulo, 'Tablero sin tapa');
  assert.equal(listo.prioridad, 'alta');
  assert.equal(listo.nota, 'tablero sin tapa');
  assert.equal(porRedactar(listo), false);
  assert.ok(porRedactar({ ...listo, nota: 'tablero sin tapa y con humedad' }));
  // Solo con fotos: se redacta desde sus descripciones; sin nada escrito, no hay qué redactar.
  assert.ok(porRedactar(punto({ fotos: [{ path: 'x', caption: 'Caja abierta' }] })));
  assert.equal(porRedactar(punto({ fotos: [{ path: 'x', caption: '' }] })), false);
});

test('lo que puso la persona manda sobre la IA (título y prioridad)', () => {
  const [r] = normalizarPuntos({ puntos: [{ n: 1, titulo: 'Otro', observacion: 'Texto.', prioridad: 'alta' }] }, 1);
  const p = conRedaccion(punto({ titulo: 'Sala de bombas', prioridad: 'baja', nota: 'x' }), r!);
  assert.equal(p.titulo, 'Sala de bombas');
  assert.equal(p.prioridad, 'baja');
});

test('la respuesta de la IA se calza por número y se limpia', () => {
  const r = normalizarPuntos({ puntos: [
    { n: 2, titulo: 'B', observacion: 'dos', trabajo: 'No aplica.', riesgo: 'N/A', recomendacion: 'Sin información', prioridad: 'gravísima' },
    { n: 2, titulo: 'repetido', observacion: 'no' },
    { n: 9, titulo: 'fuera', observacion: 'no' },
    { n: 1, titulo: 'vacío', observacion: '' },
  ] }, 3);
  assert.equal(r[0], null);
  assert.deepEqual([r[1]?.titulo, r[1]?.observacion, r[1]?.trabajo, r[1]?.riesgo, r[1]?.recomendacion, r[1]?.prioridad], ['B', 'dos', '', '', '', '']);
  assert.equal(r[2], null);
  assert.deepEqual(normalizarPuntos(null, 2), [null, null]);
  assert.deepEqual(normalizarCierre({ titulo: 'T.', resumen: 'R', conclusion: null, proximos_pasos: ['Uno', '', 'Dos'] }),
    { titulo: 'T', resumen: 'R', conclusion: '', proximos_pasos: 'Uno\nDos' });
});

test('sin IA el informe sale igual: va la nota tal cual', () => {
  const p = punto({ nota: '  portón trabado ' });
  assert.equal(textosPunto(p).observacion, 'portón trabado');
  assert.equal(tituloPunto(p, 1, tipoInforme('correctivo')), 'portón trabado');
  assert.equal(tituloPunto(punto({}), 3, tipoInforme('correctivo')), 'Falla 3');
});

test('control de cifras: avisa la que la IA puso y la que se le perdió', () => {
  assert.deepEqual(compararCifras('automático de 25 A, 3 tableros', 'Se observan tres tableros con automático de 25 A.'), { nuevas: [], faltan: [] });
  assert.deepEqual(compararCifras('dos cámaras malas', 'Se encontraron 2 cámaras sin funcionar.'), { nuevas: [], faltan: [] });
  assert.deepEqual(compararCifras('cable de 2,5 mm y 1.500 W', 'Conductor de 2.5 mm para 1500 W.'), { nuevas: [], faltan: [] });
  assert.deepEqual(compararCifras('automático quemado', 'Automático de 25 A quemado.'), { nuevas: ['25'], faltan: [] });
  assert.deepEqual(compararCifras('mide 198 V', 'La tensión está baja.'), { nuevas: [], faltan: ['198'] });
  const p = punto({ nota: 'mide 198 V', base: 'mide 198 V', observacion: 'Se midieron 220 V.', revisar: 'No queda claro en qué tablero se midió.' });
  assert.equal(avisosPunto(p).length, 3);
  assert.deepEqual(avisosPunto(punto({ nota: 'mide 198 V' })), []);   // sin redactar no hay qué comparar
});

test('el dictado: sin voz no se inventa texto, y se suma a lo escrito', () => {
  assert.equal(limpiarDictado(' Subtítulos realizados por la comunidad de Amara.org '), '');
  assert.equal(limpiarDictado('¡Gracias!'), '');
  assert.equal(limpiarDictado('Gracias a la visita\nse detectó humedad'), 'Gracias a la visita se detectó humedad');
  assert.equal(sumarDictado('', 'Hola'), 'Hola');
  assert.equal(sumarDictado('tablero sin tapa', 'Falta rotular'), 'tablero sin tapa. Falta rotular');
  assert.equal(sumarDictado('tablero sin tapa.', 'Falta rotular'), 'tablero sin tapa. Falta rotular');
});

test('el texto del documento queda solo con lo que se puede imprimir', () => {
  assert.equal(imprimible('Tierra ≤ 20 Ω ✅ – “ok” 30 °C ±2 m²'), 'Tierra <= 20 ohm – “ok” 30 °C ±2 m²');
  assert.deepEqual(lineas('- Cambiar tapa\n\n2) Rotular\n• 2 cámaras'), ['Cambiar tapa', 'Rotular', '2 cámaras']);
});

test('las fotos llenan el ancho sin recortarse ni pasarse', () => {
  const vertical = { ancho: 900, alto: 1200 }, horizontal = { ancho: 1200, alto: 900 };
  const filas = filasDeFotos([vertical, horizontal, vertical, vertical, horizontal, vertical, vertical], 531, 170);
  assert.equal(filas.flatMap(f => f.fotos).length, 7);
  for (const f of filas) {
    const total = f.fotos.reduce((s, x) => s + x.w, 0) + 8 * (f.fotos.length - 1);
    assert.ok(total <= 531.01, `se pasa: ${total}`);
    assert.ok(f.alto <= 170.01);
    for (const x of f.fotos) assert.ok(Math.abs(x.w / f.alto - x.ancho / x.alto) < 0.001);   // sin deformar
  }
  // Una sola foto vertical: a la altura ideal, no estirada a todo el ancho.
  const [una] = filasDeFotos([vertical], 531, 220);
  assert.equal(una.alto, 220);
  assert.equal(Math.round(una.fotos[0].w), 165);
  assert.deepEqual(filasDeFotos([], 531, 170), []);
});

test('lotes y lo que falta para terminar', () => {
  assert.deepEqual(enLotes([1, 2, 3, 4, 5, 6, 7], 3), [[1, 2, 3], [4, 5, 6], [7]]);
  const inf = { cliente_nombre: ' ', puntos: [nuevoPunto('a')] } as unknown as InformeServicio;
  assert.deepEqual(faltaParaTerminar(inf), ['el cliente', 'al menos un punto']);
  assert.deepEqual(faltaParaTerminar({ ...inf, cliente_nombre: 'Edificio', puntos: [punto({ nota: 'x' })] }), []);
});
