// «¿Vamos bien?»: el saldo que deja una cotización y cuánto cubre de los gastos de la empresa. Números inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vamosBien } from '../../lib/cotizador/vamosBien.ts';
import { ajustarCostoHH } from '../../lib/cotizador/gente.ts';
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
  return vamosBien({ resultado: calcular(lineas, partidas, o.moneda || 'CLP', o.aPesos), lineas, partidas, utilidades: U, moneda: o.moneda, modelo: o.modelo === undefined ? MODELO : o.modelo,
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

test('Cuánto cubre del mes, con los sueldos reales y los presupuestados: primero los gastos fijos', () => {
  const ver = (ls: Linea[]) => { const m = analizar(ls).mes!; return [m.real!, m.presupuestado].map(c => [Math.round(c.pct * 10) / 10, c.cubreGastos, c.cubreSueldos, c.sueldos, c.diferencia]); };
  const mo = (precio: number) => [linea('mo', { categoria: 'mano_obra', costo: 1, precio })];
  assert.deepEqual(ver(cot(100000)), [[22.2, 400000, 0, 1200000, -1400000], [16.7, 400000, 0, 1800000, -2000000]]);
  assert.deepEqual(ver(mo(2100000)), [[116.7, 600000, 1200000, 1200000, 300000], [87.5, 600000, 1500000, 1800000, -300000]]);
  assert.equal(analizar([linea('cable', { costo: 9, precio: 1 })]).mes!.presupuestado.pct, 0);
  assert.equal(analizar(cot(100000), { modelo: { ...MODELO, metaReal: 0 } }).mes!.real, null);
  assert.equal(analizar(cot(100000), { modelo: null }).mes, null);
});

test('Avisa si hay horas externas sin la persona que las hace', () => {
  const ls = cot(100000).map(l => (l.id === 'equipo' ? { ...l, recurso: 'externo' as const } : l));
  const ver = (externos?: PersonaExterna[], lineas = ls) => { const v = analizar(lineas, { externos }); return [v.respuesta, v.sinPersona.map(x => x.id)]; };
  assert.deepEqual(ver(), ['falta', ['equipo']]);
  assert.deepEqual(ver([externo({ lineas: ['otra'] })]), ['falta', ['equipo']]);
  assert.deepEqual(ver([externo({ partidaId: 'p2' })]), ['falta', ['equipo']]);
  for (const x of [{ lineas: ['equipo'] }, { partidaId: 'p1' }, {}]) assert.deepEqual(ver([externo(x)]), ['bien', []]);
  assert.deepEqual(ver(undefined, cot(100000)), ['bien', []]);
});

test('Cada persona: lo que se cobra por lo que hace contra lo que cuesta', () => {
  const ls = [linea('a', { categoria: 'mano_obra', unidad: 'HH', cantidad: 10, costo: 8000, precio: 15000 }), linea('b', { categoria: 'mano_obra', unidad: 'HH', cantidad: 4, costo: 8000, precio: 10000 })];
  const de = (id: string, x: Partial<PersonaExterna>) => externo({ id, personas: 1, auto: true, por: 'trabajo', valor: 50000, ...x });
  const ver = (...externos: PersonaExterna[]) => { const v = analizar(ls, { externos }); return externos.map(x => [v.cotizadoPor.get(x.id)?.cobra ?? null, v.externos.get(x.id)!.costo]); };
  assert.deepEqual(ver(de('juan', { lineas: ['a', 'b'] })), [[190000, 50000]]);
  assert.deepEqual(ver(de('juan', { lineas: ['a'] }), de('mario', { lineas: ['a'], valor: 90000 })), [[75000, 50000], [75000, 90000]]);
  assert.deepEqual(ver(de('juan', { lineas: ['a'], horas: { a: 2 } }), de('otro', {})), [[30000, 50000], [null, 50000]]);
  // El sugerido gasta lo cotizado (10 h × $8.000) y el máximo, lo que se cobra.
  const pago = (x: Partial<PersonaExterna>) => { const c = analizar(ls, { externos: [de('juan', { lineas: ['a'], ...x })] }).cotizadoPor.get('juan')!; return [c.costo, c.sugerido, c.maximo]; };
  assert.deepEqual(pago({}), [80000, 80000, 150000]);
  assert.deepEqual(pago({ personas: 2, valor: 0, por: 'hora' }), [80000, 8000, 15000]);
  assert.deepEqual(pago({ forma: 'honorarios', por: 'dia' }), [80000, 33500, 63000]);   // 2 días, con 16 % de retención
  // Subir la HH: el costo cotizado alcanza a lo que cuesta, con la misma utilidad, y entonces ya no hay nada que arreglar.
  for (const [uf, x] of [[undefined, { lineas: ['a', 'b'], valor: 170000 }], [undefined, { lineas: ['a'], horas: { a: 4 }, valor: 60000 }], [40000, { lineas: ['a', 'b'], valor: 170000 }]] as [number | undefined, Partial<PersonaExterna>][]) {
    const base = uf ? ls.map(l => ({ ...l, costo: l.costo / uf, precio: l.precio / uf })) : ls, moneda = uf ? 'UF' as const : 'CLP' as const;
    const ver = (lineas: Linea[]) => { const v = analizar(lineas, { externos: [de('juan', x)], moneda, aPesos: uf }); return { ...v.cotizadoPor.get('juan')!, neto: v.total.venta, real: v.externos.get('juan')!.costo }; };
    const antes = ver(base), j = antes.ajuste!, despues = ver(ajustarCostoHH(base, j.lineas, j.factor, moneda)), holgura = uf ? 900 : 25;
    assert.ok(despues.costo >= despues.real - (uf ? holgura : 0) && despues.costo < despues.real + holgura, `${despues.costo} y ${despues.real}`);
    assert.ok(Math.abs(despues.neto - j.neto) < 1 && Math.abs(despues.cobra - despues.real - j.deja) < 1);
    assert.ok(Math.abs(despues.cobra / despues.costo - antes.cobra / antes.costo) < 0.02);
    if (!uf) assert.equal(despues.ajuste, null);
  }
  assert.equal(analizar(ls, { externos: [de('juan', { lineas: ['a'] })] }).cotizadoPor.get('juan')!.ajuste, null);   // cuesta menos que lo cotizado
  // Si entre todos pasan las horas cotizadas, no se cobra de más.
  assert.deepEqual(ver(de('juan', { lineas: ['a'], horas: { a: 15 } }), de('mario', { lineas: ['a'], horas: { a: 5 } })), [[112500, 50000], [37500, 50000]]);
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
