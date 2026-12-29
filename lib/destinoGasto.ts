/**
 * A qué corresponde un gasto rendido: un trabajo (cotización aprobada), un proyecto, un informe de
 * servicio, una tarea o una OT de antes. En los formularios viaja como texto «tipo:id» (cot:…, proy:…,
 * inf:…, tar:…, ot:…). Un gasto de un informe que es de un trabajo lleva los dos: la base pone el
 * trabajo sola (fase 44) para que sume a su costo.
 */

import { folioServicio, tipoInforme, type InformeServicio } from '@/lib/informeServicio';

export type GrupoDestino = 'Trabajos' | 'Proyectos' | 'Informes' | 'Tareas' | 'OT';
export const GRUPOS_DESTINO: GrupoDestino[] = ['Trabajos', 'Proyectos', 'Informes', 'Tareas', 'OT'];
export interface DestinoGasto { valor: string; etiqueta: string; grupo: GrupoDestino }

export interface ConDestino {
  cotizacion_id?: string | null; proyecto_id?: string | null; informe_id?: string | null; tarea_id?: string | null; ot_id?: string | null;
  cotizaciones?: { folio: number; titulo?: string | null } | null;
  proyectos?: { folio: number; nombre?: string } | null;
  informes_servicio?: { folio: number; titulo?: string } | null;
  tareas?: { titulo: string } | null;
  ordenes_trabajo?: { folio: number } | null;
}
type Columna = 'cotizacion_id' | 'proyecto_id' | 'informe_id' | 'tarea_id' | 'ot_id';

// El informe y la tarea van primero: son lo que la persona eligió, aunque el gasto sume además a un trabajo.
const TIPOS: { clave: string; columna: Columna; grupo: GrupoDestino }[] = [
  { clave: 'inf', columna: 'informe_id', grupo: 'Informes' }, { clave: 'tar', columna: 'tarea_id', grupo: 'Tareas' },
  { clave: 'cot', columna: 'cotizacion_id', grupo: 'Trabajos' }, { clave: 'proy', columna: 'proyecto_id', grupo: 'Proyectos' },
  { clave: 'ot', columna: 'ot_id', grupo: 'OT' },
];
const partes = (valor: string) => { const i = valor.indexOf(':'); return { tipo: TIPOS.find(t => t.clave === valor.slice(0, i)), id: valor.slice(i + 1) }; };
const conCeros = (prefijo: string, n?: number | null) => `${prefijo}-${String(n || 0).padStart(4, '0')}`;

/** Un informe de servicio como destino de un gasto. */
export const destinoInforme = (i: Pick<InformeServicio, 'id' | 'folio' | 'titulo' | 'tipo' | 'cliente_nombre'>): DestinoGasto => ({
  valor: `inf:${i.id}`, etiqueta: [folioServicio(i.folio), i.titulo || tipoInforme(i.tipo).nombre, i.cliente_nombre].filter(Boolean).join(' · '), grupo: 'Informes',
});

/** El «tipo:id» de un gasto ya guardado (vacío si su informe o su tarea se borró). */
export function destinoDe(g: ConDestino): string {
  const t = TIPOS.find(x => g[x.columna]);
  return t ? `${t.clave}:${g[t.columna]}` : '';
}

/** Lo que se guarda para ese destino: su columna y las demás en blanco. Sin la fase 44, sin las nuevas. */
export function columnasDestino(valor: string, conFase44: boolean): Partial<Record<Columna, string | null>> {
  const { tipo, id } = partes(valor);
  return Object.fromEntries(TIPOS.filter(t => conFase44 || (t.clave !== 'inf' && t.clave !== 'tar')).map(t => [t.columna, t === tipo ? id : null]));
}

/** ¿El gasto es de ese destino? El de un informe aparece también en su trabajo. */
export function esDeDestino(g: ConDestino, valor: string): boolean {
  const { tipo, id } = partes(valor);
  return !!tipo && g[tipo.columna] === id;
}

/** El folio corto, para una columna angosta: IT-0021, IV-0080, PR-0003… */
export function folioDestino(g: ConDestino): string {
  if (g.informe_id) return g.informes_servicio ? folioServicio(g.informes_servicio.folio) : 'Informe';
  if (g.tarea_id) return 'Tarea';
  if (g.cotizacion_id) return g.cotizaciones ? conCeros('IV', g.cotizaciones.folio) : 'Trabajo';
  if (g.proyecto_id) return g.proyectos ? conCeros('PR', g.proyectos.folio) : 'Proyecto';
  if (g.ot_id) return g.ordenes_trabajo ? conCeros('OT', g.ordenes_trabajo.folio) : 'OT';
  return '—';
}

/** El destino de un gasto ya guardado, con su nombre: sirve cuando ya no está entre los que se ofrecen. */
export function opcionDe(g: ConDestino): DestinoGasto | null {
  const valor = destinoDe(g);
  if (!valor) return null;
  const nombre = g.informe_id ? g.informes_servicio?.titulo : g.tarea_id ? g.tareas?.titulo : g.cotizacion_id ? g.cotizaciones?.titulo : g.proyecto_id ? g.proyectos?.nombre : '';
  return { valor, etiqueta: [folioDestino(g), nombre].filter(Boolean).join(' · '), grupo: partes(valor).tipo!.grupo };
}
