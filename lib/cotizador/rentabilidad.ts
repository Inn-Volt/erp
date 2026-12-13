/**
 * Rentabilidad de una cotización (fase 27): ¿cubre la empresa? Recibe el Resultado de calcular()
 * (no recalcula nada) y el modelo de costos de la fase 26 (sin sueldos):
 *   · horas propias = Σ cantidad × horas por unidad de las líneas «propias» (mano de obra o servicio);
 *   · precio por hora propia = su neto (con el descuento de la línea y el de la partida) ÷ esas horas,
 *     contra la tarifa de equilibrio (bajo ella se pierde) y la que deja la utilidad del proyecto
 *     para la mano de obra (equilibrio ÷ (1 − utilidad));
 *   · margen de contribución = venta neta − costos externos (todo lo que no son horas propias):
 *     lo que queda para pagar las horas propias, los gastos fijos y la utilidad;
 *   · cuántas horas propias paga, el aporte a la meta del mes y si la cotización lleva operación.
 * Sin React ni Supabase (pruebas: tests/unit/rentabilidad.test.ts).
 */

import type { Linea, PartidaCot } from './tipos';
import type { Resultado } from './calculo';
import type { UtilidadesProyecto } from './margenes';

export type Semaforo = 'verde' | 'ambar' | 'rojo';

/**
 * Semáforo de la hora propia: rojo bajo el equilibrio (pierde plata); ámbar bajo la hora con la
 * utilidad de mano de obra del proyecto (equilibrio ÷ (1 − utilidad)); verde si la cubre.
 */
export function semaforoHora(precio: number | null, equilibrio: number | null | undefined, utilidadManoObraPct: number): Semaforo | null {
  if (precio === null || !equilibrio) return null;
  const u = Math.min(Math.max(Number(utilidadManoObraPct) || 0, 0), 95) / 100;
  return precio < equilibrio ? 'rojo' : precio < equilibrio / (1 - u) - 0.5 ? 'ambar' : 'verde';
}

export interface Rentabilidad {
  horasPropias: number;
  /** Neto de las líneas propias con horas (en pesos). */
  netoPropio: number;
  /** null = sin horas propias marcadas. */
  precioHoraPropia: number | null;
  /** La hora con la utilidad del proyecto para la mano de obra (equilibrio ÷ (1 − u)). */
  horaObjetivo: number | null;
  semaforoHoras: Semaforo | null;
  costosExternos: number;
  contribucion: number;
  /** Cuántas horas propias paga la contribución a tarifa de equilibrio. */
  horasQuePaga: number | null;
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

export function rentabilidad(o: {
  resultado: Resultado; lineas: Linea[]; partidas: PartidaCot[];
  /** El modelo de costos (fase 26); null si no está configurado. */
  modelo: { tarifaEquilibrio: number | null; metaMes: number } | null;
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
  for (const l of o.lineas) {
    const c = r.lineas.get(l.id);
    if (!c) continue;
    const esCargo = tipoPartida.get(l.partidaId || '') === 'cargo' || !!l.cargo;
    if (esCargo || l.categoria === 'operacion') tieneOperacion = tieneOperacion || c.neto > 0 || c.costoTotal > 0;
    const trabajo = !esCargo && (l.categoria === 'mano_obra' || l.categoria === 'servicio');
    if (trabajo && !l.recurso) sinMarcar++;
    if (trabajo && l.recurso === 'propio') {
      const h = n(l.cantidad) * n(l.horasPorUnidad);
      if (h > 0) { horasPropias += h; netoPropio += c.neto * factorPartida(l.partidaId) * k; }
      else propiasSinHoras++;
      continue;   // lo propio no es costo externo
    }
    costosExternos += c.costoTotal * k;
    costoPorTipo.set(l.categoria, (costoPorTipo.get(l.categoria) || 0) + c.costoTotal);
  }
  const venta = r.totales.neto * k;
  const contribucion = venta - costosExternos;
  const eq = o.modelo?.tarifaEquilibrio ?? null;
  const uMo = Math.min(Math.max(n(o.utilidades.mano_obra), 0), 95) / 100;
  const horaObjetivo = eq ? eq / (1 - uMo) : null;
  const precioHoraPropia = horasPropias > 0 ? netoPropio / horasPropias : null;
  const semaforoHoras = semaforoHora(precioHoraPropia, eq, n(o.utilidades.mano_obra));
  const totalCostoTipos = [...costoPorTipo.values()].reduce((s, v) => s + v, 0);
  const utilidadObjetivo = totalCostoTipos > 0
    ? [...costoPorTipo.entries()].reduce((s, [t, v]) => s + v * n(o.utilidades[t as keyof UtilidadesProyecto]), 0) / totalCostoTipos : null;
  return {
    horasPropias, netoPropio, precioHoraPropia, horaObjetivo, semaforoHoras, costosExternos, contribucion,
    horasQuePaga: eq ? contribucion / eq : null,
    aporteMeta: o.modelo && o.modelo.metaMes > 0 ? (contribucion / o.modelo.metaMes) * 100 : null,
    utilidad: r.internos.margen, utilidadObjetivo, tieneOperacion, sinMarcar, propiasSinHoras,
  };
}
