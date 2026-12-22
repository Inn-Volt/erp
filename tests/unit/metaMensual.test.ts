// Tablero del mes (fase 30): meta, horas propias, próximos meses y rankings. Números inventados. Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aporteCotizado, cobradoDelMes, mesActual, proximosMeses, rankings, ventaNeta, type CotMeta } from '../../lib/metaMensual.ts';
import type { Linea, PartidaCot } from '../../lib/cotizador/tipos.ts';

const MODELO = { metaMes: 2995798, horasFacturables: 240, tarifaEquilibrio: 12482 };
const linea = (id: string, extra: Partial<Linea>): Linea => ({
  id, partidaId: 'p1', descripcion: id, categoria: 'material', unidad: 'un', cantidad: 1, costo: 0, imprevistos: 0, margen: 0,
  precio: 0, iva: 19, descuento: 0, ...extra,
});
const PARTIDAS: PartidaCot[] = [
  { id: 'p1', nombre: 'Instalación', cantidad: 1, unidad: 'global', tipo: 'instalacion' },
  { id: 'p2', nombre: 'Cargos operacionales', cantidad: 1, unidad: 'global', tipo: 'cargo' },
];
// 48 h propias, materiales $600.000 y operación 3 × $30.000: costos externos $690.000; venta neta $1.560.000.
const ITEMS = [
  linea('socios', { categoria: 'mano_obra', unidad: 'día', cantidad: 6, costo: 99856, precio: 120000, recurso: 'propio', horasPorUnidad: 8 }),
  linea('materiales', { costo: 600000, precio: 750000 }),
  linea('operacion', { partidaId: 'p2', categoria: 'operacion', cantidad: 3, costo: 30000, precio: 30000 }),
];
const cot = (id: string, extra: Partial<CotMeta> = {}): CotMeta => ({
  id, folio: 1, titulo: id, estado: 'Aprobada', total: 1856400, total_clp: 1856400, subtotal: 1560000, moneda: 'CLP', valor_uf: null,
  items: ITEMS, partidas: PARTIDAS, aceptada_at: '2026-12-03T15:00:00Z', created_at: '2026-11-25T15:00:00Z',
  trabajo_inicio: null, trabajo_estado: 'por_iniciar', ...extra,
});

test('Venta neta: la misma cuenta que «Ventas del mes»', () => {
  assert.equal(ventaNeta({ total: 1190000, total_clp: null, subtotal: 1000000 }), 1000000);
  assert.equal(ventaNeta({ total: 119, total_clp: 4500000, subtotal: 100 }), 3781513);   // en UF
  assert.equal(ventaNeta({ total: 1190000, total_clp: null, subtotal: null }), 1000000);
});

test('Aporte: lo propio no es costo externo; las cotizaciones de antes no tienen dato de horas', () => {
  assert.deepEqual(aporteCotizado(cot('a')), { venta: 1560000, costosExternos: 690000, contribucion: 870000, horasPropias: 48 });
  const antigua = cot('b', { items: [linea('mo', { categoria: 'mano_obra', cantidad: 2, costo: 50000, precio: 70000 })] });
  assert.equal(aporteCotizado(antigua).horasPropias, null);
  assert.equal(aporteCotizado(cot('c', { items: [ITEMS[1]] })).horasPropias, 0);
});

test('Este mes: lo aprobado en el mes contra la meta y las horas disponibles', () => {
  const m = mesActual({
    mes: '2026-12', modelo: MODELO, aprobadas: [
      cot('dic'),
      cot('sin-fecha', { aceptada_at: null, created_at: '2026-12-05T15:00:00Z', items: [linea('mo', { categoria: 'mano_obra', costo: 1, precio: 1 })] }),
      cot('nov', { aceptada_at: '2026-11-20T15:00:00Z' }),
    ],
  });
  assert.equal(m.trabajos, 2);
  assert.equal(m.venta, 3120000);
  assert.equal(m.contribucion, 870000 + 1560000 - 1);
  assert.equal(m.horasVendidas, 48);
  assert.equal(m.sinDato, 1);
  assert.equal(m.horasDisponibles, 240);
  assert.equal(m.cumplido, 81.1);
  assert.deepEqual([m.metaReal, m.faltaReal], [null, 0]);          // sin la fase 38 no se sabe el mínimo
});

test('Este mes contra el mínimo (sueldos reales) y contra la meta (sueldos presupuestados)', () => {
  const m = mesActual({ mes: '2026-12', modelo: { ...MODELO, metaReal: 1000000 }, aprobadas: [cot('dic')] });
  assert.deepEqual([m.contribucion, m.metaReal, m.faltaReal, m.falta], [870000, 1000000, 130000, 2125798]);
});

test('Próximos 3 meses: aprobado por fecha de inicio, pipeline ponderado en el mes siguiente, brecha en pesos y horas', () => {
  const p = proximosMeses({
    mes: '2026-12', modelo: MODELO, tasaCierre: 40,
    aprobadas: [
      cot('ene', { trabajo_inicio: '2027-01-10' }), cot('feb', { trabajo_inicio: '2027-02-01' }),
      cot('terminado', { trabajo_inicio: '2027-01-15', trabajo_estado: 'terminado' }), cot('este-mes', { trabajo_inicio: '2026-12-20' }),
    ],
    pendientes: [cot('enviada', { estado: 'Enviada' })],
  });
  assert.deepEqual(p.map(x => x.mes), ['2027-01', '2027-02', '2027-03']);
  assert.deepEqual(p.map(x => [x.aprobado, x.pipeline, x.brecha, x.horasPorVender]), [
    [870000, 348000, 1777798, 143], [870000, 0, 2125798, 171], [0, 0, 2995798, 241],
  ]);
  assert.equal(p[0].horasPipeline, 19.2);
});

test('Cobrado en el mes y lo que se aparta para el SII', () => {
  const c = cobradoDelMes({
    mes: '2026-12', ppmPct: 0.25, ivaRatioDe: () => 19 / 119,
    abonos: [{ cotizacion_id: 'a', fecha: '2026-12-02', monto: 500000 }, { cotizacion_id: 'a', fecha: '2026-12-15', monto: 300000 },
      { cotizacion_id: 'b', fecha: '2026-11-30', monto: 100000 }],
  });
  assert.deepEqual(c, { cobrado: 800000, sii: 129411 });
});

test('Rankings de los trabajos terminados', () => {
  const t = (id: string, venta: number, costoReal: number, valorHora: number | null, tipo: string, cliente: string) =>
    ({ id, folio: 1, titulo: id, venta, costoReal, valorHora, tipo, cliente });
  const r = rankings([
    t('A', 1000000, 600000, 18000, 'Electricidad', 'X'), t('B', 2000000, 1500000, null, 'Solar', 'X'), t('C', 500000, 0, 9000, 'Electricidad', 'Y'),
  ]);
  assert.deepEqual(r.porValorHora.map(x => x.id), ['A', 'C']);
  assert.deepEqual(r.porMargen.map(x => [x.id, x.margen]), [['A', 40], ['B', 25]]);
  assert.deepEqual(r.porTipo.map(g => [g.nombre, g.trabajos, g.utilidad, g.margen, g.valorHora]), [['Solar', 1, 500000, 25, null], ['Electricidad', 1, 400000, 40, 18000]]);
  assert.deepEqual(r.porCliente.map(g => [g.nombre, g.trabajos, g.venta, g.margen]), [['X', 2, 3000000, 30]]);
});
