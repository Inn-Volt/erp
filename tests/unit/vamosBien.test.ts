// «¿Vamos bien?»: el análisis de una cotización contra lo que cuesta mantener la empresa. Números inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vamosBien } from '../../lib/cotizador/vamosBien.ts';
import { calcular } from '../../lib/cotizador/calculo.ts';
import type { GenteProyecto, Linea, PartidaCot } from '../../lib/cotizador/tipos.ts';
import { PARAMETROS_VIGENTES } from '../../lib/remuneraciones.ts';

const MODELO = { metaMes: 2400000, metaReal: 1800000, gastosFijos: 600000, horasFacturables: 240, tarifaEquilibrio: 10000, tarifaReal: 7500 };
const U = { material: 20, mano_obra: 20, servicio: 20, operacion: 0 };
const linea = (id: string, extra: Partial<Linea>): Linea => ({
  id, partidaId: 'p1', descripcion: id, categoria: 'material', unidad: 'un', cantidad: 1, costo: 0, imprevistos: 0, margen: 0,
  precio: 0, iva: 19, descuento: 0, ...extra,
});
const PS: PartidaCot[] = [
  { id: 'p1', nombre: 'Tablero', cantidad: 1, unidad: 'global', tipo: 'instalacion' },
  { id: 'p2', nombre: 'Traslado', cantidad: 1, unidad: 'global', tipo: 'cargo' },
];
// El equipo: una persona, 3 días de 8 h (24 h = $240.000 presupuestado, $180.000 hoy).
const EQUIPO: GenteProyecto = { externos: [], equipo: { personas: 1, tramos: [{ dias: 3, horas: 8 }] } };
const analizar = (lineas: Linea[], o: { partidas?: PartidaCot[]; modelo?: typeof MODELO | null; aPesos?: number; moneda?: 'CLP' | 'UF'; gente?: GenteProyecto | null } = {}) => {
  const partidas = o.partidas || PS;
  return vamosBien({ resultado: calcular(lineas, partidas, o.moneda || 'CLP', o.aPesos), lineas, partidas, utilidades: U, modelo: o.modelo === undefined ? MODELO : o.modelo,
    gente: o.gente === undefined ? EQUIPO : o.gente, pagos: { retencionPct: 16, parametros: PARAMETROS_VIGENTES }, aPesos: o.aPesos });
};
// 3 días de mano de obra, materiales por $400.000 y traslado.
const cot = (dia: number, extra: Partial<Linea> = {}) => [
  linea('equipo', { categoria: 'mano_obra', cantidad: 3, costo: 80000, precio: dia, ...extra }),
  linea('cable', { costo: 400000, precio: 500000 }),
  linea('bencina', { partidaId: 'p2', categoria: 'operacion', costo: 30000, precio: 30000 }),
];

test('Según lo que se cobra el día: bien, justo (dos motivos) o pierde', () => {
  assert.equal(analizar(cot(100000)).respuesta, 'bien');
  const bajoUtilidad = analizar(cot(90000));
  assert.equal(bajoUtilidad.respuesta, 'justo'); assert.match(bajoUtilidad.motivo, /utilidad/);
  const bajoPresupuesto = analizar(cot(40000));          // queda 220.000: entre 180.000 y 240.000
  assert.equal(bajoPresupuesto.respuesta, 'justo'); assert.match(bajoPresupuesto.motivo, /presupuestados/);
  assert.equal(analizar(cot(20000)).respuesta, 'pierde');
});

test('La tabla por partida suma el total y separa lo que cuesta mantener la empresa', () => {
  const v = analizar(cot(100000));
  assert.deepEqual([v.total.venta, v.total.queda, v.total.horas, v.total.empresa, v.total.resultado], [830000, 400000, 24, 240000, 160000]);
  assert.equal(v.filas.reduce((s, f) => s + f.resultado, 0), v.total.resultado);
  assert.deepEqual([v.pisoReal, v.pisoEmpresa, v.pisoUtilidad], [610000, 670000, 830000]);
});

test('El mes: cuánto paga, cuánto ocupa y cuántas como esta hacen falta', () => {
  const m = analizar(cot(100000)).mes!;
  assert.deepEqual([Math.round(m.paga * 10) / 10, m.ocupa, m.cuantas, m.gastosFijos], [16.7, 10, 6, 600000]);
});

test('Con datos incompletos no dice que va bien; si ya pierde, lo dice igual', () => {
  assert.match(analizar(cot(100000), { gente: null }).motivo, /quién hará/);
  const sinPago: GenteProyecto = { externos: [{ id: 'x', nombre: '', personas: 1, forma: 'factura', por: 'dia', valor: 0, tramos: [] }], equipo: null };
  assert.match(analizar(cot(100000), { gente: sinPago }).motivo, /sin llenar/);
  const s = analizar([...cot(100000), linea('caja', { precio: 9000, itemId: 'x' })]);
  assert.deepEqual([s.respuesta, s.sinCosto], ['falta', ['caja']]);
  assert.equal(analizar(cot(100000), { modelo: null }).respuesta, 'falta');
  assert.equal(analizar([linea('cable', { costo: 400000, precio: 300000 }), linea('mo', { categoria: 'mano_obra', costo: 1, precio: 2 })], { gente: null }).respuesta, 'pierde');
  assert.equal(analizar([]).respuesta, 'falta');
});

test('El descuento de la partida cuenta, y las líneas bajo lo buscado salen de mayor a menor', () => {
  const v = analizar(cot(100000), { partidas: [{ ...PS[0], descuento: 10 }, PS[1]] });
  assert.equal(v.total.venta, 750000);
  assert.equal(v.respuesta, 'justo');
  assert.deepEqual(v.bajas.map(b => [b.id, Math.round(b.falta)]), [['cable', 50000], ['gente', 30000]]);
});

test('Lo que no se cobra no cuenta, y en UF se pasa a pesos', () => {
  const v = analizar([...cot(100000), linea('tubo', { costo: 5000, precio: 9000, sinCobro: true })]);
  assert.equal(v.total.venta, 830000);
  const uf = analizar([linea('cable', { costo: 10, precio: 12.5 })], { gente: null, moneda: 'UF', aPesos: 40000 });
  assert.deepEqual([uf.total.venta, uf.total.queda, uf.respuesta], [500000, 100000, 'bien']);
});

test('La gente externa se descuenta en su partida, y el costo de la mano de obra cotizada no se suma', () => {
  const externo = { id: 'x', nombre: 'Ayudante', personas: 2, forma: 'factura' as const, por: 'hora' as const, valor: 5000, tramos: [{ dias: 2, horas: 3 }, { dias: 1, horas: 4 }] };
  const v = analizar(cot(100000, { costo: 99999 }), { gente: { ...EQUIPO, externos: [externo] } });   // 10 h × 2 × 5.000
  assert.deepEqual([v.gente.cobra, v.gente.costoExternos, v.gente.personasExternas, v.total.queda, v.total.resultado], [300000, 100000, 2, 300000, 60000]);
  assert.equal(v.filas.find(f => f.id === 'p1')!.costos.mano_obra, 100000);
  assert.equal(v.filas.reduce((s, f) => s + f.resultado, 0), v.total.resultado);
});
