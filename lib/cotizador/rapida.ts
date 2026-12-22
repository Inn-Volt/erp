/**
 * Cotización rápida (fase 27b): arma las partidas de un trabajo típico en pocos pasos.
 *   · Tiempo: cada persona del equipo con sus días (y horas por día). Lo propio entra con lo que vale
 *     su hora (fase 38) × las horas del día y «horas propias» marcadas; lo externo con su costo real.
 *   · Materiales: las líneas ya armadas (de la biblioteca o fuera de ella).
 *   · Operación: días en terreno × costo por día + traslados, en una partida de cargos (se cobra tal cual).
 * lineaDePersona() y lineaDeOperacion() también arman las líneas de «Mano de obra» en una partida.
 * Todo con la utilidad del proyecto (conUtilidadDelProyecto); el precio lo calcula calcular() como
 * siempre. Sin React ni Supabase (pruebas: tests/unit/rapida.test.ts).
 */

import { IVA, type Linea, type Moneda, type PartidaCot } from './tipos';
import { aMoneda, nuevoId } from './calculo';
import { conUtilidadDelProyecto, type UtilidadesProyecto } from './margenes';
import { JORNADA_HORAS } from './herramientas';
import { costoExterno } from '@/lib/manoObra';

export interface PersonaRapida {
  id: string; nombre: string; oficio: string | null; tipo: 'interno' | 'externo'; facturable: boolean;
  /** Lo que cuesta su día (sin sueldos: de equipo_para_cotizar) y las horas de ese día. */
  costoDia: number | null; horasFicha: number;
  /** Lo que se le pone en este trabajo. */
  dias: number; horasDia: number;
}

export interface EntradaRapida {
  titulo: string;
  personas: PersonaRapida[];
  /** Las líneas de materiales (sin partida aún). */
  materiales: Linea[];
  operacion: { dias: number; porDia: number; traslados: number };
  utilidades: UtilidadesProyecto;
  moneda: Moneda; valorUf?: number | null;
}

const n = (v: unknown) => Number(v) || 0;

/** Sus horas son propias: pagan su sueldo y los gastos fijos. */
export const esPropia = (p: Pick<PersonaRapida, 'facturable' | 'tipo'>) => p.facturable && p.tipo === 'interno';

/** Lo que vale una hora de esa persona. */
export const valorHoraDe = (p: Pick<PersonaRapida, 'costoDia' | 'horasFicha'>) => n(p.costoDia) / (n(p.horasFicha) || JORNADA_HORAS);

/** El costo de un día de esa persona en este trabajo: lo propio, su hora × las horas del día; lo demás, su día. */
export const costoDiaRapida = (p: PersonaRapida) => Math.round(esPropia(p) ? Math.round(valorHoraDe(p)) * n(p.horasDia) : n(p.costoDia));

interface Destino { partidaId: string; moneda: Moneda; valorUf?: number | null }
const base = (d: Destino, extra: Partial<Linea> & Pick<Linea, 'descripcion' | 'categoria' | 'costo'>): Linea => ({
  id: nuevoId(), partidaId: d.partidaId, unidad: 'un', cantidad: 1, imprevistos: 0, margen: 0, precio: 0, iva: IVA, descuento: 0,
  fuera: true, ganancia: null, ...extra, costo: aMoneda(extra.costo, d.moneda, d.valorUf, true),
});

/** Los días de una persona como línea de mano de obra: «días × costo del día», con sus horas propias marcadas. */
export function lineaDePersona(p: PersonaRapida, d: Destino): Linea {
  const propia = esPropia(p);
  return base(d, {
    descripcion: `Mano de obra${p.oficio ? `: ${p.oficio.toLowerCase()}` : propia ? ' especializada' : ''}`,
    categoria: 'mano_obra', unidad: 'día', cantidad: n(p.dias), costo: costoDiaRapida(p),
    recurso: propia ? 'propio' : 'externo', horasPorUnidad: propia ? n(p.horasDia) : null, trabajadorId: p.id,
  });
}

/** Alguien que no está en el equipo (o varios iguales): lo que se le paga por día, con su boleta de honorarios. */
export interface PersonaDePaso { descripcion: string; personas: number; liquidoDia: number; honorarios: boolean; dias: number }
export const costoDiaDePaso = (x: PersonaDePaso, retencionPct: number) => costoExterno(x.liquidoDia, x.honorarios, retencionPct) * Math.max(n(x.personas), 0);
export const lineaDePaso = (x: PersonaDePaso, retencionPct: number, d: Destino): Linea => base(d, {
  descripcion: `Mano de obra: ${x.descripcion.trim().toLowerCase() || 'apoyo'}${x.personas > 1 ? ` (${x.personas} personas)` : ''}`,
  categoria: 'mano_obra', unidad: 'día', cantidad: n(x.dias), costo: costoDiaDePaso(x, retencionPct), recurso: 'externo',
});

/** Los días en terreno (colación, bencina, estacionamiento): se cobra tal cual. */
export const lineaDeOperacion = (dias: number, porDia: number, d: Destino): Linea => base(d, {
  descripcion: 'Operación en terreno (colación, combustible y estacionamiento)', categoria: 'operacion', unidad: 'día', cantidad: n(dias), costo: n(porDia), ganancia: 0,
});

export function armarRapida(e: EntradaRapida): { partidas: PartidaCot[]; items: Linea[] } {
  const en = (partidaId: string): Destino => ({ partidaId, moneda: e.moneda, valorUf: e.valorUf });
  const trabajo: PartidaCot = { id: nuevoId(), nombre: e.titulo.trim() || 'Trabajo', cantidad: 1, unidad: 'global', tipo: 'instalacion' };
  const lineas = e.personas.filter(p => n(p.dias) > 0).map(p => lineaDePersona(p, en(trabajo.id)));
  lineas.push(...e.materiales.map(l => ({ ...l, id: nuevoId(), partidaId: trabajo.id })));
  const items = conUtilidadDelProyecto(lineas, e.utilidades);

  const partidas: PartidaCot[] = [trabajo];
  const op = e.operacion;
  if ((n(op.dias) > 0 && n(op.porDia) > 0) || n(op.traslados) > 0) {
    const cargos: PartidaCot = { id: nuevoId(), nombre: 'Cargos operacionales', cantidad: 1, unidad: 'global', tipo: 'cargo' };
    partidas.push(cargos);
    if (n(op.dias) > 0 && n(op.porDia) > 0) items.push(lineaDeOperacion(op.dias, op.porDia, en(cargos.id)));
    if (n(op.traslados) > 0) items.push(base(en(cargos.id), { descripcion: 'Traslados', categoria: 'operacion', unidad: 'global', costo: n(op.traslados), ganancia: 0 }));
  }
  return { partidas, items };
}
