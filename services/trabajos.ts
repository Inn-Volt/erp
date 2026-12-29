'use client';

/**
 * Seguimiento (fase 7): la cotización aprobada ES el trabajo. Aquí se lista, se mueve
 * (por iniciar → en ejecución → terminado) y se leen sus cobros, gastos y resultado.
 */

import { supabase } from '@/lib/supabase';
import { leerTodo } from '@/lib/leerTodo';
import type { EstadoTrabajo, HitoCobro } from '@/lib/cotizador/tipos';
import type { Gasto } from '@/services/operacion';

export interface Trabajo {
  id: string; folio: number; titulo: string | null; cliente_id: string | null; proyecto_id: string | null;
  total: number; total_clp: number | null; moneda: string | null; aceptada_at: string | null;
  trabajo_estado: EstadoTrabajo | null; trabajo_inicio: string | null; trabajo_termino: string | null;
  /** Fase 15: por qué se partió sin el anticipo pagado. */
  inicio_sin_anticipo?: string | null;
  clientes?: { nombre_cliente: string } | null;
  resultado?: ResultadoTrabajo | null;
  /** Fase 21: el total del anteproyecto (null = sin anteproyecto: se usa lo cotizado). */
  presupuesto?: number | null;
}

/** Lo presupuestado de un trabajo: el anteproyecto si hay; si no, el costo cotizado. */
export const presupuestoDe = (t: Pick<Trabajo, 'presupuesto' | 'resultado'>) => t.presupuesto ?? Number(t.resultado?.costo_cotizado || 0);
export interface ResultadoTrabajo {
  cotizacion_id: string; venta_neta: number; costo_cotizado: number; gastos: number;
  facturado: number; cobrado: number; por_cobrar_total: number;
  /** Fase 15: compras a proveedores (neto con factura), horas y su costo. */
  compras?: number; horas?: number; costo_horas?: number;
  /** Fase 20: mano de obra registrada día a día (internos y externos). */
  mano_obra?: number;
}

/** Costo real del trabajo: gastos rendidos + compras a proveedores + mano de obra + horas de antes. */
export const costoReal = (r?: ResultadoTrabajo | null) =>
  Number(r?.gastos || 0) + Number(r?.compras || 0) + Number(r?.mano_obra || 0) + Number(r?.costo_horas || 0);

/** El trabajo no parte con el anticipo impago (fase 15): el error trae cuánto falta. */
export const anticipoPendienteDe = (e: unknown): string | null => {
  const m = (e as { message?: string } | null)?.message || '';
  return m.startsWith('ANTICIPO_PENDIENTE') ? m.replace(/^ANTICIPO_PENDIENTE:\s*/, '') : null;
};

export type EstadoMaterial = 'pendiente' | 'comprado' | 'en_obra' | 'instalado';
export const ESTADOS_MATERIAL: { clave: EstadoMaterial; nombre: string; color: string }[] = [
  { clave: 'pendiente', nombre: 'Por comprar', color: 'var(--warning)' },
  { clave: 'comprado', nombre: 'Comprado', color: 'var(--info)' },
  { clave: 'en_obra', nombre: 'En obra', color: 'var(--purple)' },
  { clave: 'instalado', nombre: 'Instalado', color: 'var(--success)' },
];
export interface MaterialTrabajo {
  id: string; cotizacion_id: string; linea_id: string; descripcion: string; unidad: string | null; cantidad: number;
  estado: EstadoMaterial; usado: number | null; sobrante: number | null; nota: string | null;
}

/** ¿Falta correr supabase_fase7_flujo.sql? */
export const faltaFase7 = (e: unknown) => {
  const x = e as { code?: string; message?: string } | null;
  return !!x && (x.code === '42703' || x.code === '42P01' || x.code === 'PGRST205' || /trabajo_estado|cotizacion_resultado|schema cache/i.test(x.message || ''));
};

const SEL = 'id, folio, titulo, cliente_id, proyecto_id, total, total_clp, moneda, aceptada_at, trabajo_estado, trabajo_inicio, trabajo_termino, clientes(nombre_cliente)';

/** Un trabajo con lo que muestra su ficha. */
export interface FichaTrabajo extends Omit<Trabajo, 'clientes'> {
  estado: string; plan_cobro: HitoCobro[] | null; vendedor_id: string | null;
  clientes: { id: string; nombre_cliente: string; rut: string | null; telefono: string | null; email: string | null; direccion: string | null; contacto_nombre: string | null } | null;
  /** Dónde se hace: la sucursal de la cotización o la dirección del cliente. */
  direccion: string | null;
}

export const trabajosService = {
  async listar(): Promise<Trabajo[]> {
    const [t, r, p] = await Promise.all([
      leerTodo<Trabajo>((a, b) => supabase.from('cotizaciones').select(SEL).eq('estado', 'Aprobada').order('aceptada_at', { ascending: false, nullsFirst: false }).order('id').range(a, b)),
      leerTodo<ResultadoTrabajo>((a, b) => supabase.from('cotizacion_resultado').select('*').order('cotizacion_id').range(a, b)),
      leerTodo<{ cotizacion_id: string; cantidad: number; costo_unitario: number }>((a, b) => supabase.from('presupuesto_lineas').select('cotizacion_id, cantidad, costo_unitario').order('id').range(a, b)),   // sin permiso de ver costos: nada
    ]);
    if (t.error) throw t.error;
    const res = new Map(r.data.map(x => [x.cotizacion_id, x]));
    const plan = new Map<string, number>();
    for (const l of p.error ? [] : p.data) {
      plan.set(l.cotizacion_id, (plan.get(l.cotizacion_id) || 0) + Number(l.cantidad) * Number(l.costo_unitario));
    }
    return t.data.map(x => ({
      ...x, resultado: res.get(x.id) || null, presupuesto: plan.has(x.id) ? Math.round(plan.get(x.id)!) : null,
    }));
  },
  async ficha(id: string): Promise<FichaTrabajo | null> {
    const [t, r, p] = await Promise.all([
      supabase.from('cotizaciones').select(`${SEL.replace('clientes(nombre_cliente)', 'clientes(id, nombre_cliente, rut, telefono, email, direccion, contacto_nombre)')}, estado, plan_cobro, vendedor_id, sucursal_id, inicio_sin_anticipo`).eq('id', id).maybeSingle(),
      trabajosService.resultado(id),
      supabase.from('presupuesto_lineas').select('cantidad, costo_unitario').eq('cotizacion_id', id),   // sin permiso de ver costos: nada
    ]);
    if (t.error) throw t.error;
    if (!t.data) return null;
    const cot = t.data as unknown as FichaTrabajo & { sucursal_id: string | null };
    const sitio = cot.sucursal_id ? await supabase.from('cliente_sucursales').select('direccion').eq('id', cot.sucursal_id).maybeSingle() : null;
    const lineas = (p.data || []) as { cantidad: number; costo_unitario: number }[];
    return {
      ...cot, resultado: r, direccion: (sitio?.data as { direccion: string | null } | null)?.direccion || cot.clientes?.direccion || null,
      presupuesto: lineas.length ? Math.round(lineas.reduce((s, l) => s + Number(l.cantidad) * Number(l.costo_unitario), 0)) : null,
    };
  },
  /** `sinAnticipo`: por qué se parte sin el anticipo pagado (fase 15). */
  async cambiarEstado(id: string, estado: EstadoTrabajo, sinAnticipo?: string) {
    const { error } = await supabase.from('cotizaciones')
      .update(sinAnticipo ? { trabajo_estado: estado, inicio_sin_anticipo: sinAnticipo } : { trabajo_estado: estado }).eq('id', id);
    if (error) throw error;
  },
  async resultado(cotId: string): Promise<ResultadoTrabajo | null> {
    const { data, error } = await supabase.from('cotizacion_resultado').select('*').eq('cotizacion_id', cotId).maybeSingle();
    if (error) return null;
    return data as ResultadoTrabajo | null;
  },
  /** Materiales del trabajo; la primera vez se crean desde las líneas de material de la cotización. */
  async materiales(cotId: string): Promise<MaterialTrabajo[]> {
    const { data, error } = await supabase.from('trabajo_materiales').select('*').eq('cotizacion_id', cotId).order('created_at');
    if (error) return [];
    if (data?.length) return data as MaterialTrabajo[];
    const { data: c } = await supabase.from('cotizaciones').select('items').eq('id', cotId).maybeSingle();
    const items = ((c as { items?: { id: string; descripcion: string; categoria?: string; esMaterial?: boolean; cantidad: number; unidad?: string; sinCobro?: boolean }[] } | null)?.items || [])
      .filter(i => (i.categoria ? i.categoria === 'material' : i.esMaterial) && i.descripcion?.trim() && Number(i.cantidad) > 0);
    if (!items.length) return [];
    const { data: nuevos, error: e2 } = await supabase.from('trabajo_materiales')
      .upsert(items.map(i => ({ cotizacion_id: cotId, linea_id: i.id, descripcion: i.descripcion.trim(), unidad: i.unidad || null, cantidad: Number(i.cantidad),
        nota: i.sinCobro ? 'No va en el valor cotizado: confirma quién lo trae' : null })),
        { onConflict: 'cotizacion_id,linea_id', ignoreDuplicates: true })
      .select('*');
    if (e2) return [];
    return (nuevos || []) as MaterialTrabajo[];
  },
  async actualizarMaterial(id: string, patch: Partial<Pick<MaterialTrabajo, 'estado' | 'usado' | 'sobrante' | 'nota'>>) {
    const { error } = await supabase.from('trabajo_materiales').update(patch).eq('id', id);
    if (error) throw error;
  },
  async gastos(filtro: { cotizacionId?: string; proyectoId?: string }): Promise<Gasto[]> {
    let q = supabase.from('gastos').select('*').order('fecha');
    if (filtro.cotizacionId) q = q.eq('cotizacion_id', filtro.cotizacionId);
    if (filtro.proyectoId) q = q.eq('proyecto_id', filtro.proyectoId);
    const { data, error } = await q;
    if (error) return [];
    return (data || []) as Gasto[];
  },
};
