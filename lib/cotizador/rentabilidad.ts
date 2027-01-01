/**
 * Rentabilidad de una cotización (fase 27): ¿cubre la empresa? Recibe el Resultado de calcular()
 * (no recalcula nada) y el modelo de costos de la fase 26 (sin sueldos):
 *   · horas propias = Σ cantidad × horas por unidad de las líneas «propias» (mano de obra o servicio);
 *   · precio por hora propia = su neto (con el descuento de la línea y el de la partida) ÷ esas horas,
 *     contra lo que valen esas horas (fase 38: las de cada persona, con su sueldo presupuestado; las
 *     de alguien sin identificar, la hora promedio) y la que deja la utilidad del proyecto para la
 *     mano de obra (esa hora ÷ (1 − utilidad));
 *   · margen de contribución = venta neta − costos externos (todo lo que no son horas propias):
 *     lo que queda para pagar las horas propias, los gastos fijos y la utilidad;
 *   · el aporte a la meta del mes, las horas de cada persona y si la cotización lleva operación.
 * Sin React ni Supabase (pruebas: tests/unit/rentabilidad.test.ts).
 */

import type { Linea, PartidaCot } from './tipos';
import type { Resultado } from './calculo';
import type { UtilidadesProyecto } from './margenes';
import { JORNADA_HORAS } from './herramientas';

export type Semaforo = 'verde' | 'ambar' | 'rojo';

/**
 * Semáforo de la hora propia: rojo si no paga ni los sueldos reales (se pierde plata); ámbar si no
 * llega a los presupuestados o a la utilidad de mano de obra del proyecto; verde si cubre todo.
 * `real`: la hora con los sueldos reales (sin ella, el rojo es bajo `equilibrio`, la presupuestada).
 */
export function semaforoHora(precio: number | null, equilibrio: number | null | undefined, utilidadManoObraPct: number, real?: number | null): Semaforo | null {
  if (precio === null || !equilibrio) return null;
  const u = Math.min(Math.max(Number(utilidadManoObraPct) || 0, 0), 95) / 100;
  const piso = real ? Math.min(real, equilibrio) : equilibrio;
  return precio < piso ? 'rojo' : precio < equilibrio / (1 - u) - 0.5 ? 'ambar' : 'verde';
}

export interface Rentabilidad {
  horasPropias: number;
  /** Neto de las líneas propias con horas (en pesos). */
  netoPropio: number;
  /** null = sin horas propias marcadas. */
  precioHoraPropia: number | null;
  /** Lo que valen esas horas con los sueldos presupuestados y con los reales (promedio ponderado; null sin modelo). */
  horaPresupuestada: number | null;
  horaReal: number | null;
  /** La hora con la utilidad del proyecto para la mano de obra (la presupuestada ÷ (1 − u)). */
  horaObjetivo: number | null;
  /** Las horas propias de cada persona (null = sin decir quién). */
  horasDe: { id: string | null; horas: number }[];
  semaforoHoras: Semaforo | null;
  costosExternos: number;
  contribucion: number;
  /** % de la meta del mes. */
  aporteMeta: number | null;
  /** Utilidad de toda la cotización y la que se buscaba (ponderada por el costo de cada tipo). */
  utilidad: number | null;
  utilidadObjetivo: number | null;
  tieneOperacion: boolean;
  /** Líneas de mano de obra o servicio sin decir si son propias o externas. */
  sinMarcar: number;
  /** Líneas propias sin horas por unidad (no cuentan en el precio por hora). */
  propiasSinHoras: number;
}

const n = (v: unknown) => Number(v) || 0;

/** Lo que vale en promedio la hora de quienes trabajan ahí (quien no está en `valorHora`, la promedio de la empresa). */
export function horaDelGrupo(horas: { id: string | null; horas: number }[], valorHora: Map<string, number> | undefined, promedio: number | null | undefined): number | null {
  const total = horas.reduce((s, h) => s + h.horas, 0);
  if (!promedio || !(total > 0)) return promedio ?? null;
  return horas.reduce((s, h) => s + h.horas * ((h.id && valorHora?.get(h.id)) || promedio), 0) / total;
}

/** Qué significa el semáforo, en palabras. */
export function textoSemaforo(r: Rentabilidad): string {
  if (r.semaforoHoras === 'verde') return 'Paga los sueldos, los gastos fijos y la utilidad del proyecto';
  if (r.semaforoHoras === 'rojo') return r.horaReal ? 'No paga ni los sueldos de hoy: se pierde plata' : 'No paga los sueldos y los gastos fijos: se pierde plata';
  return r.precioHoraPropia !== null && r.horaPresupuestada !== null && r.precioHoraPropia < r.horaPresupuestada
    ? 'Paga los sueldos de hoy, pero no los presupuestados' : 'Paga los sueldos presupuestados, pero queda bajo la utilidad del proyecto';
}

/** Horas de una unidad de trabajo, si la unidad lo dice: una hora, 1; un día o jornada, 8. */
export const horasDeUnidad = (u: string | null | undefined) =>
  /^(hh|h|hrs?|horas?( hombre)?)$/i.test((u || '').trim()) ? 1 : /^(d[ií]as?|jornadas?)$/i.test((u || '').trim()) ? JORNADA_HORAS : null;
/** Las horas que toma cada unidad de la línea: lo que se cobra por hora es 1 a 1; lo demás, lo que diga la línea. */
export const horasPorUnidad = (l: Pick<Linea, 'unidad' | 'horasPorUnidad'>): number | null =>
  horasDeUnidad(l.unidad) === 1 ? 1 : n(l.horasPorUnidad) || null;

/** La mano de obra que todavía no dice quién la hace, marcada como hecha por el equipo (para saber lo que deja). */
export function marcarPropias(lineas: Linea[], partidas: PartidaCot[]): Linea[] {
  const cargos = new Set(partidas.filter(p => p.tipo === 'cargo').map(p => p.id));
  return lineas.map(l => (l.recurso || l.cargo || cargos.has(l.partidaId || '') || (l.categoria !== 'mano_obra' && l.categoria !== 'servicio') ? l
    : { ...l, recurso: 'propio' as const, horasPorUnidad: l.horasPorUnidad ?? horasDeUnidad(l.unidad) }));
}

export function rentabilidad(o: {
  resultado: Resultado; lineas: Linea[]; partidas: PartidaCot[];
  /** El modelo de costos (fase 26); null si no está configurado. */
  modelo: { tarifaEquilibrio: number | null; tarifaReal?: number | null; metaMes: number } | null;
  /** Lo que vale la hora de cada persona (fase 38); quien no está va a la hora promedio. */
  valorHora?: Map<string, number>;
  utilidades: UtilidadesProyecto;
  /** Para pasar a pesos (el valor de la UF en una cotización en UF; 1 en pesos). */
  aPesos?: number;
}): Rentabilidad {
  const k = n(o.aPesos) > 0 ? n(o.aPesos) : 1;
  const r = o.resultado;
  const tipoPartida = new Map(o.partidas.map(p => [p.id, p.tipo || 'instalacion']));
  // El descuento de la partida, como factor sobre el neto de cada línea.
  const factorPartida = (pid: string | undefined) => {
    const pc = pid ? r.partidas.get(pid) : undefined;
    return pc && pc.netoLineas > 0 ? pc.neto / pc.netoLineas : 1;
  };
  let horasPropias = 0, netoPropio = 0, costosExternos = 0, sinMarcar = 0, propiasSinHoras = 0, tieneOperacion = false;
  const costoPorTipo = new Map<string, number>();
  const porPersona = new Map<string | null, number>();
  for (const l of o.lineas) {
    const c = r.lineas.get(l.id);
    if (!c) continue;
    const esCargo = tipoPartida.get(l.partidaId || '') === 'cargo' || !!l.cargo;
    if (esCargo || l.categoria === 'operacion') tieneOperacion = tieneOperacion || c.neto > 0 || c.costoTotal > 0;
    const trabajo = !esCargo && (l.categoria === 'mano_obra' || l.categoria === 'servicio');
    if (trabajo && !l.recurso) sinMarcar++;
    if (trabajo && l.recurso === 'propio') {
      const h = n(l.cantidad) * n(horasPorUnidad(l));
      if (h > 0) {
        horasPropias += h; netoPropio += c.neto * factorPartida(l.partidaId) * k;
        porPersona.set(l.trabajadorId || null, (porPersona.get(l.trabajadorId || null) || 0) + h);
      }
      else propiasSinHoras++;
      continue;   // lo propio no es costo externo
    }
    costosExternos += c.costoTotal * k;
    costoPorTipo.set(l.categoria, (costoPorTipo.get(l.categoria) || 0) + c.costoTotal);
  }
  const venta = r.totales.neto * k;
  const contribucion = venta - costosExternos;
  const horasDe = [...porPersona].map(([id, horas]) => ({ id, horas }));
  const eq = horaDelGrupo(horasDe, o.valorHora, o.modelo?.tarifaEquilibrio);
  const horaReal = o.modelo?.tarifaReal ?? null;
  const uMo = Math.min(Math.max(n(o.utilidades.mano_obra), 0), 95) / 100;
  const horaObjetivo = eq ? eq / (1 - uMo) : null;
  const precioHoraPropia = horasPropias > 0 ? netoPropio / horasPropias : null;
  const semaforoHoras = semaforoHora(precioHoraPropia, eq, n(o.utilidades.mano_obra), horaReal);
  const totalCostoTipos = [...costoPorTipo.values()].reduce((s, v) => s + v, 0);
  const utilidadObjetivo = totalCostoTipos > 0
    ? [...costoPorTipo.entries()].reduce((s, [t, v]) => s + v * n(o.utilidades[t as keyof UtilidadesProyecto]), 0) / totalCostoTipos : null;
  return {
    horasPropias, netoPropio, precioHoraPropia, horaPresupuestada: eq, horaReal, horaObjetivo, semaforoHoras, costosExternos, contribucion,
    horasDe,
    aporteMeta: o.modelo && o.modelo.metaMes > 0 ? (contribucion / o.modelo.metaMes) * 100 : null,
    utilidad: r.internos.margen, utilidadObjetivo, tieneOperacion, sinMarcar, propiasSinHoras,
  };
}
