/**
 * Quién hace la mano de obra de una cotización y, si no es el equipo, lo que cuesta de verdad según cómo se le paga:
 *   · honorarios: el líquido ÷ (1 − retención), porque la empresa paga la retención al SII;
 *   · contrato: un contrato a plazo fijo por esos días. El líquido del día se lleva a un mes de trabajo, se
 *     le suman cotizaciones y aportes (lib/remuneraciones.ts) y las vacaciones proporcionales;
 *   · factura: lo que cobra, neto.
 * Sin React ni Supabase (pruebas: tests/unit/quienHace.test.ts).
 */

import { costoExterno } from '@/lib/manoObra';
import { costoConLiquido, diasEfectivos, ENTRADA_VACIA, type ParametrosRemuneraciones } from '@/lib/remuneraciones';
import { sinCobro } from './calculo';
import type { Linea, PartidaCot } from './tipos';

export type FormaPago = 'honorarios' | 'contrato' | 'factura';

/** Días de trabajo de un mes de lunes a viernes. */
const DIAS_MES = 22;
const n = (v: unknown) => Number(v) || 0;

/** Lo que cuesta en total, en pesos. `monto`: el líquido total (honorarios), el líquido por día (contrato) o el neto total (factura). */
export function costoTercero(o: { forma: FormaPago; monto: number; dias: number; retencionPct: number; parametros: ParametrosRemuneraciones }): number {
  const monto = Math.max(n(o.monto), 0);
  if (!monto) return 0;
  if (o.forma === 'honorarios') return costoExterno(monto, true, o.retencionPct);
  if (o.forma === 'factura') return Math.round(monto);
  const mes = costoConLiquido(monto * DIAS_MES, { ...ENTRADA_VACIA, contrato: 'plazo_fijo' }, o.parametros);
  return Math.round((mes / diasEfectivos(DIAS_MES, true)) * Math.max(n(o.dias), 0));
}

/** Las líneas de mano de obra y servicios que se cobran: de ellas hay que saber quién las hace. */
export function lineasDeTrabajo(lineas: Linea[], partidas: PartidaCot[]): Linea[] {
  const cargos = new Set(partidas.filter(p => p.tipo === 'cargo').map(p => p.id));
  return lineas.filter(l => (l.categoria === 'mano_obra' || l.categoria === 'servicio') && !l.cargo && !cargos.has(l.partidaId || '') && !sinCobro(l));
}
