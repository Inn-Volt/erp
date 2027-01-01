// La gente de un proyecto: externos por hora, por día o por todo, con días de distintas horas. Números inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costoPersona, horasEquipo, LINEA_EQUIPO, pagosExternos, partidaDe, textoTramos } from '../../lib/cotizador/gente.ts';
import { lineasDesdeCotizacion, totalLinea } from '../../lib/anteproyecto.ts';
import { horasPropiasCotizadas } from '../../lib/horaPropia.ts';
import type { GenteProyecto, Linea, PersonaExterna } from '../../lib/cotizador/tipos.ts';
import { PARAMETROS_VIGENTES } from '../../lib/remuneraciones.ts';

const P = { retencionPct: 16, parametros: PARAMETROS_VIGENTES };
// 10 días: 4 de 3 h y 6 de 5 h = 42 h.
const DIAS = [{ dias: 4, horas: 3 }, { dias: 6, horas: 5 }];
const persona = (x: Partial<PersonaExterna> = {}): PersonaExterna => ({ id: 'x', nombre: 'Ayudante', personas: 2, forma: 'factura', por: 'dia', valor: 30000, tramos: DIAS, ...x });

test('Días de distintas horas: por hora, por día o por todo el trabajo', () => {
  const c = (x: Partial<PersonaExterna>) => costoPersona(persona(x), P);
  assert.deepEqual([c({}).dias, c({}).horas, c({}).recibe, c({}).costo], [10, 42, 600000, 600000]);
  assert.equal(c({ por: 'hora', valor: 5000 }).recibe, 420000);
  assert.equal(c({ por: 'trabajo', valor: 250000 }).recibe, 500000);
  assert.equal(c({ por: 'trabajo', valor: 250000, tramos: [] }).recibe, 500000);
  assert.equal(textoTramos(DIAS), '4 días de 3 h y 6 días de 5 h');
});

test('Lo que cuesta según cómo se le paga', () => {
  const b = costoPersona(persona({ forma: 'honorarios', personas: 1, valor: 84000, tramos: [{ dias: 1, horas: 8 }] }), P);
  assert.deepEqual([b.recibe, b.aparte, b.costo], [84000, 16000, 100000]);
  const c = costoPersona(persona({ forma: 'contrato' }), P);
  assert.ok(c.costo > 600000 * 1.15 && c.costo < 600000 * 1.7 && c.recibe + c.aparte === c.costo, String(c.costo));
});

test('El mínimo del contrato se mira según las horas del día', () => {
  const bajo = (valor: number, horas: number) => costoPersona(persona({ forma: 'contrato', valor, tramos: [{ dias: 5, horas }] }), P).bajoMinimo;
  assert.deepEqual([bajo(12000, 8), bajo(12000, 3), bajo(40000, 8)], [true, false, false]);
});

test('Dice qué falta escribir', () => {
  const f = (x: Partial<PersonaExterna>) => costoPersona(persona(x), P).falta;
  assert.deepEqual([f({ personas: 0 }), f({ valor: 0 }), f({ tramos: [] }), f({ por: 'hora', tramos: [{ dias: 2, horas: 0 }] }), f({ por: 'trabajo', forma: 'contrato', tramos: [] }), f({})],
    ['cuántas personas son', 'cuánto se le paga', 'los días', 'las horas', 'los días', null]);
});

test('Al aceptar, la gente reemplaza a la mano de obra cotizada en el presupuesto del trabajo', () => {
  const base = { partidaId: 'p', unidad: 'HH', cantidad: 10, costo: 9000, precio: 12000, imprevistos: 0, margen: 0, iva: 19, descuento: 0 };
  const items = [
    { ...base, id: 'cable', descripcion: 'Cable', categoria: 'material' }, { ...base, id: 'mo', descripcion: 'Maestro', categoria: 'mano_obra' },
    { ...base, id: 'grua', descripcion: 'Grúa', categoria: 'servicio', recurso: 'externo' },
  ] as unknown as Linea[];
  const partidas = [{ id: 'p', nombre: 'P', cantidad: 1, unidad: 'global' }, { id: 'q', nombre: 'Q', cantidad: 1, unidad: 'global' }];
  const gente: GenteProyecto = {
    externos: [persona({ id: 'ay', forma: 'honorarios', valor: 42000, partidaId: 'q' }), persona({ id: 'el', nombre: 'Eléctrico', personas: 1, forma: 'contrato', valor: 50000 })],
    equipo: { personas: 2, tramos: DIAS, valorHora: 10000 },
  };
  assert.deepEqual(lineasDesdeCotizacion({ items, partidas, gente: null }, P).map(l => l.linea_id), ['cable', 'mo', 'grua']);
  const con = lineasDesdeCotizacion({ items, partidas, gente }, P);
  assert.deepEqual(con.map(l => l.linea_id), ['cable', 'grua', 'ay', 'el', LINEA_EQUIPO]);
  assert.equal(new Set(con.map(l => Object.keys(l).sort().join())).size, 1);   // se insertan juntas
  const [, , ay, el, eq] = con;
  assert.deepEqual([ay.partida_id, ay.personas, ay.cantidad, ay.honorarios, ay.valor_liquido, Math.round(totalLinea(ay))], ['q', 2, 20, true, 42000, 1000000]);
  assert.deepEqual([el.partida_id, el.cantidad, el.honorarios, Math.round(totalLinea(el))], [null, 10, false, costoPersona(gente.externos[1], P).costo]);
  assert.deepEqual([eq.cantidad, eq.modalidad, Math.round(totalLinea(eq))], [20, null, 840000]);
  assert.deepEqual([horasEquipo(gente.equipo), horasPropiasCotizadas(items, gente), horasPropiasCotizadas(items, null)], [84, 84, 0]);

  const filas = pagosExternos({
    lineas: con.map(l => ({ linea: { ...l, id: `L${l.linea_id}`, clave: l.linea_id! }, presupuesto: Math.round(totalLinea(l)), gastado: l.linea_id === 'ay' ? 100000 : 0 })),
    gente, parametros: P, registros: [{ presupuesto_linea_id: 'Lay', costo: 50000, pagado: true }, { presupuesto_linea_id: 'Lay', costo: 50000, pagado: false }],
  });
  assert.deepEqual(filas.map(f => [f.clave, f.personas, f.recibe, f.registrado, f.pagado, f.porPagar]), [['ay', 2, 840000, 100000, 50000, 50000], ['el', 1, 500000, 0, 0, 0]]);
  assert.match(filas[0].detalle, /Boleta de honorarios · \$42\.000 por día · 4 días de 3 h y 6 días de 5 h/);
});

test('La partida: la elegida, la única que hay, o todo el proyecto', () => {
  const a = { id: 'a' }, b = { id: 'b' }, cargo = { id: 'c', tipo: 'cargo' as const };
  assert.deepEqual([partidaDe('b', [a, b]), partidaDe(null, [a, b]), partidaDe(null, [a, cargo]), partidaDe('borrada', [a, b])], ['b', null, 'a', null]);
});
