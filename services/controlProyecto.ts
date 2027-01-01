'use client';

/**
 * Lo que necesita el análisis de proyecto de un trabajo (fase 22): la cotización, sus gastos,
 * compras, mano de obra (con su línea del presupuesto), horas de antes y cobros, el presupuesto de
 * ejecución y el detalle de cada compra y gasto; las partidas para elegir al registrar, y guarda el
 * plan del flujo de caja. Las cuentas: lib/controlProyecto.ts y lib/analisisProyecto.ts.
 */

import { supabase } from '@/lib/supabase';
import {
  opcionesDePartida, type CobroCP, type CompraCP, type DocumentoLineaCP, type FlujoPlan, type GastoCP, type HoraCP, type ManoObraCP, type PartidaOpcion,
} from '@/lib/controlProyecto';
import { sinFactura } from '@/lib/facturaGasto';
import { anteproyectoService, type LineaPresupuestoBD } from '@/services/anteproyecto';
import { faseAplicada } from '@/lib/fases';
import { cobranzaService } from '@/services/cobranza';
import type { GenteProyecto, HitoCobro, Linea, Moneda, PartidaCot } from '@/lib/cotizador/tipos';

export interface CotizacionControl {
  id: string; folio: number; titulo: string | null; items: Linea[]; partidas: PartidaCot[]; moneda: Moneda | null; valor_uf: number | null;
  total: number | null; total_clp: number | null; plan_cobro: HitoCobro[] | null; flujo_plan: unknown;
  trabajo_inicio: string | null; aceptada_at: string | null;
  trabajo_estado?: string | null;
  gente?: GenteProyecto | null;
}
export interface DatosControl {
  cot: CotizacionControl; gastos: GastoCP[]; compras: CompraCP[]; manoObra: ManoObraCP[]; horas: HoraCP[]; cobros: CobroCP[];
  /** El presupuesto de ejecución y el detalle de compras y gastos. */
  presupuesto: LineaPresupuestoBD[]; lineas: DocumentoLineaCP[];
}

// Las partidas de cada trabajo, una vez por sesión (cambian solo si la cotización vuelve a borrador).
const cachePartidas = new Map<string, Promise<PartidaOpcion[]>>();
const lanzar = (error: { message: string } | null) => { if (error) throw error; };

export const controlProyectoService = {
  /** Las partidas de una cotización, numeradas como en la cotización (vacío si no se puede leer). */
  partidasDe(cotId: string): Promise<PartidaOpcion[]> {
    if (!cachePartidas.has(cotId)) {
      const p = Promise.resolve(supabase.from('cotizaciones').select('partidas').eq('id', cotId).maybeSingle())
        .then(({ data, error }) => (error ? [] : opcionesDePartida((data as { partidas?: PartidaCot[] } | null)?.partidas)))
        .catch(() => [] as PartidaOpcion[]);
      cachePartidas.set(cotId, p);
      p.then(l => { if (!l.length) cachePartidas.delete(cotId); });
    }
    return cachePartidas.get(cotId)!;
  },

  async datos(cotId: string): Promise<DatosControl> {
    const conGente = await faseAplicada(47);
    const [c, g, k, m, h, cobros, presupuesto] = await Promise.all([
      supabase.from('cotizaciones')
        .select(`id, folio, titulo, items, partidas, moneda, valor_uf, total, total_clp, plan_cobro, flujo_plan, trabajo_inicio, aceptada_at, trabajo_estado${conGente ? ', gente' : ''}`)
        .eq('id', cotId).single(),
      supabase.from('gastos').select('*').eq('cotizacion_id', cotId),
      supabase.from('compras')
        .select('id, fecha, tipo_doc, folio, proveedor_nombre, proveedor_rut, neto, exento, iva, total, pagada, fecha_pago, partida_id, tipo_costo, descripcion')
        .eq('cotizacion_id', cotId),
      supabase.from('mano_obra')
        .select('id, fecha, tipo, nombre, horas, jornadas, monto_liquido, honorarios, costo, pagado, fecha_pago, documento, nota, partida_id, trabajador_id, clase, presupuesto_linea_id, created_at')
        .eq('cotizacion_id', cotId).order('fecha', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('horas_trabajo').select('id, fecha, horas, costo_hora, usuario_id, nota').eq('cotizacion_id', cotId),
      // Lo cobrado: los abonos (fase 25) y lo anotado antes en «Por facturar».
      cobranzaService.pagosParaControl(cotId),
      anteproyectoService.lineas(cotId),
    ]);
    for (const r of [c, g, k, m, h]) lanzar(r.error);
    // Sin permiso para ver compras o mano de obra, la base no devuelve filas: igual que cotizacion_resultado.
    // Un gasto rendido con factura cuenta como su compra (fase 45): su detalle también.
    const rendidos = (g.data || []) as (GastoCP & { compra_id?: string | null })[], compras = (k.data || []) as CompraCP[];
    const gastos = sinFactura(rendidos), compraDe = new Map(rendidos.filter(x => x.compra_id).map(x => [x.id, x.compra_id!]));
    const lineas = (await anteproyectoService.lineasDeDocumentos(compras.map(x => x.id), rendidos.map(x => x.id)))
      .map(l => (l.gasto_id && compraDe.has(l.gasto_id) ? { ...l, compra_id: compraDe.get(l.gasto_id)!, gasto_id: null } : l));
    const manoObra = ((m.data || []) as ManoObraCP[]).map(x => ({
      ...x, horas: x.horas === null ? null : Number(x.horas), jornadas: x.jornadas === null || x.jornadas === undefined ? null : Number(x.jornadas),
      monto_liquido: x.monto_liquido === null ? null : Number(x.monto_liquido), costo: Number(x.costo),
    }));
    return {
      cot: c.data as unknown as CotizacionControl,
      gastos, compras, manoObra, horas: (h.data || []) as HoraCP[], cobros, presupuesto, lineas,
    };
  },

  async guardarFlujo(cotId: string, plan: FlujoPlan) {
    const { error } = await supabase.from('cotizaciones').update({ flujo_plan: plan }).eq('id', cotId);
    if (error) throw error;
  },
};
