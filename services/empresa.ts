/**
 * Lee y guarda la empresa emisora (tabla `empresas`). Las reglas (cuál es la principal, qué se
 * exige al guardar) están en lib/empresa.ts.
 */

import { supabase } from '@/lib/supabase';
import { filaEmisora, type DatosEmisora } from '@/lib/empresa';
import type { EmpresaInfo } from '@/types';

export { datosDe, emisoraPrincipal, EMISORA_POR_DEFECTO, type DatosEmisora } from '@/lib/empresa';

export const empresaService = {
  async emisoras(): Promise<EmpresaInfo[]> {
    const { data, error } = await supabase.from('empresas').select('*').order('nombre');
    if (error) throw new Error(error.message);
    return (data || []) as EmpresaInfo[];
  },

  /** Guarda la emisora (o la crea si no hay ninguna). */
  async guardar(id: string | null, d: DatosEmisora): Promise<EmpresaInfo> {
    const fila = filaEmisora(d);
    const { data, error } = id
      ? await supabase.from('empresas').update(fila).eq('id', id).select('*').single()
      : await supabase.from('empresas').insert(fila).select('*').single();
    if (error) throw new Error(error.message);
    return data as EmpresaInfo;
  },
};
