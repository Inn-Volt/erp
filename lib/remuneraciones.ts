/**
 * Remuneraciones en Chile (fase 32): la liquidación de sueldo de un trabajador dependiente y lo que
 * le cuesta a la empresa, en los dos sentidos:
 *   · desde el sueldo base (o el sueldo mínimo) → el líquido;
 *   · desde el líquido que se quiere pagar → el sueldo base que lo da (se busca por bisección:
 *     el líquido crece con el sueldo base).
 *
 * La liquidación, línea por línea (cada una redondeada al peso, como en una liquidación real):
 *   Haberes imponibles  = sueldo base + gratificación + bonos imponibles.
 *     · Gratificación legal (art. 50 del Código del Trabajo): 25 % de lo imponible del mes, con tope
 *       de 4,75 sueldos mínimos al año (÷ 12 al mes). También puede ser un monto fijo o ninguna.
 *   Descuentos legales (sobre lo imponible, con tope de 90 UF; la cesantía con tope de 135,2 UF):
 *     · AFP: 10 % + la comisión de cada AFP.
 *     · Salud: Fonasa 7 %; Isapre: el plan pactado en UF, y como mínimo el 7 % (lo que pasa del 7 %
 *       es el «adicional», que no rebaja impuesto).
 *     · Seguro de cesantía: 0,6 % con contrato indefinido; 0 % a plazo fijo o con 11 años o más.
 *     · Impuesto único de segunda categoría: sobre lo imponible menos AFP, salud (el 7 %) y cesantía,
 *       con la tabla mensual del SII (tramos en UTM).
 *   No imponibles: colación, movilización y asignación familiar (esta la paga el Estado: se descuenta
 *   de las cotizaciones, así que no es costo de la empresa).
 *   Costo de la empresa = lo imponible + colación + movilización + aportes del empleador:
 *     · cotización del empleador (reforma de pensiones, Ley 21.735: 3,5 % desde agosto de 2026, que
 *       incluye el SIS), · seguro de cesantía (2,4 % indefinido, 3 % plazo fijo, 0,8 % con 11 años o
 *       más), · mutual de seguridad (Ley 16.744: 0,93 % básica + la adicional de la actividad),
 *     · y, si se quiere, la provisión de la indemnización por años de servicio (un sueldo por año).
 *   Costo del día = costo del mes ÷ días trabajados (menos 1,25 días al mes si se descuentan las
 *   vacaciones: 15 días hábiles al año) + otros por día; la hora = el día ÷ las horas de la jornada.
 *
 * Los valores legales (UF, UTM, sueldo mínimo, tasas, tablas) vienen en PARAMETROS_VIGENTES y se
 * pueden cambiar en «Valores legales» (Mano de obra). Sin React ni Supabase
 * (pruebas: tests/unit/remuneraciones.test.ts).
 */

export type Contrato = 'indefinido' | 'plazo_fijo' | 'indefinido_11';
export type Gratificacion = 'legal' | 'fija' | 'ninguna';
export type Salud = 'fonasa' | 'isapre';
export type ModoSueldo = 'base' | 'minimo' | 'liquido';

export interface Afp { nombre: string; /** % de cargo del trabajador: 10 % + la comisión. */ tasa: number }
/** Un tramo de la tabla mensual del impuesto único: hasta `hasta_utm` (null = sin tope). */
export interface TramoImpuesto { hasta_utm: number | null; factor: number; rebaja_utm: number }
/** Asignación familiar por carga si la renta llega hasta `hasta`. */
export interface TramoAsignacion { hasta: number; monto: number }

export interface ParametrosRemuneraciones {
  /** El mes de estos valores, 'AAAA-MM'. */
  vigencia: string;
  uf: number;
  utm: number;
  sueldo_minimo: number;
  /** Tope imponible de AFP, salud, SIS, mutual y cotización del empleador (90 UF). */
  tope_imponible_uf: number;
  /** Tope imponible del seguro de cesantía (135,2 UF). */
  tope_cesantia_uf: number;
  afps: Afp[];
  fonasa_pct: number;
  /** Cotización de cargo del empleador de la reforma de pensiones (incluye el SIS). */
  cotizacion_empleador_pct: number;
  cesantia: Record<Contrato, { trabajador: number; empleador: number }>;
  /** Mutual de seguridad por omisión (la básica); cada ficha puede tener la suya. */
  mutual_pct: number;
  /** Tope de la gratificación legal, en sueldos mínimos al año. */
  gratificacion_tope_imm: number;
  impuesto: TramoImpuesto[];
  asignacion_familiar: TramoAsignacion[];
}

/**
 * Los valores de diciembre de 2026. Fuentes: Previred (indicadores previsionales de noviembre de
 * 2026, para lo que se paga en diciembre), SII (tabla del impuesto único de diciembre de 2026, UTM
 * $72.802), Superintendencia de Pensiones (cotización del empleador: 3,5 % de agosto de 2026 a julio
 * de 2027 = 0,1 % a la cuenta individual + 0,9 % rentabilidad protegida + 2,5 % SIS y expectativa de
 * vida) y la Ley 21.830 (sueldo mínimo $553.553 desde el 1 de mayo de 2026).
 */
export const PARAMETROS_VIGENTES: ParametrosRemuneraciones = {
  vigencia: '2026-12',
  uf: 41439.89,
  utm: 72802,
  sueldo_minimo: 553553,
  tope_imponible_uf: 90,
  tope_cesantia_uf: 135.2,
  afps: [
    { nombre: 'Capital', tasa: 11.44 }, { nombre: 'Cuprum', tasa: 11.44 }, { nombre: 'Habitat', tasa: 11.27 },
    { nombre: 'Modelo', tasa: 10.58 }, { nombre: 'PlanVital', tasa: 11.16 }, { nombre: 'ProVida', tasa: 11.45 },
    { nombre: 'Uno', tasa: 10.46 },
  ],
  fonasa_pct: 7,
  cotizacion_empleador_pct: 3.5,
  cesantia: {
    indefinido: { trabajador: 0.6, empleador: 2.4 },
    plazo_fijo: { trabajador: 0, empleador: 3 },
    indefinido_11: { trabajador: 0, empleador: 0.8 },
  },
  mutual_pct: 0.93,
  gratificacion_tope_imm: 4.75,
  impuesto: [
    { hasta_utm: 13.5, factor: 0, rebaja_utm: 0 },
    { hasta_utm: 30, factor: 0.04, rebaja_utm: 0.54 },
    { hasta_utm: 50, factor: 0.08, rebaja_utm: 1.74 },
    { hasta_utm: 70, factor: 0.135, rebaja_utm: 4.49 },
    { hasta_utm: 90, factor: 0.23, rebaja_utm: 11.14 },
    { hasta_utm: 120, factor: 0.304, rebaja_utm: 17.8 },
    { hasta_utm: 310, factor: 0.35, rebaja_utm: 23.32 },
    { hasta_utm: null, factor: 0.4, rebaja_utm: 38.82 },
  ],
  asignacion_familiar: [
    { hasta: 649039, monto: 22601 },
    { hasta: 947990, monto: 13870 },
    { hasta: 1478539, monto: 4382 },
  ],
};

/** Lo que se ingresa en la calculadora (se guarda en la ficha, en `remuneracion`). */
export interface EntradaRemuneracion {
  modo: ModoSueldo;
  sueldo_base: number;
  /** Modo líquido: lo que recibe al mes sin colación ni movilización (antes de otros descuentos). */
  liquido_objetivo: number;
  gratificacion: Gratificacion;
  gratificacion_monto: number;
  bonos_imponibles: number;
  afp: string;
  salud: Salud;
  plan_isapre_uf: number;
  contrato: Contrato;
  colacion: number;
  movilizacion: number;
  cargas: number;
  /** Anticipos, préstamos, APV…: bajan lo que se deposita, no el costo. */
  otros_descuentos: number;
  /** null = la mutual de los valores legales. */
  mutual_pct: number | null;
  provision_indemnizacion: boolean;
}

export const ENTRADA_VACIA: EntradaRemuneracion = {
  modo: 'base', sueldo_base: 0, liquido_objetivo: 0, gratificacion: 'legal', gratificacion_monto: 0, bonos_imponibles: 0,
  afp: 'Uno', salud: 'fonasa', plan_isapre_uf: 0, contrato: 'indefinido', colacion: 0, movilizacion: 0, cargas: 0,
  otros_descuentos: 0, mutual_pct: null, provision_indemnizacion: false,
};

export interface Liquidacion {
  sueldo_base: number; gratificacion: number; bonos: number; imponible: number;
  colacion: number; movilizacion: number; asignacion_familiar: number; no_imponible: number; total_haberes: number;
  afp_nombre: string; afp_tasa: number; afp: number;
  salud: number; salud_legal: number; salud_adicional: number;
  cesantia_pct: number; cesantia: number;
  base_tributable: number; impuesto: number;
  descuentos_legales: number; otros_descuentos: number;
  /** Lo imponible menos los descuentos legales (sin colación ni movilización). */
  liquido: number;
  /** Lo que se deposita: líquido + no imponibles − otros descuentos. */
  liquido_a_pago: number;
  cotizacion_empleador: number; cesantia_empleador_pct: number; cesantia_empleador: number;
  mutual_pct: number; mutual: number; provision_indemnizacion: number; aportes_empleador: number;
  /** Lo que la empresa paga al mes por esta persona (sin la asignación familiar, que paga el Estado). */
  costo_empresa_mes: number;
  tope_imponible: number; tope_cesantia: number; tope_gratificacion: number;
  /** Lo imponible pasa del tope de 90 UF (AFP, salud y aportes se calculan hasta ahí). */
  sobre_tope: boolean;
  /** El sueldo base es menor que el sueldo mínimo (jornada completa). */
  bajo_minimo: boolean;
}

const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const r = Math.round;
const pos = (v: unknown) => Math.max(n(v), 0);

export const tasaAfp = (nombre: string, p: ParametrosRemuneraciones) =>
  p.afps.find(a => a.nombre === nombre)?.tasa ?? p.afps.find(a => a.nombre === ENTRADA_VACIA.afp)?.tasa ?? p.afps[0]?.tasa ?? 10;

/** Impuesto único del mes sobre la base tributable (tabla mensual del SII, en UTM). */
export function impuestoUnico(base: number, p: ParametrosRemuneraciones): number {
  const b = pos(base);
  const tramo = p.impuesto.find(t => t.hasta_utm === null || b <= t.hasta_utm * p.utm) ?? p.impuesto[p.impuesto.length - 1];
  return tramo ? Math.max(r(b * tramo.factor - tramo.rebaja_utm * p.utm), 0) : 0;
}

/** Asignación familiar del mes: el monto del tramo de la renta × las cargas (0 sobre el último tramo). */
export function asignacionFamiliar(renta: number, cargas: number, p: ParametrosRemuneraciones): number {
  const c = Math.floor(pos(cargas));
  if (!c) return 0;
  const tramo = [...p.asignacion_familiar].sort((a, b) => a.hasta - b.hasta).find(t => pos(renta) <= t.hasta);
  return tramo ? r(tramo.monto * c) : 0;
}

/** La gratificación del mes para ese sueldo base. */
export function gratificacionMes(base: number, e: EntradaRemuneracion, p: ParametrosRemuneraciones): number {
  if (e.gratificacion === 'fija') return r(pos(e.gratificacion_monto));
  if (e.gratificacion !== 'legal') return 0;
  return Math.min(r((pos(base) + pos(e.bonos_imponibles)) * 0.25), topeGratificacion(p));
}

export const topeGratificacion = (p: ParametrosRemuneraciones) => r((n(p.gratificacion_tope_imm) * n(p.sueldo_minimo)) / 12);

/** La liquidación con ese sueldo base (sin mirar el modo). */
export function liquidarConBase(base: number, e: EntradaRemuneracion, p: ParametrosRemuneraciones): Liquidacion {
  const sueldo = r(pos(base));
  const bonos = r(pos(e.bonos_imponibles));
  const gratificacion = gratificacionMes(sueldo, e, p);
  const imponible = sueldo + gratificacion + bonos;

  const tope = r(pos(p.tope_imponible_uf) * pos(p.uf));
  const topeCes = r(pos(p.tope_cesantia_uf) * pos(p.uf));
  const impTope = tope > 0 ? Math.min(imponible, tope) : imponible;
  const impCes = topeCes > 0 ? Math.min(imponible, topeCes) : imponible;

  const afpTasa = tasaAfp(e.afp, p);
  const afp = r((impTope * afpTasa) / 100);
  const salud_legal = r((impTope * n(p.fonasa_pct)) / 100);
  const plan = e.salud === 'isapre' ? r(pos(e.plan_isapre_uf) * pos(p.uf)) : 0;
  const salud = Math.max(salud_legal, plan);
  const ces = p.cesantia[e.contrato] ?? p.cesantia.indefinido;
  const cesantia = r((impCes * n(ces.trabajador)) / 100);
  const base_tributable = Math.max(imponible - afp - salud_legal - cesantia, 0);
  const impuesto = impuestoUnico(base_tributable, p);
  const descuentos_legales = afp + salud + cesantia + impuesto;
  const liquido = imponible - descuentos_legales;

  const colacion = r(pos(e.colacion));
  const movilizacion = r(pos(e.movilizacion));
  const asignacion_familiar = asignacionFamiliar(imponible, e.cargas, p);
  const no_imponible = colacion + movilizacion + asignacion_familiar;
  const otros_descuentos = r(pos(e.otros_descuentos));

  const mutual_pct = e.mutual_pct === null || e.mutual_pct === undefined ? n(p.mutual_pct) : pos(e.mutual_pct);
  const cotizacion_empleador = r((impTope * n(p.cotizacion_empleador_pct)) / 100);
  const cesantia_empleador = r((impCes * n(ces.empleador)) / 100);
  const mutual = r((impTope * mutual_pct) / 100);
  const baseIndemnizacion = imponible + colacion + movilizacion;
  const provision_indemnizacion = e.provision_indemnizacion ? r((tope > 0 ? Math.min(baseIndemnizacion, tope) : baseIndemnizacion) / 12) : 0;
  const aportes_empleador = cotizacion_empleador + cesantia_empleador + mutual + provision_indemnizacion;

  return {
    sueldo_base: sueldo, gratificacion, bonos, imponible,
    colacion, movilizacion, asignacion_familiar, no_imponible, total_haberes: imponible + no_imponible,
    afp_nombre: e.afp, afp_tasa: afpTasa, afp, salud, salud_legal, salud_adicional: salud - salud_legal,
    cesantia_pct: n(ces.trabajador), cesantia, base_tributable, impuesto, descuentos_legales, otros_descuentos,
    liquido, liquido_a_pago: liquido + no_imponible - otros_descuentos,
    cotizacion_empleador, cesantia_empleador_pct: n(ces.empleador), cesantia_empleador, mutual_pct, mutual,
    provision_indemnizacion, aportes_empleador,
    costo_empresa_mes: imponible + colacion + movilizacion + aportes_empleador,
    tope_imponible: tope, tope_cesantia: topeCes, tope_gratificacion: topeGratificacion(p),
    sobre_tope: tope > 0 && imponible > tope,
    bajo_minimo: sueldo > 0 && sueldo < n(p.sueldo_minimo),
  };
}

/** El menor sueldo base con el que el líquido (sin colación ni movilización) llega al objetivo. */
export function baseParaLiquido(objetivo: number, e: EntradaRemuneracion, p: ParametrosRemuneraciones): number {
  const meta = r(pos(objetivo));
  if (!meta) return 0;
  const liquido = (b: number) => liquidarConBase(b, e, p).liquido;
  let lo = 0, hi = Math.max(meta * 2, 100000);
  for (let i = 0; i < 40 && liquido(hi) < meta; i++) hi *= 2;
  while (hi - lo > 1) {
    const medio = Math.floor((lo + hi) / 2);
    if (liquido(medio) >= meta) hi = medio; else lo = medio;
  }
  return hi;
}

/** La liquidación completa según el modo: el sueldo base, el sueldo mínimo o el líquido que se quiere. */
export function liquidar(e: EntradaRemuneracion, p: ParametrosRemuneraciones): Liquidacion {
  const base = e.modo === 'minimo' ? n(p.sueldo_minimo) : e.modo === 'liquido' ? baseParaLiquido(e.liquido_objetivo, e, p) : n(e.sueldo_base);
  return liquidarConBase(base, e, p);
}

/** Lo que costaría la misma persona si recibiera ese líquido (el sueldo presupuestado, fase 38). */
export const costoConLiquido = (liquido: number, e: EntradaRemuneracion, p: ParametrosRemuneraciones) =>
  liquidar({ ...e, modo: 'liquido', liquido_objetivo: liquido }, p).costo_empresa_mes;

/** Pesos con 2 decimales (la UF): 41439.89 → «$41.439,89». */
export const pesos2 = (v: number) => `$${n(v).toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Días de vacaciones al mes: 15 días hábiles al año. */
export const VACACIONES_MES = 1.25;

/** Los días que de verdad se trabajan al mes (al menos 1). */
export const diasEfectivos = (diasMes: number, descuentaVacaciones?: boolean) =>
  Math.max(n(diasMes) - (descuentaVacaciones ? VACACIONES_MES : 0), 1);

/** Completa una entrada guardada (o de otra versión) con los valores por omisión. */
export function normalizarEntrada(x: unknown): EntradaRemuneracion {
  const o = (x && typeof x === 'object' ? x : {}) as Partial<EntradaRemuneracion>;
  const uno = <T extends string>(v: unknown, validos: readonly T[], omision: T): T => (validos.includes(v as T) ? (v as T) : omision);
  return {
    modo: uno(o.modo, ['base', 'minimo', 'liquido'] as const, 'base'),
    sueldo_base: pos(o.sueldo_base), liquido_objetivo: pos(o.liquido_objetivo),
    gratificacion: uno(o.gratificacion, ['legal', 'fija', 'ninguna'] as const, 'legal'),
    gratificacion_monto: pos(o.gratificacion_monto), bonos_imponibles: pos(o.bonos_imponibles),
    afp: typeof o.afp === 'string' && o.afp ? o.afp : ENTRADA_VACIA.afp,
    salud: uno(o.salud, ['fonasa', 'isapre'] as const, 'fonasa'), plan_isapre_uf: pos(o.plan_isapre_uf),
    contrato: uno(o.contrato, ['indefinido', 'plazo_fijo', 'indefinido_11'] as const, 'indefinido'),
    colacion: pos(o.colacion), movilizacion: pos(o.movilizacion), cargas: Math.floor(pos(o.cargas)),
    otros_descuentos: pos(o.otros_descuentos),
    mutual_pct: o.mutual_pct === null || o.mutual_pct === undefined ? null : pos(o.mutual_pct),
    provision_indemnizacion: !!o.provision_indemnizacion,
  };
}

/** Lo de una ficha de antes (líquido y % de descuentos) llevado a la calculadora, para revisarlo. */
export function entradaDesdeFicha(t: {
  sueldo_liquido: number; afp_pct: number; cesantia_pct: number; colacion_dia: number; movilizacion_dia: number; dias_mes: number;
}, p: ParametrosRemuneraciones): EntradaRemuneracion {
  const afp = [...p.afps].sort((a, b) => Math.abs(a.tasa - n(t.afp_pct)) - Math.abs(b.tasa - n(t.afp_pct)))[0]?.nombre ?? ENTRADA_VACIA.afp;
  return {
    ...ENTRADA_VACIA,
    modo: n(t.sueldo_liquido) > 0 ? 'liquido' : 'base',
    liquido_objetivo: r(pos(t.sueldo_liquido)),
    afp,
    contrato: n(t.cesantia_pct) > 0 ? 'indefinido' : 'plazo_fijo',
    colacion: r(pos(t.colacion_dia) * pos(t.dias_mes)),
    movilizacion: r(pos(t.movilizacion_dia) * pos(t.dias_mes)),
  };
}

/**
 * Las columnas de antes de la ficha, llenadas con lo que da la calculadora, para que lo demás de la
 * app (y la fórmula de antes, si falta el SQL de la fase 32) llegue al mismo costo.
 */
export function columnasEquivalentes(l: Liquidacion, diasMes: number, p: ParametrosRemuneraciones) {
  const dias = pos(diasMes) || 1;
  const salud = n(p.fonasa_pct);
  // Antes: bruto = (líquido + otros) ÷ (1 − AFP − salud − cesantía). Con «otros» así, el bruto es lo imponible.
  const otros = r(l.imponible * (1 - (l.afp_tasa + salud + l.cesantia_pct) / 100) - l.liquido);
  return {
    sueldo_liquido: l.liquido,
    afp_pct: l.afp_tasa,
    salud_pct: salud,
    cesantia_pct: l.cesantia_pct,
    otros_descuentos: Math.max(otros, 0),
    aportes_pct: l.imponible > 0 ? Math.min(Math.round((l.aportes_empleador / l.imponible) * 10000) / 100, 100) : 0,
    colacion_dia: r(l.colacion / dias),
    movilizacion_dia: r(l.movilizacion / dias),
  };
}

/** Elige los valores legales: los guardados, salvo que los de la app sean de un mes más nuevo. */
export function elegirParametros(guardados: unknown): { p: ParametrosRemuneraciones; actualizados: boolean } {
  const g = guardados && typeof guardados === 'object' ? (guardados as Partial<ParametrosRemuneraciones>) : null;
  if (!g || typeof g.vigencia !== 'string' || g.vigencia < PARAMETROS_VIGENTES.vigencia) return { p: PARAMETROS_VIGENTES, actualizados: !!g };
  const v = PARAMETROS_VIGENTES;
  const num = (x: unknown, omision: number) => (Number.isFinite(Number(x)) && Number(x) >= 0 ? Number(x) : omision);
  const ces = (c: Contrato) => ({
    trabajador: num(g.cesantia?.[c]?.trabajador, v.cesantia[c].trabajador), empleador: num(g.cesantia?.[c]?.empleador, v.cesantia[c].empleador),
  });
  return {
    actualizados: false,
    p: {
      vigencia: g.vigencia, uf: num(g.uf, v.uf), utm: num(g.utm, v.utm), sueldo_minimo: num(g.sueldo_minimo, v.sueldo_minimo),
      tope_imponible_uf: num(g.tope_imponible_uf, v.tope_imponible_uf), tope_cesantia_uf: num(g.tope_cesantia_uf, v.tope_cesantia_uf),
      afps: Array.isArray(g.afps) && g.afps.length ? g.afps.filter(a => a && a.nombre).map(a => ({ nombre: String(a.nombre), tasa: num(a.tasa, 10) })) : v.afps,
      fonasa_pct: num(g.fonasa_pct, v.fonasa_pct), cotizacion_empleador_pct: num(g.cotizacion_empleador_pct, v.cotizacion_empleador_pct),
      cesantia: { indefinido: ces('indefinido'), plazo_fijo: ces('plazo_fijo'), indefinido_11: ces('indefinido_11') },
      mutual_pct: num(g.mutual_pct, v.mutual_pct), gratificacion_tope_imm: num(g.gratificacion_tope_imm, v.gratificacion_tope_imm),
      impuesto: Array.isArray(g.impuesto) && g.impuesto.length ? g.impuesto.map(t => ({
        hasta_utm: t.hasta_utm === null ? null : num(t.hasta_utm, 0), factor: num(t.factor, 0), rebaja_utm: num(t.rebaja_utm, 0),
      })) : v.impuesto,
      asignacion_familiar: Array.isArray(g.asignacion_familiar) ? g.asignacion_familiar.map(t => ({ hasta: num(t.hasta, 0), monto: num(t.monto, 0) })) : v.asignacion_familiar,
    },
  };
}
