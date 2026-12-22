import { supabase } from '@/lib/supabase';
import type { Cotizacion, EstadoCotizacion, KpiData } from '@/types';
import { DIAS_SEGUIMIENTO } from '@/types';

/** Mensaje claro cuando falta ejecutar el SQL de mejoras comerciales. */
const errColumna = (e: { message?: string } | null) =>
  e && /column|schema cache/i.test(e.message || '')
    ? new Error('Falta ejecutar supabase_mejoras_comerciales.sql en Supabase.')
    : e;

/** Días desde el último movimiento comercial (seguimiento, envío o creación). */
export function diasSinMovimiento(c: Pick<Cotizacion, 'seguimiento_at' | 'enviada_at' | 'created_at'>): number {
  const ref = c.seguimiento_at || c.enviada_at || c.created_at;
  return Math.floor((Date.now() - new Date(ref).getTime()) / 86_400_000);
}

/** Pendiente y sin movimiento hace DIAS_SEGUIMIENTO días o más → hay que llamar. */
export function necesitaSeguimiento(c: Pick<Cotizacion, 'estado' | 'seguimiento_at' | 'enviada_at' | 'created_at'>): boolean {
  return (c.estado === 'Enviada' || c.estado === 'Pendiente') && diasSinMovimiento(c) >= DIAS_SEGUIMIENTO;
}

/** Link público de la cotización para el cliente (/c/<token>). Se arma en el navegador. */
export function linkPublico(token: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/c/${token}`;
}

/** Estados que significan venta concretada. */
export const ESTADOS_VENTA: EstadoCotizacion[] = ['Aprobada', 'Aceptado', 'Realizado', 'Entregado'];
export const ESTADOS_RECHAZO: EstadoCotizacion[] = ['Rechazada', 'Rechazado'];
export const ESTADOS_ESPERA: EstadoCotizacion[] = ['Enviada', 'Pendiente'];

export const cotizacionesService = {
  /** Registra que se hizo un seguimiento (llamada, WhatsApp, correo). */
  async registrarSeguimiento(id: string, seguimientosActuales = 0): Promise<void> {
    const { error } = await supabase
      .from('cotizaciones')
      .update({ seguimiento_at: new Date().toISOString(), seguimientos: (seguimientosActuales || 0) + 1 })
      .eq('id', id);
    if (error) throw errColumna(error);
  },

  /** Conteo de motivos de pérdida. {} si aún no existe la columna. */
  async getMotivosPerdida(): Promise<Record<string, number>> {
    const { data, error } = await supabase
      .from('cotizaciones')
      .select('motivo_perdida')
      .in('estado', ESTADOS_RECHAZO);
    if (error) return {};
    const conteo: Record<string, number> = {};
    for (const r of data || []) {
      const m = (r as { motivo_perdida: string | null }).motivo_perdida || 'Sin motivo registrado';
      conteo[m] = (conteo[m] || 0) + 1;
    }
    return conteo;
  },

  /**
   * KPIs comerciales calculados sobre las cotizaciones (en CLP, sin mezclar UF).
   * Antes "venta acumulada" sumaba todo lo no rechazado, incluyendo cotizaciones
   * PENDIENTES que aún no son venta (inflaba la cifra y duplicaba el pipeline).
   */
  async getKpis(): Promise<KpiData> {
    // Paginado: Supabase devuelve como máximo 1.000 filas por consulta.
    type Fila = { total: number; total_clp: number | null; subtotal?: number | null; estado: EstadoCotizacion; created_at: string; aceptada_at?: string | null };
    const all: Fila[] = [];
    for (let desde = 0; ; desde += 1000) {
      const { data, error } = await supabase
        .from('cotizaciones')
        .select('*')
        .range(desde, desde + 999);
      if (error) throw error;
      all.push(...((data || []) as Fila[]));
      if (!data || data.length < 1000) break;
    }
    // Los indicadores van en NETO (sin IVA): el IVA no es venta, se le paga al SII.
    const montoCLP = (r: Fila) => {
      const conIva = Number(r.total_clp ?? r.total ?? 0), total = Number(r.total || 0);
      if (total > 0 && r.subtotal != null) return Math.round(Number(r.subtotal) * (conIva / total));
      return Math.round(conIva / 1.19);
    };
    const ventas = all.filter(r => ESTADOS_VENTA.includes(r.estado));
    const pendientes = all.filter(r => ESTADOS_ESPERA.includes(r.estado));
    const rechazadas = all.filter(r => ESTADOS_RECHAZO.includes(r.estado));
    const ahora = new Date();
    const esDelMes = (iso: string) => {
      const d = new Date(iso);
      return d.getFullYear() === ahora.getFullYear() && d.getMonth() === ahora.getMonth();
    };
    const ventaTotal = ventas.reduce((a, r) => a + montoCLP(r), 0);
    const decididas = ventas.length + rechazadas.length;
    return {
      total_cotizaciones: all.filter(r => r.estado !== 'Anulada').length,
      venta_acumulada: ventaTotal,
      pendiente_pipeline: pendientes.reduce((a, r) => a + montoCLP(r), 0),
      aceptadas: ventas.length,
      venta_mes: ventas.filter(r => esDelMes(r.aceptada_at || r.created_at)).reduce((a, r) => a + montoCLP(r), 0),
      rechazadas: rechazadas.length,
      pendientes: pendientes.length,
      tasa_cierre: decididas > 0 ? Math.round((ventas.length / decididas) * 100) : null,
      ticket_promedio: ventas.length > 0 ? Math.round(ventaTotal / ventas.length) : 0,
    };
  },
};
