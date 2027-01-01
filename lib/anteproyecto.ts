/**
 * Anteproyecto (fase 21): el presupuesto de ejecución de un trabajo, línea por línea, y el detalle
 * de lo comprado. Sin React ni Supabase (pruebas: tests/unit/anteproyecto.test.ts).
 *
 *  · lineasDesdeCotizacion: el presupuesto nace copiando la cotización: cada línea con su cantidad
 *    y su costo unitario en pesos (el mismo que usa calcular(): neto, con sus imprevistos de antes,
 *    en UF × el valor de la UF); la mano de obra, en días. Luego se edita libremente.
 *  · resumenPresupuesto: el total por partida y por tipo de costo.
 *  · sugerirLinea: a qué línea del presupuesto corresponde lo que dice una boleta («CABLE THHN 6MM»
 *    → «Cable 6 mm²»), comparando palabras. Es solo una sugerencia: la persona revisa.
 *  · Lo real de cada línea (lo comprado, las jornadas y horas hechas, lo gastado) está en
 *    lib/analisisProyecto.ts; el reparto del costo de un documento entre sus líneas, en controlProyecto.
 */

import { calcular } from '@/lib/cotizador/calculo';
import { acuerdoDe, type ParametrosPago } from '@/lib/cotizador/pagoExterno';
import { pesos } from '@/lib/pesos';
import type { CotizacionCP, ModalidadPago, PresupuestoEjecucion, TipoCosto } from '@/lib/controlProyecto';

export interface LineaPresupuesto {
  id?: string;
  partida_id: string | null;
  tipo: TipoCosto;
  descripcion: string;
  unidad: string | null;
  cantidad: number;
  costo_unitario: number;
  linea_id: string | null;
  trabajador_id: string | null;
  orden: number;
  nota?: string | null;
  /** Fase 22. Mano de obra (por día) y servicios (por hora): cuántas personas (solo se muestra: la
   *  cantidad ya es personas × días u horas), cómo se les paga y, si es externo o líquido, lo que se
   *  les paga por día u hora (con boleta de honorarios el costo suma la retención). */
  personas?: number;
  modalidad?: ModalidadPago | null;
  honorarios?: boolean;
  valor_liquido?: number | null;
}

const n = (v: unknown) => Number(v) || 0;
const TIPOS: TipoCosto[] = ['material', 'mano_obra', 'servicio', 'operacion'];
const tipoDe = (t: unknown): TipoCosto => (TIPOS.includes(t as TipoCosto) ? (t as TipoCosto) : 'material');
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r4 = (v: number) => Math.round(v * 10000) / 10000;

export const totalLinea = (l: Pick<LineaPresupuesto, 'cantidad' | 'costo_unitario'>) => n(l.cantidad) * n(l.costo_unitario);

/** Horas de la jornada, cuando no hay una persona con la suya. */
export const HORAS_JORNADA = 9;
const EN_HORAS = /^(h|hr|hrs|hh|hora|horas)\.?$/i;
const EN_DIAS = /^(d[ií]as?|jornadas?)$/i;

/** El presupuesto lleva la mano de obra en días y los servicios en horas: lo cotizado en la otra
 *  unidad se pasa a la suya («3 hr» de electricista = un tercio de día), con el mismo total. */
export function enSuUnidad<L extends Pick<LineaPresupuesto, 'tipo' | 'unidad' | 'cantidad' | 'costo_unitario'>>(l: L): L {
  const u = (l.unidad || '').trim();
  const aDias = l.tipo === 'mano_obra' && EN_HORAS.test(u);
  const aHoras = l.tipo === 'servicio' && EN_DIAS.test(u);
  if (!aDias && !aHoras) return l;
  const cantidad = r3(aDias ? n(l.cantidad) / HORAS_JORNADA : n(l.cantidad) * HORAS_JORNADA);
  const unitario = aDias ? n(l.costo_unitario) * HORAS_JORNADA : n(l.costo_unitario) / HORAS_JORNADA;
  return { ...l, unidad: aDias ? 'día' : 'hr', cantidad, costo_unitario: r4(cantidad > 0 ? totalLinea(l) / cantidad : unitario) };
}

/**
 * `pagos`: con ellos, la mano de obra de un externo lleva lo acordado (boleta, contrato por día o factura) y
 * queda en los días que se le pagan. En un contrato el valor del día es lo que cuesta; lo que recibe va en la nota.
 */
export function lineasDesdeCotizacion(cot: CotizacionCP, pagos?: ParametrosPago): LineaPresupuesto[] {
  const moneda = cot.moneda === 'UF' ? 'UF' : 'CLP';
  const uf = moneda === 'UF' ? n(cot.valor_uf) : 1;
  const r = calcular(cot.items || [], cot.partidas || [], moneda, cot.valor_uf);
  const partidas = new Set((cot.partidas || []).map(p => p.id));
  return (cot.items || []).filter(l => (l.descripcion || '').trim()).map((l, i) => {
    const costo = (r.lineas.get(l.id)?.costoConImprevistos || 0) * uf;
    const cantidad = n(l.cantidad);
    const linea: LineaPresupuesto = enSuUnidad({
      partida_id: l.partidaId && partidas.has(l.partidaId) ? l.partidaId : null,
      tipo: tipoDe(l.categoria), descripcion: l.descripcion.trim(), unidad: l.unidad || null,
      cantidad, costo_unitario: cantidad > 0 ? r4(costo / cantidad) : r4(costo),
      linea_id: l.id, trabajador_id: null, orden: i,
      // Todas con los mismos campos: al insertarlas juntas, el que falte en una quedaría nulo.
      nota: null, personas: 1, modalidad: null, honorarios: false, valor_liquido: null,
    });
    const a = pagos && (linea.tipo === 'mano_obra' || linea.tipo === 'servicio') ? acuerdoDe(l, costo, pagos) : null;
    if (!a) return linea;
    const enUnidad = linea.tipo === 'mano_obra' ? { unidad: 'día', cantidad: a.dias, costo_unitario: r4(costo / a.dias) } : {};
    const cuantos = linea.tipo === 'mano_obra' ? a.dias : linea.cantidad;
    return {
      ...linea, ...enUnidad, modalidad: 'externo', honorarios: a.forma === 'honorarios',
      valor_liquido: cuantos > 0 ? Math.round((a.forma === 'contrato' ? costo : a.recibe) / cuantos) : null,
      nota: a.forma === 'contrato' ? `Contrato por día: recibe ${pesos(a.porDia)} líquidos por día` : null,
    };
  });
}

export interface ResumenPresupuesto {
  porPartida: Map<string, number>;
  porTipo: Record<TipoCosto, number>;
  total: number;
}

/** Totales en pesos (cada partida redondeada). Clave «» = sin partida. */
export function resumenPresupuesto(lineas: Pick<LineaPresupuesto, 'partida_id' | 'tipo' | 'cantidad' | 'costo_unitario'>[]): ResumenPresupuesto {
  const crudo = new Map<string, number>();
  const tipo: Record<TipoCosto, number> = { material: 0, mano_obra: 0, servicio: 0, operacion: 0 };
  for (const l of lineas) {
    const k = l.partida_id || '';
    crudo.set(k, (crudo.get(k) || 0) + totalLinea(l));
    tipo[tipoDe(l.tipo)] += totalLinea(l);
  }
  const porPartida = new Map([...crudo].map(([k, v]) => [k, Math.round(v)]));
  for (const t of TIPOS) tipo[t] = Math.round(tipo[t]);
  return { porPartida, porTipo: tipo, total: [...porPartida.values()].reduce((s, v) => s + v, 0) };
}

// ── Sugerir a qué línea corresponde lo comprado ─────────────────────────────
const VACIAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'para', 'con', 'y', 'en', 'a', 'x', 'un', 'una', 'por', 'sin', 'tipo', 'marca', 'mod', 'modelo']);
/** «Cable THHN 6 mm²» → {cable, thhn, 6, mm2}. */
export function palabras(texto: string): Set<string> {
  const limpio = (texto || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/²/g, '2').replace(/(\d),(\d)/g, '$1.$2').replace(/(\d)([a-z])/g, '$1 $2');   // «6mm2» → «6 mm2»
  return new Set(limpio.split(/[^a-z0-9.]+/).map(p => p.replace(/^\.+|\.+$/g, '')).filter(p => p.length > 1 || /\d/.test(p)).filter(p => !VACIAS.has(p)));
}

function parecido(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let comunes = 0;
  for (const p of a) if (b.has(p) || [...b].some(q => q.length > 3 && p.length > 3 && (q.startsWith(p) || p.startsWith(q)))) comunes++;
  return (2 * comunes) / (a.size + b.size);
}

/** El id de la línea más parecida (si se parece lo suficiente), o null = «no cotizado». */
export function sugerirLinea(descripcion: string, candidatas: { id: string; descripcion: string; tipo?: string }[], minimo = 0.34): string | null {
  const a = palabras(descripcion);
  let mejor: { id: string; p: number } | null = null;
  for (const c of candidatas) {
    if (c.tipo && c.tipo !== 'material') continue;
    const p = parecido(a, palabras(c.descripcion));
    if (p >= minimo && (!mejor || p > mejor.p)) mejor = { id: c.id, p };
  }
  return mejor?.id ?? null;
}

/** El anteproyecto en la forma que usa el control (por partida y por tipo). */
export const ejecucionDe = (lineas: Pick<LineaPresupuesto, 'partida_id' | 'tipo' | 'cantidad' | 'costo_unitario'>[]): PresupuestoEjecucion | null => {
  if (!lineas.length) return null;
  const r = resumenPresupuesto(lineas);
  return { porPartida: r.porPartida, porTipo: r.porTipo };
};

/** ¿Las líneas suman lo del documento? (las de una factura suelen venir en neto; las de una boleta, con IVA). */
export function cuadreDocumento(montos: number[], costo: number, total?: number) {
  const suma = Math.round(montos.reduce((s, v) => s + n(v), 0));
  const contra = [Math.round(n(costo)), ...(total !== undefined ? [Math.round(n(total))] : [])];
  return { suma, cuadra: contra.some(c => Math.abs(c - suma) <= 1), diferencia: suma - Math.round(n(costo)) };
}
