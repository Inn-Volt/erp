/**
 * Facturación por abono (fase 36). En las instalaciones (contratos de instalación o confección de
 * especialidades) y en los servicios, la factura se emite cuando se recibe el pago o parte de él:
 * cada abono se factura en el mes en que llega, por lo que llegó. Facturar antes de cobrar se puede,
 * pero adelanta el IVA; la venta de productos sin instalación se factura al entregarlos.
 *
 * Cada trabajo compara lo cobrado (sus abonos) con lo facturado (facturas y boletas, menos las notas
 * de crédito): lo cobrado que todavía no tiene documento hay que facturarlo, y si llegó en un mes
 * anterior está atrasado. Sin React ni Supabase (pruebas: tests/unit/facturacion.test.ts).
 */

import { desglosarCobro, type Desglose } from '@/lib/contabilidad';
import { finDeMes, mesDe, nombreMes } from '@/lib/meses';

export type TipoDoc = 33 | 34 | 39 | 61;
export const TIPOS_DOC: Record<TipoDoc, { nombre: string; corto: string }> = {
  33: { nombre: 'Factura electrónica', corto: 'Factura' },
  34: { nombre: 'Factura exenta electrónica', corto: 'Factura exenta' },
  39: { nombre: 'Boleta electrónica', corto: 'Boleta' },
  61: { nombre: 'Nota de crédito electrónica', corto: 'Nota de crédito' },
};
/** Lo que se emite por un abono (la nota de crédito se emite desde el documento que corrige). */
export const TIPOS_VENTA = [33, 39, 34] as const;
export type TipoVenta = typeof TIPOS_VENTA[number];

/** Código de referencia de la nota de crédito: 1 anula el documento, 3 corrige su monto. */
export type CodRef = 1 | 3;
export const COD_REF: Record<CodRef, string> = { 1: 'Anula el documento', 3: 'Corrige el monto' };

/** Desde qué día del mes se avisa que queda poco para facturar lo cobrado. */
export const DIA_AVISO = 25;

export interface DocVenta { id: string; tipo: TipoDoc; folio: string; fecha: string; neto: number; exento: number; iva: number; total: number; referencia_id: string | null }

const n = (v: unknown) => Math.round(Number(v) || 0);
export const signoDoc = (t: TipoDoc) => (t === 61 ? -1 : 1);

/** Lo facturado (con IVA): facturas y boletas, menos las notas de crédito. */
export const facturadoDe = (docs: Pick<DocVenta, 'tipo' | 'total'>[]) => docs.reduce((s, d) => s + signoDoc(d.tipo) * n(d.total), 0);

/** Lo que queda de un documento para corregir con notas de crédito. */
export const restanteDe = (doc: Pick<DocVenta, 'id' | 'total'>, docs: Pick<DocVenta, 'tipo' | 'total' | 'referencia_id'>[]) =>
  Math.max(n(doc.total) - docs.filter(d => d.tipo === 61 && d.referencia_id === doc.id).reduce((s, d) => s + n(d.total), 0), 0);

export const folioValido = (f: string) => /^\d{1,10}$/.test(f.trim());

export interface EstadoFacturacion {
  cobrado: number;
  facturado: number;
  /** Lo cobrado que todavía no tiene factura ni boleta. */
  pendiente: number;
  /** De lo pendiente, lo que llegó en un mes anterior (se debió facturar en su mes). */
  atrasado: number;
  /** Lo facturado que el cliente todavía no paga (se facturó antes de cobrar). */
  adelantado: number;
  /** La fecha del abono más antiguo que falta facturar. */
  desde: string | null;
}

/**
 * Lo cobrado y lo facturado de un trabajo en el mes `mes` («2026-12»). Lo facturado va cubriendo
 * los abonos del más antiguo al más nuevo: lo que queda sin cubrir es lo que falta facturar.
 */
export function estadoFacturacion(abonos: { fecha: string; monto: number }[], docs: Pick<DocVenta, 'tipo' | 'total'>[], mes: string): EstadoFacturacion {
  const cobrado = abonos.reduce((s, a) => s + n(a.monto), 0);
  const facturado = facturadoDe(docs);
  let cubre = Math.max(facturado, 0), atrasado = 0;
  let desde: string | null = null;
  for (const a of [...abonos].sort((x, y) => x.fecha.localeCompare(y.fecha))) {
    const falta = n(a.monto) - Math.min(n(a.monto), cubre);
    cubre = Math.max(cubre - n(a.monto), 0);
    if (falta <= 0) continue;
    desde ??= a.fecha;
    if (mesDe(a.fecha) < mes) atrasado += falta;
  }
  return { cobrado, facturado, pendiente: Math.max(cobrado - facturado, 0), atrasado, adelantado: Math.max(facturado - cobrado, 0), desde };
}

export type AvisoMes = 'ultimo_dia' | 'pronto' | null;
export interface ResumenMes {
  /** Lo cobrado en el mes (los abonos con fecha del mes). */
  cobrado: number;
  /** Lo facturado en el mes (los documentos con fecha del mes, menos las notas de crédito). */
  facturado: number;
  /** Lo que falta facturar de todos los trabajos, y de eso lo atrasado (de meses anteriores). */
  pendiente: number;
  atrasado: number;
  /** Días que quedan del mes después de hoy (0 = hoy es el último). */
  diasQuedan: number;
  /** Lo cobrado este mes sin factura y el mes se acaba: desde el día 25, y el último día. */
  aviso: AvisoMes;
}

export function resumenMes(o: {
  hoy: string;
  abonos: { fecha: string; monto: number }[];
  docs: Pick<DocVenta, 'tipo' | 'total' | 'fecha'>[];
  estados: Pick<EstadoFacturacion, 'pendiente' | 'atrasado'>[];
}): ResumenMes {
  const mes = mesDe(o.hoy);
  const delMes = (f: string) => mesDe(f) === mes;
  const pendiente = o.estados.reduce((s, e) => s + e.pendiente, 0);
  const atrasado = o.estados.reduce((s, e) => s + e.atrasado, 0);
  const diasQuedan = Math.round((Date.parse(finDeMes(mes)) - Date.parse(o.hoy)) / 86_400_000);
  const dia = Number(o.hoy.slice(8, 10));
  return {
    cobrado: o.abonos.filter(a => delMes(a.fecha)).reduce((s, a) => s + n(a.monto), 0),
    facturado: facturadoDe(o.docs.filter(d => delMes(d.fecha))),
    pendiente, atrasado, diasQuedan,
    aviso: pendiente - atrasado <= 0 ? null : diasQuedan === 0 ? 'ultimo_dia' : dia >= DIA_AVISO ? 'pronto' : null,
  };
}

type Cot = { subtotal?: number | null; iva?: number | null; total?: number | null } | null | undefined;

/**
 * Neto, exento e IVA de un documento por `monto` (con IVA): en la proporción de la cotización; la
 * factura exenta, todo exento; la nota de crédito, en la proporción del documento que corrige.
 */
export function montosDocumento(tipo: TipoDoc, monto: number, cot?: Cot, ref?: Pick<DocVenta, 'neto' | 'exento' | 'iva' | 'total'> | null): Desglose {
  const total = n(monto);
  if (tipo === 34) return { neto: 0, exento: total, iva: 0, total };
  if (tipo === 61 && ref && n(ref.total) > 0) {
    const iva = Math.round((total * n(ref.iva)) / n(ref.total));
    const exento = Math.min(total - iva, Math.round((total * n(ref.exento)) / n(ref.total)));
    return { neto: total - iva - exento, exento, iva, total };
  }
  return desglosarCobro(total, cot);
}

/** El documento que corresponde: boleta a una persona sin giro, exenta si la cotización no lleva IVA. */
export function tipoSugerido(cliente: { tipo_persona?: string | null; giro?: string | null } | null | undefined, cot: Cot): TipoVenta {
  if (cot && n(cot.total) > 0 && n(cot.iva) <= 0) return 34;
  if (cliente?.tipo_persona === 'persona' && !cliente.giro?.trim()) return 39;
  return 33;
}

const pesos = (v: number) => `$${new Intl.NumberFormat('es-CL').format(n(v))}`;
const fechaCL = (f: string) => f.split('-').reverse().join('-');
const corta = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/**
 * Lo que dice el documento: el nombre del ítem («Abono 2 · IV-0084 Tablero») y la descripción con el
 * total del contrato, lo facturado antes (cada documento con su N°, fecha y monto) y lo que queda.
 */
export function textoDocumento(o: {
  folio: string; titulo: string | null; totalContrato: number; monto: number;
  anteriores: Pick<DocVenta, 'tipo' | 'folio' | 'fecha' | 'total'>[];
}): { nombre: string; descripcion: string } {
  const previos = o.anteriores.filter(d => d.tipo !== 61).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const antes = facturadoDe(o.anteriores);
  const queda = Math.max(n(o.totalContrato) - antes - n(o.monto), 0);
  const etiqueta = queda > 0 ? `Abono ${previos.length + 1}` : previos.length ? 'Saldo final' : 'Pago total';
  const nombre = corta(`${etiqueta} · ${o.folio}${o.titulo ? ` ${o.titulo}` : ''}`, 80);
  const notas = o.anteriores.filter(d => d.tipo === 61).reduce((s, d) => s + n(d.total), 0);
  const lista = previos.map(d => `${TIPOS_DOC[d.tipo].corto.toLowerCase()} N° ${d.folio} del ${fechaCL(d.fecha)} por ${pesos(d.total)}`);
  const partes = [
    `Cotización ${o.folio}${o.titulo ? ` «${o.titulo}»` : ''}: total ${pesos(o.totalContrato)} IVA incluido.`,
    previos.length ? `Facturado antes: ${lista.join('; ')}${notas > 0 ? `, menos notas de crédito por ${pesos(notas)}` : ''}.` : '',
    `Este documento: ${pesos(o.monto)}.${queda > 0 ? ` Queda por facturar: ${pesos(queda)}.` : ''}`,
  ];
  return { nombre, descripcion: corta(partes.filter(Boolean).join(' '), 1000) };
}

/** «noviembre 2026» del mes de una fecha, para decir de cuándo es lo atrasado. */
export const mesDeFecha = (f: string) => nombreMes(mesDe(f));
