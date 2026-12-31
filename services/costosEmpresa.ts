/**
 * Costos de la empresa (fases 26 y 38): lo que cuesta mantener InnVolt y lo que vale la hora de cada uno.
 *   · modelo(): lo que calcula la base sin mostrar sueldos (para quien cotiza, el tablero, HH…).
 *   · detalle(): lo mismo con el sueldo de cada persona, solo para quien ve los sueldos.
 *   · equipoParaCotizar(): el costo del día de cada persona, sin sueldos.
 *   · minimoFacturar(): lo que hay que facturar al mes para cubrir lo real y lo presupuestado.
 *   · parametros() / guardar(): lo que se configura en «Mano de obra y costos».
 * La lógica está en lib/costosEmpresa.ts.
 */

import { supabase } from '@/lib/supabase';
import { noDisponible } from '@/lib/faltaEnBase';
import { faseAplicada } from '@/lib/fases';
import {
  HORAS_FACTURABLES_POR_OMISION, minimoFacturar, modeloCostos, OPERACION_DIA_POR_OMISION, operacionDelDia, VALOR_KM_POR_OMISION,
  type GastoFijo, type ItemOperacion, type ModeloCostos, type ModeloResumen,
} from '@/lib/costosEmpresa';
import { utilidadesDe, type EstructuraCostos, type UtilidadPorTipo } from '@/lib/cotizador/utilidad';
import type { UtilidadesProyecto } from '@/lib/cotizador/margenes';
import { aporteCotizado, type CotMeta } from '@/lib/metaMensual';
import { PARAMETROS_VIGENTES } from '@/lib/remuneraciones';
import { indicadoresDelDia } from '@/hooks/useValoresDia';
import { ajustesService } from '@/services/cotizador';
import { manoObraService } from '@/services/manoObra';
import { mesDe, moverMes } from '@/lib/meses';
import { fechaLocal } from '@/utils';

export interface ModeloBD extends ModeloResumen {
  personas: number; costoEquipo: number;
  /** Con los sueldos presupuestados. */
  metaMes: number;
  /** Con los sueldos reales: el costo base de la empresa (null sin la fase 38). */
  metaReal: number | null; costoEquipoReal: number | null;
  operacionDia: number;
}

export interface PersonaParaCotizar {
  id: string; tipo: 'interno' | 'externo'; nombre: string; oficio: string | null; usuario_id: string | null;
  facturable: boolean; horas_dia: number;
  /** Quien cobra sus horas: el valor de su hora × las de su jornada; los demás, su costo real del día. */
  costo_dia: number | null;
}

export interface ParametrosCostos {
  gastos: GastoFijo[]; horasFacturables: number;
  operacion: ItemOperacion[]; valorKm: number;
  utilidades: UtilidadesProyecto;
}

/** Lo que hay que facturar al mes; `parte`: lo que quedó de cada peso vendido, según `cotizaciones` aprobadas (null = sin historia). */
export interface MinimoMes { parte: number | null; cotizaciones: number; real: number | null; presupuestado: number }

const num = (v: unknown) => Number(v) || 0;
const nulo = (v: unknown) => (v === null || v === undefined ? null : num(v));
type FilaBD = Record<string, unknown>;

let pedidoModelo: Promise<ModeloBD | null> | null = null;
let pedidoDetalle: Promise<ModeloCostos | null> | null = null;

const limpiarGastos = (g: GastoFijo[]): GastoFijo[] => g.filter(x => x.nombre.trim())
  .map(x => ({ nombre: x.nombre.trim(), monto: num(x.monto), ...(x.moneda === 'UF' ? { moneda: 'UF' as const } : {}), ...(x.desde ? { desde: x.desde } : {}) }));
const limpiarOperacion = (o: ItemOperacion[]): ItemOperacion[] => o.filter(x => x.nombre.trim())
  .map(x => ({ nombre: x.nombre.trim(), monto: Math.round(num(x.monto)), ...(x.porPersona ? { porPersona: true } : {}) }));

export const costosEmpresaService = {
  /** El modelo sin sueldos (null sin la fase 26 o sin permiso). Se pide una vez por sesión; `fresco` lo vuelve a pedir. */
  modelo(fresco = false): Promise<ModeloBD | null> {
    if (!pedidoModelo || fresco) {
      pedidoModelo = (async () => {
        const conReal = await faseAplicada(38);
        const [modelo, base] = await Promise.all([
          supabase.rpc('modelo_costos'), conReal ? supabase.rpc('base_real_empresa') : Promise.resolve({ data: null, error: null }),
        ]);
        const m = (modelo.data as FilaBD[] | null)?.[0];
        if (modelo.error && !noDisponible(modelo.error)) throw modelo.error;
        if (!m) return null;
        const r = base.error ? undefined : (base.data as FilaBD[] | null)?.[0];
        return {
          personas: num(m.personas), horasFacturables: num(m.horas_facturables), costoEquipo: num(m.costo_equipo),
          gastosFijos: num(m.gastos_fijos), metaMes: num(m.meta_mes), tarifaEquilibrio: nulo(m.tarifa_equilibrio),
          metaReal: nulo(r?.meta_mes), costoEquipoReal: nulo(r?.costo_equipo), tarifaReal: nulo(r?.tarifa),
          operacionDia: num(m.operacion_dia) || OPERACION_DIA_POR_OMISION,
        };
      })().catch(() => { pedidoModelo = null; return null; });
    }
    return pedidoModelo;
  },

  /** El modelo con el sueldo de cada uno: null para quien no los ve (la base no le entrega las fichas). */
  detalle(fresco = false): Promise<ModeloCostos | null> {
    if (!pedidoDetalle || fresco) {
      pedidoDetalle = (async () => {
        if (!(await faseAplicada(26))) return null;
        const personas = await manoObraService.equipo();
        if (!personas.length) return null;
        const [par, dia] = await Promise.all([this.parametros(), indicadoresDelDia()]);
        const m = modeloCostos({ personas, gastos: par.gastos, horasPorOmision: par.horasFacturables, uf: dia?.uf.valor ?? PARAMETROS_VIGENTES.uf });
        return m.horas > 0 ? m : null;
      })().catch(() => { pedidoDetalle = null; return null; });
    }
    return pedidoDetalle;
  },

  /** Después de cambiar una ficha o los costos: lo siguiente que lo pida lo lee de nuevo. */
  olvidar() { pedidoModelo = null; pedidoDetalle = null; },

  async equipoParaCotizar(): Promise<PersonaParaCotizar[]> {
    const { data, error } = await supabase.rpc('equipo_para_cotizar');
    if (error) return [];
    return ((data || []) as PersonaParaCotizar[]).map(p => ({ ...p, horas_dia: num(p.horas_dia), costo_dia: nulo(p.costo_dia) }));
  },

  /**
   * De cada peso vendido en los últimos 6 meses (cotizaciones aprobadas), cuánto quedó después de materiales,
   * terceros y operación. Solo las que dicen quién hizo la mano de obra: en las de antes parecería toda externa.
   */
  async minimoFacturar(): Promise<MinimoMes | null> {
    const [m, cots] = await Promise.all([
      this.modelo(),
      supabase.from('cotizaciones').select('id, folio, titulo, estado, total, total_clp, subtotal, moneda, valor_uf, items, partidas, aceptada_at, created_at, trabajo_inicio, trabajo_estado')
        .eq('estado', 'Aprobada').gte('aceptada_at', `${moverMes(mesDe(fechaLocal()), -6)}-01`),
    ]);
    if (!m || m.metaMes <= 0) return null;
    const aportes = ((cots.data || []) as CotMeta[]).map(aporteCotizado).filter(a => a.venta > 0 && a.horasPropias !== null);
    const venta = aportes.reduce((s, a) => s + a.venta, 0), queda = aportes.reduce((s, a) => s + a.contribucion, 0);
    const parte = venta > 0 && queda > 0 ? Math.min(queda / venta, 1) : null;
    return {
      parte, cotizaciones: aportes.length,
      real: m.metaReal === null ? null : minimoFacturar(m.metaReal, parte).neto, presupuestado: minimoFacturar(m.metaMes, parte).neto,
    };
  },

  /** `paraEditar`: si no se pudieron leer, falla (guardar encima borraría los que hay). */
  async parametros(paraEditar = false): Promise<ParametrosCostos> {
    const { data, error } = await supabase.from('ajustes_cotizacion').select('*').eq('id', 1).maybeSingle();
    if (error) throw error;
    if (paraEditar && !data) throw new Error('Tu cuenta no puede leer los costos guardados, así que no se pueden editar aquí. Falta el permiso para ver las cotizaciones.');
    const aj = data as { estructura_costos?: Partial<EstructuraCostos> | null; utilidad_por_tipo?: UtilidadPorTipo | null } | null;
    const e = aj?.estructura_costos || {};
    return {
      horasFacturables: num(e.horas_facturables) || HORAS_FACTURABLES_POR_OMISION,
      gastos: Array.isArray(e.gastos) ? limpiarGastos(e.gastos.map(g => ({ ...g, nombre: String(g.nombre || '') }))) : [],
      operacion: Array.isArray(e.operacion) && e.operacion.length ? limpiarOperacion(e.operacion.map(o => ({ ...o, nombre: String(o.nombre || '') })))
        : [{ nombre: 'Colación, bencina y estacionamiento', monto: num(e.operacion_dia) || OPERACION_DIA_POR_OMISION }],
      valorKm: num(e.valor_km) || VALOR_KM_POR_OMISION,
      utilidades: utilidadesDe(aj?.utilidad_por_tipo),
    };
  },

  /** Guarda los costos sin pisar lo demás de los ajustes. */
  async guardar(p: ParametrosCostos) {
    const operacion = limpiarOperacion(p.operacion);
    const costos = {
      gastos: limpiarGastos(p.gastos), horas_facturables: p.horasFacturables, operacion, operacion_dia: operacionDelDia(operacion), valor_km: Math.round(p.valorKm),
    };
    if (await faseAplicada(38)) {
      const { error } = await supabase.rpc('guardar_costos_empresa', { p: costos, p_utilidades: p.utilidades });
      if (error) throw error;
    } else {
      const aj = await ajustesService.get();
      await ajustesService.guardar({ estructura_costos: { ...aj.estructura_costos, ...costos }, utilidad_por_tipo: p.utilidades });
    }
    this.olvidar();
  },
};
