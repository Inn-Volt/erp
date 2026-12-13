/**
 * Datos del tablero del mes (fase 30). La cuenta está en lib/metaMensual.ts.
 *   · cotizaciones(): lo aprobado en el mes, lo aprobado por ejecutar y lo que espera respuesta.
 *   · cobranza(): cobrado en el mes, por cobrar y lo que se aparta para el SII (la misma cuenta del
 *     panel de dinero, fase 25); null sin la fase o sin permiso.
 *   · terminados(): los trabajos terminados con su venta, su costo real (cotizacion_resultado), su
 *     tipo de trabajo (fase 27) y el valor de la hora propia de su cierre (fase 29).
 */

import { supabase } from '@/lib/supabase';
import { faseAplicada } from '@/lib/fases';
import { cuentaTrabajo, resumenCobranza } from '@/lib/cobranza';
import { enMonedaExtranjera } from '@/lib/cotizador/planCobro';
import { cobradoDelMes, type CotMeta, type Terminado } from '@/lib/metaMensual';
import { ESTADOS_ESPERA, ESTADOS_VENTA } from '@/services/cotizaciones';
import { cobranzaService, ivaRatio, planDeTrabajo, totalPesos } from '@/services/cobranza';
import { cierresService } from '@/services/cierres';
import { costoReal, trabajosService } from '@/services/trabajos';
import { indicadoresDelDia } from '@/hooks/useValoresDia';
import { fechaLocal } from '@/utils';

const SEL = 'id, folio, titulo, estado, total, total_clp, subtotal, moneda, valor_uf, items, partidas, aceptada_at, created_at, trabajo_inicio, trabajo_estado';

export const metaMensualService = {
  async cotizaciones(): Promise<{ aprobadas: CotMeta[]; pendientes: CotMeta[] }> {
    const hoy = new Date();
    const inicioMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1).toISOString();
    const [delMes, sinFecha, porEjecutar, pendientes] = await Promise.all([
      supabase.from('cotizaciones').select(SEL).in('estado', ESTADOS_VENTA).gte('aceptada_at', inicioMes),
      supabase.from('cotizaciones').select(SEL).in('estado', ESTADOS_VENTA).is('aceptada_at', null).gte('created_at', inicioMes),
      supabase.from('cotizaciones').select(SEL).in('estado', ESTADOS_VENTA).in('trabajo_estado', ['por_iniciar', 'en_ejecucion']),
      supabase.from('cotizaciones').select(SEL).in('estado', ESTADOS_ESPERA),
    ]);
    for (const r of [delMes, sinFecha, porEjecutar, pendientes]) if (r.error) throw r.error;
    const aprobadas = new Map<string, CotMeta>();
    for (const c of [...(delMes.data || []), ...(sinFecha.data || []), ...(porEjecutar.data || [])] as CotMeta[]) aprobadas.set(c.id, c);
    return { aprobadas: [...aprobadas.values()], pendientes: (pendientes.data || []) as CotMeta[] };
  },

  async cobranza(): Promise<{ cobrado: number; sii: number; porCobrar: number } | null> {
    if (!(await faseAplicada(25))) return null;
    try {
      const [trabajos, abonos, aj] = await Promise.all([cobranzaService.trabajos(), cobranzaService.abonos(), cobranzaService.ajustes()]);
      const ind = trabajos.some(t => planDeTrabajo(t, aj.plan).some(enMonedaExtranjera)) ? await indicadoresDelDia() : null;
      const valores = ind ? { uf: ind.uf.valor, usd: ind.usd.valor } : undefined;
      const hoy = fechaLocal();
      const r = resumenCobranza(trabajos.map(t => {
        const terminado = t.trabajo_estado === 'terminado';
        return {
          cuenta: cuentaTrabajo({
            total: totalPesos(t), ivaRatio: ivaRatio(t), plan: planDeTrabajo(t, aj.plan), valores, terminado, ppmPct: aj.ppmPct,
            abonos: abonos.filter(a => a.cotizacion_id === t.id),
          }),
          desde: (terminado && t.trabajo_termino ? t.trabajo_termino : t.aceptada_at)?.slice(0, 10) ?? null,
        };
      }), hoy);
      const ratio = new Map(trabajos.map(t => [t.id, ivaRatio(t)]));
      return { ...cobradoDelMes({ abonos, mes: hoy.slice(0, 7), ivaRatioDe: id => ratio.get(id) ?? 0, ppmPct: aj.ppmPct }), porCobrar: r.porCobrar };
    } catch { return null; }
  },

  async terminados(): Promise<Terminado[]> {
    const [ts, conTipos, conCierres] = await Promise.all([trabajosService.listar(), faseAplicada(27), faseAplicada(29)]);
    const fin = ts.filter(t => t.trabajo_estado === 'terminado');
    const [tipos, valores] = await Promise.all([
      conTipos && fin.length
        ? supabase.from('cotizaciones').select('id, tipo_trabajo').in('id', fin.map(t => t.id))
          .then(({ data }) => new Map(((data || []) as { id: string; tipo_trabajo: string | null }[]).map(x => [x.id, x.tipo_trabajo])))
        : Promise.resolve(new Map<string, string | null>()),
      conCierres ? cierresService.valoresHora() : Promise.resolve(new Map<string, number>()),
    ]);
    return fin.map(t => ({
      id: t.id, folio: t.folio, titulo: t.titulo, cliente: t.clientes?.nombre_cliente ?? null, tipo: tipos.get(t.id) ?? null,
      venta: Number(t.resultado?.venta_neta || 0), costoReal: costoReal(t.resultado), valorHora: valores.get(t.id) ?? null,
    }));
  },
};
