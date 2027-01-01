/**
 * Cálculos de los libros del mes (fase 15). Puros: no tocan la base.
 * Un cobro (anticipo, saldo…) se factura por un monto con IVA; su neto, exento e IVA salen en la
 * misma proporción que en la cotización. Sin cotización (OT suelta), se asume todo afecto al 19 %.
 */

export interface Desglose { neto: number; exento: number; iva: number; total: number }

export function desglosarCobro(monto: number, cot?: { subtotal?: number | null; iva?: number | null; total?: number | null } | null): Desglose {
  const total = Math.round(monto);
  const cTotal = Number(cot?.total || 0), cIva = Number(cot?.iva || 0), cSub = Number(cot?.subtotal || 0);
  if (!(cTotal > 0)) {
    const neto = Math.round(total / 1.19);
    return { neto, exento: 0, iva: total - neto, total };
  }
  const iva = Math.round((total * cIva) / cTotal);
  // Lo exento de la cotización: el neto que no paga IVA (subtotal − base del IVA).
  // Si el IVA es el 19 % de todo el neto (redondeado al peso, o al centésimo en UF), no hay nada exento:
  // la diferencia de $1 a $3 que deja el redondeo no es una línea exenta.
  const enPesos = cTotal >= 2000 && Number.isInteger(cSub) && Number.isInteger(cIva);
  const todoAfecto = Math.abs(cSub * 0.19 - cIva) <= (enPesos ? 0.5 : 0.005) + 1e-6;
  const exentoCot = todoAfecto ? 0 : Math.max(0, cSub - cIva / 0.19);
  const exento = exentoCot > 0 ? Math.min(total - iva, Math.round((total * exentoCot) / cTotal)) : 0;
  return { neto: total - iva - exento, exento, iva, total };
}

export interface ResumenIva { debito: number; credito: number; aPagar: number; remanente: number }
/** IVA del mes: débito (ventas) − crédito (compras con factura, menos notas de crédito). */
export function ivaDelMes(debito: number, credito: number): ResumenIva {
  const dif = Math.round(debito - credito);
  return { debito: Math.round(debito), credito: Math.round(credito), aPagar: Math.max(0, dif), remanente: Math.max(0, -dif) };
}

/**
 * F29 estimado del mes (fase 28, referencial: lo confirma el contador). IVA débito − crédito (y el
 * remanente del mes anterior), más el PPM (% de las ventas netas del mes) y las retenciones de las
 * boletas de honorarios pagadas en el mes. Si el crédito pasa al débito, queda remanente.
 */
export interface F29 { debito: number; credito: number; ivaAPagar: number; remanente: number; ppm: number; retenciones: number; total: number }
export function f29Estimado(o: { debito: number; credito: number; ventasNetas: number; ppmPct: number; retenciones: number; remanenteAnterior?: number }): F29 {
  const dif = Math.round(o.debito - o.credito - Math.max(Number(o.remanenteAnterior) || 0, 0));
  const ppm = Math.round(Math.max(o.ventasNetas, 0) * Math.max(Number(o.ppmPct) || 0, 0) / 100);
  const retenciones = Math.round(Math.max(Number(o.retenciones) || 0, 0));
  const ivaAPagar = Math.max(0, dif);
  return { debito: Math.round(o.debito), credito: Math.round(o.credito), ivaAPagar, remanente: Math.max(0, -dif), ppm, retenciones, total: ivaAPagar + ppm + retenciones };
}

/** Cuánto apartar para el SII de un abono: su IVA (en la proporción de la cotización) y el PPM de su neto. */
export function apartarParaSii(monto: number, ivaRatio: number, ppmPct: number) {
  const iva = Math.round(monto * Math.min(Math.max(Number(ivaRatio) || 0, 0), 1));
  const ppm = Math.round((monto - iva) * Math.max(Number(ppmPct) || 0, 0) / 100);
  return { iva, ppm, total: iva + ppm };
}
