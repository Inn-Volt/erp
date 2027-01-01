/**
 * Los datos del Inicio, en una sola carga (así la pantalla aparece completa y no de a pedazos).
 * Cada parte se pide solo si la persona tiene su permiso; si una falla, las demás se ven igual.
 */

import { noDisponible } from '@/lib/faltaEnBase';
import { supabase } from '@/lib/supabase';
import { cuentaTrabajo } from '@/lib/cobranza';
import { apartarParaSii } from '@/lib/contabilidad';
import { estadoFacturacion, resumenMes } from '@/lib/facturacion';
import { faseAplicada } from '@/lib/fases';
import type { Cuentas } from '@/lib/fondos';
import { mesActual, mesLocal } from '@/lib/metaMensual';
import type { DatosPendientes } from '@/lib/pendientes';
import { cobranzaService, ivaRatio, planDeTrabajo, totalPesos } from '@/services/cobranza';
import { costosEmpresaService } from '@/services/costosEmpresa';
import { documentosService } from '@/services/documentosVenta';
import { finanzasService, PERMISOS_FINANZAS } from '@/services/finanzas';
import { necesitaSeguimiento } from '@/services/cotizaciones';
import { anticiposService } from '@/services/fase5';
import { fondosService } from '@/services/fondos';
import { metaMensualService } from '@/services/metaMensual';
import type { Tarea } from '@/services/operacion';
import type { Cotizacion } from '@/types';
import { sumarDias } from '@/utils';

export interface Cita { id: string; titulo: string; fecha: string; hora_inicio: string | null; direccion: string | null; estado: string; tecnico_id: string | null; clientes?: { nombre_cliente: string } | null }
export interface TrabajoCurso { id: string; folio: number; titulo: string | null; trabajo_estado: string | null; cliente: string | null; /** % cobrado (null sin permiso de cobranza). */ cobrado: number | null }
export interface DatosInicio {
  pendientes: DatosPendientes;
  /** Algo no se pudo leer (sin conexión): lo que se ve está incompleto y no se puede decir «estás al día». */
  incompleto: boolean;
  proximas: Cita[];
  /** null: no se pudieron leer. */
  trabajos: TrabajoCurso[] | null;
  cobranza: { porCobrar: number; aparta: number } | null;
  esperando: { cuantas: number; monto: number } | null;
  meta: { cumplido: number; falta: number } | null;
  /** Plata de la persona para el día a día (fondos; antes, sus anticipos por rendir). */
  fondo: Pick<Cuentas, 'disponible' | 'debemos'> | null;
}

const diasDesde = (iso: string | null) => (iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)) : 0);
type Seguro = <T>(p: Promise<T>, si: T) => Promise<T>;
type Cot = Pick<Cotizacion, 'id' | 'folio' | 'estado' | 'total' | 'enviada_at' | 'vista_at' | 'seguimiento_at' | 'created_at'> & { titulo: string | null; total_clp: number | null; valida_hasta: string | null; clientes?: { nombre_cliente: string } | null };

async function cuentas(hoy: string, seguro: Seguro) {
  if (!(await faseAplicada(25))) return null;
  const [trabajos, abonos, aj, fuera] = await Promise.all([cobranzaService.trabajos(), cobranzaService.abonos(), cobranzaService.ajustes(), cobranzaService.fuera()]);
  const deLaEmpresa = abonos.filter(a => !fuera.has(a.cotizacion_id));
  // Sin la UF del día (los cobros en UF o dólares cuentan en 0): es un resumen; el detalle está en Cobranza.
  const filas = trabajos.map(t => ({ t, c: cuentaTrabajo({
    total: totalPesos(t), ivaRatio: ivaRatio(t), plan: planDeTrabajo(t, aj.plan), terminado: t.trabajo_estado === 'terminado',
    abonos: abonos.filter(a => a.cotizacion_id === t.id),
  }) }));
  const deTrabajo = new Map(trabajos.map(t => [t.id, t]));
  return {
    facturar: aj.facturacionActiva && await faseAplicada(36) ? await seguro(porFacturar(hoy, trabajos.map(t => t.id), deLaEmpresa), null) : null,
    porCobrar: filas.reduce((s, x) => s + x.c.saldo, 0),
    // Fase 28: lo que este mes hay que apartar para el SII (IVA y PPM de lo abonado).
    aparta: deLaEmpresa.filter(a => a.fecha.slice(0, 7) === hoy.slice(0, 7)).reduce((s, a) => {
      const t = deTrabajo.get(a.cotizacion_id);
      return s + (t ? apartarParaSii(a.monto, ivaRatio(t), aj.ppmPct).total : 0);
    }, 0),
    pct: new Map(filas.map(x => [x.t.id, x.c.pct])),
    atrasados: filas.filter(x => x.c.atrasado > 0).map(({ t, c }) => ({ id: t.id, folio: t.folio, titulo: t.titulo, cliente: t.clientes?.nombre_cliente || null, atrasado: c.atrasado })),
  };
}

/** Fase 36: lo cobrado sin factura de todos los trabajos (lo de meses anteriores, aparte). */
async function porFacturar(hoy: string, trabajos: string[], abonos: { cotizacion_id: string; fecha: string; monto: number }[]) {
  const docs = await documentosService.montos();
  const estados = trabajos.map(id => estadoFacturacion(abonos.filter(a => a.cotizacion_id === id), docs.filter(d => d.cotizacion_id === id), hoy.slice(0, 7)));
  const r = resumenMes({ hoy, abonos, docs, estados });
  return { pendiente: r.pendiente, atrasado: r.atrasado, diasQuedan: r.diasQuedan, aviso: r.aviso };
}

/** `comercial`: ve la agenda y las ventas de todos; si no, solo sus visitas, sus trabajos y sus tareas. */
export async function cargarInicio({ uid, hoy, puede, comercial, nombres }: {
  uid: string; hoy: string; puede: (c: string) => boolean; comercial: boolean; nombres: Record<string, string>;
}): Promise<DatosInicio> {
  const cobra = puede('facturacion.ver') || puede('facturacion.gestionar');
  const verMeta = puede('dashboard.ver') && (puede('cotizaciones.ver_costos') || puede('gastos.aprobar'));
  const vacio = Promise.resolve({ data: [] as unknown[], error: null });
  let incompleto = false;
  // Si falta un SQL o el permiso, esa parte no va; cualquier otra falla deja el resumen incompleto.
  const seguro: Seguro = async (p, si) => { try { return await p; } catch (e) { if (!noDisponible(e)) incompleto = true; return si; } };
  let visitas = supabase.from('agendamientos').select('id, titulo, fecha, hora_inicio, direccion, estado, tecnico_id, clientes(nombre_cliente)')
    .gte('fecha', sumarDias(hoy, -1)).lte('fecha', sumarDias(hoy, 7)).neq('estado', 'Cancelada').order('fecha').order('hora_inicio', { nullsFirst: true }).limit(60);
  if (!(comercial && puede('agenda.ver'))) visitas = visitas.eq('tecnico_id', uid);

  const [ag, so, co, tr, ta, inf, cta, meta, fondo, impuestos] = await Promise.all([
    visitas,
    puede('solicitudes.ver') && comercial
      ? supabase.from('solicitudes').select('id, folio, descripcion, estado, created_at, clientes(nombre_cliente)')
        .in('estado', ['NUEVA', 'EN_REVISION', 'ANALIZADA_IA', 'PENDIENTE_INFO', 'LISTA_COTIZAR']).order('created_at', { ascending: false }).limit(20) : vacio,
    puede('cotizaciones.ver') && comercial
      ? supabase.from('cotizaciones').select('id, folio, titulo, estado, total, total_clp, enviada_at, vista_at, seguimiento_at, created_at, valida_hasta, clientes(nombre_cliente)')
        .eq('estado', 'Enviada').order('enviada_at', { ascending: true }).limit(60) : vacio,
    puede('cotizaciones.ver')
      ? supabase.from('cotizaciones').select('id, folio, titulo, trabajo_estado, clientes(nombre_cliente)')
        .eq('estado', 'Aprobada').in('trabajo_estado', ['por_iniciar', 'en_ejecucion']).order('aceptada_at').limit(40) : vacio,
    supabase.from('tareas').select('id, titulo, descripcion, fecha_limite').eq('asignado_id', uid).in('estado', ['pendiente', 'en_progreso']).order('fecha_limite', { ascending: true, nullsFirst: false }).limit(30),
    puede('informes.crear')
      ? supabase.from('informes_servicio').select('id, folio, titulo, cliente_nombre').eq('estado', 'borrador').eq('tecnico_id', uid).order('updated_at', { ascending: false }).limit(5) : vacio,
    cobra ? seguro(cuentas(hoy, seguro), null) : null,
    verMeta ? seguro(Promise.all([costosEmpresaService.modelo(), metaMensualService.cotizaciones()]).then(([modelo, { aprobadas }]) => {
      const m = mesActual({ aprobadas, modelo, mes: mesLocal(new Date().toISOString()) });
      return m.cumplido === null ? null : { cumplido: m.cumplido, falta: m.falta };
    }), null) : null,
    seguro(faseAplicada(19).then(async si => {
      if (si) return await fondosService.situacion();
      const a = (await anticiposService.listar(uid)).filter(x => x.estado === 'entregado');
      return a.length ? { disponible: a.reduce((s, x) => s + Number(x.saldo ?? x.monto), 0), debemos: 0, en_revision: 0 } : null;
    }), null),
    PERMISOS_FINANZAS.some(puede) ? seguro(finanzasService.vencimientos(hoy), []) : [],
  ]);

  if ([ag, so, co, tr, ta, inf].some(r => r.error && !noDisponible(r.error))) incompleto = true;

  const citas = (ag.data || []) as unknown as Cita[];
  const cots = (co.data || []) as unknown as Cot[];
  const curso = (tr.data || []) as unknown as (Omit<TrabajoCurso, 'cliente' | 'cobrado'> & { clientes?: { nombre_cliente: string } | null })[];
  return {
    incompleto,
    pendientes: {
      hoy,
      atrasados: cta?.atrasados || [],
      visitas: citas.map(c => ({ id: c.id, titulo: c.titulo, fecha: c.fecha, hora_inicio: c.hora_inicio, direccion: c.direccion, estado: c.estado,
        cliente: c.clientes?.nombre_cliente || null, mia: c.tecnico_id === uid, responsable: (c.tecnico_id && nombres[c.tecnico_id]) || null })),
      tareas: (ta.data || []) as Pick<Tarea, 'id' | 'titulo' | 'descripcion' | 'fecha_limite'>[] as DatosPendientes['tareas'],
      cotizaciones: cots.map(c => ({ id: c.id, folio: c.folio, titulo: c.titulo || null, cliente: c.clientes?.nombre_cliente || null, total: Number(c.total_clp ?? c.total),
        valida_hasta: c.valida_hasta, vista_at: c.vista_at || null, dias: diasDesde(c.enviada_at || null), seguir: necesitaSeguimiento(c) })),
      solicitudes: ((so.data || []) as unknown as { id: string; folio: number; descripcion: string; estado: string; created_at: string; clientes?: { nombre_cliente: string } | null }[])
        .map(s => ({ id: s.id, folio: s.folio, descripcion: s.descripcion, estado: s.estado, cliente: s.clientes?.nombre_cliente || null, dias: diasDesde(s.created_at) })),
      informes: ((inf.data || []) as { id: string; folio: number; titulo: string; cliente_nombre: string }[]).map(i => ({ id: i.id, folio: i.folio, titulo: i.titulo, cliente: i.cliente_nombre })),
      gastosObservados: fondo?.en_revision || 0,
      facturar: cta?.facturar ?? null,
      impuestos,
    },
    proximas: citas.filter(c => c.fecha > hoy && c.estado !== 'Realizada'),
    trabajos: tr.error ? null : curso.map(t => ({ id: t.id, folio: t.folio, titulo: t.titulo, trabajo_estado: t.trabajo_estado, cliente: t.clientes?.nombre_cliente || null, cobrado: cta ? cta.pct.get(t.id) ?? 0 : null })),
    cobranza: cta && { porCobrar: cta.porCobrar, aparta: cta.aparta },
    esperando: puede('cotizaciones.ver') && comercial && !co.error ? { cuantas: cots.length, monto: cots.reduce((s, c) => s + Number(c.total_clp ?? c.total), 0) } : null,
    meta,
    fondo: fondo && (fondo.disponible > 0 || fondo.debemos > 0) ? { disponible: fondo.disponible, debemos: fondo.debemos } : null,
  };
}
