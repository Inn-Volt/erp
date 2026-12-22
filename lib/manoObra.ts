/**
 * Mano de obra (fase 20): cuánto cuesta el personal interno y cuánto los externos. Son las mismas
 * cuentas que hace la base al registrar (trabajador_costo_dia y mano_obra_reglas); aquí sirven
 * para mostrarlas antes de guardar. Sin React ni Supabase (pruebas: tests/unit/manoObra.test.ts).
 *
 *  · Interno: se registra su sueldo LÍQUIDO (sin colación ni movilización) y sus descuentos, los de
 *             cada uno: AFP, salud y cesantía (% del bruto) y otros en $ (Isapre adicional,
 *             impuesto…). Bruto = (líquido + otros) ÷ (1 − AFP − salud − cesantía).
 *             Costo del día = bruto × (1 + aportes del empleador %) ÷ días del mes + colación +
 *             movilización + otros. Las horas valen su parte del día: costo = costo del día ×
 *             horas ÷ horas de su jornada (9 h de 9 = el día completo).
 *             Fase 32: con la calculadora de remuneraciones (lib/remuneraciones.ts) la ficha guarda el
 *             costo de la empresa al mes ya calculado (costo_empresa_mes, con gratificación, topes,
 *             impuesto y aportes del empleador): día = ese costo ÷ días trabajados + otros por día.
 *             Si descuenta las vacaciones, los días trabajados son 1,25 menos al mes (15 hábiles al año).
 *  · Externo: se registra lo que se le paga líquido. Con boleta de honorarios la empresa además
 *             paga la retención al SII: costo = líquido ÷ (1 − retención %). Sin boleta, lo líquido.
 */

import { diasEfectivos } from '@/lib/remuneraciones';

/** Retención de la boleta de honorarios por omisión (2026). La que vale está en los ajustes. */
export const RETENCION_HONORARIOS = 15.25;

/** La retención que fija la ley para cada año (Ley 21.133: sube hasta 17 % en 2028). */
const RETENCION_POR_ANO: Record<number, number> = { 2025: 14.5, 2026: 15.25, 2027: 16 };
export const retencionLegal = (ano: number) => RETENCION_POR_ANO[ano] ?? (ano >= 2028 ? 17 : RETENCION_HONORARIOS);

export interface JornadaInterno {
  sueldo_liquido: number; afp_pct: number; salud_pct: number; cesantia_pct: number; otros_descuentos: number;
  aportes_pct: number; dias_mes: number; horas_dia: number; colacion_dia: number; movilizacion_dia: number; otros_dia: number;
  /** Fase 32: el costo de la empresa al mes que dio la calculadora (null = la fórmula de antes). */
  costo_empresa_mes?: number | null;
  /** Fase 32: el costo del día se reparte en los días que de verdad trabaja (sin vacaciones). */
  descuenta_vacaciones?: boolean;
}

const n = (v: unknown) => Number(v) || 0;

/** % del bruto que se le descuenta (AFP + salud + cesantía), acotado bajo 100. */
const pctDescuentos = (t: JornadaInterno) => Math.min(n(t.afp_pct) + n(t.salud_pct) + n(t.cesantia_pct), 99.99);

export function sueldoBruto(t: JornadaInterno): number {
  return Math.round((n(t.sueldo_liquido) + n(t.otros_descuentos)) / (1 - pctDescuentos(t) / 100));
}

/** Cuánto se le descuenta de su bruto, por concepto (para mostrarlo). */
export function descuentos(t: JornadaInterno) {
  const bruto = sueldoBruto(t);
  const de = (pct: number) => Math.round((bruto * n(pct)) / 100);
  return { bruto, afp: de(t.afp_pct), salud: de(t.salud_pct), cesantia: de(t.cesantia_pct), otros: Math.round(n(t.otros_descuentos)) };
}

/** Hay costo de la calculadora de remuneraciones (fase 32). */
export const conCalculadora = (t: JornadaInterno) => t.costo_empresa_mes !== null && t.costo_empresa_mes !== undefined;

/** Los días del mes en que se reparte el costo: los trabajados, menos las vacaciones si se descuentan. */
export const diasDelCosto = (t: JornadaInterno) => diasEfectivos(n(t.dias_mes) || 1, t.descuenta_vacaciones);

export function costoDia(t: JornadaInterno): number {
  const dias = diasDelCosto(t);
  if (conCalculadora(t)) return Math.round(n(t.costo_empresa_mes) / dias + n(t.otros_dia));
  return Math.round((sueldoBruto(t) * (1 + n(t.aportes_pct) / 100)) / dias + n(t.colacion_dia) + n(t.movilizacion_dia) + n(t.otros_dia));
}

export const costoHora = (t: JornadaInterno) => Math.round(costoDia(t) / (n(t.horas_dia) || 1));

/** Lo que cuestan `horas` de un interno cuyo día cuesta `dia` y dura `horasDia`. */
export const costoHoras = (dia: number, horas: number, horasDia: number) => Math.round((n(dia) * n(horas)) / (n(horasDia) || 1));

/** Lo que cuesta pagarle `liquido` a un externo (con boleta de honorarios, lo bruto). */
export function costoExterno(liquido: number, honorarios: boolean, retencionPct: number = RETENCION_HONORARIOS): number {
  const r = honorarios ? Math.min(Math.max(n(retencionPct), 0), 99.99) : 0;
  return Math.round(n(liquido) / (1 - r / 100));
}

/** La retención que se paga al SII por un pago líquido con boleta de honorarios. */
export const retencion = (liquido: number, honorarios: boolean, retencionPct?: number) =>
  costoExterno(liquido, honorarios, retencionPct) - Math.round(n(liquido));
