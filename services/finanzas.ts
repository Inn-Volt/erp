/**
 * Finanzas (fase 41): junta todo lo que mueve la plata de la empresa para calcular cada mes, y guarda los
 * pagos y los planes que no tienen otro lugar. La cuenta está en lib/finanzas.ts.
 */

import { supabase } from '@/lib/supabase';
import { leerTodo } from '@/lib/leerTodo';
import { cuentaTrabajo } from '@/lib/cobranza';
import { montoGastoCLP } from '@/lib/cotizador/utilidad';
import { faseAplicada } from '@/lib/fases';
import { sueldoDeFicha, vencimientosPendientes, type DatosFinanzas, type Movimiento, type MovimientoNuevo, type Vencimiento } from '@/lib/finanzas';
import { mesDe, moverMes } from '@/lib/meses';
import { indicadoresDelDia } from '@/hooks/useValoresDia';
import { cobranzaService, ivaRatio, planDeTrabajo, totalPesos } from '@/services/cobranza';
import { comprasService, tipoDoc } from '@/services/compras';
import { sinFactura } from '@/lib/facturaGasto';
import { costosEmpresaService } from '@/services/costosEmpresa';
import { documentosService } from '@/services/documentosVenta';
import { manoObraService } from '@/services/manoObra';
import { remuneracionesService } from '@/services/remuneraciones';
import { fechaLocal } from '@/utils';

/** Quien ve los sueldos ve las finanzas (es lo mismo que exige la base). */
export const PERMISOS_FINANZAS = ['gastos.aprobar', 'configuracion.gestionar'];

/** Un trabajo aprobado con saldo: lo que se puede planificar que va a entrar. */
export interface TrabajoPorCobrar { id: string; folio: string; nombre: string; saldo: number; atrasado: number; ivaRatio: number }
export interface CargaFinanzas {
  datos: DatosFinanzas; trabajos: TrabajoPorCobrar[];
  /** Todos los trabajos, para elegir cuáles quedan fuera (null = falta la fase 42). */ paraElegir: { id: string; folio: string; nombre: string; titulo: string }[] | null;
  /** Lo que la persona no puede ver y no está sumado. */ sinAcceso: string[];
}

const lanzar = (e: unknown) => { if (e) throw e; };
const num = (v: unknown) => Number(v) || 0;
const folioIV = (f: number) => `IV-${String(f).padStart(4, '0')}`;
const leerMovimiento = (m: Movimiento): Movimiento => ({ ...m, monto: num(m.monto) });

async function ajustes() {
  const conCorte = await faseAplicada(42);
  const { data, error } = await supabase.from('ajustes_cotizacion').select(`ppm_pct, tasa_renta_pct, contabilidad_desde, facturacion_activa${conCorte ? ', fijos_desde, trabajos_fuera' : ''}`).eq('id', 1).maybeSingle();
  lanzar(error);
  const a = data as { ppm_pct: number; tasa_renta_pct: number; contabilidad_desde: string; facturacion_activa: boolean; fijos_desde?: string; trabajos_fuera?: string[] } | null;
  const dia = a?.contabilidad_desde || `${mesDe(fechaLocal())}-01`;
  return { conCorte, facturacionActiva: !!a?.facturacion_activa,
    propios: { ppmPct: num(a?.ppm_pct), tasaRentaPct: num(a?.tasa_renta_pct ?? 12.5), desde: mesDe(dia), dia, fijosDesde: mesDe(a?.fijos_desde || dia), fuera: a?.trabajos_fuera || [] } };
}

export const finanzasService = {
  async cargar(puede: (c: string) => boolean): Promise<CargaFinanzas> {
    const { propios: aj, conCorte, facturacionActiva } = await ajustes();
    const desde = `${aj.desde}-01`;
    const verCobranza = ['facturacion.ver', 'facturacion.gestionar', 'cotizaciones.ver_costos'].some(puede);
    const verCompras = puede('compras.ver') || puede('compras.gestionar');
    const verGastos = puede('gastos.ver_todos') || puede('gastos.aprobar');
    const porDocumentos = facturacionActiva && await faseAplicada(36);

    const [trabajos, abonos, cobranza, documentos, compras, gastos, externos, equipo, valores, costos, dia, movimientos] = await Promise.all([
      cobranzaService.trabajos(), verCobranza ? cobranzaService.abonos() : [], cobranzaService.ajustes(),
      porDocumentos ? documentosService.listar({ desde }) : [],
      verCompras ? comprasService.listar({ desde }) : [],
      leerTodo<{ id: string; cotizacion_id: string | null; fecha: string; monto: number; compra_id?: string | null }>((a, b) => supabase.from('gastos').select('*').gte('fecha', desde).neq('estado', 'rechazado').order('fecha').order('id').range(a, b)),
      leerTodo<{ id: string; cotizacion_id: string | null; fecha: string; nombre: string; costo: number; monto_liquido: number | null; pagado: boolean }>((a, b) =>
        supabase.from('mano_obra').select('id, cotizacion_id, fecha, nombre, costo, monto_liquido, pagado').neq('tipo', 'interno').gte('fecha', desde).order('fecha').order('id').range(a, b)),
      manoObraService.equipo(), remuneracionesService.parametros(), costosEmpresaService.parametros(), indicadoresDelDia(),
      leerTodo<Movimiento>((a, b) => supabase.from('movimientos_empresa').select('*').order('fecha').order('id').range(a, b)),
    ]);
    lanzar(gastos.error || externos.error || movimientos.error);

    const deTrabajo = new Map(trabajos.map(t => [t.id, t]));
    const uf = dia?.uf.valor ?? valores.p.uf;
    return {
      datos: {
        hoy: fechaLocal(), ajustes: aj, porDocumentos,
        abonos: abonos.map(a => {
          const t = deTrabajo.get(a.cotizacion_id);
          return { ...a, ivaRatio: t ? ivaRatio(t) : 0, nombre: t?.clientes?.nombre_cliente || 'Abono', detalle: [t && folioIV(t.folio), t?.titulo].filter(Boolean).join(' · ') || 'Cobranza' };
        }),
        documentos,
        compras: compras.map(c => {
          const t = tipoDoc(c.tipo_doc);
          return { id: c.id, cotizacion_id: c.cotizacion_id, fecha: c.fecha, nombre: c.proveedor_nombre, detalle: [`${t.nombre}${c.folio ? ` ${c.folio}` : ''}`, c.descripcion || c.categoria].filter(Boolean).join(' · '),
            neto: num(c.neto) + num(c.exento), iva: num(c.iva), total: num(c.total), signo: c.tipo_doc === 'nota_credito' ? -1 as const : 1 as const, credito: t.conIva, pagada: c.pagada, vencimiento: c.vencimiento };
        }),
        gastos: sinFactura(gastos.data).map(g => ({ id: g.id, cotizacion_id: g.cotizacion_id, fecha: g.fecha, monto: num(g.monto) })),
        externos: externos.data.map(e => {
          const liquido = num(e.monto_liquido ?? e.costo);
          return { id: e.id, cotizacion_id: e.cotizacion_id, fecha: e.fecha, nombre: e.nombre, liquido, retencion: Math.max(num(e.costo) - liquido, 0), pagado: e.pagado };
        }),
        personas: equipo.filter(p => p.tipo === 'interno').map(p => ({ id: p.id, nombre: p.nombre, activa: p.activo, desde: mesDe(p.created_at || desde), ...sueldoDeFicha(p, valores.p) })),
        fijos: costos.gastos.map(g => ({ nombre: g.nombre, monto: montoGastoCLP(g, uf), desde: g.desde })),
        movimientos: movimientos.data.map(leerMovimiento),
      },
      trabajos: trabajos.map(t => {
        const c = cuentaTrabajo({ total: totalPesos(t), ivaRatio: ivaRatio(t), plan: planDeTrabajo(t, cobranza.plan), terminado: t.trabajo_estado === 'terminado', abonos: abonos.filter(a => a.cotizacion_id === t.id) });
        return { id: t.id, folio: folioIV(t.folio), nombre: t.clientes?.nombre_cliente || t.titulo || 'Trabajo', saldo: c.saldo, atrasado: c.atrasado, ivaRatio: ivaRatio(t) };
      }).filter(t => t.saldo > 0 && !aj.fuera.includes(t.id)),
      paraElegir: conCorte ? trabajos.map(t => ({ id: t.id, folio: folioIV(t.folio), nombre: t.clientes?.nombre_cliente || 'Sin cliente', titulo: t.titulo || '' })) : null,
      sinAcceso: [!verCobranza && 'los abonos', !verCompras && 'las compras', !verGastos && 'los gastos del equipo'].filter((x): x is string => !!x),
    };
  },

  async guardar(m: MovimientoNuevo, id?: string) {
    const { error } = id ? await supabase.from('movimientos_empresa').update(m).eq('id', id) : await supabase.from('movimientos_empresa').insert([m]);
    lanzar(error);
  },
  async eliminar(id: string) {
    const { error } = await supabase.from('movimientos_empresa').delete().eq('id', id);
    lanzar(error);
  },
  async movimiento(id: string): Promise<Movimiento | null> {
    const { data, error } = await supabase.from('movimientos_empresa').select('*').eq('id', id).maybeSingle();
    lanzar(error);
    return data ? leerMovimiento(data as Movimiento) : null;
  },
  async guardarAjustes(a: DatosFinanzas['ajustes']) {
    const { error } = await supabase.rpc('guardar_ajustes_finanzas', { p_ppm: a.ppmPct, p_tasa: a.tasaRentaPct, p_desde: a.dia,
      ...(await faseAplicada(42) ? { p_fijos_desde: `${a.fijosDesde}-01`, p_fuera: a.fuera } : {}) });
    lanzar(error);
  },

  /** Para el Inicio: Previred y F29 de los meses cerrados que vencen pronto o ya vencieron. */
  async vencimientos(hoy: string): Promise<Vencimiento[]> {
    if (!(await faseAplicada(41))) return [];
    const [{ propios: aj }, pagados, internos] = await Promise.all([
      ajustes(),
      supabase.from('movimientos_empresa').select('tipo, periodo').in('tipo', ['previred', 'impuesto']).eq('completo', true).gte('periodo', `${moverMes(mesDe(hoy), -3)}-01`),
      supabase.from('trabajadores').select('id', { head: true, count: 'exact' }).eq('tipo', 'interno').eq('activo', true).gt('sueldo_liquido', 0),
    ]);
    lanzar(pagados.error || internos.error);
    return vencimientosPendientes({ hoy, desde: aj.desde, fijosDesde: aj.fijosDesde, pagados: (pagados.data || []) as Pick<Movimiento, 'tipo' | 'periodo'>[], conSueldos: !!internos.count });
  },
};
