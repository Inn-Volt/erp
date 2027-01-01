/**
 * Los libros del mes para el contador (fase 15): lo facturado (ventas) y las compras con su IVA.
 * Fase 36: las ventas son los documentos emitidos (facturas, boletas y notas de crédito, que restan);
 * sin ella, los cobros de «Por facturar» marcados «Facturado».
 */

import { noDisponible } from '@/lib/faltaEnBase';
import { supabase } from '@/lib/supabase';
import { desglosarCobro, f29Estimado, ivaDelMes, type Desglose } from '@/lib/contabilidad';
import { sinFactura } from '@/lib/facturaGasto';
import { signoDoc, TIPOS_DOC } from '@/lib/facturacion';
import { cobranzaService, type AjustesCobranza } from '@/services/cobranza';
import { comprasService, tipoDoc, type Compra } from '@/services/compras';
import { documentosService, faltaFase36 } from '@/services/documentosVenta';

export interface VentaLibro extends Desglose { id: string; fecha: string; documento: string; cliente: string; rut: string; detalle: string; pagado: number }
export interface Libros {
  ventas: VentaLibro[]; compras: Compra[];
  /** Las ventas salen de los documentos emitidos (fase 36). */
  porDocumentos: boolean;
  /** No se pueden ver las compras. */
  sinCompras: boolean;
  gastos: number;
  /** Lo retenido al pagar boletas de honorarios (null = sin permiso para verlo). */
  retenciones: number | null;
  ajustes: AjustesCobranza;
}
interface FilaPF {
  id: string; fecha_factura: string | null; numero_factura: string | null; monto: number; monto_pagado: number | null; descripcion: string | null;
  clientes?: { nombre_cliente: string; rut: string | null } | null;
  cotizaciones?: { folio: number; subtotal: number | null; iva: number | null; total: number | null } | null;
}
type Hoja = { nombre: string; filas: Record<string, unknown>[] };

const folioIV = (f: number) => `IV-${String(f).padStart(4, '0')}`;
export const signoCompra = (c: Pick<Compra, 'tipo_doc'>) => (c.tipo_doc === 'nota_credito' ? -1 : 1);
/** Va en el libro con su neto (las boletas y otros documentos no dan IVA crédito). */
export const compraConCredito = (c: Pick<Compra, 'tipo_doc'>) => tipoDoc(c.tipo_doc).conIva || c.tipo_doc === 'factura_exenta';

async function ventas(desde: string, hasta: string): Promise<{ filas: VentaLibro[]; porDocumentos: boolean }> {
  const docs = await documentosService.listar({ desde, hasta }).catch(e => { if (faltaFase36(e)) return null; throw e; });
  if (docs) {
    return { porDocumentos: true, filas: [...docs].reverse().map(d => {
      const k = signoDoc(d.tipo);
      return {
        neto: k * d.neto, exento: k * d.exento, iva: k * d.iva, total: k * d.total, pagado: 0,
        id: d.id, fecha: d.fecha, documento: `${TIPOS_DOC[d.tipo].corto} ${d.folio}`, cliente: d.clientes?.nombre_cliente || 'Sin cliente',
        rut: d.clientes?.rut || '', detalle: [d.cotizaciones ? folioIV(d.cotizaciones.folio) : '', d.glosa].filter(Boolean).join(' · '),
      };
    }) };
  }
  const { data, error } = await supabase.from('por_facturar').select('id, fecha_factura, numero_factura, monto, monto_pagado, descripcion, clientes(nombre_cliente, rut), cotizaciones(folio, subtotal, iva, total)')
    .eq('etapa', 'facturado').gte('fecha_factura', desde).lte('fecha_factura', hasta).order('fecha_factura');
  if (error) throw error;
  return { porDocumentos: false, filas: ((data || []) as unknown as FilaPF[]).map(p => ({
    ...desglosarCobro(Number(p.monto), p.cotizaciones),
    id: p.id, fecha: p.fecha_factura || desde, documento: p.numero_factura || '—', cliente: p.clientes?.nombre_cliente || 'Sin cliente',
    rut: p.clientes?.rut || '', detalle: p.descripcion || (p.cotizaciones ? folioIV(p.cotizaciones.folio) : ''), pagado: Number(p.monto_pagado || 0),
  })) };
}

export async function cargarLibros({ desde, hasta, verCompras }: { desde: string; hasta: string; verCompras: boolean }): Promise<Libros> {
  const [v, compras, g, mo, ajustes] = await Promise.all([
    ventas(desde, hasta), verCompras ? comprasService.listar({ desde, hasta }) : [],
    supabase.from('gastos').select('*').gte('fecha', desde).lte('fecha', hasta).neq('estado', 'rechazado'),
    supabase.from('mano_obra').select('costo, monto_liquido').eq('honorarios', true).gte('fecha', desde).lte('fecha', hasta),
    cobranzaService.ajustes(),
  ]);
  if (g.error) throw g.error;
  if (mo.error && !noDisponible(mo.error)) throw mo.error;
  return {
    ventas: v.filas, porDocumentos: v.porDocumentos, compras, sinCompras: !verCompras, ajustes,
    gastos: sinFactura((g.data || []) as { monto: number; compra_id?: string | null }[]).reduce((s, x) => s + Number(x.monto), 0),
    retenciones: mo.error ? null : ((mo.data || []) as { costo: number; monto_liquido: number | null }[]).reduce((s, x) => s + Math.max(Number(x.costo) - Number(x.monto_liquido ?? x.costo), 0), 0),
  };
}

const CERO: Desglose = { neto: 0, exento: 0, iva: 0, total: 0 };
export function totalesLibros(l: Libros) {
  const ventas = l.ventas.reduce((s, x) => ({ neto: s.neto + x.neto, exento: s.exento + x.exento, iva: s.iva + x.iva, total: s.total + x.total }), CERO);
  const compras = l.compras.filter(compraConCredito).reduce((s, c) => {
    const k = signoCompra(c);
    return { neto: s.neto + k * Number(c.neto), exento: s.exento + k * Number(c.exento), iva: s.iva + k * Number(c.iva), total: s.total + k * Number(c.total) };
  }, CERO);
  return {
    ventas, compras, sinCredito: l.compras.filter(c => !compraConCredito(c)).reduce((s, c) => s + Number(c.total), 0), iva: ivaDelMes(ventas.iva, compras.iva),
    f29: f29Estimado({ debito: ventas.iva, credito: compras.iva, ventasNetas: ventas.neto + ventas.exento, ppmPct: l.ajustes.ppmPct, retenciones: l.retenciones || 0 }),
  };
}

export const hojasLibros = (l: Libros): Hoja[] => [
  { nombre: 'Ventas', filas: l.ventas.map(x => ({ Fecha: x.fecha, [l.porDocumentos ? 'Documento' : 'N° factura']: x.documento, RUT: x.rut, Cliente: x.cliente, Detalle: x.detalle,
    Neto: x.neto, Exento: x.exento, IVA: x.iva, Total: x.total, ...(l.porDocumentos ? {} : { Pagado: x.pagado }) })) },
  { nombre: 'Compras', filas: l.compras.map(c => { const k = signoCompra(c); return { Fecha: c.fecha, Documento: tipoDoc(c.tipo_doc).nombre, 'N°': c.folio || '', 'RUT proveedor': c.proveedor_rut || '', Proveedor: c.proveedor_nombre,
    Neto: k * Number(c.neto), Exento: k * Number(c.exento), IVA: k * Number(c.iva), Total: k * Number(c.total), Categoría: c.categoria || '', Pagada: c.pagada ? 'Sí' : 'No' }; }) },
];

/** El resumen del IVA y el F29 para quien solo ve los libros (quien ve los sueldos lleva el de Finanzas). */
export function hojasIva(l: Libros): Hoja[] {
  const { ventas, compras, sinCredito, iva, f29 } = totalesLibros(l);
  return [
    { nombre: 'Resumen', filas: [
      { Concepto: 'Ventas netas (afecto + exento)', Monto: ventas.neto + ventas.exento },
      { Concepto: 'IVA débito (ventas)', Monto: iva.debito },
      { Concepto: 'Compras netas con factura', Monto: compras.neto + compras.exento },
      { Concepto: 'IVA crédito (compras)', Monto: iva.credito },
      { Concepto: 'IVA a pagar (estimado, sin PPM ni retenciones)', Monto: iva.aPagar },
      { Concepto: 'Remanente de IVA crédito', Monto: iva.remanente },
      { Concepto: 'Compras sin IVA crédito (boletas y otros)', Monto: sinCredito },
      { Concepto: 'Gastos rendidos por el equipo', Monto: l.gastos },
    ] },
    ...(l.ajustes.facturacionActiva ? [{ nombre: 'F29 estimado', filas: [
      { Concepto: 'IVA a pagar (débito − crédito)', Monto: f29.ivaAPagar },
      { Concepto: `PPM (${l.ajustes.ppmPct} % de las ventas netas)`, Monto: f29.ppm },
      { Concepto: 'Retenciones de boletas de honorarios', Monto: f29.retenciones },
      { Concepto: 'Total estimado del F29 (referencial: lo confirma el contador)', Monto: f29.total },
      { Concepto: 'Remanente de IVA crédito', Monto: f29.remanente },
    ] }] : []),
  ];
}
