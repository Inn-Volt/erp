/**
 * Costos de la empresa (fase 26): el modelo (tarifa de equilibrio, meta del mes) y sus parámetros.
 *   · modelo(): lo que calcula la base sin mostrar sueldos (para quien cotiza, el tablero, HH…).
 *   · equipoParaCotizar(): el costo del día de cada persona, sin sueldos (para la cuadrilla).
 *   · parametros(): las horas facturables por omisión, la operación por día y los gastos fijos.
 * La lógica está en lib/costosEmpresa.ts.
 */

import { supabase } from '@/lib/supabase';
import { HORAS_FACTURABLES_POR_OMISION, OPERACION_DIA_POR_OMISION, type GastoFijo } from '@/lib/costosEmpresa';

export interface ModeloBD {
  personas: number; horasFacturables: number; costoEquipo: number; gastosFijos: number; metaMes: number;
  /** null = sin personas facturables o sin horas. */
  tarifaEquilibrio: number | null;
  operacionDia: number;
}

export interface PersonaParaCotizar {
  id: string; tipo: 'interno' | 'externo'; nombre: string; oficio: string | null; usuario_id: string | null;
  facturable: boolean; horas_dia: number;
  /** Lo propio facturable a tarifa de equilibrio × horas del día; lo demás, su costo real del día. */
  costo_dia: number | null;
}

export interface ParametrosCostos { horasFacturables: number; operacionDia: number; gastos: GastoFijo[] }

const num = (v: unknown) => Number(v) || 0;

let pedidoModelo: Promise<ModeloBD | null> | null = null;

export const costosEmpresaService = {
  /** El modelo sin sueldos (null sin la fase 26 o sin permiso). Se pide una vez por sesión; `fresco` lo vuelve a pedir. */
  modelo(fresco = false): Promise<ModeloBD | null> {
    if (!pedidoModelo || fresco) {
      pedidoModelo = (async () => {
        const { data, error } = await supabase.rpc('modelo_costos');
        const m = (data as Record<string, unknown>[] | null)?.[0];
        if (error || !m) return null;
        return {
          personas: num(m.personas), horasFacturables: num(m.horas_facturables), costoEquipo: num(m.costo_equipo),
          gastosFijos: num(m.gastos_fijos), metaMes: num(m.meta_mes),
          tarifaEquilibrio: m.tarifa_equilibrio === null || m.tarifa_equilibrio === undefined ? null : num(m.tarifa_equilibrio),
          operacionDia: num(m.operacion_dia) || OPERACION_DIA_POR_OMISION,
        };
      })().catch(() => null);
    }
    return pedidoModelo;
  },

  async equipoParaCotizar(): Promise<PersonaParaCotizar[]> {
    const { data, error } = await supabase.rpc('equipo_para_cotizar');
    if (error) return [];
    return ((data || []) as PersonaParaCotizar[]).map(p => ({
      ...p, horas_dia: num(p.horas_dia), costo_dia: p.costo_dia === null ? null : num(p.costo_dia),
    }));
  },

  async parametros(): Promise<ParametrosCostos> {
    const { data } = await supabase.from('ajustes_cotizacion').select('estructura_costos').eq('id', 1).maybeSingle();
    const e = (data as { estructura_costos?: { gastos?: GastoFijo[]; horas_facturables?: number; operacion_dia?: number } | null } | null)?.estructura_costos;
    return {
      horasFacturables: num(e?.horas_facturables) || HORAS_FACTURABLES_POR_OMISION,
      operacionDia: num(e?.operacion_dia) || OPERACION_DIA_POR_OMISION,
      gastos: Array.isArray(e?.gastos)
        ? e!.gastos!.map(g => ({ nombre: String(g.nombre || ''), monto: num(g.monto), ...(g.moneda === 'UF' ? { moneda: 'UF' as const } : {}) }))
        : [],
    };
  },

  async guardarParametros(horasFacturables: number, operacionDia: number) {
    const { error } = await supabase.rpc('guardar_parametros_costos', { p_horas_facturables: horasFacturables, p_operacion_dia: operacionDia });
    if (error) throw error;
    pedidoModelo = null;
  },
};
