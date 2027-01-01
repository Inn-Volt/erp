/**
 * Análisis 2.0 (fase 29): cuánto quedó por hora propia en cada trabajo, el cierre y lo aprendido.
 *   · Horas propias reales: los registros de mano de obra de personas con contrato, sea
 *     cual sea la modalidad (interno, pago líquido), y las horas de antes de sus usuarios. Lo que se
 *     le pagó a un socio NO es costo externo: es parte de lo que le queda.
 *   · Valor de la hora propia = margen de contribución real (venta neta − costos externos) ÷ horas
 *     propias registradas (jornadas × horas del día de la persona; si no se sabe, HORAS_JORNADA).
 *   · Lo propio se compara en horas (cotizadas vs reales), no en pesos: se presupuesta a tarifa de
 *     equilibrio y se paga al costo del día, y en pesos siempre parecería «bajo presupuesto».
 *   · Cierre: la foto del trabajo al terminar (venta, costo por tipo, utilidad real vs cotizada,
 *     horas propias, desvío de materiales, operación no presupuestada) y lo aprendido de los
 *     últimos trabajos cerrados del mismo tipo, para la próxima cotización.
 * Sin React ni Supabase (pruebas: tests/unit/horaPropia.test.ts).
 */

import type { Movimiento, TipoCosto } from '@/lib/controlProyecto';
import { hayGente, horasEquipo } from '@/lib/cotizador/gente';
import type { GenteProyecto, Linea } from '@/lib/cotizador/tipos';
import { HORAS_JORNADA } from '@/lib/anteproyecto';

const n = (v: unknown) => Number(v) || 0;

export interface HoraPropia {
  /** Horas propias registradas. */
  horas: number;
  /** Las que se cotizaron (líneas «propias» × horas por unidad). */
  horasCotizadas: number;
  /** Lo que se pagó a las personas propias (no es costo externo). */
  pagadoPropios: number;
  externos: number;
  contribucion: number;
  /** null = sin horas propias registradas (no se divide por cero). */
  valor: number | null;
  /** Las horas de cada persona del equipo (null = las de antes, sin ficha). */
  horasDe: { id: string | null; horas: number }[];
}

/** Horas propias cotizadas: las del equipo agregado en «¿Vamos bien?» o, sin gente, cantidad × horas por unidad de las líneas propias. */
export const horasPropiasCotizadas = (items: Linea[] | null | undefined, gente?: GenteProyecto | null) =>
  hayGente(gente) ? horasEquipo(gente.equipo) : (items || []).filter(l => l.recurso === 'propio').reduce((s, l) => s + n(l.cantidad) * n(l.horasPorUnidad), 0);

export function valorHoraPropia(o: {
  venta: number; movimientos: Movimiento[];
  /** Personas con contrato y las horas de su jornada. */
  propios: Map<string, { horasDia: number }>;
  /** Usuarios de las personas con contrato (para las horas de antes). */
  usuariosPropios?: Set<string>;
  items?: Linea[] | null; gente?: GenteProyecto | null;
}): HoraPropia {
  let horas = 0, pagadoPropios = 0, externos = 0;
  const porPersona = new Map<string | null, number>();
  for (const m of o.movimientos) {
    const p = m.origen === 'mano_obra' && m.trabajadorId ? o.propios.get(m.trabajadorId) : undefined;
    const deAntes = m.origen === 'hora' && !!o.usuariosPropios?.has(m.quien);
    if (p || deAntes) {
      const h = m.horas !== null && m.horas !== undefined && n(m.horas) > 0 ? n(m.horas) : n(m.jornadas) * (n(p?.horasDia) || HORAS_JORNADA);
      const quien = p ? m.trabajadorId : null;
      horas += h;
      porPersona.set(quien, (porPersona.get(quien) || 0) + h);
      pagadoPropios += n(m.monto);
    } else {
      externos += n(m.monto);
    }
  }
  const contribucion = Math.round(n(o.venta) - externos);
  return {
    horas: Math.round(horas * 100) / 100, horasCotizadas: Math.round(horasPropiasCotizadas(o.items, o.gente) * 100) / 100,
    pagadoPropios: Math.round(pagadoPropios), externos: Math.round(externos), contribucion,
    valor: horas > 0 ? Math.round(contribucion / horas) : null,
    horasDe: [...porPersona].map(([id, h]) => ({ id, horas: h })),
  };
}

export type CausaCierre = 'precio' | 'materiales' | 'tiempo' | 'alcance' | 'cliente' | 'ninguna';
export const CAUSAS_CIERRE: { clave: CausaCierre; nombre: string }[] = [
  { clave: 'ninguna', nombre: 'Salió como se cotizó' },
  { clave: 'precio', nombre: 'El precio quedó bajo' },
  { clave: 'materiales', nombre: 'Los materiales se pasaron' },
  { clave: 'tiempo', nombre: 'Tomó más tiempo' },
  { clave: 'alcance', nombre: 'Cambió el alcance' },
  { clave: 'cliente', nombre: 'Por el cliente (demoras, cambios)' },
];

export interface ResumenCierre {
  venta: number; costoReal: number; costoCotizado: number;
  porTipo: Partial<Record<TipoCosto, { presupuesto: number; real: number }>>;
  /** % sobre la venta. */
  utilidadReal: number | null; utilidadCotizada: number | null;
  horasPropiasCotizadas: number; horasPropiasReales: number; valorHoraPropia: number | null;
  /** % que se pasaron (o faltaron) los materiales sobre lo presupuestado. */
  desvioMateriales: number | null;
  /** Operación gastada sobre lo presupuestado (0 si no se pasó). */
  operacionNoPresupuestada: number;
  tipoTrabajo: string | null;
}

/** La foto del trabajo al cerrarlo (no cambia ningún dato del trabajo). */
export function resumenCierre(o: {
  venta: number; costoCotizado: number;
  porTipo: Partial<Record<TipoCosto, { presupuesto: number; gastado: number }>>;
  hora: HoraPropia; tipoTrabajo?: string | null;
}): ResumenCierre {
  const porTipo: ResumenCierre['porTipo'] = {};
  let costoReal = 0;
  for (const [t, c] of Object.entries(o.porTipo) as [TipoCosto, { presupuesto: number; gastado: number }][]) {
    porTipo[t] = { presupuesto: Math.round(n(c.presupuesto)), real: Math.round(n(c.gastado)) };
    costoReal += n(c.gastado);
  }
  const venta = Math.round(n(o.venta));
  const pct = (v: number) => (venta > 0 ? Math.round((v / venta) * 1000) / 10 : null);
  const mat = porTipo.material;
  const op = porTipo.operacion;
  return {
    venta, costoReal: Math.round(costoReal), costoCotizado: Math.round(n(o.costoCotizado)), porTipo,
    utilidadReal: pct(venta - costoReal), utilidadCotizada: pct(venta - n(o.costoCotizado)),
    horasPropiasCotizadas: o.hora.horasCotizadas, horasPropiasReales: o.hora.horas, valorHoraPropia: o.hora.valor,
    desvioMateriales: mat && mat.presupuesto > 0 ? Math.round(((mat.real - mat.presupuesto) / mat.presupuesto) * 1000) / 10 : null,
    operacionNoPresupuestada: op ? Math.max(op.real - op.presupuesto, 0) : 0,
    tipoTrabajo: o.tipoTrabajo || null,
  };
}

export interface Aprendizaje { trabajos: number; materiales: number | null; horasPropias: number | null; valorHoraPropia: number | null }

/** Lo aprendido de los trabajos cerrados (promedios): materiales y horas propias sobre lo cotizado, valor de la hora. */
export function aprendizaje(resumenes: Partial<ResumenCierre>[]): Aprendizaje | null {
  if (!resumenes.length) return null;
  const prom = (vals: (number | null | undefined)[]) => {
    const v = vals.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
    return v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10 : null;
  };
  return {
    trabajos: resumenes.length,
    materiales: prom(resumenes.map(r => r.desvioMateriales)),
    horasPropias: prom(resumenes.map(r => (n(r.horasPropiasCotizadas) > 0 ? ((n(r.horasPropiasReales) - n(r.horasPropiasCotizadas)) / n(r.horasPropiasCotizadas)) * 100 : null))),
    valorHoraPropia: (() => { const p = prom(resumenes.map(r => r.valorHoraPropia)); return p === null ? null : Math.round(p); })(),
  };
}
