// Márgenes por proyecto (fase 27): la utilidad la decide cada cotización. Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aplicarUtilidadDelProyecto, conUtilidadDelProyecto, gananciaParaUtilidad, utilidadesDelProyecto } from '../../lib/cotizador/margenes.ts';
import { calcular, calcularLinea } from '../../lib/cotizador/calculo.ts';
import type { Linea } from '../../lib/cotizador/tipos.ts';
import { IV0080 } from './fixture_iv0080.ts';

const base: Linea = { id: 'x', partidaId: 'p', descripcion: 'Cable 2,5 mm', categoria: 'material', unidad: 'm', cantidad: 10, costo: 600, imprevistos: 0, margen: 0, precio: 1000, iva: 19, descuento: 0 };
const U = { material: 20, mano_obra: 40, servicio: 30, operacion: 0 };

test('La utilidad del proyecto: la de la cotización o, si no tiene, la de Ajustes', () => {
  assert.deepEqual(utilidadesDelProyecto({ material: 18 }, { material: 25, mano_obra: 48 }).material, 18);
  assert.equal(utilidadesDelProyecto(null, { material: 25, mano_obra: 48 }).mano_obra, 48);
  assert.equal(utilidadesDelProyecto({}, null).material, 25);                    // la de siempre
});

test('Lo del catálogo entra con su costo y la utilidad del proyecto (sin quedar «ajustado aquí»)', () => {
  const [l] = conUtilidadDelProyecto([{ ...base, itemId: 'cat-1' }], U);
  assert.deepEqual([l.fuera, l.ajustada, l.itemId], [true, false, 'cat-1']);
  const c = calcularLinea(l, 'CLP');
  assert.equal(Math.round(c.precio), 750);                                      // 600 ÷ (1 − 0,20)
  assert.ok(Math.abs((c.margenReal ?? 0) - 20) < 0.01);
  // Sin costo queda el precio de la biblioteca; un cargo operacional no se toca.
  assert.equal(conUtilidadDelProyecto([{ ...base, itemId: 'cat-2', costo: 0 }], U)[0].fuera, undefined);
  const cargo = { ...base, fuera: true, ganancia: 0, cargo: { pct: 10, base: 'total' as const } };
  assert.deepEqual(conUtilidadDelProyecto([cargo], U)[0], cargo);
  // Lo de fuera sin utilidad toma la de su tipo; con una puesta, la respeta.
  assert.equal(Math.round(conUtilidadDelProyecto([{ ...base, fuera: true, ganancia: null, categoria: 'mano_obra' }], U)[0].ganancia ?? 0), 67);
  assert.equal(conUtilidadDelProyecto([{ ...base, fuera: true, ganancia: 10 }], U)[0].ganancia, 10);
});

test('La utilidad descuenta el descuento de la línea: queda la utilidad pedida después del descuento', () => {
  const l = { ...base, fuera: true, descuento: 10, ganancia: gananciaParaUtilidad(20, 10) };
  assert.ok(Math.abs((calcularLinea(l, 'CLP').margenReal ?? 0) - 20) < 0.15);   // el precio sube al peso: 20,1 %
});

test('Aplicar a toda la cotización: cada línea con la de su tipo, menos los cargos', () => {
  const todas = aplicarUtilidadDelProyecto(IV0080.items, U, () => false);
  const r = calcular(todas, IV0080.partidas, 'CLP');
  for (const l of todas) {
    const c = r.lineas.get(l.id)!;
    if (c.neto > 0) assert.ok(Math.abs((calcularLinea(l, 'CLP').margenReal ?? 0) - U[l.categoria]) < 0.01, l.id);
  }
  // Con una partida de cargos, sus líneas quedan tal cual.
  const conCargo = aplicarUtilidadDelProyecto(IV0080.items, U, l => l.partidaId === IV0080.partidas[0].id);
  assert.deepEqual(conCargo.filter(l => l.partidaId === IV0080.partidas[0].id), IV0080.items.filter(l => l.partidaId === IV0080.partidas[0].id));
});

test('IV-0080 sin aplicar nada calcula igual que siempre', () => {
  assert.equal(Math.round(calcular(IV0080.items, IV0080.partidas, 'CLP').totales.total), 3903591);
});
