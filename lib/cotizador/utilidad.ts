/**
 * Utilidad: un solo número para ponerle precio a las cosas.
 *
 *   Utilidad % = de lo que paga el cliente (neto), qué parte queda para InnVolt.
 *   precio = costo ÷ (1 − utilidad)        ej. costo 60.000 con 30 % → 85.714
 *
 * Por dentro, una línea guarda su «ganancia» (lo que se suma al costo: 85.714 = 60.000 × 1,4286),
 * que es lo mismo dicho de otra forma; en pantalla solo se ve la utilidad.
 *
 * La utilidad mínima sale de los gastos fijos: si los gastos fijos del mes son el 20 % de lo que
 * se vende, cada cotización necesita 20 % solo para pagarlos, más la ganancia que se quiera.
 */

import type { CategoriaItem } from '@/types';

export const TIPOS: { clave: CategoriaItem; nombre: string }[] = [
  { clave: 'material', nombre: 'Material' }, { clave: 'mano_obra', nombre: 'Mano de obra' },
  { clave: 'servicio', nombre: 'Servicio' }, { clave: 'operacion', nombre: 'Operación' },
];

/** Las de siempre (equivalen a las ganancias 33 / 92 / 41 / 41 % que se usaban). */
export const UTILIDAD_POR_OMISION: Record<CategoriaItem, number> = { material: 25, mano_obra: 48, servicio: 29, operacion: 29 };
const TOPE = 95;

export const gananciaDesdeUtilidad = (u: number) => {
  const x = Math.min(Math.max(u, 0), TOPE) / 100;
  return (1 / (1 - x) - 1) * 100;
};
export const utilidadDesdeGanancia = (g: number | null | undefined) =>
  g === null || g === undefined || g <= -100 ? 0 : (1 - 1 / (1 + g / 100)) * 100;
export const precioConUtilidad = (costo: number, u: number) => costo / (1 - Math.min(Math.max(u, 0), TOPE) / 100);

/** Un gasto fijo del mes; `moneda` 'UF' (fase 32) = el monto está en UF (sin moneda = pesos). */
export interface GastoFijo { nombre: string; monto: number; moneda?: 'CLP' | 'UF' }
export interface EstructuraCostos { gastos: GastoFijo[]; ventas_mensuales: number; ganancia_deseada: number }

/** El gasto en pesos: los en UF con la UF que se indique (sin UF, $0 para no inventar un valor). */
export function montoGastoCLP(g: GastoFijo, uf?: number | null): number {
  const m = Number(g.monto) || 0;
  if (g.moneda !== 'UF') return m;
  const v = Number(uf) || 0;
  return v > 0 ? Math.round(m * v) : 0;
}

/** El total de los gastos fijos en pesos. */
export const totalGastosFijos = (gastos: GastoFijo[] | null | undefined, uf?: number | null) =>
  Math.round((gastos || []).reduce((s, g) => s + montoGastoCLP(g, uf), 0));
export type UtilidadPorTipo = Partial<Record<CategoriaItem, number>>;

export const GASTOS_SUGERIDOS = [
  'Sueldos fijos (administración y técnicos que no se cobran como mano de obra)', 'Leyes sociales e imposiciones',
  'Arriendo de oficina o bodega', 'Luz', 'Agua', 'Internet y teléfonos', 'Vehículos: cuotas, combustible y mantención',
  'Contador y trámites', 'Seguros', 'Herramientas y su desgaste', 'Software y suscripciones', 'Publicidad', 'Otros',
];

export function recomendacion(e: EstructuraCostos, uf?: number | null) {
  const gastos = totalGastosFijos(e.gastos, uf);
  const ventas = Number(e.ventas_mensuales) || 0;
  const pctGastos = ventas > 0 ? (gastos / ventas) * 100 : null;
  const recomendada = pctGastos === null ? null : Math.min(pctGastos + (Number(e.ganancia_deseada) || 0), TOPE);
  return { gastos, ventas, pctGastos, recomendada };
}

/** La utilidad por omisión de cada tipo (la guardada o la de siempre). */
export function utilidadesDe(guardadas: UtilidadPorTipo | null | undefined): Record<CategoriaItem, number> {
  const out = { ...UTILIDAD_POR_OMISION };
  for (const t of TIPOS) {
    const v = guardadas?.[t.clave];
    if (typeof v === 'number' && Number.isFinite(v)) out[t.clave] = Math.min(Math.max(v, 0), TOPE);
  }
  return out;
}

/** La ganancia (lo que se suma al costo) con que entra algo nuevo de ese tipo. */
export const gananciaPorOmision = (guardadas: UtilidadPorTipo | null | undefined, tipo: CategoriaItem) =>
  gananciaDesdeUtilidad(utilidadesDe(guardadas)[tipo] ?? 25);

/**
 * Imprevistos (fase 18, columna `imprevistos_por_tipo`): InnVolt NO trabaja con imprevistos, solo con
 * la utilidad (decisión de nov. 2026). La columna queda en la base pero no se usa: lo nuevo entra
 * siempre con 0 y el editor se los quita a un borrador. Solo los conserva lo ya enviado de antes.
 */
export type ImprevistosPorTipo = Partial<Record<CategoriaItem, number>>;
