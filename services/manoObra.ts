'use client';

/**
 * Equipo y mano de obra (fases 20 y 22): las fichas del personal interno (sueldo y jornada) y de los
 * externos (valor por jornada y boleta de honorarios), y lo que se registra en cada trabajo: días de
 * mano de obra u horas de servicio, de un interno, un externo o un pago líquido, con su línea del
 * presupuesto. El costo de cada registro lo calcula la base; las cuentas para mostrar antes de
 * guardar están en lib/manoObra.ts y lib/analisisProyecto.ts.
 */

import { supabase } from '@/lib/supabase';
import { faltaEnBase } from '@/lib/faltaEnBase';
import { faseAplicada } from '@/lib/fases';
import type { ModalidadPago } from '@/lib/controlProyecto';
import type { EntradaRemuneracion } from '@/lib/remuneraciones';

export type TipoTrabajador = 'interno' | 'externo';
export interface Trabajador {
  id: string; tipo: TipoTrabajador; nombre: string; rut: string | null; oficio: string | null; usuario_id: string | null; activo: boolean;
  /** Interno: líquido mensual (sin colación ni movilización) y sus descuentos; el bruto se calcula. */
  sueldo_liquido: number; afp_pct: number; salud_pct: number; cesantia_pct: number; otros_descuentos: number;
  aportes_pct: number; dias_mes: number; horas_dia: number; colacion_dia: number; movilizacion_dia: number; otros_dia: number;
  valor_jornada: number; honorarios: boolean; nota: string | null;
  /** Fase 26: sus horas se cobran (socios y personal interno que se cobra) y cuántas al mes (vacío = las del modelo). */
  facturable?: boolean; horas_facturables_mes?: number | null;
  /** Fase 32: lo ingresado en la calculadora de remuneraciones y el costo de la empresa al mes que dio. */
  remuneracion?: EntradaRemuneracion | null; costo_empresa_mes?: number | null; descuenta_vacaciones?: boolean;
  /** Fase 38: el líquido que debería ganar cada mes y lo que costaría a la empresa (vacío = igual al real). */
  liquido_presupuestado?: number | null; costo_presupuestado_mes?: number | null;
  created_at?: string;
}
export type NuevoTrabajador = Omit<Trabajador, 'id'>;

/** Para registrar (sin sueldos): el costo del día solo viene para quien ve costos. */
export interface TrabajadorElegible {
  id: string; tipo: TipoTrabajador; nombre: string; oficio: string | null; horas_dia: number; valor_jornada: number; honorarios: boolean;
  es_yo: boolean; costo_dia: number | null;
}

export interface RegistroManoObra {
  id: string; cotizacion_id: string | null; partida_id: string | null; fecha: string; trabajador_id: string | null; tipo: ModalidadPago;
  nombre: string; horas: number | null; jornadas: number | null; monto_liquido: number | null; honorarios: boolean; retencion_pct: number; costo: number;
  pagado: boolean; fecha_pago: string | null; documento: string | null; nota: string | null; created_at: string;
  clase: 'mano_obra' | 'servicio'; presupuesto_linea_id: string | null;
}
type CamposRegistro = 'partida_id' | 'trabajador_id' | 'nombre' | 'horas' | 'jornadas' | 'monto_liquido' | 'honorarios' | 'pagado' | 'documento' | 'nota' | 'clase' | 'presupuesto_linea_id';
export type NuevoRegistro = Pick<RegistroManoObra, 'cotizacion_id' | 'fecha' | 'tipo'> & Partial<Pick<RegistroManoObra, CamposRegistro>>;

export const fichaVacia = (tipo: TipoTrabajador): NuevoTrabajador => ({
  tipo, nombre: '', rut: null, oficio: null, usuario_id: null, activo: true,
  sueldo_liquido: 0, afp_pct: 11.5, salud_pct: 7, cesantia_pct: 0.6, otros_descuentos: 0,
  aportes_pct: 0, dias_mes: 22, horas_dia: 8.4, colacion_dia: 0, movilizacion_dia: 0, otros_dia: 0,
  valor_jornada: 0, honorarios: true, nota: null,
});

const lanzar = (error: { message: string } | null) => { if (error) throw error; };

export const manoObraService = {
  /** Fase 29: varios registros a una línea del presupuesto (y su partida) de una vez; el costo no cambia. */
  async asignarLinea(ids: string[], linea: { id: string; partida_id: string | null }) {
    if (!ids.length) return;
    const { error } = await supabase.from('mano_obra').update({ presupuesto_linea_id: linea.id, partida_id: linea.partida_id }).in('id', ids);
    lanzar(error);
  },
  async equipo(): Promise<Trabajador[]> {
    const { data, error } = await supabase.from('trabajadores').select('*').order('activo', { ascending: false }).order('nombre');
    lanzar(error);
    return (data || []) as Trabajador[];
  },
  /** Lo de la calculadora (fase 32) y el sueldo presupuestado (fase 38) solo se envían si la base ya tiene esas columnas. */
  async guardarFicha(id: string | null, t: NuevoTrabajador) {
    const { remuneracion, costo_empresa_mes, descuenta_vacaciones, liquido_presupuestado, costo_presupuestado_mes, ...resto } = t;
    const [fase32, fase38] = await Promise.all([faseAplicada(32), faseAplicada(38)]);
    const fila = { ...resto,
      ...(fase32 ? { remuneracion: remuneracion ?? null, costo_empresa_mes: costo_empresa_mes ?? null, descuenta_vacaciones: !!descuenta_vacaciones } : {}),
      ...(fase38 ? { liquido_presupuestado: liquido_presupuestado || null, costo_presupuestado_mes: costo_presupuestado_mes || null } : {}),
      nombre: t.nombre.trim(), rut: t.rut?.trim() || null, oficio: t.oficio?.trim() || null, nota: t.nota?.trim() || null };
    const { error } = id ? await supabase.from('trabajadores').update(fila).eq('id', id) : await supabase.from('trabajadores').insert([fila]);
    lanzar(error);
  },
  async retencion(): Promise<number | null> {
    const { data, error } = await supabase.from('ajustes_cotizacion').select('retencion_honorarios').eq('id', 1).maybeSingle();
    if (error && !faltaEnBase(error)) throw error;
    const v = (data as { retencion_honorarios?: number } | null)?.retencion_honorarios;
    return v === undefined || v === null ? null : Number(v);
  },
  async guardarRetencion(pct: number) {
    const { error } = await supabase.from('ajustes_cotizacion').update({ retencion_honorarios: pct }).eq('id', 1);
    lanzar(error);
  },

  async elegibles(): Promise<TrabajadorElegible[]> {
    const { data, error } = await supabase.rpc('trabajadores_para_registrar');
    if (error) return [];
    return ((data || []) as TrabajadorElegible[]).map(t => ({ ...t, horas_dia: Number(t.horas_dia), valor_jornada: Number(t.valor_jornada),
      costo_dia: t.costo_dia === null ? null : Number(t.costo_dia) }));
  },
  /** Lo registrado en un trabajo (el técnico solo ve lo suyo). */
  async registros(cotId: string): Promise<RegistroManoObra[]> {
    const { data, error } = await supabase.from('mano_obra').select('*').eq('cotizacion_id', cotId)
      .order('fecha', { ascending: false }).order('created_at', { ascending: false });
    lanzar(error);
    return (data || []) as RegistroManoObra[];
  },
  async registrar(filas: NuevoRegistro[]) {
    if (!filas.length) return;
    // Lo que una fila no trae toma el valor por omisión de la columna (no NULL).
    const { error } = await supabase.from('mano_obra').insert(filas, { defaultToNull: false });
    lanzar(error);
  },
  /** Corrige un registro (la base vuelve a calcular su costo si cambian días, horas, monto, persona o tipo). */
  async corregir(id: string, cambios: Partial<NuevoRegistro>) {
    const { error } = await supabase.from('mano_obra').update(cambios).eq('id', id);
    lanzar(error);
  },
  async marcarPagado(id: string, pagado: boolean, documento?: string | null) {
    const { error } = await supabase.from('mano_obra').update({ pagado, ...(documento !== undefined ? { documento: documento?.trim() || null } : {}) }).eq('id', id);
    lanzar(error);
  },
  async eliminar(id: string) {
    const { error } = await supabase.from('mano_obra').delete().eq('id', id);
    lanzar(error);
  },
};
