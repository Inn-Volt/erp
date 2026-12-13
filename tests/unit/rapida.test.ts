// Cotización rápida (fase 27b): 2 socios × 3 días de 8 h, $600.000 de materiales y 3 días de
// operación. Números inventados. Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { armarRapida, costoDiaRapida, type PersonaRapida } from '../../lib/cotizador/rapida.ts';
import { calcular } from '../../lib/cotizador/calculo.ts';
import { rentabilidad } from '../../lib/cotizador/rentabilidad.ts';
import type { Linea } from '../../lib/cotizador/tipos.ts';

const U = { material: 20, mano_obra: 20, servicio: 30, operacion: 0 };
const socio = (id: string): PersonaRapida => ({ id, nombre: `Socio ${id}`, oficio: 'Técnico electricista', tipo: 'interno', facturable: true, costoDia: 999999, dias: 3, horasDia: 8 });
const material: Linea = { id: 'm', partidaId: '', descripcion: 'Materiales del tablero', categoria: 'material', unidad: 'global', cantidad: 1, costo: 600000, imprevistos: 0, margen: 0, precio: 0, iva: 19, descuento: 0, fuera: true, ganancia: null };

test('Lo propio entra a tarifa de equilibrio con sus horas marcadas; lo externo con su costo', () => {
  assert.equal(costoDiaRapida(socio('a'), 12482), 99856);                       // 12.482 × 8
  assert.equal(costoDiaRapida({ ...socio('x'), tipo: 'externo', facturable: false, costoDia: 70000 }, 12482), 70000);
  assert.equal(costoDiaRapida(socio('a'), null), 999999);                       // sin modelo: su costo real
});

test('2 socios × 3 días, $600.000 de materiales y 3 días de operación: partidas y precio por hora propia', () => {
  const { partidas, items } = armarRapida({
    titulo: 'Tablero y canalización', personas: [socio('a'), socio('b')], materiales: [material],
    operacion: { dias: 3, porDia: 30000, traslados: 20000 }, utilidades: U, equilibrio: 12482, moneda: 'CLP',
  });
  assert.deepEqual(partidas.map(p => [p.nombre, p.tipo]), [['Tablero y canalización', 'instalacion'], ['Cargos operacionales', 'cargo']]);
  assert.equal(items.length, 5);
  const r = calcular(items, partidas, 'CLP');
  const rt = rentabilidad({ resultado: r, lineas: items, partidas, modelo: { tarifaEquilibrio: 12482, metaMes: 2995798 }, utilidades: U });
  assert.equal(rt.horasPropias, 48);
  // Con 20 % de utilidad del proyecto, la hora propia queda en la objetivo (equilibrio ÷ 0,8), verde.
  assert.ok(Math.abs((rt.precioHoraPropia ?? 0) - 12482 / 0.8) < 1);
  assert.equal(rt.semaforoHoras, 'verde');
  // Materiales con la utilidad del proyecto; la operación se cobra tal cual.
  const mat = items.find(l => l.categoria === 'material')!;
  assert.equal(Math.round(r.lineas.get(mat.id)!.neto), 750000);
  const op = items.filter(l => l.categoria === 'operacion');
  assert.deepEqual(op.map(l => Math.round(r.lineas.get(l.id)!.neto)), [90000, 20000]);
  assert.equal(rt.tieneOperacion, true);
});

test('Sin días ni operación no se crean líneas vacías', () => {
  const { partidas, items } = armarRapida({
    titulo: '', personas: [{ ...socio('a'), dias: 0 }], materiales: [], operacion: { dias: 0, porDia: 30000, traslados: 0 },
    utilidades: U, equilibrio: 12482, moneda: 'CLP',
  });
  assert.deepEqual([partidas.length, partidas[0].nombre, items.length], [1, 'Trabajo', 0]);
});
