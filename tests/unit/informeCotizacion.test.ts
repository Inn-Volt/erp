// Del informe de servicio a la cotización: qué se cotiza, lo que lee la IA, cómo se nombra y la
// introducción de la cotización. Datos inventados. Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nuevoPunto, type InformeServicio, type PuntoInforme } from '../../lib/informeServicio.ts';
import {
  etiquetaInforme, fotosParaCotizar, introCotizacion, MARCA_INFORME, MAX_TEXTO_INFORME, porHacer, puntosPorHacer, textoParaIA,
} from '../../lib/informeCotizacion.ts';

const punto = (id: string, x: Partial<PuntoInforme>): PuntoInforme => ({ ...nuevoPunto(id), ...x });
const informe = (x: Partial<InformeServicio> = {}): InformeServicio => ({
  id: 'i', folio: 19, estado: 'terminado', tipo: 'levantamiento', servicios: ['electricidad'], titulo: 'Diagnóstico del tablero general',
  subtitulo: null, instalacion: 'Tablero general', cliente_id: 'c', cliente_nombre: 'Edificio de prueba', cliente_rut: null, direccion: 'Calle Falsa 123',
  contacto: null, agendamiento_id: null, cotizacion_id: null, tecnico_id: null, responsable_nombre: null, responsable_cargo: null,
  fecha: '2026-12-12', hora_inicio: null, hora_termino: null, motivo: 'Revisar el tablero', puntos: [], materiales: [], notas_cierre: null, resultado: null,
  resumen: null, conclusion: null, proximos_pasos: null, ensayos: [], limitaciones: null, recibido_por: null, recibido_rut: null, firma_path: null,
  firmado_at: null, terminado_at: null, created_by: null, created_at: '', updated_at: '', ...x,
});

const foco = punto('a', { titulo: 'Foco del pasillo', prioridad: 'baja', recomendacion: 'Cambiar el foco por uno LED.', fotos: [{ path: 'f1', caption: 'Foco quemado' }] });
const tablero = punto('b', { titulo: 'Tablero sin tapa', prioridad: 'alta', observacion: 'El tablero no tiene tapa.', recomendacion: 'Instalar una tapa con chapa.', fotos: [{ path: 'f2', caption: 'Tablero abierto' }] });
const malla = punto('c', { titulo: 'Malla a tierra', prioridad: 'bien', observacion: 'Medición dentro de norma.', fotos: [{ path: 'f3', caption: 'Medición' }] });
const fuente = punto('d', { titulo: 'Fuente del portón', trabajo: 'Se cambió la fuente de 12 V.' });
const conPuntos = informe({ puntos: [foco, tablero, malla, fuente] });

test('se cotiza lo que tiene algo por hacer, lo urgente primero', () => {
  assert.equal(porHacer(tablero), true);
  assert.equal(porHacer(malla), false, 'lo conforme no se cotiza');
  assert.equal(porHacer(fuente), false, 'lo ya resuelto en la visita no se cotiza');
  assert.deepEqual(puntosPorHacer(conPuntos).map(x => x.n), [2, 1], 'con su número del informe, la prioridad alta primero');
  assert.deepEqual(fotosParaCotizar(conPuntos).map(f => f.path), ['f2', 'f1'], 'solo las fotos de lo que se cotiza');
});

test('la IA lee el informe: los puntos por resolver con su número, lo conforme y lo resuelto aparte', () => {
  const t = textoParaIA(conPuntos);
  assert.ok(t.startsWith(`${MARCA_INFORME} IT-0019 — Levantamiento y diagnóstico`), t.slice(0, 80));
  assert.match(t, /Cliente: Edificio de prueba · Dirección: Calle Falsa 123/);
  assert.match(t, /PUNTOS POR RESOLVER \(2\):/);
  assert.match(t, /Punto 2 — Tablero sin tapa · prioridad alta\n {2}Se observó: El tablero no tiene tapa\.\n {2}Recomendación: Instalar una tapa con chapa\.\n {2}Fotos: Tablero abierto/);
  assert.ok(t.indexOf('Punto 2 —') < t.indexOf('Punto 1 —'), 'lo urgente primero');
  assert.match(t, /YA RESUELTO EN LA VISITA[^\n]*\n- Punto 4: Fuente del portón — Se cambió la fuente de 12 V\./);
  assert.match(t, /EN BUEN ESTADO \(no se cotiza\): punto 3 \(Malla a tierra\)\./);
});

test('un informe largo cabe: entra lo más urgente y lo demás se nombra', () => {
  const largo = 'Texto largo de la observación con detalle de terreno. '.repeat(12);
  const puntos = Array.from({ length: 40 }, (_, k) => punto(`p${k}`, {
    titulo: `Hallazgo ${k + 1}`, prioridad: k === 39 ? 'alta' : 'media', observacion: largo, recomendacion: largo,
  }));
  const t = textoParaIA(informe({ puntos }));
  assert.ok(t.length <= MAX_TEXTO_INFORME, `${t.length} caracteres`);
  assert.match(t, /Punto 40 — Hallazgo 40 · prioridad alta/, 'el urgente entra aunque esté al final');
  assert.match(t, /Además, de menor prioridad: punto \d+ \(Hallazgo \d+\)/);
});

test('sin puntos por resolver, la IA pregunta qué cotizar', () => {
  assert.match(textoParaIA(informe({ puntos: [malla] })), /no trae puntos por resolver: pregunta qué se quiere cotizar/);
});

test('el informe en el chat y la introducción de la cotización', () => {
  assert.equal(etiquetaInforme(conPuntos), 'Informe IT-0019 · 4 puntos · 1 de prioridad alta');
  assert.equal(etiquetaInforme(informe({ puntos: [malla] })), 'Informe IT-0019 · 1 punto');
  const intro = introCotizacion(conPuntos);
  assert.match(intro, /^Según el informe técnico IT-0019 del .+, en Calle Falsa 123\./);
  assert.match(intro, /\*\*Lo que encontramos:\*\*\n- El tablero no tiene tapa\./);
  assert.match(intro, /\*\*Lo que proponemos:\*\*\n- Instalar una tapa con chapa\.\n- Cambiar el foco por uno LED\./);
  assert.doesNotMatch(intro, /Malla|fuente/i, 'lo conforme y lo resuelto no van');
});
