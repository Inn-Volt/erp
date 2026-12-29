// Una cotización entre varios: qué cambió, cómo se junta y que todos terminen viendo lo mismo. Correr: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  alGuardarOtro, aplicar, diferencias, enTandas, iguales, juntar, lugarDe, Registro, type Cambio, type Sellado,
} from '../../lib/cotizador/enVivo.ts';
import type { CotizacionDoc, Linea } from '../../lib/cotizador/tipos.ts';

const linea = (id: string, extra: Partial<Linea> = {}): Linea => ({
  id, partidaId: 'p1', descripcion: id, categoria: 'material', unidad: 'un', cantidad: 1, costo: 100, imprevistos: 0, margen: 0,
  precio: 200, iva: 19, descuento: 0, ...extra,
}) as Linea;
const doc = (extra: Partial<CotizacionDoc> = {}): CotizacionDoc => ({
  id: 'c1', folio: 1, estado: 'Borrador', revision: 0, titulo: 'Tablero', cliente_id: 'cli', moneda: 'CLP', que_ve_cliente: 'partidas',
  descripcion_general: '', aclaraciones: '', secciones: [], items: [linea('a'), linea('b')],
  partidas: [{ id: 'p1', nombre: 'P1', cantidad: 1, unidad: 'global' }], subtotal: 0, iva: 0, total: 0, created_at: '', ...extra,
}) as CotizacionDoc;
const con = (d: CotizacionDoc, id: string, extra: Partial<Linea>) => ({ ...d, items: d.items.map(l => (l.id === id ? { ...l, ...extra } : l)) });
const ids = (d: CotizacionDoc) => d.items.map(l => l.id);

test('Un cambio es lo mínimo: el campo que cambió, y nada más', () => {
  const a = doc();
  assert.deepEqual(diferencias(a, { ...a }), []);
  assert.deepEqual(diferencias(a, { ...a, titulo: 'Otro' }), [{ k: 'c:titulo', v: 'Otro' }]);
  assert.deepEqual(diferencias(a, con(a, 'a', { cantidad: 3 })), [{ k: 'i:a:cantidad', v: 3 }]);
  assert.deepEqual(diferencias(a, { ...a, items: [a.items[0]] }).map(c => c.k), ['i:b', 'o:i']);
});

test('Vacío es vacío y el orden de las claves no cuenta (la base las reordena)', () => {
  assert.ok(iguales(null, undefined));
  assert.ok(iguales({ a: 1, b: null }, { a: 1 }));
  assert.ok(iguales({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }));
  assert.ok(!iguales([1, 2], [2, 1]));
  assert.ok(!iguales(0, null));
});

test('Lo que se manda, aplicado, deja lo mismo: cambiar, agregar, quitar y ordenar', () => {
  const a = doc({ secciones: [{ clave: 's1', tipo: 'texto', titulo: 'Uno', texto: 'x' }] });
  const b: CotizacionDoc = { ...a, titulo: 'Nuevo', valor_uf: 38000,
    items: [linea('c', { cantidad: 9 }), { ...a.items[1], descuento: 5 }],
    partidas: [{ id: 'p2', nombre: 'P2', cantidad: 2, unidad: 'un' }, ...a.partidas], secciones: [{ ...a.secciones[0], texto: 'y' }] };
  const r = aplicar(a, JSON.parse(JSON.stringify(diferencias(a, b))));
  assert.deepEqual(diferencias(r, b), []);
  assert.deepEqual(ids(r), ['c', 'b']);
  assert.equal(aplicar(a, []), a);
  assert.equal(aplicar(a, [{ k: 'i:noesta:cantidad', v: 3 }]), a, 'lo de una línea que ya no está se ignora');
});

test('Con el cliente van sus datos', () => {
  const a = doc();
  const r = aplicar(a, diferencias(a, { ...a, cliente_id: 'nuevo', clientes: { id: 'nuevo', nombre_cliente: 'Recién creado' } as CotizacionDoc['clientes'] }));
  assert.equal(r.clientes?.nombre_cliente, 'Recién creado');
});

test('Guardar cuando otro guardó antes: quedan los dos cambios', () => {
  const base = doc();
  const mia = con({ ...base, items: [...base.items, linea('mia')] }, 'a', { cantidad: 5 });
  const ajena = con({ ...base, titulo: 'De Joaquín', items: [...base.items, linea('ajena')] }, 'b', { descuento: 10 });
  const r = juntar(base, mia, ajena);
  assert.equal(r.titulo, 'De Joaquín');
  assert.equal(r.items.find(l => l.id === 'a')!.cantidad, 5);
  assert.equal(r.items.find(l => l.id === 'b')!.descuento, 10);
  assert.deepEqual([...ids(r)].sort(), ['a', 'ajena', 'b', 'mia']);
});

test('Dos cambian lo mismo a la vez: los dos equipos eligen el mismo', () => {
  const a = new Registro('aaa'), b = new Registro('bbb');
  const deA = a.sellar([{ k: 'c:titulo', v: 'A' }]), deB = b.sellar([{ k: 'c:titulo', v: 'B' }]);
  assert.deepEqual(a.recibir(deB), [{ k: 'c:titulo', v: 'B' }]);
  assert.deepEqual(b.recibir(deA), [], 'el mismo número: gana el mismo autor en los dos lados');
  // Lo que se escribe después de ver lo del otro, gana.
  assert.deepEqual(a.recibir(b.sellar([{ k: 'c:titulo', v: 'B2' }])), [{ k: 'c:titulo', v: 'B2' }]);
});

test('Quien entra tarde recibe solo lo que aún no se guarda', () => {
  const r = new Registro('aaa');
  const base = doc(), ahora = con({ ...base, titulo: 'Sin guardar' }, 'a', { cantidad: 7 });
  r.sellar([{ k: 'c:aclaraciones', v: 'ya guardado' }]);
  r.sellar(diferencias(base, ahora));
  const llega = r.resumen(base, ahora);
  assert.deepEqual(llega.map(c => c.k).sort(), ['c:titulo', 'i:a:cantidad']);
  assert.deepEqual(diferencias(aplicar(base, new Registro('bbb').recibir(llega)), ahora), []);
});

test('Al guardar otro: manda la base, y lo que no alcanzó a ver sigue mío', () => {
  const base = doc();
  const yo = new Registro('yo'), otro = new Registro('otro');
  let mia = con(base, 'a', { cantidad: 2 });
  otro.recibir(yo.sellar(diferencias(base, mia)));        // esto lo vio
  const visto = otro.visto();
  const antes = mia;
  mia = { ...mia, titulo: 'Escrito después' };
  yo.sellar(diferencias(antes, mia));                      // esto no
  // La base trae lo mío que vio (y que luego él cambió) más algo que nunca me llegó.
  const guardada = con({ ...base, aclaraciones: 'se perdió el aviso' }, 'a', { cantidad: 4 });
  const r = alGuardarOtro(yo, base, mia, guardada, visto);
  assert.equal(r.titulo, 'Escrito después');
  assert.equal(r.aclaraciones, 'se perdió el aviso');
  assert.equal(r.items[0].cantidad, 4);
});

test('Tres personas editando a la vez, con atrasos distintos, terminan viendo lo mismo', () => {
  let semilla = 7;
  const azar = (n: number) => { semilla = (semilla * 1103515245 + 12345) % 2147483648; return semilla % n; };
  for (let vuelta = 0; vuelta < 60; vuelta++) {
    const base = doc({ items: ['a', 'b', 'c', 'd'].map(x => linea(x)) });
    const mensajes: { de: number; cambios: Sellado[] }[] = [];          // en el orden en que pasan por el servidor
    const equipos = ['x', 'y', 'z'].map(u => ({ r: new Registro(u), d: base, leido: 0 }));
    const leer = (i: number) => {
      const e = equipos[i], m = mensajes[e.leido++];
      if (m && m.de !== i) e.d = aplicar(e.d, e.r.recibir(m.cambios));
    };
    for (let paso = 0; paso < 40; paso++) {
      const i = azar(3), e = equipos[i];
      if (azar(2)) { if (e.leido < mensajes.length) leer(i); continue; }
      const l = e.d.items[azar(Math.max(1, e.d.items.length))];
      const op = azar(6);
      const nuevo: CotizacionDoc = op === 0 ? { ...e.d, titulo: `t${paso}` }
        : op === 1 ? { ...e.d, items: [...e.d.items, linea(`n${vuelta}-${paso}`)] }
        : op === 2 && l ? { ...e.d, items: e.d.items.filter(x => x.id !== l.id) }
        : l ? con(e.d, l.id, op === 3 ? { cantidad: paso } : { descuento: paso }) : e.d;
      const cambios: Cambio[] = diferencias(e.d, nuevo);
      e.d = nuevo;
      if (cambios.length) mensajes.push({ de: i, cambios: JSON.parse(JSON.stringify(e.r.sellar(cambios))) });
    }
    equipos.forEach((e, i) => { while (e.leido < mensajes.length) leer(i); });
    const ver = (d: CotizacionDoc) => ({ titulo: d.titulo, items: [...d.items].sort((a, b) => a.id.localeCompare(b.id)) });
    assert.deepEqual(ver(equipos[1].d), ver(equipos[0].d), `vuelta ${vuelta}`);
    assert.deepEqual(ver(equipos[2].d), ver(equipos[0].d), `vuelta ${vuelta}`);
  }
});

test('Dónde se ve cada cambio', () => {
  assert.equal(lugarDe('i:a:cantidad'), 'i:a');
  assert.equal(lugarDe('p:p1:nombre'), 'p:p1');
  assert.equal(lugarDe('p:p1:descripcion'), 'p:p1:descripcion');
  assert.equal(lugarDe('c:contacto_id'), 'cliente');
  assert.equal(lugarDe('o:i'), null);
});

test('Lo largo se manda en varias tandas, sin perder nada', () => {
  const cambios = Array.from({ length: 10 }, (_, i) => ({ k: `c:${i}`, v: 'x'.repeat(400) }));
  const t = enTandas(cambios, 1000);
  assert.ok(t.length > 3);
  assert.deepEqual(t.flat(), cambios);
  assert.deepEqual(enTandas([]), []);
});
