/** Todo lo de un cliente en orden de fecha: cotizaciones y trabajos, visitas, informes y solicitudes. */

import { supabase } from '@/lib/supabase';
import { estadoCot, estadoTrabajo, normalizarEstado } from '@/lib/cotizador/tipos';
import { enlaceCotizacion } from '@/lib/enlaces';
import { folioServicio, tipoInforme } from '@/lib/informeServicio';
import { informesServicio } from '@/services/informesServicio';
import { ESTADO_AGENDA_META, type EstadoAgenda } from '@/types/agenda';
import { ESTADO_SOLICITUD_META, type EstadoSolicitud } from '@/types/solicitud';
import { formatFolio } from '@/utils';

export type TipoMovimiento = 'cotizacion' | 'visita' | 'informe' | 'solicitud';
export interface Movimiento {
  clave: string; tipo: TipoMovimiento; fecha: string; folio: string; titulo: string; detalle: string;
  monto?: number; estado: string; color: string; href: string;
}
export interface FichaCliente {
  movimientos: Movimiento[];
  vendido: number; porCobrar: number; enCurso: number;
  esperando: { cuantas: number; monto: number };
}

interface Cot { id: string; folio: number; titulo: string | null; estado: string; total: number; total_clp: number | null; created_at: string; enviada_at: string | null; aceptada_at: string | null; trabajo_estado: string | null }
interface Cita { id: string; titulo: string; fecha: string; hora_inicio: string | null; estado: EstadoAgenda; direccion: string | null }
interface Sol { id: string; folio: number; descripcion: string; estado: EstadoSolicitud; created_at: string }

export async function fichaCliente(id: string): Promise<FichaCliente> {
  // Lo que la persona no puede ver, la base no lo entrega: esa parte sale vacía.
  const [cot, cit, inf, sol] = await Promise.all([
    supabase.from('cotizaciones').select('id, folio, titulo, estado, total, total_clp, created_at, enviada_at, aceptada_at, trabajo_estado').eq('cliente_id', id).order('created_at', { ascending: false }).limit(200),
    supabase.from('agendamientos').select('id, titulo, fecha, hora_inicio, estado, direccion').eq('cliente_id', id).order('fecha', { ascending: false }).limit(100),
    informesServicio.listar({ cliente_id: id }).catch(() => []),
    supabase.from('solicitudes').select('id, folio, descripcion, estado, created_at').eq('cliente_id', id).order('created_at', { ascending: false }).limit(100),
  ]);
  const cots = ((cot.data || []) as Cot[]).map(c => ({ ...c, estado: normalizarEstado(c.estado, !!c.enviada_at), monto: Number(c.total_clp ?? c.total ?? 0) }));
  const aprobadas = cots.filter(c => c.estado === 'Aprobada'), enviadas = cots.filter(c => c.estado === 'Enviada');
  const res = aprobadas.length ? await supabase.from('cotizacion_resultado').select('cotizacion_id, cobrado').in('cotizacion_id', aprobadas.map(c => c.id)) : null;
  const cobrado = new Map(((res?.data || []) as { cotizacion_id: string; cobrado: number }[]).map(x => [x.cotizacion_id, Number(x.cobrado) || 0]));
  const suma = (l: { monto: number }[]) => l.reduce((s, x) => s + x.monto, 0);

  const movimientos: Movimiento[] = [
    ...cots.map((c): Movimiento => {
      const trabajo = c.estado === 'Aprobada', e = trabajo ? estadoTrabajo(c.trabajo_estado) : { nombre: c.estado, color: estadoCot(c.estado).color };
      return {
        clave: `c${c.id}`, tipo: 'cotizacion', fecha: (c.aceptada_at || c.enviada_at || c.created_at).slice(0, 10), folio: formatFolio(c.folio), titulo: c.titulo || 'Cotización',
        detalle: trabajo ? 'Trabajo' : 'Cotización', monto: c.monto, estado: e.nombre, color: e.color, href: enlaceCotizacion(c),
      };
    }),
    ...((cit.data || []) as Cita[]).map((c): Movimiento => ({
      clave: `v${c.id}`, tipo: 'visita', fecha: c.fecha, folio: 'Visita', titulo: c.titulo, detalle: [c.hora_inicio?.slice(0, 5), c.direccion].filter(Boolean).join(' · ') || 'Visita',
      estado: c.estado, color: ESTADO_AGENDA_META[c.estado]?.color || 'var(--muted)', href: `/visita/${c.id}`,
    })),
    ...inf.map((i): Movimiento => ({
      clave: `i${i.id}`, tipo: 'informe', fecha: i.fecha, folio: folioServicio(i.folio), titulo: i.titulo || tipoInforme(i.tipo).nombre, detalle: tipoInforme(i.tipo).nombre,
      estado: i.estado === 'terminado' ? (i.firmado_at ? 'Firmado' : 'Terminado') : 'Borrador', color: i.estado === 'terminado' ? 'var(--success)' : 'var(--warning)', href: `/informes/${i.id}`,
    })),
    ...((sol.data || []) as Sol[]).map((x): Movimiento => ({
      clave: `s${x.id}`, tipo: 'solicitud', fecha: x.created_at.slice(0, 10), folio: `SOL-${String(x.folio).padStart(4, '0')}`, titulo: x.descripcion.slice(0, 120), detalle: 'Solicitud',
      estado: ESTADO_SOLICITUD_META[x.estado].label, color: ESTADO_SOLICITUD_META[x.estado].color, href: `/solicitudes?ver=${x.id}`,
    })),
  ].sort((a, b) => b.fecha.localeCompare(a.fecha));

  return {
    movimientos, vendido: suma(aprobadas), porCobrar: aprobadas.reduce((s, c) => s + Math.max(0, c.monto - (cobrado.get(c.id) || 0)), 0),
    enCurso: aprobadas.filter(c => c.trabajo_estado !== 'terminado').length, esperando: { cuantas: enviadas.length, monto: suma(enviadas) },
  };
}
