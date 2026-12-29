// Cobrar solo la mano de obra: los materiales siguen en la lista, sin precio y fuera del total. Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calcular, cobrarMateriales, cobroDeMateriales, comoSeCobra, filasDelCliente, montoDeCargo, partidasConPrecio, sinCobro,
} from '../../lib/cotizador/calculo.ts';
import { hojasExcel, materialesConsolidados, materialesSinCobro } from '../../lib/cotizador/herramientas.ts';
import { revisar } from '../../lib/cotizador/revision.ts';
import { lineasDesdeCotizacion } from '../../lib/anteproyecto.ts';
import type { CotizacionDoc, Linea, PartidaCot } from '../../lib/cotizador/tipos.ts';

const linea = (id: string, extra: Partial<Linea> = {}): Linea => ({
  id, partidaId: 'p1', descripcion: id, categoria: 'material', unidad: 'un', cantidad: 2, costo: 50000, imprevistos: 0, margen: 0,
  precio: 100000, iva: 19, descuento: 0, itemId: `cat-${id}`, ...extra,
}) as Linea;
const PARTIDAS: PartidaCot[] = [
  { id: 'p1', nombre: 'Tablero', cantidad: 1, unidad: 'global' }, { id: 'p2', nombre: 'Solo suministro', cantidad: 1, unidad: 'global' },
];
const LINEAS = [
  linea('Tablero'), linea('Instalar', { categoria: 'mano_obra', ligadoA: 'Tablero', cantidad: 2, costo: 20000, precio: 40000 }),
  linea('Visita', { categoria: 'servicio', cantidad: 1, costo: 10000, precio: 30000 }), linea('Cable', { partidaId: 'p2', cantidad: 10 }),
];
const fuera = cobrarMateriales(LINEAS, false);

test('Los materiales salen del total, con su costo y su IVA; la mano de obra queda igual', () => {
  const r = calcular(fuera, PARTIDAS, 'CLP');
  assert.equal(r.totales.neto, 110000);              // 2 × 40.000 + 30.000
  assert.equal(r.totales.iva, 20900);
  assert.equal(r.internos.costoConImprevistos, 50000);
  assert.deepEqual(r.internos.porCategoria.map(c => c.categoria).includes('material'), false);
});

test('Volver a cobrarlos deja todo como estaba', () => {
  const r = calcular(cobrarMateriales(fuera, true), PARTIDAS, 'CLP');
  assert.deepEqual(r.totales, calcular(LINEAS, PARTIDAS, 'CLP').totales);
});

test('Cuánto suma lo que no se cobra', () => {
  assert.deepEqual(cobroDeMateriales(LINEAS, 'CLP'), { que: 'todo', materiales: 2, fuera: 0, neto: 0 });
  assert.deepEqual(cobroDeMateriales(fuera, 'CLP'), { que: 'nada', materiales: 2, fuera: 2, neto: 1200000 });
  assert.equal(cobroDeMateriales([{ ...LINEAS[0], sinCobro: true }, LINEAS[3]], 'CLP').que, 'parte');
});

test('La mano de obra se cobra siempre', () => {
  assert.equal(sinCobro({ categoria: 'mano_obra', sinCobro: true }), false);
});

test('Un material nuevo sigue a los que hay', () => {
  assert.equal(comoSeCobra([linea('Nuevo')], fuera)[0].sinCobro, true);
  assert.equal(comoSeCobra([linea('Nuevo')], LINEAS)[0].sinCobro, undefined);
  assert.equal(comoSeCobra([linea('Nuevo')], [{ ...LINEAS[0], sinCobro: true }, LINEAS[3]])[0].sinCobro, undefined);
  assert.equal(comoSeCobra([linea('Nuevo')], [])[0].sinCobro, undefined);
});

test('El cliente ve la instalación sin el precio del equipo, y no una partida en $0', () => {
  const r = calcular(fuera, PARTIDAS, 'CLP');
  const filas = filasDelCliente(fuera.filter(l => l.partidaId === 'p1'), r);
  assert.deepEqual(filas.map(f => [f.descripcion, f.equipo, f.neto]), [['Tablero', null, 80000], ['Visita', null, 30000]]);
  assert.deepEqual(filasDelCliente(fuera.filter(l => l.partidaId === 'p2'), r), []);
  assert.deepEqual(partidasConPrecio(PARTIDAS, fuera).map(p => p.id), ['p1']);
  assert.deepEqual(partidasConPrecio(PARTIDAS, LINEAS).length, 2);
});

test('La lista de materiales queda completa: para el cliente, para comprar y para la obra', () => {
  assert.deepEqual(materialesSinCobro(fuera, PARTIDAS).map(m => [m.descripcion, m.cantidad]), [['Tablero', 2], ['Cable', 10]]);
  assert.equal(materialesSinCobro(LINEAS, PARTIDAS).length, 0);
  assert.deepEqual(materialesConsolidados(fuera, PARTIDAS), materialesConsolidados(LINEAS, PARTIDAS));
  const doc = { items: fuera, partidas: PARTIDAS, moneda: 'CLP' } as unknown as CotizacionDoc;
  const enObra = lineasDesdeCotizacion(doc);
  assert.equal(enObra.find(l => l.linea_id === 'Cable')!.costo_unitario, 0, 'InnVolt no los compra: no son costo del trabajo');
  assert.equal(enObra.length, 4);
});

test('El Excel dice cuáles no se cobran', () => {
  const doc = { items: fuera, partidas: PARTIDAS, moneda: 'CLP', folio: 1, revision: 0, titulo: 'T' } as unknown as CotizacionDoc;
  const filas = hojasExcel(doc, calcular(fuera, PARTIDAS, 'CLP')).flatMap(h => h.filas as Record<string, unknown>[]);
  assert.equal(filas.filter(f => f['Se cobra'] === 'No (solo en la lista)').length, 2);
});

test('Un cargo en % se calcula sobre lo que sí se cobra', () => {
  const r = calcular(fuera, PARTIDAS, 'CLP');
  assert.equal(montoDeCargo({ pct: 10, base: 'total' }, fuera, PARTIDAS, r), 11000);
});

test('Antes de enviar: se avisa que van sin precio, sin marcarlos como error', () => {
  const ver = (items: Linea[]) => revisar({ items, partidas: PARTIDAS, moneda: 'CLP', que_ve_cliente: 'partidas', secciones: [], descripcion_general: 'x', aclaraciones: 'y', titulo: 'T' } as unknown as CotizacionDoc,
    calcular(items, PARTIDAS, 'CLP'), { id: 'c', nombre_cliente: 'Cliente', rut: '1-9', email: 'a@b.cl' } as never, { hoy: '2026-12-28', diasDeSiempre: 15, esQuienCotiza: true });
  const a = ver(fuera);
  assert.ok(a.some(x => x.nivel === 'ambar' && x.texto === 'Se cobra solo la mano de obra: 2 materiales van en la lista, sin precio.'));
  assert.ok(!a.some(x => x.nivel === 'rojo'), JSON.stringify(a.filter(x => x.nivel === 'rojo')));
  assert.ok(ver(fuera.filter(l => l.categoria === 'material')).some(x => x.nivel === 'rojo' && x.texto.includes('falta la mano de obra')));
});
