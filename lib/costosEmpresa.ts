/**
 * Costos de la empresa (fase 26): una sola fuente para lo que cuesta mantener InnVolt cada mes.
 * Las horas de los socios y del personal interno que se cobra (facturables) pagan sus sueldos y los
 * gastos fijos. De ahí salen:
 *   · costo mensual de una persona = bruto × (1 + aportes %) + (colación + movilización + otros) × días
 *     (fase 32: con la calculadora de remuneraciones, su costo de la empresa + otros por día × días);
 *   · gastos fijos en pesos o en UF (fase 32; los en UF se pasan a pesos con la UF del día);
 *   · meta del mes = costo del equipo facturable + gastos fijos;
 *   · tarifa de equilibrio = meta del mes ÷ horas facturables (lo mínimo para no perder).
 * La utilidad no se configura aquí: se decide en cada cotización (por partida o por ítem);
 * `tarifaConUtilidad` solo muestra a cuánto queda la hora con una utilidad dada.
 * Lo mismo hace la base en modelo_costos() (fase 26). Sin React ni Supabase
 * (pruebas: tests/unit/costosEmpresa.test.ts).
 */

import { conCalculadora, sueldoBruto, type JornadaInterno } from '@/lib/manoObra';
import { montoGastoCLP, type GastoFijo } from '@/lib/cotizador/utilidad';

const n = (v: unknown) => Number(v) || 0;

/** Horas que de verdad se cobran al mes, si la persona no tiene las suyas (no 180: se cotiza, se compra, se hacen trámites). */
export const HORAS_FACTURABLES_POR_OMISION = 120;
/** Lo que cuesta un día en terreno (colaciones, bencina, estacionamiento), si no se ha fijado. */
export const OPERACION_DIA_POR_OMISION = 30000;
/** Sobre esto, las horas facturables de una persona al mes no son creíbles. */
const HORAS_MAXIMAS_CREIBLES = 160;
/** Un gasto fijo con este nombre parece un sueldo. */
const PARECE_SUELDO = /sueldo|remuneraci|leyes sociales|imposici|cotizaci[oó]n previsional|honorario/i;
export const pareceSueldo = (nombre: string | null | undefined) => PARECE_SUELDO.test(nombre || '');

export interface PersonaCosto extends JornadaInterno {
  id: string;
  nombre: string;
  tipo?: 'interno' | 'externo' | string;
  activo?: boolean;
  facturable?: boolean;
  /** Vacío = las horas por omisión del modelo. */
  horas_facturables_mes?: number | null;
}

export type { GastoFijo };

export interface ModeloCostos {
  porPersona: { id: string; nombre: string; costoMensual: number; horasFacturables: number; costoHoraFacturable: number | null }[];
  costoEquipo: number;
  gastosFijos: number;
  horasFacturables: number;
  /** null = sin personas facturables o sin horas. */
  tarifaEquilibrio: number | null;
  metaMes: number;
  avisos: string[];
}

/** Lo que cuesta un interno al mes (con aportes del empleador, colación, movilización y otros). */
export function costoMensual(t: JornadaInterno): number {
  if (conCalculadora(t)) return Math.round(n(t.costo_empresa_mes) + n(t.otros_dia) * n(t.dias_mes));
  return Math.round(sueldoBruto(t) * (1 + n(t.aportes_pct) / 100) + (n(t.colacion_dia) + n(t.movilizacion_dia) + n(t.otros_dia)) * n(t.dias_mes));
}

export const esFacturable = (p: PersonaCosto) => !!p.facturable && p.activo !== false && (p.tipo ?? 'interno') === 'interno';

/** `uf`: para pasar a pesos los gastos fijos en UF (sin UF, esos gastos quedan en $0). */
export function modeloCostos(o: { personas: PersonaCosto[]; gastos: GastoFijo[]; horasPorOmision?: number | null; uf?: number | null }): ModeloCostos {
  const horasOmision = n(o.horasPorOmision) > 0 ? n(o.horasPorOmision) : HORAS_FACTURABLES_POR_OMISION;
  const porPersona = o.personas.filter(esFacturable).map(p => {
    const costo = costoMensual(p);
    const horas = n(p.horas_facturables_mes) > 0 ? n(p.horas_facturables_mes) : horasOmision;
    return { id: p.id, nombre: p.nombre, costoMensual: costo, horasFacturables: horas, costoHoraFacturable: horas > 0 ? Math.round(costo / horas) : null };
  });
  const costoEquipo = porPersona.reduce((s, p) => s + p.costoMensual, 0);
  const gastosFijos = Math.round(o.gastos.reduce((s, g) => s + montoGastoCLP(g, o.uf), 0));
  const horasFacturables = porPersona.reduce((s, p) => s + p.horasFacturables, 0);
  const metaMes = costoEquipo + gastosFijos;

  const avisos: string[] = [];
  if (!porPersona.length) avisos.push('Nadie está marcado como facturable: marca en Mano de obra a quienes cobran sus horas (los socios y el personal interno que se cobra).');
  const sueldoFijo = o.gastos.find(g => n(g.monto) > 0 && pareceSueldo(g.nombre));
  if (sueldoFijo && porPersona.length) {
    avisos.push(`El gasto fijo «${sueldoFijo.nombre}» parece un sueldo y hay personas facturables: sus sueldos ya están en la tarifa, así se cobrarían dos veces. Deja ahí solo los sueldos de quienes no cobran horas.`);
  }
  for (const p of porPersona) {
    if (p.horasFacturables > HORAS_MAXIMAS_CREIBLES) avisos.push(`${p.nombre}: ${p.horasFacturables} horas facturables al mes es mucho (no todo el tiempo se cobra: cotizar, comprar, trámites). Revisa si son más de ${HORAS_MAXIMAS_CREIBLES}.`);
    if (!p.costoMensual) avisos.push(`${p.nombre} es facturable pero su sueldo está en $0: complétalo en Mano de obra.`);
  }
  return {
    porPersona, costoEquipo, gastosFijos, horasFacturables, metaMes, avisos,
    tarifaEquilibrio: horasFacturables > 0 && metaMes > 0 ? Math.round(metaMes / horasFacturables) : null,
  };
}

/** La hora con esa utilidad (margen sobre el precio), redondeada hacia arriba a $100: equilibrio ÷ (1 − utilidad). */
export function tarifaConUtilidad(equilibrio: number | null | undefined, utilidadPct: number): number | null {
  const e = n(equilibrio);
  const u = Math.min(Math.max(n(utilidadPct), 0), 95) / 100;
  return e > 0 ? Math.ceil(e / (1 - u) / 100) * 100 : null;
}
