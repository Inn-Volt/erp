/** Lee y guarda la propuesta de visita técnica (lib/propuestaVisita.ts) y lleva sus envíos: cada uno con su enlace, donde el cliente se registra (fase 40) y la firma (fase 39). */

import { emisoraPrincipal, EMISORA_POR_DEFECTO } from '@/lib/empresa';
import { faseAplicada } from '@/lib/fases';
import { leerPropuesta, limpiarPropuesta, venceVisita, type PropuestaVisita, type UfDelDia } from '@/lib/propuestaVisita';
import { supabase } from '@/lib/supabase';
import { ajustesService } from '@/services/cotizador';
import { empresaService } from '@/services/empresa';
import { fechaLocal } from '@/utils';
import type { DisenoPDF } from '@/components/pdf/CotizacionPDF';
import type { EmpresaInfo } from '@/types';

export interface DatosPropuesta {
  propuesta: PropuestaVisita; empresa: EmpresaInfo; diseno: DisenoPDF;
  /** Los textos de Ajustes de cotización que la acompañan. */
  importante: string | null; aclaraciones: string | null;
}

export interface EnvioVisita {
  id: string; token: string; estado: 'Enviada' | 'Aceptada' | 'Anulada';
  created_at: string; vista_at: string | null; valida_hasta: string | null;
  aceptada_at: string | null; nombre: string | null; telefono: string | null; solicitud_id: string | null;
  /** Fase 40: se registró, aunque no haya firmado. */
  registrada_at?: string | null; empresa?: string | null; cliente_id?: string | null;
  /** Fase 46: el nombre con que se anotó al enviarla. Es interno: el cliente no lo ve. */
  referencia?: string | null;
}
const campos = async () => `id, token, estado, created_at, vista_at, valida_hasta, aceptada_at, nombre, telefono, solicitud_id${await faseAplicada(40) ? ', registrada_at, empresa, cliente_id' : ''}${await faseAplicada(46) ? ', referencia' : ''}`;

/** Donde el cliente la lee y la firma. */
export const enlaceVisita = (token: string) => `${window.location.origin}/v/${token}`;

export const propuestaVisitaService = {
  async leer(): Promise<DatosPropuesta> {
    const [ajustes, emisoras] = await Promise.all([ajustesService.get(), empresaService.emisoras()]);
    const diseno = ajustes.pdf_diseno || {};
    return {
      propuesta: leerPropuesta(diseno.propuesta_visita), empresa: emisoraPrincipal(emisoras) || EMISORA_POR_DEFECTO, diseno,
      importante: ajustes.importante, aclaraciones: ajustes.aclaraciones,
    };
  },

  /** Guarda solo la propuesta: el resto del diseño queda como esté en la base en ese momento. */
  async guardar(p: PropuestaVisita): Promise<PropuestaVisita> {
    const propuesta = limpiarPropuesta(p);
    const { pdf_diseno } = await ajustesService.get();
    await ajustesService.guardar({ pdf_diseno: { ...pdf_diseno, propuesta_visita: propuesta } });
    return propuesta;
  },

  /** Un envío nuevo, con la copia de lo que se ofrece hoy. Devuelve su enlace. `referencia`: para quién es (fase 46). */
  async enviar(p: PropuestaVisita, d: DatosPropuesta, uf: UfDelDia | null, referencia?: string): Promise<string> {
    const propuesta = limpiarPropuesta(p);
    const { data, error } = await supabase.from('propuestas_visita').insert({
      propuesta, valida_hasta: venceVisita(propuesta, fechaLocal()), ...(referencia ? { referencia } : {}),
      ...(propuesta.con_aclaraciones ? { importante: d.importante, aclaraciones: d.aclaraciones } : {}),
      ...(propuesta.moneda === 'UF' && uf ? { valor_uf: uf.valor, fecha_valor_uf: uf.fecha } : {}),
    }).select('token').single();
    if (error) throw error;
    return enlaceVisita(data.token);
  },

  async envios(): Promise<EnvioVisita[]> {
    const { data, error } = await supabase.from('propuestas_visita').select(await campos()).order('created_at', { ascending: false }).limit(30);
    if (error) throw error;
    return data as unknown as EnvioVisita[];
  },

  /** La del cliente de una solicitud, si llegó por ahí. */
  async deSolicitud(solicitudId: string): Promise<EnvioVisita | null> {
    const { data } = await supabase.from('propuestas_visita').select(await campos()).eq('solicitud_id', solicitudId).maybeSingle();
    return data as unknown as EnvioVisita | null;
  },

  /** El enlace deja de servir. */
  async anular(id: string): Promise<void> {
    const { error } = await supabase.rpc('anular_propuesta_visita', { p_id: id });
    if (error) throw error;
  },

  /** Una anulada o vencida vuelve a servir, con su mismo enlace y sus días de validez desde hoy (fase 46). */
  async restaurar(id: string): Promise<void> {
    const { error } = await supabase.rpc('restaurar_propuesta_visita', { p_id: id });
    if (error) throw error;
  },

  async nombrar(id: string, referencia: string): Promise<void> {
    const { error } = await supabase.rpc('nombrar_propuesta_visita', { p_id: id, p_referencia: referencia });
    if (error) throw error;
  },
};
