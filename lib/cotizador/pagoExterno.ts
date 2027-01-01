/**
 * Cuánto se le paga a alguien de afuera por una línea de mano de obra, según cómo se le paga, siempre por día:
 *   · honorarios: recibe el costo menos la retención, que la empresa paga al SII;
 *   · contrato: un contrato a plazo fijo por esos días. Recibe el líquido; el resto son cotizaciones, aportes
 *     y vacaciones proporcionales (se lleva el día a un mes de 22 días trabajados, lib/remuneraciones.ts);
 *   · factura: recibe el neto completo (más su IVA).
 * Va en los dos sentidos: del costo de la línea a lo que recibe, y de lo que recibe al costo.
 * Sin React ni Supabase (pruebas: tests/unit/pagoExterno.test.ts).
 */

import { costoExterno } from '@/lib/manoObra';
import { costoConLiquido, diasEfectivos, ENTRADA_VACIA, liquidarConBase, type ParametrosRemuneraciones } from '@/lib/remuneraciones';
import { JORNADA_HORAS } from './herramientas';
import { horasDeUnidad } from './rentabilidad';
import type { FormaPago, Linea } from './tipos';

export interface ParametrosPago { retencionPct: number; parametros: ParametrosRemuneraciones }

const DIAS_MES = 22;
const DIAS_EFECTIVOS = diasEfectivos(DIAS_MES, true);
const PLAZO_FIJO = { ...ENTRADA_VACIA, contrato: 'plazo_fijo' as const };
const n = (v: unknown) => Number(v) || 0;

/** Los días que se pagan: los escritos o, si no, los que salen de la cantidad (las horas, en días enteros de 8). */
export function diasDePago(l: Pick<Linea, 'cantidad' | 'unidad' | 'pago'>): number {
  if (n(l.pago?.dias) > 0) return n(l.pago?.dias);
  const porUnidad = horasDeUnidad(l.unidad);
  if (!porUnidad || !(n(l.cantidad) > 0)) return 1;
  return porUnidad === JORNADA_HORAS ? n(l.cantidad) : Math.max(Math.ceil((n(l.cantidad) * porUnidad) / JORNADA_HORAS - 1e-9), 1);
}

/** Lo que cuesta en total (pesos) pagarle ese líquido por día. */
export function costoDePago(forma: FormaPago, porDia: number, dias: number, p: ParametrosPago): number {
  const d = Math.max(n(dias), 0), v = Math.max(n(porDia), 0);
  if (!v || !d) return 0;
  if (forma === 'honorarios') return costoExterno(v * d, true, p.retencionPct);
  if (forma === 'factura') return Math.round(v * d);
  return Math.round((costoConLiquido(v * DIAS_MES, PLAZO_FIJO, p.parametros) / DIAS_EFECTIVOS) * d);
}

export interface PagoCalculado {
  porDia: number; recibe: number;
  /** Lo que la empresa paga además de lo que recibe: la retención, o las cotizaciones, aportes y vacaciones. */
  aparte: number;
  /** El contrato daría un sueldo base menor que el mínimo legal. */
  bajoMinimo: boolean;
}

/** Lo que recibe la persona si la línea cuesta `costo` en total (pesos). */
export function pagoDesdeCosto(forma: FormaPago, costo: number, dias: number, p: ParametrosPago): PagoCalculado {
  const c = Math.max(n(costo), 0), d = n(dias);
  if (!c || !(d > 0)) return { porDia: 0, recibe: 0, aparte: 0, bajoMinimo: false };
  let recibe = c, bajoMinimo = false;
  if (forma === 'honorarios') recibe = c * (1 - Math.min(Math.max(n(p.retencionPct), 0), 99.99) / 100);
  if (forma === 'contrato') {
    const mes = (c / d) * DIAS_EFECTIVOS;
    let lo = 0, hi = Math.ceil(mes);
    while (hi - lo > 1) {
      const medio = Math.floor((lo + hi) / 2);
      if (liquidarConBase(medio, PLAZO_FIJO, p.parametros).costo_empresa_mes > mes) hi = medio; else lo = medio;
    }
    const l = liquidarConBase(lo, PLAZO_FIJO, p.parametros);
    recibe = (l.liquido / DIAS_MES) * d; bajoMinimo = l.bajo_minimo;
  }
  return { porDia: Math.round(recibe / d), recibe: Math.round(recibe), aparte: Math.round(c) - Math.round(recibe), bajoMinimo };
}

export const NOMBRE_FORMA: Record<FormaPago, string> = { honorarios: 'Boleta de honorarios', contrato: 'Contrato por día', factura: 'Factura' };

/** Lo acordado con un externo en la cotización, para el presupuesto del trabajo (`costo`: el total de la línea en pesos). */
export function acuerdoDe(l: Pick<Linea, 'cantidad' | 'unidad' | 'pago' | 'recurso'>, costo: number, p: ParametrosPago) {
  if (l.recurso !== 'externo' || !l.pago?.forma || !(costo > 0)) return null;
  const dias = diasDePago(l);
  return { forma: l.pago.forma, dias, costo, ...pagoDesdeCosto(l.pago.forma, costo, dias, p) };
}

// ── Seguimiento: lo acordado contra lo pagado ──
export interface FilaPago {
  clave: string; descripcion: string; forma: FormaPago | null; dias: number; porDia: number; recibe: number;
  /** Lo presupuestado, lo registrado (pagado o no), lo pagado y lo registrado que falta pagar: en costo para la empresa. */
  acordado: number; registrado: number; pagado: number; porPagar: number;
}

export function pagosExternos(o: {
  lineas: { linea: { id?: string; clave: string; descripcion: string; linea_id: string | null; tipo: string; modalidad?: string | null; cantidad: number; honorarios?: boolean }; presupuesto: number; gastado: number }[];
  /** Las líneas de la cotización: dicen cómo se acordó pagar. */
  items: Linea[];
  registros: { presupuesto_linea_id?: string | null; costo: number; pagado: boolean }[];
  parametros: ParametrosPago;
}): FilaPago[] {
  const item = new Map(o.items.map(i => [i.id, i]));
  return o.lineas.flatMap(({ linea: l, presupuesto, gastado }) => {
    const i = l.linea_id ? item.get(l.linea_id) : undefined;
    const externa = l.modalidad ? l.modalidad !== 'interno' : i?.recurso === 'externo';
    if (!externa || (l.tipo !== 'mano_obra' && l.tipo !== 'servicio')) return [];
    const forma = i?.pago?.forma ?? (l.honorarios ? 'honorarios' as const : null);
    // En mano de obra la cantidad del presupuesto ya son días; en servicios son horas.
    const dias = l.tipo === 'mano_obra' ? n(l.cantidad) : i ? diasDePago(i) : 0;
    const r = forma ? pagoDesdeCosto(forma, presupuesto, dias || 1, o.parametros) : null;
    const porPagar = o.registros.filter(x => l.id && x.presupuesto_linea_id === l.id && !x.pagado).reduce((s, x) => s + n(x.costo), 0);
    return [{
      clave: l.clave, descripcion: l.descripcion, forma, dias, porDia: dias ? r?.porDia ?? 0 : 0, recibe: r?.recibe ?? 0,
      acordado: presupuesto, registrado: gastado, pagado: Math.max(gastado - porPagar, 0), porPagar,
    }];
  });
}
