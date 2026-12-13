/**
 * Remuneraciones (fase 32): los valores legales (UF, UTM, sueldo mínimo, AFP, tabla del impuesto…)
 * y el costo guardado en las fichas del personal interno que usan la calculadora.
 * La cuenta está en lib/remuneraciones.ts.
 */

import { supabase } from '@/lib/supabase';
import {
  columnasEquivalentes, elegirParametros, liquidar, normalizarEntrada, PARAMETROS_VIGENTES, type ParametrosRemuneraciones,
} from '@/lib/remuneraciones';
import type { Trabajador } from '@/services/manoObra';

let pedido: Promise<{ p: ParametrosRemuneraciones; actualizados: boolean }> | null = null;

export const remuneracionesService = {
  /** Los valores legales: los guardados, o los que trae la app si son de un mes más nuevo (o si falta la fase 32). */
  parametros(fresco = false): Promise<{ p: ParametrosRemuneraciones; actualizados: boolean }> {
    if (!pedido || fresco) {
      pedido = (async () => {
        const { data, error } = await supabase.rpc('parametros_remuneraciones');
        return error ? { p: PARAMETROS_VIGENTES, actualizados: false } : elegirParametros(data);
      })().catch(() => ({ p: PARAMETROS_VIGENTES, actualizados: false }));
    }
    return pedido;
  },

  async guardarParametros(p: ParametrosRemuneraciones) {
    const { error } = await supabase.rpc('guardar_parametros_remuneraciones', { p });
    if (error) throw error;
    pedido = Promise.resolve({ p, actualizados: false });
  },

  /** Vuelve a calcular el costo de las fichas con calculadora (al cambiar los valores legales). Devuelve cuántas cambiaron. */
  async recalcularFichas(fichas: Trabajador[], p: ParametrosRemuneraciones): Promise<number> {
    let cambiadas = 0;
    for (const t of fichas) {
      if (t.tipo !== 'interno' || !t.remuneracion) continue;
      const l = liquidar(normalizarEntrada(t.remuneracion), p);
      if (l.costo_empresa_mes === Number(t.costo_empresa_mes) && l.liquido === Number(t.sueldo_liquido)) continue;
      const { error } = await supabase.from('trabajadores')
        .update({ ...columnasEquivalentes(l, t.dias_mes, p), costo_empresa_mes: l.costo_empresa_mes }).eq('id', t.id);
      if (error) throw error;
      cambiadas++;
    }
    return cambiadas;
  },
};
