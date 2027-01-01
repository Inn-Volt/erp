// La gente de un proyecto: externos por hora, por día o por todo, con días de distintas horas. Números inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costoPersona, marcarDelEquipo, conSusDias, marcarExternas, opcionesManoObra, pagoHasta, pagosExternos, partidaDe, repartirHoras, textoTramos, tramosDeHoras } from '../../lib/cotizador/gente.ts';
import { lineasDesdeCotizacion, totalLinea } from '../../lib/anteproyecto.ts';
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

test('El pago más alto que no pasa de un tope, en todas las formas', () => {
  for (const forma of ['honorarios', 'contrato', 'factura'] as const) for (const [por, paso] of [['hora', 50], ['dia', 500], ['trabajo', 1000]] as const) {
    const x = persona({ forma, por, tramos: [{ dias: 2, horas: 8 }], valor: 0 }), v = pagoHasta(x, 300000, P)!;
    const cuesta = (valor: number) => costoPersona({ ...x, valor }, P).costo;
    assert.ok(v > 0 && v % paso === 0 && cuesta(v) <= 300000 && cuesta(v + paso) > 300000, `${forma} ${por}: ${v}`);
  }
  assert.equal(pagoHasta(persona({ forma: 'contrato' }), 60000, P), null);   // bajo el mínimo
  assert.deepEqual([pagoHasta(persona({}), 0, P), pagoHasta(persona({ tramos: [] }), 90000, P), pagoHasta(persona({ personas: 0 }), 90000, P)], [null, null, null]);
});

test('Dice qué falta escribir', () => {
  const f = (x: Partial<PersonaExterna>) => costoPersona(persona(x), P).falta;
  assert.deepEqual([f({ personas: 0 }), f({ valor: 0 }), f({ tramos: [] }), f({ por: 'hora', tramos: [{ dias: 2, horas: 0 }] }), f({ por: 'trabajo', forma: 'contrato', tramos: [] }), f({})],
    ['cuántas personas son', 'cuánto se le paga', 'los días', 'las horas', 'los días', null]);
});

test('Al aceptar, cada externo reemplaza a la mano de obra que hace y lo demás queda para el equipo', () => {
  const base = { partidaId: 'p', unidad: 'HH', cantidad: 10, costo: 9000, precio: 12000, imprevistos: 0, margen: 0, iva: 19, descuento: 0 };
  const items = [
    { ...base, id: 'cable', descripcion: 'Cable', categoria: 'material' }, { ...base, id: 'mo', descripcion: 'Maestro', categoria: 'mano_obra' },
    { ...base, id: 'ayu', descripcion: 'Ayudante', categoria: 'mano_obra' }, { ...base, id: 'grua', descripcion: 'Grúa', categoria: 'servicio', recurso: 'externo' },
  ] as unknown as Linea[];
  const partidas = [{ id: 'p', nombre: 'P', cantidad: 1, unidad: 'global' }, { id: 'q', nombre: 'Q', cantidad: 1, unidad: 'global' }];
  const copiar = (externos: PersonaExterna[]) => lineasDesdeCotizacion({ items, partidas, gente: { externos } }, P);
  const costo = (ls: ReturnType<typeof copiar>, id: string) => Math.round(totalLinea(ls.find(l => l.linea_id === id)!));
  assert.deepEqual(copiar([]), lineasDesdeCotizacion({ items, partidas }));

  const gente: GenteProyecto = { externos: [persona({ id: 'ay', forma: 'honorarios', valor: 42000, partidaId: 'p', lineas: ['ayu'] })] };
  const con = copiar(gente.externos);
  assert.deepEqual(con.map(l => l.linea_id), ['cable', 'mo', 'grua', 'ay']);
  assert.equal(new Set(con.map(l => Object.keys(l).sort().join())).size, 1);   // se insertan juntas
  const ay = con[3];
  assert.deepEqual([ay.partida_id, ay.personas, ay.cantidad, ay.honorarios, ay.valor_liquido, costo(con, 'ay'), costo(con, 'mo')], ['p', 2, 20, true, 42000, 1000000, 90000]);

  // Juan hace la mitad del maestro y todo el ayudante; la otra mitad queda para el equipo.
  const mitad = copiar([persona({ id: 'j', nombre: 'Juan Pérez', personas: 1, auto: true, lineas: ['mo', 'ayu'], horas: { mo: 5 } })]);
  assert.deepEqual(mitad.map(l => [l.linea_id, l.descripcion]), [['cable', 'Cable'], ['mo', 'Maestro'], ['grua', 'Grúa'], ['j', 'Juan Pérez: Maestro, Ayudante']]);
  assert.ok(Math.abs(costo(mitad, 'mo') - 45000) < 50);
  assert.match(mitad[3].nota!, /1 día de 8 h y 1 día de 7 h/);

  // Escrito a mano: $45.000 de los $180.000 cotizados; el equipo queda con tres cuartos.
  const aMano = copiar([persona({ id: 'x', personas: 1, por: 'trabajo', valor: 45000, lineas: null })]);
  assert.ok(Math.abs(costo(aMano, 'mo') + costo(aMano, 'ayu') - 135000) < 100);
  assert.deepEqual(copiar([persona({ id: 'x', lineas: null })]).map(l => l.linea_id), ['cable', 'grua', 'x']);   // cuesta más que lo cotizado

  const filas = pagosExternos({
    lineas: con.map(l => ({ linea: { ...l, id: `L${l.linea_id}`, clave: l.linea_id! }, presupuesto: Math.round(totalLinea(l)), gastado: l.linea_id === 'ay' ? 100000 : 0 })),
    gente, parametros: P, registros: [{ presupuesto_linea_id: 'Lay', costo: 50000, pagado: true }, { presupuesto_linea_id: 'Lay', costo: 50000, pagado: false }],
  });
  assert.deepEqual(filas.map(f => [f.clave, f.personas, f.recibe, f.registrado, f.pagado, f.porPagar]), [['ay', 2, 840000, 100000, 50000, 50000]]);
  assert.match(filas[0].detalle, /Boleta de honorarios · \$42\.000 por día · 4 días de 3 h y 6 días de 5 h/);
});

test('Lo que hace un externo pasa a «Horas externas» en su línea, y se puede devolver al equipo', () => {
  const l = (id: string, categoria: string, unidad = 'HH') => ({ id, categoria, unidad, recurso: 'propio' }) as Linea;
  const ls = [l('a', 'mano_obra'), l('b', 'mano_obra', 'día'), l('s', 'servicio')];
  const m = marcarExternas(ls, { externos: [persona({ lineas: ['b', 's'] }), persona({ id: 'z', lineas: null })] });
  assert.deepEqual(m.map(x => x.recurso), ['propio', 'externo', 'propio']);
  assert.deepEqual(marcarExternas(m, null), m);
  assert.deepEqual(marcarDelEquipo(m, ['b']).map(x => [x.recurso, x.horasPorUnidad]), [['propio', undefined], ['propio', 8], ['propio', undefined]]);
});

test('Las horas salen de lo que hace cada uno: entero, a medias, con horas escritas y con extras', () => {
  const ls = [['a', 10, 'HH'], ['b', 6, 'HH'], ['pt', 3, 'punto']].map(([id, cantidad, unidad]) => ({ id, cantidad, unidad, categoria: 'mano_obra', recurso: 'propio' }) as Linea);
  const de = (id: string, x: Partial<PersonaExterna> = {}) => persona({ id, personas: 1, auto: true, ...x });
  const ver = (...xs: PersonaExterna[]) => { const r = repartirHoras(xs, ls); return [conSusDias(xs, r).map(x => textoTramos(x.tramos)), Object.fromEntries(r.equipo)]; };
  assert.deepEqual(ver(de('juan', { lineas: ['a', 'b'] })), [['2 días de 8 h'], { a: 0, b: 0 }]);
  assert.deepEqual(ver(de('juan', { lineas: ['a'], extra: 2 }), de('mario', { lineas: ['a'] })), [['1 día de 7 h', '1 día de 5 h'], { a: 0 }]);   // la mitad cada uno
  assert.deepEqual(ver(de('juan', { lineas: ['a'], horas: { a: 3 } }), de('mario', { lineas: ['a'] })), [['1 día de 3 h', '1 día de 7 h'], { a: 0 }]);
  assert.deepEqual(ver(de('juan', { lineas: ['a'], horas: { a: 5 } })), [['1 día de 5 h'], { a: 0.5 }]);   // la otra mitad, el equipo
  assert.deepEqual(ver(de('juan', { lineas: ['a'], personas: 2 })), [['1 día de 5 h'], { a: 0 }]);
  assert.deepEqual(ver(de('juan', { lineas: ['a'], auto: false })), [['4 días de 3 h y 6 días de 5 h'], { a: 0 }]);   // días a mano
  assert.deepEqual(ver(de('juan', { lineas: ['pt'] }), de('mario', { lineas: ['pt'], horas: { pt: 4 } })), [['', '1 día de 4 h'], { pt: 0 }]);
  assert.deepEqual(ver(de('juan', { lineas: ['borrada'] })), [['4 días de 3 h y 6 días de 5 h'], {}]);
  // La línea es externa solo si el equipo no hace nada de ella.
  const marca = (horas?: Record<string, number>, lineas = ls) => marcarExternas(lineas, { externos: [de('juan', { lineas: ['a'], horas })] });
  assert.deepEqual([marca()[0].recurso, marca({ a: 5 })[0].recurso, marca({ a: 5 }, marca())[0].recurso], ['externo', 'propio', 'propio']);
});

test('Elegir la mano de obra: por partida, o junta si se repite en varias', () => {
  const mo = (id: string, descripcion: string, partidaId: string, cantidad: number, unidad = 'HH') => ({ linea: { id, descripcion, cantidad, unidad } as Linea, partidaId, partida: partidaId.toUpperCase(), costo: cantidad * 8000, venta: 0 });
  const os = opcionesManoObra([mo('1', 'Ayudante', 'a', 28), mo('2', 'Maestro', 'a', 2, 'día'), mo('3', 'ayudante ', 'b', 5)]);
  assert.deepEqual(os.map(x => [x.nombre, x.partida, x.horas, x.costo]), [['Ayudante', null, 33, 264000], ['Ayudante', 'A', 28, 224000], ['Maestro', 'A', 16, 16000], ['ayudante', 'B', 5, 40000]]);
  assert.deepEqual([tramosDeHoras(28), tramosDeHoras(16), tramosDeHoras(5), tramosDeHoras(0)], [[{ dias: 3, horas: 8 }, { dias: 1, horas: 4 }], [{ dias: 2, horas: 8 }], [{ dias: 1, horas: 5 }], []]);
});

test('La partida: la elegida, la única que hay, o todo el proyecto', () => {
  const a = { id: 'a' }, b = { id: 'b' }, cargo = { id: 'c', tipo: 'cargo' as const };
  assert.deepEqual([partidaDe('b', [a, b]), partidaDe(null, [a, b]), partidaDe(null, [a, cargo]), partidaDe('borrada', [a, b])], ['b', null, 'a', null]);
});
