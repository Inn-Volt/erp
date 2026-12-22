/**
 * Tablero del mes (fase 30): ¿alcanza el mes para los sueldos y los gastos fijos?, y cómo vienen los
 * próximos 3 meses.
 *   · Este mes: la meta (fase 26) contra el margen de contribución de lo aprobado en el mes (misma
 *     regla de fechas que «Ventas del mes»: aceptada_at o, si no hay, created_at), % cumplido, horas
 *     propias vendidas contra las disponibles (de las líneas «propias»; las cotizaciones de antes,
 *     sin propio/externo marcado, cuentan como «sin dato»), cobrado, por cobrar y lo que se aparta
 *     para el SII (fase 28).
 *   · Próximos meses: lo aprobado por ejecutar (por trabajo_inicio o la fecha de aprobación) más el
 *     pipeline ponderado (cotizaciones esperando respuesta × tasa de cierre histórica, en el mes
 *     siguiente) contra la meta → brecha en pesos y en horas propias por vender (a la hora promedio).
 *   · Rankings de los trabajos terminados: por valor de la hora propia (de los cierres, fase 29), por
 *     margen real, por tipo de trabajo y por cliente.
 * Venta neta = la misma cuenta que «Ventas del mes» (services/cotizaciones.ts → getKpis).
 * Contribución = venta neta − costos externos cotizados (lo propio no es costo externo; rentabilidad()).
 * Sin React ni Supabase (pruebas: tests/unit/metaMensual.test.ts).
 */

import { calcular } from '@/lib/cotizador/calculo';
import { rentabilidad } from '@/lib/cotizador/rentabilidad';
import { utilidadesDelProyecto } from '@/lib/cotizador/margenes';
import { apartarParaSii } from '@/lib/contabilidad';
import { moverMes } from '@/lib/meses';
import type { Linea, PartidaCot } from '@/lib/cotizador/tipos';

const n = (v: unknown) => Number(v) || 0;

export interface CotMeta {
  id: string; folio: number; titulo: string | null; estado: string;
  total: number | null; total_clp: number | null; subtotal: number | null;
  moneda: string | null; valor_uf: number | null;
  items: Linea[] | null; partidas: PartidaCot[] | null;
  aceptada_at: string | null; created_at: string;
  trabajo_inicio: string | null; trabajo_estado: string | null;
}

/** El mes (AAAA-MM) en la hora local: una fecha sola tal cual; un instante, en la zona del equipo (como «Ventas del mes»). */
export function mesLocal(f: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(f)) return f.slice(0, 7);
  const d = new Date(f);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Venta neta en pesos: la misma cuenta de «Ventas del mes». */
export function ventaNeta(c: Pick<CotMeta, 'total' | 'total_clp' | 'subtotal'>): number {
  const conIva = n(c.total_clp ?? c.total ?? 0), total = n(c.total);
  if (total > 0 && c.subtotal !== null && c.subtotal !== undefined) return Math.round(n(c.subtotal) * (conIva / total));
  return Math.round(conIva / 1.19);
}

export interface Aporte {
  venta: number; costosExternos: number; contribucion: number;
  /** null = cotización de antes (mano de obra sin decir si es propia o externa). */
  horasPropias: number | null;
}

/** Lo que aporta una cotización: venta neta, costos externos cotizados, contribución y horas propias. */
export function aporteCotizado(c: CotMeta): Aporte {
  const venta = ventaNeta(c);
  const items = c.items || [];
  if (!items.length) return { venta, costosExternos: 0, contribucion: venta, horasPropias: null };
  const moneda = c.moneda === 'UF' ? 'UF' : 'CLP';
  const partidas = c.partidas || [];
  const r = rentabilidad({
    resultado: calcular(items, partidas, moneda, c.valor_uf), lineas: items, partidas, modelo: null,
    utilidades: utilidadesDelProyecto(null, null), aPesos: moneda === 'UF' ? n(c.valor_uf) || 1 : 1,
  });
  const trabajo = items.filter(l => !l.cargo && (l.categoria === 'mano_obra' || l.categoria === 'servicio'));
  const sinDato = trabajo.length > 0 && trabajo.every(l => !l.recurso);
  const costosExternos = Math.round(r.costosExternos);
  return { venta, costosExternos, contribucion: venta - costosExternos, horasPropias: sinDato ? null : Math.round(r.horasPropias * 10) / 10 };
}

/** `metaMes`: con los sueldos presupuestados; `metaReal`: con los reales, el mínimo del mes (null sin la fase 38). */
export interface Modelo { metaMes: number; metaReal?: number | null; horasFacturables: number; tarifaEquilibrio: number | null }

export interface MesActual {
  mes: string; trabajos: number; venta: number; contribucion: number; meta: number;
  /** % de la meta (null sin meta). */
  cumplido: number | null; falta: number;
  /** El mínimo del mes (sueldos reales + gastos fijos) y lo que falta para cubrirlo. */
  metaReal: number | null; faltaReal: number;
  horasVendidas: number; horasDisponibles: number; sinDato: number;
}

/** Lo aprobado en el mes (misma regla de fechas que «Ventas del mes») contra la meta y las horas disponibles. */
export function mesActual(o: { aprobadas: CotMeta[]; mes: string; modelo: Modelo | null }): MesActual {
  const delMes = o.aprobadas.filter(c => mesLocal(c.aceptada_at || c.created_at) === o.mes);
  let venta = 0, contribucion = 0, horasVendidas = 0, sinDato = 0;
  for (const c of delMes) {
    const a = aporteCotizado(c);
    venta += a.venta; contribucion += a.contribucion;
    if (a.horasPropias === null) sinDato++; else horasVendidas += a.horasPropias;
  }
  const meta = Math.round(n(o.modelo?.metaMes)), metaReal = o.modelo?.metaReal ?? null;
  return {
    metaReal, faltaReal: Math.max(n(metaReal) - contribucion, 0),
    mes: o.mes, trabajos: delMes.length, venta, contribucion, meta,
    cumplido: meta > 0 ? Math.round((contribucion / meta) * 1000) / 10 : null, falta: Math.max(meta - contribucion, 0),
    horasVendidas: Math.round(horasVendidas * 10) / 10, horasDisponibles: Math.round(n(o.modelo?.horasFacturables)), sinDato,
  };
}

export interface MesProyectado {
  mes: string; aprobado: number; pipeline: number; meta: number; brecha: number;
  horasAprobadas: number; horasPipeline: number;
  /** Horas propias por vender para cerrar la brecha, a la hora promedio (null sin modelo). */
  horasPorVender: number | null;
}

/**
 * Los próximos `meses` meses: lo aprobado por ejecutar que parte ese mes (trabajo_inicio o, si no
 * hay, la fecha de aprobación) más el pipeline ponderado (en el mes siguiente) contra la meta.
 * Lo aprobado que ya partió o parte este mes no entra: es de este mes.
 */
export function proximosMeses(o: {
  aprobadas: CotMeta[]; pendientes: CotMeta[]; tasaCierre: number | null; mes: string; modelo: Modelo | null; meses?: number;
}): MesProyectado[] {
  const cuantos = o.meses ?? 3;
  const filas = Array.from({ length: cuantos }, (_, i) => moverMes(o.mes, i + 1));
  const meta = Math.round(n(o.modelo?.metaMes));
  const tasa = Math.min(Math.max(n(o.tasaCierre), 0), 100) / 100;
  const ap = new Map(filas.map(m => [m, { plata: 0, horas: 0 }]));
  for (const c of o.aprobadas) {
    if (c.trabajo_estado === 'terminado') continue;
    const m = mesLocal(c.trabajo_inicio || c.aceptada_at || c.created_at);
    const fila = ap.get(m);
    if (!fila) continue;
    const a = aporteCotizado(c);
    fila.plata += a.contribucion; fila.horas += a.horasPropias ?? 0;
  }
  let pipe = 0, pipeHoras = 0;
  for (const c of o.pendientes) { const a = aporteCotizado(c); pipe += a.contribucion; pipeHoras += a.horasPropias ?? 0; }
  return filas.map((m, i) => {
    const x = ap.get(m)!;
    const pipeline = i === 0 ? Math.round(pipe * tasa) : 0;
    const brecha = Math.max(meta - x.plata - pipeline, 0);
    const eq = n(o.modelo?.tarifaEquilibrio);
    return {
      mes: m, aprobado: Math.round(x.plata), pipeline, meta, brecha,
      horasAprobadas: Math.round(x.horas * 10) / 10, horasPipeline: i === 0 ? Math.round(pipeHoras * tasa * 10) / 10 : 0,
      horasPorVender: eq > 0 ? Math.ceil(brecha / eq) : null,
    };
  });
}

/** Cobrado en el mes y lo que se aparta para el SII (IVA + PPM) de esos abonos. */
export function cobradoDelMes(o: {
  abonos: { cotizacion_id: string; fecha: string; monto: number }[]; mes: string;
  ivaRatioDe: (cotId: string) => number; ppmPct: number;
}) {
  const delMes = o.abonos.filter(a => a.fecha.slice(0, 7) === o.mes);
  return {
    cobrado: Math.round(delMes.reduce((s, a) => s + n(a.monto), 0)),
    sii: delMes.reduce((s, a) => s + apartarParaSii(n(a.monto), o.ivaRatioDe(a.cotizacion_id), o.ppmPct).total, 0),
  };
}

export interface Terminado {
  id: string; folio: number; titulo: string | null; cliente: string | null; tipo: string | null;
  venta: number; costoReal: number;
  /** Del cierre del trabajo (fase 29); null sin cierre. */
  valorHora: number | null;
}
export interface Grupo { nombre: string; trabajos: number; venta: number; utilidad: number; margen: number | null; valorHora: number | null }

/** Rankings de los trabajos terminados (solo los que tienen costos cargados cuentan en el margen). */
export function rankings(terminados: Terminado[], tope = 5) {
  const conCostos = terminados.filter(t => t.venta > 0 && t.costoReal > 0);
  const margen = (t: Terminado) => (t.venta - t.costoReal) / t.venta;
  const agrupar = (clave: (t: Terminado) => string | null): Grupo[] => {
    const g = new Map<string, Terminado[]>();
    for (const t of conCostos) { const k = clave(t) || 'Sin dato'; g.set(k, [...(g.get(k) || []), t]); }
    return [...g.entries()].map(([nombre, ts]) => {
      const venta = ts.reduce((s, t) => s + t.venta, 0), utilidad = ts.reduce((s, t) => s + t.venta - t.costoReal, 0);
      const vh = ts.filter(t => t.valorHora !== null);
      return {
        nombre, trabajos: ts.length, venta, utilidad, margen: venta > 0 ? Math.round((utilidad / venta) * 1000) / 10 : null,
        valorHora: vh.length ? Math.round(vh.reduce((s, t) => s + n(t.valorHora), 0) / vh.length) : null,
      };
    }).sort((a, b) => b.utilidad - a.utilidad).slice(0, tope);
  };
  return {
    porValorHora: terminados.filter(t => t.valorHora !== null).sort((a, b) => n(b.valorHora) - n(a.valorHora)).slice(0, tope),
    porMargen: [...conCostos].sort((a, b) => margen(b) - margen(a)).slice(0, tope)
      .map(t => ({ ...t, margen: Math.round(margen(t) * 1000) / 10 })),
    porTipo: agrupar(t => t.tipo),
    porCliente: agrupar(t => t.cliente),
  };
}
