/**
 * «¿Vamos bien?»: el análisis de una cotización antes de que sea un trabajo. Todo en pesos y neto (sin IVA).
 *   · saldo = venta − lo que se paga afuera (materiales, servicios, operación y gente externa). Es lo que queda
 *     para InnVolt: con eso se pagan los sueldos y los gastos del mes.
 *   · La mano de obra propia no se descuenta: ya está en los sueldos. Por eso
 *     saldo = utilidad del cotizador + mano de obra cotizada − gente externa (lib/cotizador/gente.ts).
 * Los costos llevan sus imprevistos, como en el cotizador.
 * La respuesta: «pierde» si no paga ni lo de afuera; «justo» si deja saldo, pero menos utilidad que la buscada;
 * «bien» si la deja; «falta» si no hay datos para saberlo.
 * Sin React ni Supabase (pruebas: tests/unit/vamosBien.test.ts).
 */

import type { CategoriaItem } from '@/types';
import { calcular, sinCobro, type Resultado } from './calculo';
import { ajustarCostoHH, conSusDias, costoPersona, laHaceLaGente, opcionesManoObra, pagoHasta, partidaDe, repartirHoras, type CostoPersona, type ManoObraCotizada, type OpcionManoObra, type ParametrosPago, type RepartoHoras } from './gente';
import type { UtilidadesProyecto } from './margenes';
import type { GenteProyecto, Linea, Moneda, PartidaCot, PersonaExterna } from './tipos';

export type Respuesta = 'bien' | 'justo' | 'pierde' | 'falta';

export interface FilaVB {
  id: string; nombre: string; venta: number;
  material: number; servicio: number; operacion: number; externa: number;
  saldo: number;
}
/** Lo que el saldo cubre de un mes de InnVolt: primero los gastos fijos y después los sueldos. */
export interface CoberturaMes {
  costo: number; gastosFijos: number; sueldos: number; cubreGastos: number; cubreSueldos: number;
  /** % del mes. */
  pct: number;
  /** Lo que sobra después de pagar el mes (negativo = lo que falta). */
  diferencia: number;
}
export interface LineaBaja { id: string; descripcion: string; utilidad: number; buscada: number; falta: number }

export interface VamosBien {
  respuesta: Respuesta; motivo: string;
  filas: FilaVB[]; total: FilaVB;
  /** De la utilidad del cotizador al saldo: la mano de obra cotizada (lo que se cobra y lo que cuesta) y los externos. */
  utilidadCotizada: number; manoObra: { cobra: number; costo: number };
  externos: Map<string, CostoPersona>; personasExternas: number;
  /** La gente con los días que le tocan, y quién hace qué. */
  gente: PersonaExterna[]; reparto: RepartoHoras;
  /** De cada uno, lo que se cobra (neto) por lo que hace y su costo en la cotización; quien no hace nada de ella no está.
   *  `sugerido`: el pago que cuesta lo cotizado (deja la utilidad de la cotización). `maximo`: el que deja en cero. */
  cotizadoPor: Map<string, { cobra: number; costo: number; sugerido: number | null; maximo: number | null;
    /** Lo que quedaría pagando lo sugerido (lo que se cobra menos lo que cuesta). */
    dejaSugerido: number;
    /** Si cuesta más que lo cotizado: las líneas que habría que subir, por cuánto, el neto nuevo y lo que dejaría. */
    ajuste: { lineas: string[]; factor: number; neto: number; deja: number; compartidas: boolean } | null;
  }>;
  /** La mano de obra de la cotización, para elegir qué hace cada externo. */
  opciones: OpcionManoObra[];
  /** Precios netos mínimos: para no perder y para dejar la utilidad buscada. */
  pisoCostos: number; pisoUtilidad: number;
  /** Con los sueldos de hoy (null = sin anotarlos) y con los presupuestados. Todo null = sin el equipo configurado. */
  mes: { real: CoberturaMes | null; presupuestado: CoberturaMes } | null;
  bajas: LineaBaja[];
  /** Lo que suma la operación, línea por línea. */
  operacion: { id: string; descripcion: string; partida: string; costo: number }[];
  sinCosto: string[]; sinOperacion: boolean;
  /** Mano de obra marcada «Horas externas» sin la persona que la hace: falta restar lo que se le paga. */
  sinPersona: { id: string; descripcion: string }[];
}

const n = (v: unknown) => Number(v) || 0;
const filaVacia = (id: string, nombre: string): FilaVB => ({ id, nombre, venta: 0, material: 0, servicio: 0, operacion: 0, externa: 0, saldo: 0 });

export function vamosBien(o: {
  resultado: Resultado; lineas: Linea[]; partidas: PartidaCot[]; utilidades: UtilidadesProyecto;
  /** Lo que cuesta la empresa al mes: con los sueldos presupuestados y con los de hoy. */
  modelo: { metaMes: number; metaReal?: number | null; gastosFijos: number } | null;
  gente: GenteProyecto | null | undefined; pagos: ParametrosPago;
  /** El valor de la UF en una cotización en UF; 1 en pesos. */
  aPesos?: number;
  moneda?: Moneda;
}): VamosBien {
  const k = n(o.aPesos) > 0 ? n(o.aPesos) : 1;
  const r = o.resultado;
  const filas = new Map(o.partidas.map((p, i) => [p.id, filaVacia(p.id, p.nombre?.trim() || `Partida ${i + 1}`)]));
  const partidas = new Map(o.partidas.map(p => [p.id, p]));
  const meta = (cat: CategoriaItem) => 1 - Math.min(Math.max(n(o.utilidades[cat]), 0), 95) / 100;
  const bajas: LineaBaja[] = [];
  const sinCosto: string[] = [];
  const operacion: VamosBien['operacion'] = [];
  const mo: ManoObraCotizada[] = [];
  let hayOperacion = false, pisoUtilidad = 0;
  /** Suma al piso el precio que deja la utilidad buscada, y anota lo que queda por debajo. */
  const medir = (id: string, descripcion: string, cat: CategoriaItem, costo: number, neto: number) => {
    const objetivo = costo / meta(cat), buscada = (1 - meta(cat)) * 100;
    pisoUtilidad += objetivo;
    const utilidad = neto > 0 ? (1 - costo / neto) * 100 : -100;
    if (costo > 0 && utilidad < buscada - 0.5) bajas.push({ id, descripcion, utilidad, buscada, falta: objetivo - neto });
  };

  /** El neto de una línea, en pesos y con el descuento de su partida. */
  const netoDe = (x: Resultado, id: string, pid: string) => {
    const pc = x.partidas.get(pid);
    return (x.lineas.get(id)?.neto || 0) * (pc && pc.netoLineas > 0 ? pc.neto / pc.netoLineas : 1) * k;
  };
  for (const l of o.lineas) {
    const c = r.lineas.get(l.id);
    if (!c || sinCobro(l)) continue;
    const pid = l.partidaId && filas.has(l.partidaId) ? l.partidaId : '';
    if (!filas.has(pid)) filas.set(pid, filaVacia(pid, 'Sin partida'));
    const f = filas.get(pid)!;
    const neto = netoDe(r, l.id, pid);
    const costo = c.costoConImprevistos * k;
    const cat = l.categoria === 'mano_obra' || l.categoria === 'servicio' || l.categoria === 'operacion' ? l.categoria : 'material';
    const esCargo = partidas.get(pid)?.tipo === 'cargo' || !!l.cargo;
    f.venta += neto;
    if (esCargo || cat === 'operacion') hayOperacion = hayOperacion || neto > 0 || costo > 0;
    if (laHaceLaGente(l, partidas.get(pid))) { mo.push({ linea: l, partidaId: pid, partida: f.nombre, costo, venta: neto }); continue; }

    // Una mano de obra dentro de los cargos se paga tal cual: va con los servicios.
    f[cat === 'mano_obra' ? 'servicio' : cat] += costo;
    if (cat === 'operacion' && costo > 0) operacion.push({ id: l.id, descripcion: l.descripcion, partida: f.nombre, costo });
    if (!(costo > 0) && neto > 0) sinCosto.push(l.descripcion);
    else if (esCargo) pisoUtilidad += costo;   // un cargo va tal cual: no se le busca utilidad
    else medir(l.id, l.descripcion, cat, costo, neto);
  }

  // Cada externo, en su partida. Lo que cruza varias se reparte según la mano de obra cotizada en cada una.
  const suma = (xs: ManoObraCotizada[], que: 'costo' | 'venta') => xs.reduce((v, x) => v + x[que], 0);
  const reparto = repartirHoras(o.gente?.externos || [], mo.map(m => m.linea));
  const gente = conSusDias(o.gente?.externos || [], reparto);
  const cotizadoPor: VamosBien['cotizadoPor'] = new Map();
  const externos = new Map(gente.map(x => [x.id, costoPersona(x, o.pagos)]));
  for (const x of gente) {
    const { costo } = externos.get(x.id)!;
    const hace = reparto.de.get(x.id)!;
    const suyas = mo.filter(m => hace.has(m.linea.id)).map(m => ({ ...m, costo: m.costo * hace.get(m.linea.id)!.parte, venta: m.venta * hace.get(m.linea.id)!.parte }));
    if (suyas.length) {
      const cobra = suma(suyas, 'venta'), cotizado = suma(suyas, 'costo');
      const sugerido = pagoHasta(x, Math.min(cotizado, cobra), o.pagos);
      let ajuste: { lineas: string[]; factor: number; neto: number; deja: number; compartidas: boolean } | null = null;
      if (cotizado > 0 && costo > cotizado + 1) {
        const moneda = o.moneda || 'CLP', ids = suyas.filter(m => m.costo > 0).map(m => m.linea.id), factor = costo / cotizado;
        const nuevo = calcular(ajustarCostoHH(o.lineas, ids, factor, moneda), o.partidas, moneda, k);
        ajuste = {
          lineas: ids, factor, neto: nuevo.totales.neto * k, compartidas: ids.some(id => hace.get(id)!.parte < 1),
          deja: suyas.reduce((v, m) => v + netoDe(nuevo, m.linea.id, m.partidaId) * hace.get(m.linea.id)!.parte, 0) - costo,
        };
      }
      cotizadoPor.set(x.id, {
        cobra, costo: cotizado, sugerido, maximo: pagoHasta(x, cobra, o.pagos), ajuste,
        dejaSugerido: cobra - costoPersona({ ...x, valor: sugerido || 0 }, o.pagos).costo,
      });
    }
    const pid = suyas.length ? null : partidaDe(x.partidaId, o.partidas), entre = suyas.length ? suyas : mo;
    const que = suma(entre, 'costo') > 0 ? 'costo' : 'venta', base = suma(entre, que);
    if (pid) filas.get(pid)!.externa += costo;
    else if (base > 0) for (const m of entre) filas.get(m.partidaId)!.externa += (costo * m[que]) / base;
    else {
      if (!filas.has('todo')) filas.set('todo', filaVacia('todo', 'Todo el proyecto'));
      filas.get('todo')!.externa += costo;
    }
  }
  const costoExternos = [...externos.values()].reduce((v, x) => v + x.costo, 0);
  const faltan = [...externos.values()].filter(x => x.falta).length;
  // Lo escrito a mano no dice qué línea hace: vale para las de su partida, o todas si es de todo el proyecto.
  const laHace = (x: PersonaExterna, m: ManoObraCotizada) => {
    if (x.lineas?.length) return x.lineas.includes(m.linea.id);
    const pid = partidaDe(x.partidaId, o.partidas);
    return !pid || pid === m.partidaId;
  };
  const sinPersona = mo.filter(m => m.linea.recurso === 'externo' && (m.costo > 0 || m.venta > 0) && !gente.some(x => laHace(x, m)))
    .map(m => ({ id: m.linea.id, descripcion: m.linea.descripcion }));
  const manoObra = { cobra: suma(mo, 'venta'), costo: suma(mo, 'costo') };
  // La utilidad se busca sobre lo cotizado, o sobre los externos si cuestan más que eso.
  medir('mano_obra', 'Mano de obra', 'mano_obra', Math.max(manoObra.costo, costoExternos), manoObra.cobra);

  const total = filaVacia('total', 'Total');
  for (const f of filas.values()) {
    f.saldo = f.venta - f.material - f.servicio - f.operacion - f.externa;
    for (const x of ['venta', 'material', 'servicio', 'operacion', 'externa', 'saldo'] as const) total[x] += f[x];
  }
  const pisoCostos = total.venta - total.saldo;
  const m = o.modelo, paraMes = Math.max(total.saldo, 0);
  const cobertura = (costo: number): CoberturaMes => {
    const gastosFijos = Math.min(n(m?.gastosFijos), costo), sueldos = costo - gastosFijos;
    return {
      costo, gastosFijos, sueldos, cubreGastos: Math.min(paraMes, gastosFijos), cubreSueldos: Math.min(Math.max(paraMes - gastosFijos, 0), sueldos),
      pct: (paraMes / costo) * 100, diferencia: paraMes - costo,
    };
  };
  const mes = m && m.metaMes > 0 ? { real: n(m.metaReal) > 0 ? cobertura(n(m.metaReal)) : null, presupuestado: cobertura(m.metaMes) } : null;

  const holgura = Math.max(1, pisoUtilidad * 0.001);   // los redondeos de cada línea
  const [respuesta, motivo]: [Respuesta, string] =
    !(total.venta > 0) && !(pisoCostos > 0) ? ['falta', 'Todavía no hay nada con precio.']
    : total.saldo < -1 ? ['pierde', 'No alcanza ni para lo que se paga afuera.']
    : faltan ? ['falta', 'Hay gente externa con datos sin llenar.']
    : sinPersona.length ? ['falta', 'Hay mano de obra marcada como externa sin agregar a la persona.']
    : sinCosto.length ? ['falta', 'Hay cosas que se cobran y no tienen costo.']
    : total.venta < pisoUtilidad - holgura ? ['justo', 'Deja saldo para InnVolt, pero menos utilidad que la buscada.']
    : ['bien', 'Deja saldo para InnVolt y la utilidad buscada.'];

  return {
    respuesta, motivo, filas: [...filas.values()].filter(f => f.venta || f.saldo), total,
    utilidadCotizada: r.internos.utilidad * k, manoObra, externos, gente, reparto, cotizadoPor, personasExternas: gente.reduce((v, x) => v + n(x.personas), 0),
    opciones: opcionesManoObra(mo), pisoCostos, pisoUtilidad, mes,
    bajas: bajas.sort((a, b) => b.falta - a.falta), operacion, sinCosto, sinPersona, sinOperacion: mo.length > 0 && !hayOperacion,
  };
}
