'use client';

/** Informes de servicio (fase 34, tabla informes_servicio). Las reglas están en lib/informeServicio.ts. */

import { supabase } from '@/lib/supabase';
import { fetchConSesion } from '@/lib/fetchConSesion';
import { colaFotos } from '@/services/colaFotos';
import { pedirLectura } from '@/services/leerConIA';
import { limpiarDictado, pathsInforme, type CierreRedactado, type InformeServicio, type PuntoParaIA, type PuntoRedactado } from '@/lib/informeServicio';

/** Lo que se escribe en el informe (lo demás —folio, estado, fechas— lo pone la base o una acción). */
export type ContenidoInforme = Pick<InformeServicio,
  'tipo' | 'servicios' | 'titulo' | 'subtitulo' | 'instalacion' | 'tecnico_id' | 'cliente_id' | 'cliente_nombre' | 'cliente_rut' | 'direccion' | 'contacto' | 'fecha' | 'hora_inicio' | 'hora_termino'
  | 'motivo' | 'puntos' | 'materiales' | 'notas_cierre' | 'resultado' | 'resumen' | 'conclusion' | 'proximos_pasos' | 'ensayos' | 'limitaciones' | 'recibido_por' | 'recibido_rut'>;
const CAMPOS: (keyof ContenidoInforme)[] = ['tipo', 'servicios', 'titulo', 'subtitulo', 'instalacion', 'tecnico_id', 'cliente_id', 'cliente_nombre', 'cliente_rut', 'direccion', 'contacto', 'fecha',
  'hora_inicio', 'hora_termino', 'motivo', 'puntos', 'materiales', 'notas_cierre', 'resultado', 'resumen', 'conclusion', 'proximos_pasos', 'ensayos', 'limitaciones', 'recibido_por', 'recibido_rut'];
export const contenidoDe = (i: InformeServicio): ContenidoInforme =>
  Object.fromEntries(CAMPOS.map(c => [c, c === 'hora_inicio' || c === 'hora_termino' ? i[c] || null : i[c]])) as unknown as ContenidoInforme;

export type InformeNuevo = Partial<ContenidoInforme> & { agendamiento_id?: string | null; cotizacion_id?: string | null; solicitud_id?: string | null };
/** Fila de la lista: sin el cuerpo del informe, que puede ser largo. */
export type InformeResumen = Pick<InformeServicio, 'id' | 'folio' | 'estado' | 'tipo' | 'titulo' | 'cliente_nombre' | 'direccion' | 'fecha' | 'tecnico_id' | 'firmado_at' | 'updated_at'>;
const SEL_LISTA = 'id, folio, estado, tipo, titulo, cliente_nombre, direccion, fecha, tecnico_id, firmado_at, updated_at';
/** Una cotización que salió del informe (fase 37). */
export interface CotizacionDeInforme { id: string; folio: number; estado: string; titulo: string }

async function pedirIA<T>(cuerpo: object): Promise<T> {
  const res = await fetchConSesion('/api/informe-servicio', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || 'La IA no respondió');
  return j as T;
}

export const informesServicio = {
  async listar(de: { agendamiento_id?: string; cotizacion_id?: string; cliente_id?: string; solicitud_id?: string } = {}): Promise<InformeResumen[]> {
    let q = supabase.from('informes_servicio').select(SEL_LISTA).order('fecha', { ascending: false }).order('folio', { ascending: false }).limit(300);
    if (de.agendamiento_id) q = q.eq('agendamiento_id', de.agendamiento_id);
    if (de.cotizacion_id) q = q.eq('cotizacion_id', de.cotizacion_id);
    if (de.cliente_id) q = q.eq('cliente_id', de.cliente_id);
    if (de.solicitud_id) q = q.eq('solicitud_id', de.solicitud_id);
    const { data, error } = await q;
    if (error) throw error;
    return (data || []) as InformeResumen[];
  },
  async leer(id: string): Promise<InformeServicio | null> {
    const { data, error } = await supabase.from('informes_servicio').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return data as InformeServicio | null;
  },
  async crear(d: InformeNuevo): Promise<string> {
    const { data, error } = await supabase.from('informes_servicio').insert(d).select('id').single();
    if (error) throw error;
    return data.id as string;
  },
  async guardar(id: string, d: ContenidoInforme): Promise<void> {
    const { error } = await supabase.from('informes_servicio').update(d).eq('id', id);
    if (error) throw error;
  },
  /** Cierra el informe, con o sin la firma del cliente. Desde ahí la base no deja editarlo. */
  async terminar(i: InformeServicio, firma_path: string | null): Promise<InformeServicio> {
    const { data, error } = await supabase.from('informes_servicio')
      .update({ ...contenidoDe(i), estado: 'terminado', firma_path, firmado_at: firma_path ? new Date().toISOString() : null })
      .eq('id', i.id).select('*').single();
    if (error) throw error;
    return data as InformeServicio;
  },
  /** Vuelve a borrador para corregirlo (la base borra la firma: el cliente firmó otra versión). */
  async reabrir(id: string): Promise<InformeServicio> {
    const { data, error } = await supabase.from('informes_servicio').update({ estado: 'borrador' }).eq('id', id).select('*').single();
    if (error) throw error;
    return data as InformeServicio;
  },
  /** Las cotizaciones que salieron de este informe (fase 37). */
  async cotizaciones(id: string): Promise<CotizacionDeInforme[]> {
    const { data, error } = await supabase.from('cotizaciones').select('id, folio, estado, titulo').eq('informe_id', id).order('created_at');
    if (error) throw error;
    return (data || []) as CotizacionDeInforme[];
  },
  /** Borra un borrador con sus fotos. */
  async eliminar(id: string): Promise<void> {
    const i = await this.leer(id);
    if (i) await colaFotos.eliminar(...pathsInforme(i));
    const { error } = await supabase.from('informes_servicio').delete().eq('id', id);
    if (error) throw error;
  },
};

/** Lo que ayuda la IA. Nada de esto guarda: devuelve textos que la persona revisa. */
export const iaInforme = {
  puntos: (d: { tipo: string; servicios: string[]; motivo: string; puntos: PuntoParaIA[] }) =>
    pedirIA<{ puntos: (PuntoRedactado | null)[] }>({ accion: 'puntos', ...d }).then(r => r.puntos),
  cierre: (d: { tipo: string; servicios: string[]; motivo: string; titulo: string; resultado: string; notas: string; materiales: string; puntos: string[] }) =>
    pedirIA<CierreRedactado>({ accion: 'cierre', ...d }),
  /** Una descripción corta de lo que se ve en la foto. */
  foto: (foto: Blob) => pedirLectura<{ descripcion: string }>('/api/informe-servicio/foto', new File([foto], 'foto.jpg', { type: 'image/jpeg' })).then(r => r.descripcion),
  /** De voz a texto ('' = no se entendió nada). */
  async dictado(audio: Blob): Promise<string> {
    const fd = new FormData();
    fd.append('audio', audio);
    const res = await fetchConSesion('/api/dictado', { method: 'POST', body: fd });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || 'No se pudo transcribir');
    return limpiarDictado(j.texto || '');
  },
};

// ¿Qué ayudas de IA hay configuradas? Se pregunta una vez por sesión.
export interface AyudasIA { redactar: boolean; dictar: boolean }
let ayudas: Promise<AyudasIA> | null = null;
export const ayudasIA = () => (ayudas ??= fetchConSesion('/api/informe-servicio')
  .then(r => { if (!r.ok) throw new Error(); return r.json() as Promise<AyudasIA>; })
  .catch(() => { ayudas = null; return { redactar: false, dictar: false }; }));
