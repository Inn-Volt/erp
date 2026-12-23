/**
 * Lo que hay que hacer, en una sola lista y en orden: primero lo que cuesta plata o ya pasó (cobros
 * atrasados, tareas vencidas), después lo de hoy y al final lo que puede esperar unas horas. Cada cosa
 * trae a dónde ir para resolverla. Sin React ni Supabase (pruebas: tests/unit/pendientes.test.ts).
 */

import { enlaceTrabajo } from '@/lib/enlaces';
import type { AvisoMes } from '@/lib/facturacion';
import type { Vencimiento } from '@/lib/finanzas';
import { diaYMes, nombreMes } from '@/lib/meses';

export type Tono = 'urgente' | 'hoy' | 'pendiente';
export interface Pendiente {
  clave: string; tono: Tono; tipo: 'cobro' | 'visita' | 'tarea' | 'cotizacion' | 'solicitud' | 'gasto' | 'informe' | 'impuesto';
  titulo: string; detalle: string; monto?: number; href: string; accion: string;
}

export interface DatosPendientes {
  hoy: string;
  atrasados: { id: string; folio: number; titulo: string | null; cliente: string | null; atrasado: number }[];
  visitas: { id: string; titulo: string; fecha: string; hora_inicio: string | null; direccion: string | null; estado: string; cliente: string | null; mia: boolean; responsable: string | null }[];
  tareas: { id: string; titulo: string; descripcion: string | null; fecha_limite: string | null }[];
  cotizaciones: { id: string; folio: number; titulo: string | null; cliente: string | null; total: number; valida_hasta: string | null; vista_at: string | null; dias: number; seguir: boolean }[];
  solicitudes: { id: string; folio: number; descripcion: string; cliente: string | null; estado: string; dias: number }[];
  informes: { id: string; folio: number; titulo: string; cliente: string }[];
  /** Plata de gastos rendidos que se observaron y hay que corregir. */
  gastosObservados: number;
  /** Fase 36: lo cobrado sin factura (y de eso lo de meses anteriores); null sin facturación por abono. */
  facturar?: { pendiente: number; atrasado: number; diasQuedan: number; aviso: AvisoMes } | null;
  /** Fase 41: Previred y F29 de los meses cerrados que vencen pronto o ya vencieron. */
  impuestos?: Vencimiento[];
}

const f4 = (n: number) => String(n).padStart(4, '0');
const cuantos = (d: number) => (d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`);
const partes = (...x: (string | null | undefined | false)[]) => x.filter(Boolean).join(' · ');
const dias = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const recorta = (t: string, n = 90) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

export function pendientes(d: DatosPendientes): Pendiente[] {
  const { hoy } = d;
  const lista: { peso: number; p: Pendiente }[] = [];
  const pon = (peso: number, p: Pendiente) => lista.push({ peso, p });

  for (const x of d.atrasados) pon(10 - Math.min(x.atrasado / 1e8, 1), {
    clave: `cobro-${x.id}`, tono: 'urgente', tipo: 'cobro', titulo: `Cobrar a ${x.cliente || 'cliente'}`,
    detalle: partes(`IV-${f4(x.folio)}`, x.titulo, 'el plan ya lo esperaba'), monto: x.atrasado, href: enlaceTrabajo(x.id, 'cobranza'), accion: 'Ver la cuenta',
  });
  if (d.facturar && d.facturar.pendiente > 0) {
    const f = d.facturar, urge = f.atrasado > 0 || !!f.aviso;
    pon(urge ? 9 : 55, {
      clave: 'facturar', tono: urge ? 'urgente' : 'pendiente', tipo: 'cobro', titulo: 'Facturar lo cobrado',
      detalle: f.atrasado > 0 ? 'Hay abonos de meses anteriores sin factura' : f.diasQuedan === 0 ? 'Cobrado sin factura · hoy cierra el mes'
        : `Cobrado sin factura · el mes cierra en ${f.diasQuedan} día${f.diasQuedan === 1 ? '' : 's'}`,
      monto: f.pendiente, href: '/facturacion?vista=por_facturar', accion: 'Facturar',
    });
  }
  for (const v of d.impuestos || []) {
    const quedan = dias(hoy, v.vence);
    pon(quedan < 0 ? 8 : quedan <= 1 ? 11 : 22, {
      clave: `impuesto-${v.tipo}-${v.mes}`, tono: quedan <= 1 ? 'urgente' : 'hoy', tipo: 'impuesto',
      titulo: `${v.tipo === 'previred' ? 'Pagar Previred' : 'Declarar y pagar el F29'} de ${nombreMes(v.mes).split(' ')[0]}`,
      detalle: quedan < 0 ? `Venció el ${diaYMes(v.vence)}: mientras antes se pague, menos recargo` : quedan === 0 ? 'Vence hoy' : quedan === 1 ? 'Vence mañana' : `Vence el ${diaYMes(v.vence)}`,
      href: `/finanzas?mes=${v.mes}`, accion: 'Ver cuánto es',
    });
  }
  if (d.gastosObservados > 0) pon(12, {
    clave: 'gastos', tono: 'urgente', tipo: 'gasto', titulo: 'Corregir gastos observados', detalle: 'Te los devolvieron con una observación',
    monto: d.gastosObservados, href: '/gastos', accion: 'Corregir',
  });
  for (const v of d.visitas) {
    if (v.estado === 'Realizada' || v.fecha > hoy || (v.fecha < hoy && !v.mia)) continue;
    const pasada = v.fecha < hoy;
    pon(pasada ? 14 : 20 + Number((v.hora_inicio || '08:00').slice(0, 2)) / 100, {
      clave: `visita-${v.id}`, tono: pasada ? 'urgente' : 'hoy', tipo: 'visita',
      titulo: pasada ? `Cerrar la visita: ${v.titulo}` : `${v.hora_inicio ? `${v.hora_inicio.slice(0, 5)} · ` : ''}${v.titulo}`,
      detalle: partes(v.cliente, pasada ? 'era ayer' : v.direccion, !v.mia && v.responsable), href: `/visita/${v.id}`, accion: 'Abrir visita',
    });
  }
  for (const t of d.tareas) {
    const vence = t.fecha_limite ? dias(hoy, t.fecha_limite) : null;
    if (vence !== null && vence > 0) continue;   // las de más adelante están en Tareas
    // Las tareas de seguimiento traen el enlace a su cotización.
    const enlace = (t.descripcion || '').match(/\/cotizador\?edit=[0-9a-f-]{36}/)?.[0];
    pon(vence === null ? 60 : vence < 0 ? 16 : 24, {
      clave: `tarea-${t.id}`, tono: vence === null ? 'pendiente' : vence < 0 ? 'urgente' : 'hoy', tipo: 'tarea', titulo: t.titulo,
      detalle: partes('Tarea', vence !== null && (vence < 0 ? `vencía ${cuantos(-vence)}` : 'vence hoy')), href: enlace || '/tareas', accion: enlace ? 'Abrir' : 'Ver tarea',
    });
  }
  for (const c of d.cotizaciones) {
    const quedan = c.valida_hasta ? dias(hoy, c.valida_hasta) : null;
    const porVencer = quedan !== null && quedan <= 3;
    if (!porVencer && !c.seguir) continue;
    const vence = quedan === null ? '' : quedan < 0 ? 'ya venció' : quedan === 0 ? 'vence hoy' : quedan === 1 ? 'vence mañana' : `vence en ${quedan} días`;
    pon(porVencer ? 30 + Math.max(quedan!, -5) / 10 : 45, {
      clave: `cot-${c.id}`, tono: porVencer ? 'hoy' : 'pendiente', tipo: 'cotizacion', titulo: `Llamar a ${c.cliente || 'cliente'}`,
      detalle: partes(`IV-${f4(c.folio)}`, c.titulo, c.vista_at ? 'la abrió' : 'no la ha abierto', porVencer ? vence : `enviada ${cuantos(c.dias)}`),
      monto: c.total, href: `/cotizador?edit=${c.id}`, accion: 'Dar seguimiento',
    });
  }
  for (const s of d.solicitudes) {
    const porCotizar = s.estado === 'LISTA_COTIZAR';
    if (s.estado === 'VISITA_AGENDADA') continue;   // ya está en la agenda
    pon((porCotizar ? 40 : 50) - Math.min(s.dias, 60) / 100, {
      clave: `sol-${s.id}`, tono: porCotizar || s.dias >= 3 ? 'hoy' : 'pendiente', tipo: 'solicitud',
      titulo: `${porCotizar ? 'Cotizar' : s.estado === 'PENDIENTE_INFO' ? 'Pedir lo que falta' : 'Atender'}: ${recorta(s.descripcion)}`,
      detalle: partes(`SOL-${f4(s.folio)}`, s.cliente || 'Sin cliente', `llegó ${cuantos(s.dias)}`),
      href: porCotizar ? `/cotizador?solicitud=${s.id}` : `/solicitudes?ver=${s.id}`, accion: porCotizar ? 'Cotizar' : 'Revisar',
    });
  }
  for (const i of d.informes) pon(55, {
    clave: `inf-${i.id}`, tono: 'pendiente', tipo: 'informe', titulo: `Terminar el informe${i.titulo ? `: ${i.titulo}` : ''}`,
    detalle: partes(`IT-${f4(i.folio)}`, i.cliente, 'en borrador'), href: `/informes/${i.id}`, accion: 'Continuar',
  });

  return lista.sort((a, b) => a.peso - b.peso).map(x => x.p);
}

/** El saludo según la hora. */
export const saludo = (hora: number) => (hora < 12 ? 'Buenos días' : hora < 20 ? 'Buenas tardes' : 'Buenas noches');
