/**
 * «¿Vamos bien?»: el análisis de una cotización antes de que sea un trabajo. Todo en pesos y neto (sin IVA).
 *   · queda = venta − lo que se paga afuera (materiales, gente externa, servicios, operación);
 *   · mantener la empresa = las horas del equipo × lo que vale la hora, que ya trae los sueldos y los gastos fijos;
 *   · la mano de obra cotizada es solo lo que se cobra: lo que cuesta sale de la gente que se agrega (lib/cotizador/gente.ts);
 *   · resultado = queda − mantener la empresa.
 * La respuesta: «pierde» si no paga ni los sueldos de hoy; «justo» si los paga, pero no los presupuestados
 * o la utilidad buscada; «bien» si cubre todo; «falta» si no hay datos para saberlo.
 * Sin React ni Supabase (pruebas: tests/unit/vamosBien.test.ts).
 */

import type { CategoriaItem } from '@/types';
import { sinCobro, type Resultado } from './calculo';
import type { UtilidadesProyecto } from './margenes';
import { costoPersona, horasEquipo, laHaceLaGente, partidaDe, type CostoPersona, type ParametrosPago } from './gente';
import type { GenteProyecto, Linea, PartidaCot } from './tipos';

export type Respuesta = 'bien' | 'justo' | 'pierde' | 'falta';

export interface ModeloVB {
  /** Lo que cuesta la empresa al mes: con los sueldos presupuestados y con los de hoy. */
  metaMes: number; metaReal?: number | null;
  gastosFijos: number; horasFacturables: number;
  tarifaEquilibrio: number | null; tarifaReal?: number | null;
}

export interface FilaVB {
  id: string; nombre: string; venta: number;
  costos: Record<CategoriaItem, number>;
  queda: number; horas: number; empresa: number; resultado: number;
}
export interface LineaBaja { id: string; descripcion: string; utilidad: number; buscada: number; falta: number }

export interface VamosBien {
  /** La mano de obra: lo que cobra la cotización y lo que cuesta cada externo. */
  gente: { cobra: number; externos: Map<string, CostoPersona>; costoExternos: number; personasExternas: number };
  respuesta: Respuesta; motivo: string;
  filas: FilaVB[]; total: FilaVB;
  /** Precios netos mínimos: para no perder con los sueldos de hoy, para pagar todo y para dejar la utilidad buscada. */
  pisoReal: number; pisoEmpresa: number; pisoUtilidad: number;
  /** La empresa en el mes (null = sin el equipo configurado). */
  mes: {
    costo: number; costoReal: number | null; gastosFijos: number;
    /** % del costo del mes que paga esta cotización y % de las horas del mes que ocupa. */
    paga: number; ocupa: number | null;
    /** Cuántas cotizaciones como esta pagan el mes (null = no deja nada). */
    cuantas: number | null;
  } | null;
  bajas: LineaBaja[];
  sinCosto: string[]; sinOperacion: boolean;
}

const n = (v: unknown) => Number(v) || 0;
const CATS: CategoriaItem[] = ['material', 'mano_obra', 'servicio', 'operacion'];
const filaVacia = (id: string, nombre: string): FilaVB => ({
  id, nombre, venta: 0, costos: { material: 0, mano_obra: 0, servicio: 0, operacion: 0 }, queda: 0, horas: 0, empresa: 0, resultado: 0,
});

export function vamosBien(o: {
  resultado: Resultado; lineas: Linea[]; partidas: PartidaCot[]; utilidades: UtilidadesProyecto;
  modelo: ModeloVB | null;
  gente: GenteProyecto | null | undefined; pagos: ParametrosPago;
  /** El valor de la UF en una cotización en UF; 1 en pesos. */
  aPesos?: number;
}): VamosBien {
  const k = n(o.aPesos) > 0 ? n(o.aPesos) : 1;
  const r = o.resultado;
  const promedio = n(o.modelo?.tarifaEquilibrio);
  const promedioReal = n(o.modelo?.tarifaReal) || promedio;
  const filas = new Map(o.partidas.map((p, i) => [p.id, filaVacia(p.id, p.nombre?.trim() || `Partida ${i + 1}`)]));
  const partidas = new Map(o.partidas.map(p => [p.id, p]));
  const bajas: LineaBaja[] = [];
  const sinCosto: string[] = [];
  let cobra = 0, hayTrabajo = false, hayOperacion = false, pisoUtilidad = 0;

  for (const l of o.lineas) {
    const c = r.lineas.get(l.id);
    if (!c || sinCobro(l)) continue;
    const pid = l.partidaId && filas.has(l.partidaId) ? l.partidaId : '';
    if (!filas.has(pid)) filas.set(pid, filaVacia(pid, 'Sin partida'));
    const f = filas.get(pid)!;
    const pc = r.partidas.get(pid);
    const neto = c.neto * (pc && pc.netoLineas > 0 ? pc.neto / pc.netoLineas : 1) * k;
    const cat = CATS.includes(l.categoria) ? l.categoria : 'material';
    const esCargo = partidas.get(pid)?.tipo === 'cargo' || !!l.cargo;
    f.venta += neto;
    if (esCargo || cat === 'operacion') hayOperacion = hayOperacion || neto > 0 || c.costoTotal > 0;
    if (laHaceLaGente(l, partidas.get(pid))) { hayTrabajo = true; cobra += neto; continue; }

    const costo = c.costoTotal * k;
    f.costos[cat] += costo;
    if (!esCargo && !(costo > 0) && neto > 0) { sinCosto.push(l.descripcion); continue; }
    // Un cargo va tal cual: no se le busca utilidad.
    const buscada = esCargo ? 0 : Math.min(Math.max(n(o.utilidades[cat]), 0), 95);
    const objetivo = costo / (1 - buscada / 100);
    pisoUtilidad += objetivo;
    const utilidad = neto > 0 ? (1 - costo / neto) * 100 : costo > 0 ? -100 : 0;
    if (!esCargo && costo > 0 && utilidad < buscada - 0.5) bajas.push({ id: l.id, descripcion: l.descripcion, utilidad, buscada, falta: objetivo - neto });
  }

  // La gente: cada externo en su partida y el equipo en la suya; si no tienen, en «Todo el proyecto».
  const filaDe = (id: string | null | undefined) => {
    const pid = partidaDe(id, o.partidas) ?? 'todo';
    if (!filas.has(pid)) filas.set(pid, filaVacia(pid, 'Todo el proyecto'));
    return filas.get(pid)!;
  };
  const externos = new Map((o.gente?.externos || []).map(x => [x.id, costoPersona(x, o.pagos)]));
  for (const x of o.gente?.externos || []) filaDe(x.partidaId).costos.mano_obra += externos.get(x.id)!.costo;
  const costoExternos = [...externos.values()].reduce((v, x) => v + x.costo, 0);
  const horas = horasEquipo(o.gente?.equipo);
  const empresa = horas * promedio, empresaReal = Math.min(horas * promedioReal, empresa);
  if (horas > 0) { const f = filaDe(null); f.horas += horas; f.empresa += empresa; }
  const faltan = [...externos.values()].filter(x => x.falta).length;
  const costoGente = costoExternos + empresa;
  const buscadaMo = Math.min(Math.max(n(o.utilidades.mano_obra), 0), 95);
  pisoUtilidad += costoGente / (1 - buscadaMo / 100);
  if (costoGente > 0 && !faltan) {
    const utilidad = cobra > 0 ? (1 - costoGente / cobra) * 100 : -100;
    if (utilidad < buscadaMo - 0.5) bajas.push({ id: 'gente', descripcion: 'Mano de obra', utilidad, buscada: buscadaMo, falta: costoGente / (1 - buscadaMo / 100) - cobra });
  }

  const total = filaVacia('total', 'Total');
  for (const f of filas.values()) {
    f.queda = f.venta - CATS.reduce((s, x) => s + f.costos[x], 0);
    f.resultado = f.queda - f.empresa;
    for (const x of CATS) total.costos[x] += f.costos[x];
    total.venta += f.venta; total.queda += f.queda; total.horas += f.horas; total.empresa += f.empresa; total.resultado += f.resultado;
  }
  const afuera = total.venta - total.queda;
  const pisoEmpresa = afuera + total.empresa;
  // Con los sueldos de hoy: nunca más que con los presupuestados.
  const pisoReal = afuera + empresaReal;
  const m = o.modelo;
  const mes = m && m.metaMes > 0 ? {
    costo: m.metaMes, costoReal: m.metaReal ?? null, gastosFijos: m.gastosFijos,
    paga: (total.queda / m.metaMes) * 100, ocupa: m.horasFacturables > 0 ? (horas / m.horasFacturables) * 100 : null,
    cuantas: total.queda > 0 ? Math.ceil(m.metaMes / total.queda - 1e-9) : null,
  } : null;

  const holgura = Math.max(1, pisoUtilidad * 0.001);   // los redondeos de cada línea
  const [respuesta, motivo]: [Respuesta, string] =
    !(total.venta > 0) && !(afuera > 0) ? ['falta', 'Todavía no hay nada con precio.']
    : total.venta < pisoReal - 1 ? ['pierde', total.queda < 0 ? 'No paga ni los materiales y los terceros.' : 'No alcanza para los sueldos de hoy y los gastos fijos.']
    : hayTrabajo && !externos.size && !horas ? ['falta', 'Falta agregar quién hará el trabajo.']
    : faltan ? ['falta', 'Hay gente externa con datos sin llenar.']
    : sinCosto.length ? ['falta', 'Hay cosas que se cobran y no tienen costo.']
    : horas > 0 && !(promedio > 0) ? ['falta', 'Falta saber cuánto cuesta mantener la empresa.']
    : total.venta < pisoEmpresa - 1 ? ['justo', 'Paga los sueldos de hoy, pero no los presupuestados.']
    : total.venta < pisoUtilidad - holgura ? ['justo', 'Paga todo, pero deja menos utilidad que la buscada.']
    : ['bien', 'Paga los costos, mantiene la empresa y deja la utilidad buscada.'];

  return {
    respuesta, motivo, filas: [...filas.values()].filter(f => f.venta || f.horas || f.queda), total, pisoReal, pisoEmpresa, pisoUtilidad, mes,
    gente: { cobra, externos, costoExternos, personasExternas: (o.gente?.externos || []).reduce((v, x) => v + n(x.personas), 0) },
    bajas: bajas.sort((a, b) => b.falta - a.falta), sinCosto, sinOperacion: hayTrabajo && !hayOperacion,
  };
}
