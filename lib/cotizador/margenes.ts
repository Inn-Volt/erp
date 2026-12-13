/**
 * Márgenes por proyecto (fase 27): la utilidad se decide en cada cotización (varía según el cliente),
 * no en la configuración. La cotización guarda su «utilidad del proyecto» por tipo (material, mano de
 * obra, servicio, operación); con ella entra todo lo nuevo, también lo del catálogo, que trae su costo
 * y toma la utilidad del proyecto (sin quedar «ajustado aquí»). Después se cambia por partida o por
 * ítem. La de Ajustes (Utilidad) queda solo como punto de partida de una cotización nueva sin cliente
 * conocido. Todo es margen sobre el precio: precio = costo ÷ (1 − utilidad).
 * Sin React ni Supabase (pruebas: tests/unit/margenes.test.ts).
 */

import type { CategoriaItem } from '@/types';
import type { Linea } from './tipos';
import { utilidadesDe, type UtilidadPorTipo } from './utilidad';

export type UtilidadesProyecto = Record<CategoriaItem, number>;

/** Los tipos de trabajo (los mismos de las categorías de la Calculadora HH, para que los análisis calcen). */
export const TIPOS_TRABAJO = ['Electricidad', 'Solar', 'Electromovilidad', 'CCTV y acceso', 'Redes', 'Domótica', 'Pantallas LED', 'Software', 'Otro'] as const;

/** La utilidad del proyecto por tipo: la de la cotización o, si aún no tiene, la de Ajustes (o la de siempre). */
export function utilidadesDelProyecto(proyecto: UtilidadPorTipo | null | undefined, ajustes: UtilidadPorTipo | null | undefined): UtilidadesProyecto {
  return utilidadesDe(proyecto && Object.keys(proyecto).length ? proyecto : ajustes);
}

/** La ganancia (lo que se suma al costo) que deja esa utilidad después del descuento de la línea. */
export function gananciaParaUtilidad(u: number, descuento?: number | null) {
  const x = Math.min(Math.max(u, 0), 95) / 100;
  const dto = Math.min(Math.max(descuento || 0, 0), 99.9) / 100;
  return (1 / ((1 - x) * (1 - dto)) - 1) * 100;
}

const conCosto = (l: Linea) => (l.costo || 0) > 0;

/**
 * Lo nuevo con la utilidad del proyecto. Lo del catálogo con costo entra con ese costo y la utilidad
 * de su tipo (sin costo queda el precio de la biblioteca); lo de fuera sin utilidad toma la de su tipo.
 * Un cargo operacional (% o monto tal cual) no se toca.
 */
export function conUtilidadDelProyecto(lineas: Linea[], u: UtilidadesProyecto): Linea[] {
  return lineas.map(l => {
    if (l.cargo) return l;
    if (!l.fuera && l.itemId) {
      return conCosto(l) ? { ...l, fuera: true, ajustada: false, ganancia: gananciaParaUtilidad(u[l.categoria] ?? 25, l.descuento) } : l;
    }
    if (l.fuera && (l.ganancia === null || l.ganancia === undefined)) return { ...l, ganancia: gananciaParaUtilidad(u[l.categoria] ?? 25, l.descuento) };
    return l;
  });
}

/** Toda la cotización con la utilidad del proyecto (menos los cargos operacionales y lo que no tiene costo). */
export function aplicarUtilidadDelProyecto(lineas: Linea[], u: UtilidadesProyecto, esCargo: (l: Linea) => boolean): Linea[] {
  return lineas.map(l => (l.cargo || esCargo(l) || !conCosto(l) ? l : {
    ...l, fuera: true, ajustada: l.fuera ? l.ajustada : false, ganancia: gananciaParaUtilidad(u[l.categoria] ?? 25, l.descuento),
  }));
}
