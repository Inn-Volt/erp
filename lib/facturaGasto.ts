/**
 * Un gasto rendido con factura (fase 45). La persona rinde una sola vez y la base crea la compra: el
 * trabajo suma el neto, el IVA queda en el libro de compras y a la persona se le debe el total.
 * Lo que no es neto ni IVA (lo exento o el impuesto específico de la bencina) va aparte.
 * Sin React ni Supabase (pruebas: tests/unit/facturaGasto.test.ts).
 */

import type { DocumentoLeido } from '@/lib/leerDocumento';
import { formatearRut, limpiarRut, rutValido } from '@/lib/rut';

/** Qué le entregaron a quien compró. */
export type Respaldo = 'boleta' | 'factura' | 'nada';
/** Lo que se guarda en gastos.factura. */
export interface FacturaGasto { proveedor: string; rut: string; folio: string; neto: number; iva: number }
export const facturaVacia = (): FacturaGasto => ({ proveedor: '', rut: '', folio: '', neto: 0, iva: 0 });

/** Desde el total con IVA (y lo exento u otro impuesto): neto e IVA. */
export function desdeTotal(total: number, exento: number) {
  const neto = Math.round(Math.max(0, total - exento) / 1.19);
  return { neto, exento, iva: Math.max(0, total - exento - neto), total };
}
/** Lo que no es neto ni IVA. */
export const otrosDe = (f: Pick<FacturaGasto, 'neto' | 'iva'>, total: number) => Math.max(0, Math.round(total) - f.neto - f.iva);
/** La factura con otro total u otro monto exento. */
export function conMontos(f: FacturaGasto, total: number, otros: number): FacturaGasto {
  const { neto, iva } = desdeTotal(total, Math.min(Math.max(otros, 0), total));
  return { ...f, neto, iva };
}

/** Lo leído por la IA. Si las partes no dan el total, el neto y el IVA salen del total. */
export function facturaLeida(doc: DocumentoLeido): FacturaGasto {
  const f = { proveedor: doc.proveedor_nombre, rut: doc.proveedor_rut, folio: doc.folio, neto: doc.neto, iva: doc.iva };
  if (doc.tipo_doc === 'factura_exenta') return { ...f, neto: 0, iva: 0 };
  const cuadra = doc.neto > 0 && Math.abs(doc.iva - doc.neto * 0.19) <= 2 && doc.neto + doc.iva + doc.exento === doc.total;
  return cuadra ? f : conMontos(f, doc.total, doc.exento);
}

/** Qué falta para rendirla (null = está lista). */
export function faltaEnFactura(f: FacturaGasto): string | null {
  if (!f.proveedor.trim()) return 'Escribe quién te dio la factura.';
  if (!rutValido(f.rut)) return 'Revisa el RUT del proveedor: el dígito verificador no calza.';
  if (!f.folio.trim()) return 'Escribe el N° de la factura.';
  return null;
}
export const paraGuardar = (f: FacturaGasto): FacturaGasto => ({ ...f, proveedor: f.proveedor.trim(), rut: formatearRut(f.rut), folio: f.folio.trim() });

/** Si la factura está a nombre de otro, InnVolt no recupera el IVA. */
export function avisoReceptor(rutReceptor: string | undefined, empresa: { nombre: string; rut: string | null } | null): string | null {
  if (!empresa?.rut || !rutValido(rutReceptor) || limpiarRut(rutReceptor!) === limpiarRut(empresa.rut)) return null;
  return `La factura está a nombre del RUT ${formatearRut(rutReceptor!)}, no de ${empresa.nombre} (${formatearRut(empresa.rut)}). Pide que la cambien: así no sirve para el IVA.`;
}

/** Los gastos con factura cuentan como compra: aquí se dejan fuera para no sumarlos dos veces. */
export const sinFactura = <T extends { compra_id?: string | null }>(gastos: T[]): T[] => gastos.filter(g => !g.compra_id);
