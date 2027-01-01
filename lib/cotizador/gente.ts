/**
 * La gente externa de un proyecto (cotizaciones.gente, fase 47): se agrega en «¿Vamos bien?» y, al aceptar la cotización,
 * pasa al presupuesto del trabajo. No cambia el precio ni la ve el cliente.
 *   · Cuántas personas, qué días (tramos: «4 días de 3 h y 6 días de 5 h») y cuánto recibe cada una
 *     por hora, por día o por todo el trabajo. Lo que cuesta depende de cómo se le paga:
 *       honorarios = lo líquido más la retención, que la empresa paga al SII;
 *       contrato   = plazo fijo por esos días: suma cotizaciones, aportes y vacaciones (el día se lleva a un mes de 22);
 *       factura    = el neto (el IVA se recupera).
 *   · A cada uno se le marca qué hace de la mano de obra cotizada, y sus horas salen de ahí. Lo que marcan varios se
 *     reparte por igual, salvo que se escriba cuánto hace uno; lo que nadie hace es del equipo.
 *   · El equipo propio no se agrega: su costo ya está en los sueldos del mes.
 * Sin React ni Supabase (pruebas: tests/unit/gente.test.ts).
 */

import { costoExterno } from '@/lib/manoObra';
import { baseParaLiquido, costoConLiquido, diasEfectivos, ENTRADA_VACIA, liquidarConBase, type ParametrosRemuneraciones } from '@/lib/remuneraciones';
import { comoAjustada } from './calculo';
import { JORNADA_HORAS } from './herramientas';
import { horasDeUnidad, horasPorUnidad } from './rentabilidad';
import type { FormaPago, GenteProyecto, Linea, Moneda, PagoPor, PartidaCot, PersonaExterna, Tramo } from './tipos';

export interface ParametrosPago { retencionPct: number; parametros: ParametrosRemuneraciones }

export const FORMAS: Record<FormaPago, string> = { honorarios: 'Boleta de honorarios', contrato: 'Contrato', factura: 'Factura' };
export const PAGO_POR: Record<PagoPor, string> = { hora: 'Por hora', dia: 'Por día', trabajo: 'Por todo el trabajo' };

const DIAS_MES = 22;
const DIAS_EFECTIVOS = diasEfectivos(DIAS_MES, true);
const PLAZO_FIJO = { ...ENTRADA_VACIA, contrato: 'plazo_fijo' as const };
const n = (v: unknown) => Math.max(Number(v) || 0, 0);
const num = (v: number) => (Math.round(v * 100) / 100).toLocaleString('es-CL');

/** Los días y las horas de una persona. */
export const jornada = (tramos: Tramo[]) => ({
  dias: tramos.reduce((s, t) => s + n(t.dias), 0), horas: tramos.reduce((s, t) => s + n(t.dias) * n(t.horas), 0),
});
/** «4 días de 3 h y 6 días de 5 h». */
export const textoTramos = (tramos: Tramo[]) => tramos.filter(t => n(t.dias) > 0)
  .map(t => `${num(n(t.dias))} ${n(t.dias) === 1 ? 'día' : 'días'}${n(t.horas) > 0 ? ` de ${num(n(t.horas))} h` : ''}`).join(' y ');

export interface CostoPersona {
  /** De cada persona. */
  dias: number; horas: number;
  /** Entre todas: lo que reciben, lo que se paga aparte (retención o cotizaciones, aportes y vacaciones) y el total. */
  recibe: number; aparte: number; costo: number;
  /** El contrato daría menos que el sueldo mínimo para esas horas. */
  bajoMinimo: boolean;
  /** Lo que falta escribir para calcularlo. */
  falta: string | null;
}

export function costoPersona(x: PersonaExterna, p: ParametrosPago): CostoPersona {
  const { dias, horas } = jornada(x.tramos), personas = n(x.personas), valor = n(x.valor);
  const falta = !personas ? 'cuántas personas son' : !valor ? 'cuánto se le paga'
    : x.por === 'hora' && !horas ? 'las horas' : !dias && (x.por === 'dia' || x.forma === 'contrato') ? 'los días' : null;
  if (falta) return { dias, horas, recibe: 0, aparte: 0, costo: 0, bajoMinimo: false, falta };
  const cadaUna = valor * (x.por === 'hora' ? horas : x.por === 'dia' ? dias : 1);
  const recibe = Math.round(cadaUna * personas);
  let costo = recibe, bajoMinimo = false;
  if (x.forma === 'honorarios') costo = costoExterno(recibe, true, p.retencionPct);
  if (x.forma === 'contrato') {
    costo = Math.round((costoConLiquido((cadaUna / dias) * DIAS_MES, PLAZO_FIJO, p.parametros) / DIAS_EFECTIVOS) * dias * personas);
    // Un día de pocas horas se compara con la parte del mínimo que le toca.
    const completos = horas > 0 ? Math.min(horas / JORNADA_HORAS, dias) : dias;
    bajoMinimo = liquidarConBase(baseParaLiquido((cadaUna / completos) * DIAS_MES, PLAZO_FIJO, p.parametros), PLAZO_FIJO, p.parametros).bajo_minimo;
  }
  return { dias, horas, recibe, aparte: costo - recibe, costo, bajoMinimo, falta: null };
}

/** El pago se sugiere en números redondos. */
const PASO: Record<PagoPor, number> = { hora: 50, dia: 500, trabajo: 1000 };
/** Lo más que se le puede pagar a cada persona (por hora, día o trabajo) para que entre todas no cuesten más que `tope`.
 *  null = no alcanza, le falta otro dato o quedaría bajo el sueldo mínimo. */
export function pagoHasta(x: PersonaExterna, tope: number, p: ParametrosPago): number | null {
  const paso = PASO[x.por], con = (k: number) => costoPersona({ ...x, valor: k * paso }, p);
  // Nadie recibe más que lo que cuesta: el tope acota la búsqueda.
  let bajo = 0, alto = Math.floor(n(tope) / paso) + 1;
  if (alto < 2 || con(1).falta) return null;
  while (alto - bajo > 1) {
    const medio = Math.floor((bajo + alto) / 2);
    if (con(medio).costo <= tope) bajo = medio; else alto = medio;
  }
  return bajo > 0 && !con(bajo).bajoMinimo ? bajo * paso : null;
}

/** Lo que puede hacer el equipo o un externo: la mano de obra y los servicios con horas propias. Un servicio comprado sigue con su costo. */
export const laHaceLaGente = (l: Pick<Linea, 'categoria' | 'cargo' | 'recurso'>, partida?: Pick<PartidaCot, 'tipo'>) =>
  partida?.tipo !== 'cargo' && !l.cargo && (l.categoria === 'mano_obra' || (l.categoria === 'servicio' && l.recurso === 'propio'));
/** La partida de alguien: la elegida o, si el proyecto tiene una sola, esa (null = todo el proyecto). */
export function partidaDe(id: string | null | undefined, partidas: Pick<PartidaCot, 'id' | 'tipo'>[]): string | null {
  const normales = partidas.filter(x => x.tipo !== 'cargo');
  return id && partidas.some(x => x.id === id) ? id : normales.length === 1 ? normales[0].id : null;
}

// ── Elegir qué hace, de la mano de obra cotizada ──
export interface ManoObraCotizada { linea: Linea; partidaId: string; partida: string; costo: number; venta: number }
export interface OpcionManoObra {
  clave: string; nombre: string;
  /** Vacío: la misma mano de obra en varias partidas. */
  partidaId: string | null; partida: string | null;
  lineas: string[]; horas: number; costo: number;
}

const claveDe = (lineas: string[]) => [...lineas].sort().join('|');
/** Cada línea en su partida y, primero, las que se repiten en varias, juntas para todo el proyecto. */
export function opcionesManoObra(mo: ManoObraCotizada[]): OpcionManoObra[] {
  const juntar = (xs: ManoObraCotizada[], enPartida: boolean): OpcionManoObra => ({
    clave: claveDe(xs.map(x => x.linea.id)), nombre: xs[0].linea.descripcion.trim() || 'Mano de obra',
    partidaId: enPartida ? xs[0].partidaId || null : null, partida: enPartida ? xs[0].partida : null, lineas: xs.map(x => x.linea.id),
    horas: xs.reduce((s, x) => s + horasDeLinea(x.linea), 0), costo: xs.reduce((s, x) => s + x.costo, 0),
  });
  const iguales = new Map<string, ManoObraCotizada[]>();
  for (const x of mo) {
    const d = x.linea.descripcion.trim().toLowerCase();
    iguales.set(d, [...(iguales.get(d) || []), x]);
  }
  return [...[...iguales.values()].filter(xs => new Set(xs.map(x => x.partidaId)).size > 1).map(xs => juntar(xs, false)), ...mo.map(x => juntar([x], true))];
}

/** Las horas cotizadas de una línea (0 = la unidad no las dice). */
export const horasDeLinea = (l: Linea) => n(l.cantidad) * n(horasPorUnidad(l) ?? horasDeUnidad(l.unidad));

export interface RepartoHoras {
  /** De cada externo, sus líneas: las horas (entre todas sus personas) y qué parte de la línea es (0 a 1). */
  de: Map<string, Map<string, { horas: number; parte: number }>>;
  /** De las líneas que hace alguien de afuera, la parte que queda para el equipo. */
  equipo: Map<string, number>;
}
/** Quién hace qué: lo que se escribió para cada uno, y el resto por igual entre las demás personas que marcaron la línea. */
export function repartirHoras(externos: PersonaExterna[], lineas: Linea[]): RepartoHoras {
  const de: RepartoHoras['de'] = new Map(externos.map(x => [x.id, new Map()]));
  const equipo: RepartoHoras['equipo'] = new Map();
  for (const l of lineas) {
    const quienes = externos.filter(x => x.lineas?.includes(l.id));
    if (!quienes.length || !laHaceLaGente(l)) continue;
    const total = horasDeLinea(l);
    const escritas = (x: PersonaExterna) => x.horas?.[l.id] ?? null;
    const fijas = quienes.reduce((s, x) => s + n(escritas(x)), 0), libres = quienes.filter(x => escritas(x) === null);
    const resto = Math.max(total - fijas, 0), cuantos = libres.reduce((s, x) => s + (n(x.personas) || 1), 0);
    const todas = Math.max(total, fijas);   // si entre todos pasan lo cotizado, la línea se divide según sus horas
    for (const x of quienes) {
      const suya = (n(x.personas) || 1) / (cuantos || 1);
      const horas = escritas(x) === null ? resto * suya : n(escritas(x));
      de.get(x.id)!.set(l.id, { horas, parte: todas > 0 ? horas / todas : escritas(x) === null ? suya : 0 });
    }
    equipo.set(l.id, libres.length || !(total > 0) ? 0 : resto / total);
  }
  return { de, equipo };
}

/** Si sus días salen de la cotización. */
export const esAuto = (x: PersonaExterna, r: RepartoHoras) => !!x.auto && !!r.de.get(x.id)?.size;
/** La gente con los días de cada uno: los que salen de sus líneas, con sus horas extra, o los escritos a mano. */
export function conSusDias(externos: PersonaExterna[], r: RepartoHoras): PersonaExterna[] {
  return externos.map(x => {
    if (!esAuto(x, r)) return x;
    const horas = [...r.de.get(x.id)!.values()].reduce((s, y) => s + y.horas, 0);
    return { ...x, tramos: tramosDeHoras(horas / (n(x.personas) || 1) + n(x.extra)) };
  });
}

/** La mano de obra que hace alguien de afuera pasa a «Horas externas» en su línea; si el equipo hace una parte, sigue propia.
 *  Un servicio no cambia: ahí «externo» significaría comprarlo. */
export function marcarExternas(lineas: Linea[], gente: GenteProyecto | null | undefined): Linea[] {
  const { equipo } = repartirHoras(gente?.externos || [], lineas);
  const con = (parte: (p: number) => boolean) => lineas.filter(l => l.categoria === 'mano_obra' && equipo.has(l.id) && parte(equipo.get(l.id)!)).map(l => l.id);
  const enteras = con(p => p === 0), aMedias = con(p => p > 0).filter(id => lineas.some(l => l.id === id && l.recurso === 'externo'));
  const ls = lineas.map(l => (enteras.includes(l.id) && l.recurso !== 'externo' ? { ...l, recurso: 'externo' as const } : l));
  return aMedias.length ? marcarDelEquipo(ls, aMedias) : ls;
}
/** Y de vuelta: la hace nuestro equipo. */
export const marcarDelEquipo = (lineas: Linea[], ids: string[]): Linea[] =>
  lineas.map(l => (ids.includes(l.id) ? { ...l, recurso: 'propio' as const, horasPorUnidad: l.horasPorUnidad ?? horasDeUnidad(l.unidad) } : l));

/** Cambia en la cotización el costo de esas líneas (× factor) con la misma ganancia: el precio sube o baja con él.
 *  La biblioteca no se toca. El costo va hacia arriba, para que alcance. */
export function ajustarCostoHH(lineas: Linea[], ids: string[], factor: number, moneda: Moneda): Linea[] {
  const paso = moneda === 'UF' ? 10000 : 1;
  return lineas.map(l => (ids.includes(l.id) && (l.costo || 0) > 0
    ? { ...comoAjustada(l, moneda), costo: Math.ceil((l.costo || 0) * factor * paso - 1e-6) / paso } : l));
}

/** Las horas cotizadas en días de 8: 28 h = 3 días de 8 h y 1 de 4 h. */
export function tramosDeHoras(horas: number): Tramo[] {
  const h = n(horas), enteros = Math.floor(h / JORNADA_HORAS + 1e-9), resto = Math.round((h - enteros * JORNADA_HORAS) * 100) / 100;
  return [...(enteros ? [{ dias: enteros, horas: JORNADA_HORAS }] : []), ...(resto > 0 ? [{ dias: 1, horas: resto }] : [])];
}

// ── Seguimiento del trabajo: lo acordado contra lo pagado ──
export interface FilaPago {
  clave: string; nombre: string; partidaId: string | null; personas: number; detalle: string; recibe: number;
  /** En costo para la empresa: lo acordado, lo registrado (pagado o no), lo pagado y lo registrado que falta pagar. */
  acordado: number; registrado: number; pagado: number; porPagar: number;
}

export function pagosExternos(o: {
  lineas: { linea: { id?: string; clave: string; descripcion: string; partida_id: string | null; linea_id: string | null; tipo: string; modalidad?: string | null; personas?: number; cantidad: number; valor_liquido?: number | null; nota?: string | null }; presupuesto: number; gastado: number }[];
  gente: GenteProyecto | null | undefined;
  registros: { presupuesto_linea_id?: string | null; costo: number; pagado: boolean }[];
  parametros: ParametrosPago;
}): FilaPago[] {
  const de = new Map((o.gente?.externos || []).map(x => [x.id, x]));
  return o.lineas.filter(({ linea: l }) => l.modalidad && l.modalidad !== 'interno' && (l.tipo === 'mano_obra' || l.tipo === 'servicio')).map(({ linea: l, presupuesto, gastado }) => {
    const x = l.linea_id ? de.get(l.linea_id) : undefined;
    const c = x && costoPersona(x, o.parametros);
    const porPagar = o.registros.filter(r => l.id && r.presupuesto_linea_id === l.id && !r.pagado).reduce((s, r) => s + n(r.costo), 0);
    return {
      clave: l.clave, nombre: l.descripcion, partidaId: l.partida_id, personas: n(l.personas) || 1, detalle: l.nota || '',
      recibe: c ? c.recibe : Math.round(n(l.valor_liquido) * n(l.cantidad)),
      acordado: presupuesto, registrado: gastado, pagado: Math.max(gastado - porPagar, 0), porPagar,
    };
  });
}

/** Cómo se acordó: «Contrato · $30.000 por día · 4 días de 3 h y 6 días de 5 h». */
export const textoAcuerdo = (x: PersonaExterna) =>
  [FORMAS[x.forma], `$${num(n(x.valor))} ${PAGO_POR[x.por].toLowerCase()}`, textoTramos(x.tramos)].filter(Boolean).join(' · ');
