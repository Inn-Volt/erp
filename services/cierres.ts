/**
 * Cierre del trabajo (fase 29): la foto guardada al terminar, su causa y lo aprendido, y lo aprendido
 * de los últimos cierres de un tipo de trabajo (para la próxima cotización). La cuenta está en
 * lib/horaPropia.ts.
 */

import { supabase } from '@/lib/supabase';
import { leerTodo } from '@/lib/leerTodo';
import { aprendizaje, type Aprendizaje, type CausaCierre, type ResumenCierre } from '@/lib/horaPropia';
import { utilidadesDelProyecto } from '@/lib/cotizador/margenes';
import type { UtilidadPorTipo } from '@/lib/cotizador/utilidad';

export interface CierreTrabajo {
  cotizacion_id: string; fecha: string; resumen: Partial<ResumenCierre>; causa: CausaCierre | null; aprendizaje: string | null;
  created_at: string; updated_at: string;
}

export const cierresService = {
  /** La utilidad de mano de obra del proyecto (fase 27; si no la tiene, la de los ajustes), para la hora mínima. */
  async utilidadManoObra(cotId: string, conFase27: boolean): Promise<number> {
    const aj = await supabase.from('ajustes_cotizacion').select('utilidad_por_tipo').eq('id', 1).maybeSingle();
    let proyecto: UtilidadPorTipo | null = null;
    if (conFase27) {
      const c = await supabase.from('cotizaciones').select('utilidades').eq('id', cotId).maybeSingle();
      proyecto = ((c.data as { utilidades?: UtilidadPorTipo | null } | null)?.utilidades) ?? null;
    }
    return utilidadesDelProyecto(proyecto, (aj.data as { utilidad_por_tipo?: UtilidadPorTipo | null } | null)?.utilidad_por_tipo ?? null).mano_obra;
  },
  async de(cotId: string): Promise<CierreTrabajo | null> {
    const { data, error } = await supabase.from('cierres_trabajo').select('*').eq('cotizacion_id', cotId).maybeSingle();
    if (error) return null;
    return data as CierreTrabajo | null;
  },
  async guardar(cotId: string, c: { resumen: ResumenCierre; causa: CausaCierre | null; aprendizaje: string | null }) {
    const { error } = await supabase.from('cierres_trabajo')
      .upsert({ cotizacion_id: cotId, resumen: c.resumen, causa: c.causa, aprendizaje: c.aprendizaje?.trim() || null }, { onConflict: 'cotizacion_id' });
    if (error) throw error;
  },
  /** Valor de la hora propia de los trabajos cerrados (para la lista de Trabajos). */
  async valoresHora(): Promise<Map<string, number>> {
    const { data, error } = await leerTodo<{ cotizacion_id: string; resumen: Partial<ResumenCierre> }>((a, b) =>
      supabase.from('cierres_trabajo').select('cotizacion_id, resumen').order('cotizacion_id').range(a, b));
    if (error) return new Map();
    return new Map(data
      .filter(c => typeof c.resumen?.valorHoraPropia === 'number').map(c => [c.cotizacion_id, Number(c.resumen.valorHoraPropia)]));
  },
  /** Lo aprendido de los últimos `n` cierres de ese tipo de trabajo (null si no hay). */
  async aprendizajeDe(tipoTrabajo: string | null | undefined, n = 5): Promise<Aprendizaje | null> {
    if (!tipoTrabajo) return null;
    const { data, error } = await supabase.from('cierres_trabajo').select('resumen, cotizaciones!inner(tipo_trabajo)')
      .eq('cotizaciones.tipo_trabajo', tipoTrabajo).order('fecha', { ascending: false }).limit(n);
    if (error) return null;
    return aprendizaje(((data || []) as { resumen: Partial<ResumenCierre> }[]).map(c => c.resumen));
  },
};
