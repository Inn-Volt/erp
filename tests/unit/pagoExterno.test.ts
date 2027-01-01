// Cuánto se le paga a alguien de afuera, por día, con boleta, contrato o factura. Números inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costoDePago, diasDePago, pagoDesdeCosto, pagosExternos } from '../../lib/cotizador/pagoExterno.ts';
import { lineasDesdeCotizacion, totalLinea } from '../../lib/anteproyecto.ts';
import type { Linea } from '../../lib/cotizador/tipos.ts';
import { PARAMETROS_VIGENTES } from '../../lib/remuneraciones.ts';

const P = { retencionPct: 16, parametros: PARAMETROS_VIGENTES };

test('Del costo de la línea a lo que recibe: boleta menos retención, factura completa', () => {
  assert.deepEqual(pagoDesdeCosto('honorarios', 100000, 2, P), { porDia: 42000, recibe: 84000, aparte: 16000, bajoMinimo: false });
  assert.deepEqual(pagoDesdeCosto('factura', 100000, 2, P), { porDia: 50000, recibe: 100000, aparte: 0, bajoMinimo: false });
  assert.equal(pagoDesdeCosto('contrato', 0, 2, P).recibe, 0);
});

test('Ida y vuelta: pagar eso por día cuesta lo mismo', () => {
  for (const forma of ['honorarios', 'contrato', 'factura'] as const) for (const porDia of [30000, 45000, 90000]) for (const dias of [1, 3, 12]) {
    const costo = costoDePago(forma, porDia, dias, P);
    assert.ok(costo >= porDia * dias);
    assert.ok(Math.abs(pagoDesdeCosto(forma, costo, dias, P).porDia - porDia) <= 2, `${forma} ${porDia} × ${dias}`);
  }
});

test('Con contrato se queda con menos que el costo, y avisa si es bajo el sueldo mínimo', () => {
  const c = pagoDesdeCosto('contrato', 180000, 3, P);
  assert.ok(c.recibe < 180000 * 0.85 && c.recibe > 180000 * 0.6 && c.recibe + c.aparte === 180000, String(c.recibe));
  assert.equal(c.bajoMinimo, false);
  assert.equal(pagoDesdeCosto('contrato', 15000, 1, P).bajoMinimo, true);
});

test('Los días salen de la cantidad, o los que se escriban', () => {
  const d = (cantidad: number, unidad: string, dias?: number) => diasDePago({ cantidad, unidad, pago: dias ? { forma: 'contrato', dias } : null });
  assert.deepEqual([d(5, 'HH'), d(5, 'Hora'), d(16, 'HH'), d(17, 'h'), d(3, 'día'), d(4, 'un'), d(5, 'HH', 2)], [1, 1, 2, 3, 3, 1, 2]);
});

test('Al aceptar, lo acordado pasa al presupuesto del trabajo sin cambiar el total', () => {
  const base = { partidaId: 'p', categoria: 'mano_obra', costo: 9000, precio: 12000, imprevistos: 0, margen: 0, iva: 19, descuento: 0, recurso: 'externo' };
  const items = [
    { ...base, id: 'boleta', descripcion: 'Ayudante', unidad: 'HH', cantidad: 10, pago: { forma: 'honorarios' } },
    { ...base, id: 'contrato', descripcion: 'Maestro', unidad: 'día', cantidad: 2, costo: 60000, pago: { forma: 'contrato' } },
    { ...base, id: 'nuestro', descripcion: 'Socio', unidad: 'HH', cantidad: 9, recurso: 'propio' },
  ] as unknown as Linea[];
  const cot = { items, partidas: [{ id: 'p', nombre: 'P', cantidad: 1, unidad: 'global' }] };
  const con = lineasDesdeCotizacion(cot, P), sin = lineasDesdeCotizacion(cot);
  for (const i of [0, 1, 2]) assert.ok(Math.abs(totalLinea(con[i]) - totalLinea(sin[i])) < 0.01);
  assert.deepEqual([con[0].cantidad, con[0].unidad, con[0].modalidad, con[0].honorarios, con[0].valor_liquido], [2, 'día', 'externo', true, 37800]);
  assert.deepEqual([con[1].modalidad, con[1].honorarios, con[1].valor_liquido], ['externo', false, 60000]);
  assert.match(con[1].nota || '', /recibe \$/);
  assert.equal(con[2].modalidad, null);
  assert.equal(new Set(con.map(l => Object.keys(l).sort().join())).size, 1);   // se insertan juntas

  const filas = pagosExternos({
    lineas: con.map(l => ({ linea: { ...l, id: `L${l.linea_id}`, clave: l.linea_id! }, presupuesto: Math.round(totalLinea(l)), gastado: l.linea_id === 'boleta' ? 90000 : 0 })),
    items, parametros: P, registros: [{ presupuesto_linea_id: 'Lboleta', costo: 45000, pagado: true }, { presupuesto_linea_id: 'Lboleta', costo: 45000, pagado: false }],
  });
  assert.deepEqual(filas.map(f => [f.clave, f.forma, f.acordado, f.registrado, f.pagado, f.porPagar]),
    [['boleta', 'honorarios', 90000, 90000, 45000, 45000], ['contrato', 'contrato', 120000, 0, 0, 0]]);
  assert.equal(filas[0].recibe, 75600);
});
