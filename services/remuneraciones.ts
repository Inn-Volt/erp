/**
 * Remuneraciones (fase 32): los valores legales (UF, UTM, sueldo mínimo, AFP, tabla del impuesto…)
 * y el costo guardado en las fichas del personal interno que usan la calculadora.
 * La cuenta está en lib/remuneraciones.ts.
 */

import { noDisponible } from '@/lib/faltaEnBase';
import { supabase } from '@/lib/supabase';
import {
  columnasEquivalentes, costoConLiquido, elegirParametros, liquidar, normalizarEntrada, PARAMETROS_VIGENTES, type ParametrosRemuneraciones,
} from '@/lib/remuneraciones';
import type { Trabajador } from '@/services/manoObra';

let pedido: Promise<{ p: ParametrosRemuneraciones; actualizados: boolean }> | null = null;

export const remuneracionesService = {
  /** Los valores legales: los guardados, o los que trae la app si son de un mes más nuevo (o si falta la fase 32). */
  parametros(fresco = false): Promise<{ p: ParametrosRemuneraciones; actualizados: boolean }> {
    if (!pedido || fresco) {
      pedido = (async () => {
        const { data, error } = await supabase.rpc('parametros_remuneraciones');
        if (error && !noDisponible(error)) throw error;
        return error ? { p: PARAMETROS_VIGENTES, actualizados: false } : elegirParametros(data);
      })().catch(e => { pedido = null; throw e; });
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
      const entrada = normalizarEntrada(t.remuneracion);
      const l = liquidar(entrada, p);
      const presupuestado = t.liquido_presupuestado ? { costo_presupuestado_mes: costoConLiquido(Number(t.liquido_presupuestado), entrada, p) } : {};
      if (l.costo_empresa_mes === Number(t.costo_empresa_mes) && l.liquido === Number(t.sueldo_liquido)
        && (presupuestado.costo_presupuestado_mes ?? 0) === Number(t.costo_presupuestado_mes || 0)) continue;
      const { error } = await supabase.from('trabajadores')
        .update({ ...columnasEquivalentes(l, t.dias_mes, p), costo_empresa_mes: l.costo_empresa_mes, ...presupuestado }).eq('id', t.id);
      if (error) throw error;
      cambiadas++;
    }
    return cambiadas;
  },
};
