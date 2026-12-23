import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barraCelular, CONFIGURACION, CREAR, MENU, PERMISOS_CONFIGURACION, ubicacionDe, visibles } from '@/lib/menu';
import { incluyeAlguno, permisosDeRuta, PLANTILLAS_BASE } from '@/lib/permisos';

const opciones = [...MENU, ...CONFIGURACION].flatMap(g => g.items);
const como = (rol: string) => (claves: string[]) => incluyeAlguno(PLANTILLAS_BASE[rol], claves);
const etiquetas = (rol: string) => visibles(MENU, como(rol)).flatMap(g => g.items).map(o => o.label);

test('cada opción del menú pide lo mismo que su pantalla', () => {
  for (const o of opciones) {
    const ruta = permisosDeRuta(o.href);
    if (!o.permisos) { assert.equal(ruta, null, o.href); continue; }
    assert.ok(ruta, `${o.href} no está en PERMISO_DE_RUTA`);
    for (const p of o.permisos) assert.ok(ruta.includes(p), `${o.href}: con ${p} se ve en el menú, pero la pantalla no abre`);
  }
});

test('la portada de Configuración abre con el permiso de cualquiera de sus fichas', () => {
  assert.deepEqual([...PERMISOS_CONFIGURACION].sort(), [...permisosDeRuta('/configuracion')!].sort());
});

test('el menú no repite direcciones y queda en 16 opciones para el administrador', () => {
  const hrefs = opciones.map(o => o.href);
  assert.equal(new Set(hrefs).size, hrefs.length);
  assert.equal(etiquetas('admin').length, 16);
});

test('cada rol ve solo lo suyo', () => {
  const tecnico = etiquetas('tecnico');
  for (const no of ['Resultados', 'Cobranza', 'Finanzas del mes']) assert.ok(!tecnico.includes(no), no);
  for (const si of ['Inicio', 'Agenda', 'Trabajos', 'Informes', 'Gastos']) assert.ok(tecnico.includes(si), si);
  assert.deepEqual(visibles(CONFIGURACION, como('tecnico')).flatMap(g => g.items).map(o => o.label), ['Biblioteca de precios']);
});

test('dónde se está: la opción más precisa, su grupo y la ficha de Configuración', () => {
  const en = (r: string) => { const u = ubicacionDe(r); return u && [u.grupo, u.opcion.label, u.ficha?.label ?? null]; };
  assert.deepEqual(en('/cotizador'), ['Ventas', 'Cotizaciones', null]);
  assert.deepEqual(en('/cotizador/historial'), ['Ventas', 'Cotizaciones', null]);
  assert.deepEqual(en('/cotizador/plantillas'), ['', 'Configuración', 'Plantillas de cotización']);
  assert.deepEqual(en('/visita/abc'), ['Ventas', 'Agenda', null]);
  assert.deepEqual(en('/trabajos/abc'), ['Trabajos', 'Trabajos', null]);
  assert.deepEqual(en('/configuracion'), ['', 'Configuración', null]);
  assert.deepEqual(en('/biblioteca'), ['', 'Configuración', 'Biblioteca de precios']);
  assert.equal(ubicacionDe('/mi-cuenta'), null);
});

test('la barra del celular siempre trae Inicio y dos accesos que la persona puede abrir', () => {
  for (const rol of Object.keys(PLANTILLAS_BASE)) {
    const b = barraCelular(como(rol));
    assert.equal(b[0].href, '/inicio');
    assert.equal(b.length, 3, rol);
  }
  assert.deepEqual(barraCelular(como('admin')).map(o => o.label), ['Inicio', 'Agenda', 'Trabajos']);
  assert.deepEqual(barraCelular(() => false).map(o => o.label), ['Inicio', 'Tareas']);
});

test('lo que se crea lleva a una pantalla que la persona puede abrir', () => {
  for (const a of CREAR) {
    const ruta = permisosDeRuta(a.href.split('?')[0]);
    if (ruta && a.permisos.length) assert.ok(a.permisos.some(p => ruta.includes(p)) || ['agenda.gestionar', 'clientes.crear', 'solicitudes.crear'].some(p => a.permisos.includes(p)), a.titulo);
  }
  assert.equal(CREAR.filter(a => a.principal).length, 6);
});
