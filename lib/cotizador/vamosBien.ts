/**
 * «¿Vamos bien?»: el análisis de una cotización antes de que sea un trabajo. Todo en pesos y neto (sin IVA).
 *   · queda = venta − lo que se paga afuera (materiales, externos, servicios, operación);
 *   · mantener la empresa = las horas propias × lo que vale la hora, que ya trae los sueldos y los gastos fijos;
 *   · resultado = queda − mantener la empresa.
 * La respuesta: «pierde» si no paga ni los sueldos de hoy; «justo» si los paga, pero no los presupuestados
 * o la utilidad buscada; «bien» si cubre todo; «falta» si no hay datos para saberlo.
 * Sin React ni Supabase (pruebas: tests/unit/vamosBien.test.ts).
 */

import type { CategoriaItem } from '@/types';
import { sinCobro, type Resultado } from './calculo';
import type { UtilidadesProyecto } from './margenes';
import { acuerdoDe, type PagoCalculado, type ParametrosPago } from './pagoExterno';
import type { FormaPago, Linea, PartidaCot } from './tipos';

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

/** Lo que se le paga a alguien de afuera (sin `forma`: falta decir cómo). */
export interface ExternoVB { id: string; descripcion: string; costo: number; forma: FormaPago | null; dias: number; pago: PagoCalculado | null }

export interface VamosBien {
  externos: ExternoVB[];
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
  sinCosto: string[]; sinMarcar: number; sinHoras: number; sinOperacion: boolean;
}

const n = (v: unknown) => Number(v) || 0;
const CATS: CategoriaItem[] = ['material', 'mano_obra', 'servicio', 'operacion'];
const filaVacia = (id: string, nombre: string): FilaVB => ({
  id, nombre, venta: 0, costos: { material: 0, mano_obra: 0, servicio: 0, operacion: 0 }, queda: 0, horas: 0, empresa: 0, resultado: 0,
});

export function vamosBien(o: {
  resultado: Resultado; lineas: Linea[]; partidas: PartidaCot[]; utilidades: UtilidadesProyecto;
  modelo: ModeloVB | null; valorHora?: Map<string, number>;
  /** La hora de cada uno con su sueldo de hoy (solo para quien ve los sueldos; sin ella, la promedio). */
  valorHoraReal?: Map<string, number>;
  /** Para decir cuánto recibe cada externo. */
  pagos?: ParametrosPago;
  /** El valor de la UF en una cotización en UF; 1 en pesos. */
  aPesos?: number;
}): VamosBien {
  const k = n(o.aPesos) > 0 ? n(o.aPesos) : 1;
  const r = o.resultado;
  const promedio = n(o.modelo?.tarifaEquilibrio);
  const promedioReal = n(o.modelo?.tarifaReal) || promedio;
  const filas = new Map(o.partidas.map((p, i) => [p.id, filaVacia(p.id, p.nombre?.trim() || `Partida ${i + 1}`)]));
  const tipo = new Map(o.partidas.map(p => [p.id, p.tipo || 'instalacion']));
  const bajas: LineaBaja[] = [];
  const sinCosto: string[] = [];
  const externos: ExternoVB[] = [];
  let sinMarcar = 0, sinHoras = 0, hayTrabajo = false, hayOperacion = false, pisoUtilidad = 0, horas = 0, empresaReal = 0;

  for (const l of o.lineas) {
    const c = r.lineas.get(l.id);
    if (!c || sinCobro(l)) continue;
    const pid = l.partidaId && filas.has(l.partidaId) ? l.partidaId : '';
    if (!filas.has(pid)) filas.set(pid, filaVacia(pid, 'Sin partida'));
    const f = filas.get(pid)!;
    const pc = r.partidas.get(pid);
    const neto = c.neto * (pc && pc.netoLineas > 0 ? pc.neto / pc.netoLineas : 1) * k;
    const cat = CATS.includes(l.categoria) ? l.categoria : 'material';
    const esCargo = tipo.get(pid) === 'cargo' || !!l.cargo;
    f.venta += neto;
    if (esCargo || cat === 'operacion') hayOperacion = hayOperacion || neto > 0 || c.costoTotal > 0;
    const trabajo = !esCargo && (cat === 'mano_obra' || cat === 'servicio');
    hayTrabajo = hayTrabajo || trabajo;
    if (trabajo && !l.recurso) sinMarcar++;

    let costo = c.costoTotal * k;
    if (trabajo && l.recurso === 'propio') {
      const h = n(l.cantidad) * n(l.horasPorUnidad);
      if (!(h > 0)) { sinHoras++; continue; }
      costo = h * ((l.trabajadorId && o.valorHora?.get(l.trabajadorId)) || promedio);
      empresaReal += Math.min(h * ((l.trabajadorId && o.valorHoraReal?.get(l.trabajadorId)) || promedioReal), costo);
      horas += h; f.horas += h; f.empresa += costo;
    } else {
      f.costos[cat] += costo;
      if (trabajo && l.recurso === 'externo') {
        const x = o.pagos ? acuerdoDe(l, costo, o.pagos) : null;
        externos.push({ id: l.id, descripcion: l.descripcion, costo, forma: x?.forma ?? l.pago?.forma ?? null, dias: x?.dias ?? 0, pago: x });
      }
      if (!esCargo && !(costo > 0) && neto > 0) { sinCosto.push(l.descripcion); continue; }
    }
    // Un cargo va tal cual: no se le busca utilidad.
    const buscada = esCargo ? 0 : Math.min(Math.max(n(o.utilidades[cat]), 0), 95);
    const objetivo = costo / (1 - buscada / 100);
    pisoUtilidad += objetivo;
    const utilidad = neto > 0 ? (1 - costo / neto) * 100 : costo > 0 ? -100 : 0;
    if (!esCargo && costo > 0 && utilidad < buscada - 0.5) bajas.push({ id: l.id, descripcion: l.descripcion, utilidad, buscada, falta: objetivo - neto });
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
    : sinMarcar ? ['falta', 'Falta decir quién hace la mano de obra: el equipo o un externo.']
    : sinHoras ? ['falta', 'Hay mano de obra del equipo sin sus horas.']
    : sinCosto.length ? ['falta', 'Hay cosas que se cobran y no tienen costo.']
    : hayTrabajo && !(promedio > 0) ? ['falta', 'Falta saber cuánto cuesta mantener la empresa.']
    : total.venta < pisoEmpresa - 1 ? ['justo', 'Paga los sueldos de hoy, pero no los presupuestados.']
    : total.venta < pisoUtilidad - holgura ? ['justo', 'Paga todo, pero deja menos utilidad que la buscada.']
    : ['bien', 'Paga los costos, mantiene la empresa y deja la utilidad buscada.'];

  return {
    respuesta, motivo, externos, filas: [...filas.values()].filter(f => f.venta || f.horas || f.queda), total, pisoReal, pisoEmpresa, pisoUtilidad, mes,
    bajas: bajas.sort((a, b) => b.falta - a.falta), sinCosto, sinMarcar, sinHoras, sinOperacion: hayTrabajo && !hayOperacion,
  };
}
