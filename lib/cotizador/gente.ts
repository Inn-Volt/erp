/**
 * La gente externa de un proyecto (cotizaciones.gente, fase 47): se agrega en «¿Vamos bien?» y, al aceptar la cotización,
 * pasa al presupuesto del trabajo. No cambia el precio ni la ve el cliente.
 *   · Cuántas personas, qué días (tramos: «4 días de 3 h y 6 días de 5 h») y cuánto recibe cada una
 *     por hora, por día o por todo el trabajo. Lo que cuesta depende de cómo se le paga:
 *       honorarios = lo líquido más la retención, que la empresa paga al SII;
 *       contrato   = plazo fijo por esos días: suma cotizaciones, aportes y vacaciones (el día se lleva a un mes de 22);
 *       factura    = el neto (el IVA se recupera).
 *   · Cada uno hace una mano de obra de la cotización (sus líneas) u otra cosa escrita a mano.
 *   · El equipo propio no se agrega: su costo ya está en los sueldos del mes.
 * Sin React ni Supabase (pruebas: tests/unit/gente.test.ts).
 */

import { costoExterno } from '@/lib/manoObra';
import { baseParaLiquido, costoConLiquido, diasEfectivos, ENTRADA_VACIA, liquidarConBase, type ParametrosRemuneraciones } from '@/lib/remuneraciones';
import { JORNADA_HORAS } from './herramientas';
import { horasDeUnidad, horasPorUnidad } from './rentabilidad';
import type { FormaPago, GenteProyecto, Linea, PagoPor, PartidaCot, PersonaExterna, Tramo } from './tipos';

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
    horas: xs.reduce((s, x) => s + n(x.linea.cantidad) * n(horasPorUnidad(x.linea) ?? horasDeUnidad(x.linea.unidad)), 0), costo: xs.reduce((s, x) => s + x.costo, 0),
  });
  const iguales = new Map<string, ManoObraCotizada[]>();
  for (const x of mo) {
    const d = x.linea.descripcion.trim().toLowerCase();
    iguales.set(d, [...(iguales.get(d) || []), x]);
  }
  return [...[...iguales.values()].filter(xs => new Set(xs.map(x => x.partidaId)).size > 1).map(xs => juntar(xs, false)), ...mo.map(x => juntar([x], true))];
}
export const opcionDe = (x: PersonaExterna, opciones: OpcionManoObra[]) => (x.lineas?.length ? opciones.find(o => o.clave === claveDe(x.lineas!)) : undefined);

/** La mano de obra que hace alguien de afuera pasa a «Horas externas» en su línea. Un servicio no: ahí significaría comprarlo. */
export function marcarExternas(lineas: Linea[], gente: GenteProyecto | null | undefined): Linea[] {
  const suyas = new Set((gente?.externos || []).flatMap(x => x.lineas || []));
  return lineas.map(l => (suyas.has(l.id) && l.categoria === 'mano_obra' && l.recurso !== 'externo' ? { ...l, recurso: 'externo' as const } : l));
}
/** Y de vuelta: la hace nuestro equipo. */
export const marcarDelEquipo = (lineas: Linea[], ids: string[]): Linea[] =>
  lineas.map(l => (ids.includes(l.id) ? { ...l, recurso: 'propio' as const, horasPorUnidad: l.horasPorUnidad ?? horasDeUnidad(l.unidad) } : l));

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
