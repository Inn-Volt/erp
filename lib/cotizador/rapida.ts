/**
 * Cotización rápida (fase 27b): arma las partidas de un trabajo típico en pocos pasos.
 *   · Tiempo: cada persona del equipo con sus días (y horas por día). Lo propio entra con costo =
 *     tarifa de equilibrio × horas del día y «horas propias» marcadas; lo externo con su costo real.
 *   · Materiales: las líneas ya armadas (de la biblioteca o fuera de ella).
 *   · Operación: días en terreno × costo por día + traslados, en una partida de cargos (se cobra tal cual).
 * Todo con la utilidad del proyecto (conUtilidadDelProyecto); el precio lo calcula calcular() como
 * siempre. Sin React ni Supabase (pruebas: tests/unit/rapida.test.ts).
 */

import { IVA, type Linea, type Moneda, type PartidaCot } from './tipos';
import { aMoneda, nuevoId } from './calculo';
import { conUtilidadDelProyecto, type UtilidadesProyecto } from './margenes';

export interface PersonaRapida {
  id: string; nombre: string; oficio: string | null; tipo: 'interno' | 'externo'; facturable: boolean;
  /** Su costo real del día (sin sueldos: de equipo_para_cotizar). */
  costoDia: number | null;
  dias: number; horasDia: number;
}

export interface EntradaRapida {
  titulo: string;
  personas: PersonaRapida[];
  /** Las líneas de materiales (sin partida aún). */
  materiales: Linea[];
  operacion: { dias: number; porDia: number; traslados: number };
  utilidades: UtilidadesProyecto;
  /** La tarifa de equilibrio (fase 26): el costo de una hora propia. */
  equilibrio: number | null;
  moneda: Moneda; valorUf?: number | null;
}

const n = (v: unknown) => Number(v) || 0;

/** El costo de un día de esa persona: lo propio a equilibrio × horas; lo demás, su costo real. */
export function costoDiaRapida(p: PersonaRapida, equilibrio: number | null): number {
  if (p.facturable && p.tipo === 'interno' && n(equilibrio) > 0) return Math.round(n(equilibrio) * n(p.horasDia));
  return Math.round(n(p.costoDia));
}

export function armarRapida(e: EntradaRapida): { partidas: PartidaCot[]; items: Linea[] } {
  const costo = (v: number) => aMoneda(v, e.moneda, e.valorUf, true);
  const base = (pid: string, extra: Partial<Linea> & Pick<Linea, 'descripcion' | 'categoria' | 'costo'>): Linea => ({
    id: nuevoId(), partidaId: pid, unidad: 'un', cantidad: 1, imprevistos: 0, margen: 0, precio: 0, iva: IVA, descuento: 0,
    fuera: true, ganancia: null, ...extra,
  });
  const trabajo: PartidaCot = { id: nuevoId(), nombre: e.titulo.trim() || 'Trabajo', cantidad: 1, unidad: 'global', tipo: 'instalacion' };
  const lineas: Linea[] = [];
  for (const p of e.personas) {
    if (!(n(p.dias) > 0)) continue;
    const propia = p.facturable && p.tipo === 'interno';
    lineas.push(base(trabajo.id, {
      descripcion: `Mano de obra${p.oficio ? `: ${p.oficio.toLowerCase()}` : propia ? ' especializada' : ''}`,
      categoria: 'mano_obra', unidad: 'día', cantidad: n(p.dias), costo: costo(costoDiaRapida(p, e.equilibrio)),
      recurso: propia ? 'propio' : 'externo', horasPorUnidad: propia ? n(p.horasDia) : null, trabajadorId: p.id,
    }));
  }
  lineas.push(...e.materiales.map(l => ({ ...l, id: nuevoId(), partidaId: trabajo.id })));
  const items = conUtilidadDelProyecto(lineas, e.utilidades);

  const partidas: PartidaCot[] = [trabajo];
  const op = e.operacion;
  if ((n(op.dias) > 0 && n(op.porDia) > 0) || n(op.traslados) > 0) {
    const cargos: PartidaCot = { id: nuevoId(), nombre: 'Cargos operacionales', cantidad: 1, unidad: 'global', tipo: 'cargo' };
    partidas.push(cargos);
    if (n(op.dias) > 0 && n(op.porDia) > 0) {
      items.push(base(cargos.id, { descripcion: 'Operación en terreno (colación, combustible y estacionamiento)', categoria: 'operacion', unidad: 'día', cantidad: n(op.dias), costo: costo(n(op.porDia)), ganancia: 0 }));
    }
    if (n(op.traslados) > 0) items.push(base(cargos.id, { descripcion: 'Traslados', categoria: 'operacion', unidad: 'global', costo: costo(n(op.traslados)), ganancia: 0 }));
  }
  return { partidas, items };
}
