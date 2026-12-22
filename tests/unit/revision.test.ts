// «Revisar y enviar»: líneas en $0 y bajo el costo (con el descuento de la partida). Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcular } from '../../lib/cotizador/calculo.ts';
import { revisar } from '../../lib/cotizador/revision.ts';
import type { CotizacionDoc, Linea, PartidaCot } from '../../lib/cotizador/tipos.ts';

const linea = (id: string, precio: number, extra: Partial<Linea> = {}): Linea => ({
  id, partidaId: 'p1', descripcion: id, categoria: 'material', unidad: 'un', cantidad: 1, costo: 50000, imprevistos: 0, margen: 0,
  precio, iva: 19, descuento: 0, itemId: `cat-${id}`, ...extra,
}) as Linea;

const avisos = (items: Linea[], partidas: PartidaCot[], esQuienCotiza = true) => {
  const doc = { items, partidas, moneda: 'CLP', que_ve_cliente: 'partidas', secciones: [], descripcion_general: 'x', aclaraciones: 'y', titulo: 'T' } as unknown as CotizacionDoc;
  return revisar(doc, calcular(items, partidas, 'CLP'), { id: 'c', nombre_cliente: 'Cliente', rut: '1-9', email: 'a@b.cl' } as never,
    { hoy: '2026-10-28', diasDeSiempre: 15, esQuienCotiza });
};
const P = (descuento?: number): PartidaCot[] => [{ id: 'p1', nombre: 'Equipos', cantidad: 1, unidad: 'global', descuento }];

test('Una línea en $0 no deja enviar', () => {
  const a = avisos([linea('a', 100000), linea('gratis', 0, { costo: 0 })], P());
  assert.ok(a.some(x => x.nivel === 'rojo' && x.texto.includes('«gratis» sale en $0') && !x.confirmar));
});

test('Con 100 % de descuento también sale en $0', () => {
  const a = avisos([linea('a', 100000, { descuento: 100 })], P());
  assert.ok(a.some(x => x.nivel === 'rojo' && x.texto.includes('100 % de descuento')));
});

test('Bajo el costo por el descuento de la partida: se envía solo confirmándolo', () => {
  // 60.000 sobre un costo de 50.000 está bien; con 20 % de la partida queda en 48.000.
  assert.ok(!avisos([linea('a', 60000)], P()).some(x => x.confirmar));
  const a = avisos([linea('a', 60000)], P(20));
  const perdida = a.find(x => x.confirmar === 'perdida');
  assert.ok(perdida && perdida.nivel === 'rojo' && perdida.texto.includes('con los descuentos'));
});

test('Un cargo operacional no se marca sin utilidad ni bajo el costo', () => {
  const partidas: PartidaCot[] = [...P(), { id: 'cg', nombre: 'Cargo operacional', cantidad: 1, unidad: 'global', tipo: 'cargo', descuento: 50 }];
  const items = [linea('a', 100000), linea('Traslado', 0, { partidaId: 'cg', categoria: 'operacion', fuera: true, itemId: null, costo: 25000, ganancia: 0 })];
  const a = avisos(items, partidas);
  assert.ok(!a.some(x => x.texto.includes('Traslado')), JSON.stringify(a));
});

test('Fase 27: avisos ámbar de rentabilidad (sin operación, la hora no paga los sueldos, sin marcar)', async () => {
  const { rentabilidad } = await import('../../lib/cotizador/rentabilidad.ts');
  const items = [
    linea('socios', 88000, { categoria: 'mano_obra', cantidad: 6, costo: 60000, recurso: 'propio', horasPorUnidad: 8 }),   // $11.000/h
    linea('ayudante', 90000, { categoria: 'mano_obra', costo: 60000 }),                                                       // sin marcar
  ];
  const partidas = P();
  const r = calcular(items, partidas, 'CLP');
  const rt = rentabilidad({ resultado: r, lineas: items, partidas, modelo: { tarifaEquilibrio: 12482, metaMes: 2995798 }, utilidades: { material: 20, mano_obra: 20, servicio: 30, operacion: 0 } });
  const doc = { items, partidas, moneda: 'CLP', que_ve_cliente: 'partidas', secciones: [], descripcion_general: 'x', aclaraciones: 'y', titulo: 'T' } as unknown as CotizacionDoc;
  const cli = { id: 'c', nombre_cliente: 'Cliente', rut: '1-9', email: 'a@b.cl' } as never;
  const a = revisar(doc, r, cli, { hoy: '2026-12-10', diasDeSiempre: 15, esQuienCotiza: true, rentabilidad: rt });
  assert.ok(a.some(x => x.nivel === 'ambar' && x.texto.startsWith('No tiene gastos de terreno')));
  assert.ok(a.some(x => x.nivel === 'ambar' && x.texto.includes('sueldos')));
  assert.ok(a.some(x => x.nivel === 'ambar' && x.texto.includes('no dice si la hace el equipo')));
  // Quien no ve costos no los recibe; ninguno bloquea el envío.
  assert.ok(!revisar(doc, r, cli, { hoy: '2026-12-10', diasDeSiempre: 15, esQuienCotiza: false, rentabilidad: rt }).some(x => x.texto.includes('sueldos')));
  assert.ok(a.filter(x => x.texto.includes('sueldos') || x.texto.includes('terreno')).every(x => x.nivel === 'ambar'));
});
