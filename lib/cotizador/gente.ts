/**
 * La gente de un proyecto (cotizaciones.gente, fase 47): se agrega en «¿Vamos bien?» y, al aceptar la cotización,
 * pasa al presupuesto del trabajo. No cambia el precio ni la ve el cliente.
 *   · Externos: cuántas personas, qué días (tramos: «4 días de 3 h y 6 días de 5 h») y cuánto recibe cada una
 *     por hora, por día o por todo el trabajo. Lo que cuesta depende de cómo se le paga:
 *       honorarios = lo líquido más la retención, que la empresa paga al SII;
 *       contrato   = plazo fijo por esos días: suma cotizaciones, aportes y vacaciones (el día se lleva a un mes de 22);
 *       factura    = el neto (el IVA se recupera).
 *   · El equipo propio: sus horas × lo que vale la hora de la empresa (sueldos y gastos fijos del mes).
 * Sin React ni Supabase (pruebas: tests/unit/gente.test.ts).
 */

import { costoExterno } from '@/lib/manoObra';
import { baseParaLiquido, costoConLiquido, diasEfectivos, ENTRADA_VACIA, liquidarConBase, type ParametrosRemuneraciones } from '@/lib/remuneraciones';
import { JORNADA_HORAS } from './herramientas';
import type { EquipoProyecto, FormaPago, GenteProyecto, Linea, PagoPor, PartidaCot, PersonaExterna, Tramo } from './tipos';

export interface ParametrosPago { retencionPct: number; parametros: ParametrosRemuneraciones }

export const FORMAS: Record<FormaPago, string> = { honorarios: 'Boleta de honorarios', contrato: 'Contrato', factura: 'Factura' };
export const PAGO_POR: Record<PagoPor, string> = { hora: 'Por hora', dia: 'Por día', trabajo: 'Por todo el trabajo' };
/** La línea del equipo propio en el presupuesto del trabajo (su linea_id). */
export const LINEA_EQUIPO = 'equipo-propio';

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

/** Las horas del equipo propio, entre todos. */
export const horasEquipo = (e: EquipoProyecto | null | undefined) => (e ? n(e.personas) * jornada(e.tramos).horas : 0);
/** ¿Se agregó quién hará el trabajo? Entonces reemplaza a la mano de obra de la cotización. */
export const hayGente = (g: GenteProyecto | null | undefined): g is GenteProyecto => !!g && (g.externos.length > 0 || horasEquipo(g.equipo) > 0);
/** Las líneas que hace esa gente: la mano de obra y los servicios con horas propias. Un servicio comprado sigue con su costo. */
export const laHaceLaGente = (l: Pick<Linea, 'categoria' | 'cargo' | 'recurso'>, partida?: Pick<PartidaCot, 'tipo'>) =>
  partida?.tipo !== 'cargo' && !l.cargo && (l.categoria === 'mano_obra' || (l.categoria === 'servicio' && l.recurso === 'propio'));
/** La partida de alguien: la elegida o, si el proyecto tiene una sola, esa (null = todo el proyecto). */
export function partidaDe(id: string | null | undefined, partidas: Pick<PartidaCot, 'id' | 'tipo'>[]): string | null {
  const normales = partidas.filter(x => x.tipo !== 'cargo');
  return id && partidas.some(x => x.id === id) ? id : normales.length === 1 ? normales[0].id : null;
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
