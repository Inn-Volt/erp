/**
 * Costos de la empresa (fases 26 y 38): una sola fuente para lo que cuesta mantener InnVolt cada mes
 * y lo que vale una hora de cada persona. Todo se configura en «Mano de obra y costos» (/equipo).
 *
 * Cada persona del equipo tiene dos sueldos:
 *   · el REAL: lo que se le paga hoy (p. ej. el sueldo mínimo);
 *   · el PRESUPUESTADO: lo que debería ganar cada mes. Con él se cotiza. Sin él, vale el real.
 * Entre los dos se mueve lo que puede sacar cada mes, según lo que dejen los trabajos.
 *
 * Con cada uno se calcula lo mismo:
 *   · costo mensual de una persona = su costo de la empresa (calculadora de remuneraciones, fase 32) +
 *     otros por día × días; en las fichas de antes, bruto × (1 + aportes %) + lo de cada día × días;
 *   · meta del mes = costo de todos los que tienen contrato + gastos fijos (en pesos o en UF). La real
 *     es el costo base de la empresa: menos que eso es perder plata;
 *   · hora de una persona = su costo ÷ las horas que cobra al mes + su parte de lo común (los gastos
 *     fijos y los sueldos de quienes no cobran horas ÷ las horas de todo el equipo). Sumadas dan justo
 *     la meta del mes;
 *   · hora promedio (tarifa) = meta del mes ÷ horas de todo el equipo.
 * La utilidad va encima y se decide en cada cotización. Lo mismo hace la base (modelo_costos,
 * base_real_empresa y equipo_para_cotizar). Sin React ni Supabase (pruebas: tests/unit/costosEmpresa.test.ts).
 */

import { conCalculadora, sueldoBruto, type JornadaInterno } from '@/lib/manoObra';
import { totalGastosFijos, type GastoFijo } from '@/lib/cotizador/utilidad';

const n = (v: unknown) => Number(v) || 0;
const IVA = 0.19;

/** Horas que de verdad se cobran al mes, si la persona no tiene las suyas (no 180: se cotiza, se compra, se hacen trámites). */
export const HORAS_FACTURABLES_POR_OMISION = 120;
/** Lo que cuesta un día en terreno (colaciones, bencina, estacionamiento), si no se ha fijado. */
export const OPERACION_DIA_POR_OMISION = 30000;
/** Lo que cuesta cada kilómetro (bencina, desgaste), si no se ha fijado. */
export const VALOR_KM_POR_OMISION = 350;
/** Sobre esto, las horas que cobra una persona al mes no son creíbles. */
const HORAS_MAXIMAS_CREIBLES = 160;
/** Un gasto fijo con este nombre parece un sueldo. */
const PARECE_SUELDO = /sueldo|remuneraci|leyes sociales|imposici|cotizaci[oó]n previsional|honorario/i;
export const pareceSueldo = (nombre: string | null | undefined) => PARECE_SUELDO.test(nombre || '');

export interface PersonaCosto extends JornadaInterno {
  id: string;
  nombre: string;
  tipo?: 'interno' | 'externo' | string;
  activo?: boolean;
  /** Sus horas se cobran en las cotizaciones (si no, su sueldo se reparte en la hora de los demás). */
  facturable?: boolean;
  /** Vacío = las horas por omisión del modelo. */
  horas_facturables_mes?: number | null;
  /** Fase 38: el líquido que debería ganar y lo que cuesta a la empresa (vacío = igual al real). */
  liquido_presupuestado?: number | null;
  costo_presupuestado_mes?: number | null;
}

export type { GastoFijo };

export interface PersonaModelo {
  id: string; nombre: string;
  /** Las que cobra al mes; 0 = no cobra horas (su sueldo igual cuenta). */
  horas: number;
  liquidoReal: number; liquidoPresupuestado: number;
  costoReal: number; costoPresupuestado: number;
  /** Lo que vale su hora, con su parte de lo común (null = no cobra horas). */
  horaReal: number | null; horaPresupuestada: number | null;
}

/** Lo que hay que juntar en un mes y lo que tiene que valer la hora propia para lograrlo. */
export interface NivelCosto {
  /** Los sueldos de todos los que tienen contrato, con leyes sociales. */
  costoEquipo: number; metaMes: number;
  /** null = sin personas que cobren horas, o sin horas. */
  tarifa: number | null;
}

export interface ModeloCostos {
  porPersona: PersonaModelo[];
  gastosFijos: number; horas: number;
  real: NivelCosto; presupuestado: NivelCosto;
  avisos: string[];
}

/** Lo que cuesta un interno al mes (con aportes del empleador, colación, movilización y otros). */
export function costoMensual(t: JornadaInterno): number {
  if (conCalculadora(t)) return Math.round(n(t.costo_empresa_mes) + n(t.otros_dia) * n(t.dias_mes));
  return Math.round(sueldoBruto(t) * (1 + n(t.aportes_pct) / 100) + (n(t.colacion_dia) + n(t.movilizacion_dia) + n(t.otros_dia)) * n(t.dias_mes));
}

/** Lo que costaría al mes con su sueldo presupuestado (sin él, lo que cuesta hoy). */
export function costoPresupuestado(t: PersonaCosto): number {
  if (t.costo_presupuestado_mes === null || t.costo_presupuestado_mes === undefined) return costoMensual(t);
  return Math.round(n(t.costo_presupuestado_mes) + n(t.otros_dia) * n(t.dias_mes));
}

const conContrato = (p: PersonaCosto) => p.activo !== false && (p.tipo ?? 'interno') === 'interno';

export function nivelCosto(costoEquipo: number, gastosFijos: number, horas: number): NivelCosto {
  const metaMes = Math.round(n(costoEquipo) + n(gastosFijos));
  return { costoEquipo: Math.round(n(costoEquipo)), metaMes, tarifa: horas > 0 && metaMes > 0 ? Math.round(metaMes / horas) : null };
}

/** `uf`: para pasar a pesos los gastos fijos en UF (sin UF, esos gastos quedan en $0). */
export function modeloCostos(o: { personas: PersonaCosto[]; gastos: GastoFijo[]; horasPorOmision?: number | null; uf?: number | null }): ModeloCostos {
  const horasOmision = n(o.horasPorOmision) > 0 ? n(o.horasPorOmision) : HORAS_FACTURABLES_POR_OMISION;
  const gastosFijos = totalGastosFijos(o.gastos, o.uf);
  const equipo = o.personas.filter(conContrato).map(p => ({
    p, horas: !p.facturable ? 0 : n(p.horas_facturables_mes) > 0 ? n(p.horas_facturables_mes) : horasOmision, real: costoMensual(p), pres: costoPresupuestado(p),
  }));
  const horas = equipo.reduce((s, x) => s + x.horas, 0);
  const comunHora = (k: 'real' | 'pres') => (horas > 0 ? equipo.reduce((s, x) => s + (x.horas ? 0 : x[k]), gastosFijos) / horas : 0);
  const comunReal = comunHora('real'), comunPres = comunHora('pres');
  const porPersona = equipo.map(({ p, horas: h, real, pres }): PersonaModelo => ({
    id: p.id, nombre: p.nombre, horas: h, costoReal: real, costoPresupuestado: pres,
    liquidoReal: Math.round(n(p.sueldo_liquido)), liquidoPresupuestado: Math.round(n(p.liquido_presupuestado) || n(p.sueldo_liquido)),
    horaReal: h > 0 ? Math.round(real / h + comunReal) : null, horaPresupuestada: h > 0 ? Math.round(pres / h + comunPres) : null,
  }));

  const avisos: string[] = [];
  if (!(horas > 0)) avisos.push('Agrega a quienes trabajan en terreno: con su sueldo sale lo que vale la hora.');
  const sueldoFijo = o.gastos.find(g => n(g.monto) > 0 && pareceSueldo(g.nombre));
  if (sueldoFijo && porPersona.length) {
    avisos.push(`El gasto fijo «${sueldoFijo.nombre}» parece un sueldo: los de las personas con contrato ya están contados y se cobraría dos veces.`);
  }
  for (const p of porPersona) {
    if (p.horas > HORAS_MAXIMAS_CREIBLES) avisos.push(`${p.nombre}: cobrar ${p.horas} horas al mes es mucho (también se cotiza, se compra y se hacen trámites). Revisa si son más de ${HORAS_MAXIMAS_CREIBLES}.`);
    if (!p.costoReal) avisos.push(`${p.nombre} no tiene sueldo: complétalo en su ficha.`);
    if (p.liquidoPresupuestado < p.liquidoReal) avisos.push(`${p.nombre}: su sueldo presupuestado es menor que el real. Revísalo: se estaría cotizando a pérdida.`);
  }
  return {
    porPersona, gastosFijos, horas, avisos,
    real: nivelCosto(equipo.reduce((s, x) => s + x.real, 0), gastosFijos, horas),
    presupuestado: nivelCosto(equipo.reduce((s, x) => s + x.pres, 0), gastosFijos, horas),
  };
}

/** La hora con esa utilidad (margen sobre el precio), redondeada hacia arriba a $100: hora ÷ (1 − utilidad). */
export function tarifaConUtilidad(hora: number | null | undefined, utilidadPct: number): number | null {
  const e = n(hora);
  const u = Math.min(Math.max(n(utilidadPct), 0), 95) / 100;
  return e > 0 ? Math.ceil(e / (1 - u) / 100) * 100 : null;
}

/**
 * Lo mínimo que hay que facturar en un mes para juntar esa meta. `parte` es lo que queda de cada peso
 * vendido después de pagar materiales, terceros y operación (0,6 = de $100 quedan $60); sin historia, 1:
 * solo la mano de obra, con los materiales aparte.
 */
export function minimoFacturar(metaMes: number, parte?: number | null): { neto: number; conIva: number } {
  const p = n(parte) > 0 && n(parte) <= 1 ? n(parte) : 1;
  const neto = Math.round(n(metaMes) / p);
  return { neto, conIva: Math.round(neto * (1 + IVA)) };
}

// ── Gastos operacionales ──
/** Lo que se gasta en un día en terreno; `porPersona`: por cada uno que va (colación). */
export interface ItemOperacion { nombre: string; monto: number; porPersona?: boolean }

/** Lo que cuesta un día en terreno con esa cantidad de personas. */
export const operacionDelDia = (items: ItemOperacion[] | null | undefined, personas = 1) =>
  Math.round((items || []).reduce((s, i) => s + n(i.monto) * (i.porPersona ? Math.max(n(personas), 1) : 1), 0));

// ── Lo que deja un trabajo (o un mes) ──
/** pierde: no paga ni lo real; real: paga lo real, no lo presupuestado; presupuestado: paga lo presupuestado. */
export type NivelAlcanzado = 'pierde' | 'real' | 'presupuestado';

/** Dónde queda `v` entre lo real y lo presupuestado; `avance`: de 0 (lo real) a 1 (lo presupuestado). */
export function alcance(v: number, real: number, presupuestado: number): { nivel: NivelAlcanzado; avance: number } {
  const nivel = v < real - 0.5 ? 'pierde' : v < presupuestado - 0.5 ? 'real' : 'presupuestado';
  const tramo = presupuestado - real;
  const avance = nivel === 'pierde' ? 0 : nivel === 'presupuestado' || tramo <= 0 ? 1 : (v - real) / tramo;
  return { nivel, avance: Math.min(Math.max(avance, 0), 1) };
}

/** Lo que le toca a una persona por un trabajo, en líquido: con el sueldo real, con el presupuestado y lo que alcanza. */
export interface PartePersona { id: string; nombre: string; horas: number; real: number; presupuestado: number; alcanza: number }

export interface Reparto {
  horas: number; contribucion: number;
  /** Los sueldos reales y los presupuestados de esas horas, y su parte de los gastos fijos. */
  sueldosReales: number; sueldosPresupuestados: number; gastosFijos: number;
  /** Lo que queda después de pagar lo real y los gastos fijos: lo que de verdad se gana. */
  sobreReal: number;
  /** Lo que queda para la empresa después de los sueldos presupuestados y los gastos fijos. */
  utilidad: number;
  nivel: NivelAlcanzado; avance: number;
  /** Vacío para quien no ve los sueldos. */
  personas: PartePersona[];
}

/** El modelo sin sueldos: lo que ve cualquiera que ve costos (la base no entrega más). */
export interface ModeloResumen {
  gastosFijos: number; horasFacturables: number;
  /** La hora promedio con los sueldos presupuestados y con los reales (null: sin la fase 38, vale la presupuestada). */
  tarifaEquilibrio: number | null; tarifaReal: number | null;
}

/**
 * Cómo se reparte lo que deja un trabajo (la venta menos materiales, terceros y operación) entre los
 * sueldos de quienes pusieron sus horas, los gastos fijos y la empresa. `horas`: por persona (las de
 * alguien sin identificar van a la hora promedio). `detalle`: el modelo con sueldos, si quien mira los ve.
 * null = sin horas propias o sin modelo.
 */
export function repartoTrabajo(o: {
  contribucion: number; horas: { id: string | null; horas: number }[]; modelo: ModeloResumen | null; detalle?: ModeloCostos | null;
}): Reparto | null {
  const m = o.modelo;
  const promedio = n(m?.tarifaEquilibrio);
  const horas = o.horas.reduce((s, h) => s + n(h.horas), 0);
  if (!m || !(promedio > 0) || !(horas > 0)) return null;
  const promedioReal = n(m.tarifaReal) > 0 ? n(m.tarifaReal) : promedio;
  const fijosHora = n(m.horasFacturables) > 0 ? n(m.gastosFijos) / n(m.horasFacturables) : 0;
  const ficha = new Map((o.detalle?.porPersona || []).map(p => [p.id, p]));
  let real = 0, presupuestado = 0;
  const suyas = new Map<string, number>();
  for (const h of o.horas) {
    const p = h.id ? ficha.get(h.id) : undefined;   // sin horas propias en su ficha, va a la hora promedio
    real += n(h.horas) * (p?.horaReal ?? promedioReal);
    presupuestado += n(h.horas) * (p?.horaPresupuestada ?? promedio);
    if (p && p.horas > 0) suyas.set(p.id, (suyas.get(p.id) || 0) + n(h.horas));
  }
  const { nivel, avance } = alcance(o.contribucion, real, presupuestado);
  const gastosFijos = horas * fijosHora;
  return {
    horas, contribucion: Math.round(o.contribucion), gastosFijos: Math.round(gastosFijos),
    sueldosReales: Math.round(real - gastosFijos), sueldosPresupuestados: Math.round(presupuestado - gastosFijos),
    sobreReal: Math.round(o.contribucion - real), utilidad: Math.round(o.contribucion - presupuestado), nivel, avance,
    personas: [...suyas].map(([id, h]) => {
      const p = ficha.get(id)!;
      return { id, nombre: p.nombre, horas: h, ...liquidos(p, h / p.horas, avance) };
    }),
  };
}

const liquidos = (p: PersonaModelo, parte: number, avance: number) => {
  const real = p.liquidoReal * parte, presupuestado = p.liquidoPresupuestado * parte;
  return { real: Math.round(real), presupuestado: Math.round(presupuestado), alcanza: Math.round(real + avance * (presupuestado - real)) };
};

/** Con lo que dejaron los trabajos del mes, a cuánto alcanza el sueldo de cada uno (entre el real y el presupuestado). */
export function sueldosDelMes(contribucion: number, m: ModeloCostos): { nivel: NivelAlcanzado; avance: number; personas: PartePersona[] } {
  const a = alcance(contribucion, m.real.metaMes, m.presupuestado.metaMes);
  return { ...a, personas: m.porPersona.map(p => ({ id: p.id, nombre: p.nombre, horas: p.horas, ...liquidos(p, 1, a.avance) })) };
}
