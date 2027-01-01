// «¿Vamos bien?»: el saldo que deja una cotización y cuánto cubre de los gastos de la empresa. Números inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vamosBien } from '../../lib/cotizador/vamosBien.ts';
import { calcular } from '../../lib/cotizador/calculo.ts';
import type { Linea, PartidaCot, PersonaExterna } from '../../lib/cotizador/tipos.ts';
import { PARAMETROS_VIGENTES } from '../../lib/remuneraciones.ts';

const MODELO = { metaMes: 2400000, metaReal: 1800000, gastosFijos: 600000 };
const U = { material: 20, mano_obra: 20, servicio: 20, operacion: 0 };
const linea = (id: string, extra: Partial<Linea>): Linea => ({
  id, partidaId: 'p1', descripcion: id, categoria: 'material', unidad: 'un', cantidad: 1, costo: 0, imprevistos: 0, margen: 0,
  precio: 0, iva: 19, descuento: 0, ...extra,
});
const PS: PartidaCot[] = [
  { id: 'p1', nombre: 'Tablero', cantidad: 1, unidad: 'global', tipo: 'instalacion' },
  { id: 'p2', nombre: 'Traslado', cantidad: 1, unidad: 'global', tipo: 'cargo' },
];
const externo = (x: Partial<PersonaExterna> = {}): PersonaExterna => ({ id: 'x', nombre: 'Ayudante', personas: 2, forma: 'factura', por: 'hora', valor: 5000, tramos: [{ dias: 2, horas: 3 }, { dias: 1, horas: 4 }], ...x });
const analizar = (lineas: Linea[], o: { partidas?: PartidaCot[]; modelo?: typeof MODELO | null; aPesos?: number; moneda?: 'CLP' | 'UF'; externos?: PersonaExterna[] } = {}) => {
  const partidas = o.partidas || PS;
  return vamosBien({ resultado: calcular(lineas, partidas, o.moneda || 'CLP', o.aPesos), lineas, partidas, utilidades: U, modelo: o.modelo === undefined ? MODELO : o.modelo,
    gente: o.externos ? { externos: o.externos } : null, pagos: { retencionPct: 16, parametros: PARAMETROS_VIGENTES }, aPesos: o.aPesos });
};
// 3 días de mano de obra a $80.000 de costo, materiales por $400.000 y traslado.
const cot = (dia: number) => [
  linea('equipo', { categoria: 'mano_obra', unidad: 'día', cantidad: 3, costo: 80000, precio: dia }),
  linea('cable', { costo: 400000, precio: 500000 }),
  linea('bencina', { partidaId: 'p2', categoria: 'operacion', costo: 30000, precio: 30000 }),
];

test('Según lo que se cobra: bien, justo o pierde', () => {
  assert.deepEqual([100000, 90000, 20000].map(d => analizar(cot(d)).respuesta), ['bien', 'justo', 'justo']);
  assert.equal(analizar([linea('cable', { costo: 400000, precio: 300000 })]).respuesta, 'pierde');
  // Un externo que cuesta más que lo cotizado baja la utilidad, y si se come todo, pierde.
  assert.equal(analizar(cot(100000), { externos: [externo({ valor: 13000 })] }).respuesta, 'justo');
  assert.equal(analizar(cot(100000), { externos: [externo({ valor: 30000 })] }).respuesta, 'pierde');
});

test('El saldo: venta menos lo que se paga afuera; la mano de obra propia no se descuenta', () => {
  const v = analizar(cot(100000));
  assert.deepEqual([v.total.venta, v.total.material, v.total.operacion, v.total.externa, v.total.saldo], [830000, 400000, 30000, 0, 400000]);
  assert.deepEqual([v.utilidadCotizada, v.manoObra, v.pisoCostos, v.pisoUtilidad], [160000, { cobra: 300000, costo: 240000 }, 430000, 830000]);
  const e = analizar(cot(100000), { externos: [externo()] });   // 10 h × 2 × 5.000
  assert.deepEqual([e.total.externa, e.personasExternas, e.total.saldo], [100000, 2, 300000]);
  assert.equal(e.filas.find(f => f.id === 'p1')!.externa, 100000);
});

test('Cuánto cubre del mes: primero los gastos fijos, después los sueldos', () => {
  const poco = analizar(cot(100000)).mes!;
  assert.deepEqual([Math.round(poco.pct * 10) / 10, poco.cubreGastos, poco.cubreSueldos, poco.sueldos, poco.diferencia, Math.round(poco.pctHoy! * 10) / 10], [16.7, 400000, 0, 1800000, -2000000, 22.2]);
  const mas = analizar([linea('mo', { categoria: 'mano_obra', costo: 1, precio: 1500000 })]).mes!;
  assert.deepEqual([mas.cubreGastos, mas.cubreSueldos, mas.diferencia], [600000, 900000, -900000]);
  const todo = analizar([linea('mo', { categoria: 'mano_obra', costo: 1, precio: 3000000 })]).mes!;
  assert.deepEqual([todo.cubreSueldos, todo.diferencia, todo.pct], [1800000, 600000, 125]);
  assert.equal(analizar([linea('cable', { costo: 9, precio: 1 })]).mes!.pct, 0);
  assert.equal(analizar(cot(100000), { modelo: null }).mes, null);
});

test('Con datos incompletos no dice que va bien', () => {
  assert.match(analizar(cot(100000), { externos: [externo({ valor: 0 })] }).motivo, /sin llenar/);
  const s = analizar([...cot(100000), linea('caja', { precio: 9000 }), linea('peaje', { partidaId: 'p2', categoria: 'operacion', precio: 9000 })]);
  assert.deepEqual([s.respuesta, s.sinCosto], ['falta', ['caja', 'peaje']]);
  assert.deepEqual(s.operacion, [{ id: 'bencina', descripcion: 'bencina', partida: 'Traslado', costo: 30000 }]);
  assert.equal(analizar([]).respuesta, 'falta');
});

test('El descuento de la partida cuenta, y las líneas bajo lo buscado salen de mayor a menor', () => {
  const v = analizar(cot(100000), { partidas: [{ ...PS[0], descuento: 10 }, PS[1]] });
  assert.deepEqual([v.total.venta, v.respuesta], [750000, 'justo']);
  assert.deepEqual(v.bajas.map(b => [b.id, Math.round(b.falta)]), [['cable', 50000], ['mano_obra', 30000]]);
});

test('Lo de varias partidas se reparte según la mano de obra de cada una, o solo entre las que hace', () => {
  const partidas: PartidaCot[] = [PS[0], { ...PS[0], id: 'p3', nombre: 'Luces' }, { ...PS[0], id: 'p4', nombre: 'Enchufes' }];
  const mo = (id: string, partidaId: string, cantidad: number) => linea(id, { partidaId, descripcion: 'Ayudante', categoria: 'mano_obra', cantidad, costo: 10000, precio: 20000 });
  const ls = [mo('a', 'p1', 3), mo('b', 'p3', 1), mo('c', 'p4', 4)];
  const externa = (x: Partial<PersonaExterna>) => analizar(ls, { partidas, externos: [externo({ por: 'trabajo', personas: 1, valor: 40000, ...x })] }).filas.map(f => f.externa);
  assert.deepEqual([externa({}), externa({ lineas: ['a', 'b'] }), externa({ lineas: ['b'], partidaId: 'p3' })], [[15000, 5000, 20000], [30000, 10000, 0], [0, 40000, 0]]);
});

test('Calza con el cotizador, total y por partida, en 400 cotizaciones distintas', () => {
  let semilla = 7;
  const azar = (max: number) => { semilla = (semilla * 48271) % 2147483647; return semilla % max; };
  const cats = ['material', 'mano_obra', 'servicio', 'operacion'] as const;
  const quien = [null, 'propio', 'externo'] as const;
  for (let i = 0; i < 400; i++) {
    const uf = i % 4 === 0, aPesos = uf ? 40000 : undefined, moneda = uf ? 'UF' as const : 'CLP' as const;
    const partidas: PartidaCot[] = [0, 1, 2].map(j => ({ id: `q${j}`, nombre: `Q${j}`, cantidad: 1, unidad: 'global', tipo: j === 2 ? 'cargo' : 'instalacion', descuento: azar(3) ? null : azar(30) }));
    const ls = Array.from({ length: 1 + azar(12) }, (_, j) => linea(`l${j}`, {
      partidaId: azar(12) ? `q${azar(3)}` : null, categoria: cats[azar(4)], recurso: quien[azar(3)], cantidad: 1 + azar(30),
      costo: uf ? azar(500) / 100 : azar(50000), fuera: azar(2) === 0, ganancia: azar(90), precio: uf ? azar(900) / 100 : azar(90000),
      imprevistos: azar(3) ? 0 : azar(20), descuento: azar(3) ? 0 : azar(25), sinCobro: azar(6) === 0, iva: azar(5) ? 19 : 0, ivaIncluido: azar(8) === 0,
    }));
    const r = calcular(ls, partidas, moneda, aPesos), k = aPesos || 1, holgura = uf ? 0.06 * k : 5;
    const cerca = (a: number, b: number, que: string) => assert.ok(Math.abs(a - b) <= holgura, `${que} (${i}): ${a} y ${b}`);
    for (const externos of [[], [externo()], [externo(), externo({ id: 'y', partidaId: 'q1', forma: 'honorarios' })]]) {
      const v = analizar(ls, { partidas, moneda, aPesos, externos });
      const costos = r.internos.porCategoria.reduce((s, c) => s + c.costoConImprevistos, 0) * k;
      cerca(v.total.venta, r.totales.neto * k, 'venta');
      cerca(v.total.material + v.total.servicio + v.total.operacion + v.manoObra.costo, costos, 'costos');
      cerca(v.total.saldo, r.internos.utilidad * k + v.manoObra.costo - v.total.externa, 'saldo');
      cerca(v.total.externa, [...v.externos.values()].reduce((s, x) => s + x.costo, 0), 'externos');
      for (const c of r.internos.porCategoria) if (c.categoria === 'material' || c.categoria === 'operacion') cerca(v.total[c.categoria], c.costoConImprevistos * k, c.categoria);
      for (const f of v.filas) if (r.partidas.has(f.id)) cerca(f.venta, r.partidas.get(f.id)!.neto * k, f.nombre);
      cerca(v.filas.reduce((s, f) => s + f.saldo, 0), v.total.saldo, 'suma de partidas');
      cerca(v.operacion.reduce((s, x) => s + x.costo, 0), v.total.operacion, 'detalle de operación');
    }
  }
});
