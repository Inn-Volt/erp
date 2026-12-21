/**
 * Mercado vs InnVolt (fase 35): si un trabajo deja plata y cómo queda contra el mercado, qué cambia al
 * aplicar tarifas y horas nuevas, y el mínimo por salida a terreno. Cálculo puro sobre las fórmulas de
 * calculo.ts, con pruebas en tests/unit/hh.test.ts.
 *
 *   Piso de un trabajo        = horas reales × piso del cargo + horas del ayudante × su piso
 *                               (horas reales = HH de mercado ÷ multiplicador del tipo de tarea)
 *   Equilibrio de un trabajo  = lo mismo con el equilibrio por hora
 *   El mercado nunca baja un precio: si está bajo el piso, se reducen horas o alcance, o no se toma.
 */

import {
  calcularLinea, equilibrioCLP, pisoCLP, posicionMercado, redondear, rentabilidadDe, tarifaHoyCLP,
  type CargoHH, type GastoOperacion, type Indicadores, type ParametrosHH, type PosicionMercado, type Rentabilidad,
} from './calculo';

type Costeable = Pick<CargoHH, 'tarifa_base' | 'moneda_base' | 'sueldo_mercado_clp'>;

/** El piso y el equilibrio de unas horas trabajadas (null = falta el sueldo de mercado de un cargo). */
export function costoDeHoras(h: { horas: number; cargo: Costeable; horasApoyo?: number; apoyo?: Costeable | null }, p: ParametrosHH) {
  const suma = (porHora: typeof pisoCLP) => {
    const principal = porHora(h.cargo.sueldo_mercado_clp, p);
    const conApoyo = !!h.apoyo && (h.horasApoyo || 0) > 0;
    const apoyo = conApoyo ? porHora(h.apoyo!.sueldo_mercado_clp, p) : 0;
    return principal === null || apoyo === null ? null : Math.round(h.horas * principal + (conApoyo ? h.horasApoyo! * apoyo : 0));
  };
  return { piso: suma(pisoCLP), equilibrio: suma(equilibrioCLP) };
}

export interface ValoresTrabajo { hh: number; hhApoyo: number; mercadoMin: number | null; mercadoMax: number | null }

export interface EstadoTrabajo {
  precio: number;
  piso: number | null;
  equilibrio: number | null;
  /** Lo que queda de lo que se cobra (fracción), con los gastos generales ya descontados. */
  utilidad: number | null;
  rentabilidad: Rentabilidad | null;
  mercado: PosicionMercado;
  /** Todo el mercado está bajo el piso: no se baja el precio. */
  mercadoBajoPiso: boolean;
}

/** Una unidad de un trabajo tipo: su precio, lo mínimo que hay que cobrar y cómo queda. */
export function estadoDeTrabajo(
  t: ValoresTrabajo & { cargo: Costeable; apoyo: Costeable | null; multiplicador: number }, ind: Indicadores, p: ParametrosHH,
): EstadoTrabajo {
  const mult = t.multiplicador > 0 ? t.multiplicador : 1;
  const horas = t.hh / mult;
  const tarifa = (c: Costeable) => tarifaHoyCLP(c.tarifa_base, c.moneda_base, ind, p);
  const precio = calcularLinea({
    cantidad: 1, horas_reales: horas, multiplicador: mult, tarifa_clp: tarifa(t.cargo),
    horas_apoyo: t.hhApoyo, tarifa_apoyo_clp: t.apoyo ? tarifa(t.apoyo) : null,
  }).subtotal;
  const { piso, equilibrio } = costoDeHoras({ horas, cargo: t.cargo, horasApoyo: t.hhApoyo, apoyo: t.apoyo }, p);
  return {
    precio, piso, equilibrio, utilidad: equilibrio !== null && precio > 0 ? (precio - equilibrio) / precio : null,
    rentabilidad: rentabilidadDe(precio, equilibrio, piso), mercado: posicionMercado(precio, t.mercadoMin, t.mercadoMax),
    mercadoBajoPiso: piso !== null && t.mercadoMax !== null && t.mercadoMax < piso,
  };
}

// ─── Mínimo por salida ───────────────────────────────────────────────────────

/** Cómo se llama en la operación lo que falta para el mínimo (lo ve el cliente). */
export const AJUSTE_MINIMO = 'Mínimo por salida a terreno';

/**
 * Con trabajos de terreno, ¿la mano de obra llega al mínimo por salida? Solo avisa: quien calcula
 * decide si sube al mínimo (queda como un gasto de operación con su nombre). `diferencia` es lo que
 * tendría que valer ese ajuste; 0 = ya no hace falta. null = nada que avisar.
 */
export function avisoMinimo(
  e: { terreno: boolean; manoObra: number; operacion: GastoOperacion[] }, ind: Indicadores, p: ParametrosHH,
): { minimo: number; diferencia: number } | null {
  const ajuste = e.operacion.filter(g => g.descripcion === AJUSTE_MINIMO).reduce((t, g) => t + g.monto, 0);
  const minimo = redondear((p.minimo_salida_uf || 0) * ind.uf, p.redondeo_tarifa);
  const diferencia = e.terreno && e.manoObra > 0 ? Math.max(0, minimo - e.manoObra) : 0;
  return diferencia === ajuste ? null : { minimo, diferencia };
}

/** La operación con el ajuste en ese monto (0 = sin él). */
export const conAjusteMinimo = (operacion: GastoOperacion[], monto: number): GastoOperacion[] => [
  ...operacion.filter(g => g.descripcion !== AJUSTE_MINIMO), ...(monto > 0 ? [{ descripcion: AJUSTE_MINIMO, monto }] : []),
];
