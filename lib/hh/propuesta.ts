/**
 * La propuesta de «Mercado vs InnVolt» (fase 35): junta lo que hay hoy en la base con lo recomendado
 * (recomendados.ts) y lo editado en la pantalla, y arma lo que se aplica. Nada cambia en la base hasta
 * confirmar. Funciones puras, con pruebas en tests/unit/hh.test.ts.
 */

import { estadoTarifa, type CargoHH, type EstadoTarifa, type Indicadores, type ParametrosHH } from './calculo';
import { estadoDeTrabajo, type EstadoTrabajo, type ValoresTrabajo } from './mercado';
import { CARGOS_RECOMENDADOS, FECHA_MERCADO, HORAS_RECOMENDADAS, TRABAJOS_RECOMENDADOS, type TrabajoRecomendado } from './recomendados';
import type { CatalogoHH, TrabajoTipoHH } from '@/services/hh';

/** Lo editado en la pantalla. Lo que no está usa el valor recomendado; `null` = el de hoy (lo ya aplicado). */
export interface Borrador {
  horas?: number | null;
  /** Por id del cargo. */
  cargos: Record<string, number | null>;
  /** Por id del trabajo, o por su nombre si todavía no existe. */
  trabajos: Record<string, ValoresTrabajo | null>;
  /** Filas con cambios que no se van a aplicar. */
  sinMarcar: string[];
}
export const BORRADOR_VACIO: Borrador = { cargos: {}, trabajos: {}, sinMarcar: [] };
/** La fila de las horas facturables, para marcarla o no como las demás. */
export const FILA_HORAS = 'horas';

export interface FilaCargo {
  clave: string;
  cargo: CargoHH;
  nueva: number;
  cambia: boolean;
  marcada: boolean;
  /** Con la tarifa nueva. */
  estado: EstadoTarifa;
}
export interface FilaTrabajo {
  clave: string;
  /** null = se crea al aplicar. */
  trabajo: TrabajoTipoHH | null;
  categoria: string;
  nombre: string;
  unidad: string;
  cargo: CargoHH;
  apoyo: CargoHH | null;
  tipoTarea: string | null;
  hoy: ValoresTrabajo | null;
  nuevo: ValoresTrabajo;
  /** De dónde sale el rango de mercado nuevo, y de cuándo es. */
  fuente: string | null;
  fecha: string | null;
  cambia: boolean;
  marcada: boolean;
  antes: EstadoTrabajo | null;
  despues: EstadoTrabajo;
}
/** Una persona con tarifa propia: no se cambia, solo se muestra cómo queda. */
export interface PropiaHH { clave: string; persona: string; cargo: string; estado: EstadoTarifa }
export interface Propuesta {
  horas: { hoy: number; nueva: number; cambia: boolean; marcada: boolean };
  cargos: FilaCargo[];
  trabajos: FilaTrabajo[];
  propias: PropiaHH[];
  /** Recomendados que no se encontraron por su nombre, o que están desactivados. */
  faltan: string[];
  /** Lo que quedaría bajo el equilibrio después de aplicar lo marcado. */
  pierden: string[];
}

const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const iguales = (a: ValoresTrabajo | null, b: ValoresTrabajo) =>
  !!a && a.hh === b.hh && a.hhApoyo === b.hhApoyo && a.mercadoMin === b.mercadoMin && a.mercadoMax === b.mercadoMax;

export function armarPropuesta(cat: CatalogoHH, b: Borrador, ind: Indicadores, hoy: string): Propuesta {
  const marcada = (clave: string, cambia: boolean) => cambia && !b.sinMarcar.includes(clave);
  const faltan: string[] = [];

  const horasHoy = cat.parametros.horas_facturables_mes;
  const horasNueva = b.horas === undefined ? HORAS_RECOMENDADAS : b.horas ?? horasHoy;
  const horas = { hoy: horasHoy, nueva: horasNueva, cambia: horasNueva !== horasHoy, marcada: marcada(FILA_HORAS, horasNueva !== horasHoy) };
  // Los pisos y los precios «después» usan solo lo que está marcado: es como va a quedar.
  const p: ParametrosHH = { ...cat.parametros, horas_facturables_mes: horas.marcada ? horasNueva : horasHoy };

  const recCargo = new Map(CARGOS_RECOMENDADOS.map(c => [norm(c.nombre), c.tarifa]));
  const cargosHoy = new Map(cat.cargos.map(c => [c.id, c]));
  const porNombre = new Map(cat.cargos.map(c => [norm(c.nombre), c]));
  for (const c of CARGOS_RECOMENDADOS) if (!porNombre.get(norm(c.nombre))?.activo) faltan.push(c.nombre);
  const cargos: FilaCargo[] = cat.cargos.filter(c => c.activo).map(c => {
    const editada = b.cargos[c.id];
    const nueva = editada === undefined ? recCargo.get(norm(c.nombre)) ?? c.tarifa_base : editada ?? c.tarifa_base;
    const cambia = nueva !== c.tarifa_base;
    return { clave: c.id, cargo: c, nueva, cambia, marcada: marcada(c.id, cambia), estado: estadoTarifa({ ...c, tarifa_base: nueva }, ind, p) };
  });
  const quedan = new Map(cat.cargos.map(c => [c.id, c]));
  for (const f of cargos) if (f.marcada) quedan.set(f.clave, { ...f.cargo, tarifa_base: f.nueva });

  const mult = new Map(cat.tipos.map(t => [t.clave, t.multiplicador]));
  const ayudante = porNombre.get(norm('Ayudante eléctrico')) ?? null;
  const evaluar = (v: ValoresTrabajo, tarifas: Map<string, CargoHH>, cargo: CargoHH, apoyo: CargoHH | null, tipo: string | null, pp: ParametrosHH) =>
    estadoDeTrabajo({ ...v, cargo: tarifas.get(cargo.id)!, apoyo: apoyo ? tarifas.get(apoyo.id)! : null, multiplicador: (tipo && mult.get(tipo)) || 1 }, ind, pp);
  const fila = (t: TrabajoTipoHH | null, rec: TrabajoRecomendado | undefined, cargo: CargoHH, apoyo: CargoHH | null, tipoTarea: string | null): FilaTrabajo => {
    const clave = t?.id ?? rec!.nombre;
    const hoyV: ValoresTrabajo | null = t && { hh: t.hh_referencia, hhApoyo: t.cargo_apoyo_id ? t.hh_apoyo : 0, mercadoMin: t.mercado_min_clp ?? null, mercadoMax: t.mercado_max_clp ?? null };
    const recomendado: ValoresTrabajo = rec
      ? { hh: rec.hh, hhApoyo: rec.hhApoyo, mercadoMin: rec.mercado?.min ?? hoyV?.mercadoMin ?? null, mercadoMax: rec.mercado?.max ?? hoyV?.mercadoMax ?? null } : hoyV!;
    // Un trabajo recién creado ya tiene id, pero su borrador quedó con su nombre.
    const editado = clave in b.trabajos ? b.trabajos[clave] : t ? b.trabajos[t.nombre] : undefined;
    const nuevo = editado === undefined ? recomendado : editado ?? hoyV ?? recomendado;
    const cambia = !iguales(hoyV, nuevo);
    const rango = (min: number | null | undefined, max: number | null | undefined) => (min ?? null) === nuevo.mercadoMin && (max ?? null) === nuevo.mercadoMax;
    const [fuente, fecha] = nuevo.mercadoMin === null && nuevo.mercadoMax === null ? [null, null]
      : hoyV && rango(hoyV.mercadoMin, hoyV.mercadoMax) ? [t!.mercado_fuente ?? null, t!.mercado_fecha ?? null]
        : rec?.mercado && rango(rec.mercado.min, rec.mercado.max) ? [rec.mercado.fuente, FECHA_MERCADO] : ['Ingresado a mano', hoy];
    return {
      clave, trabajo: t, categoria: t?.categoria ?? rec!.categoria, nombre: t?.nombre ?? rec!.nombre, unidad: t?.unidad || rec?.nuevo?.unidad || 'unidad',
      cargo, apoyo, tipoTarea, hoy: hoyV, nuevo, fuente, fecha, cambia, marcada: marcada(clave, cambia),
      antes: hoyV && evaluar(hoyV, cargosHoy, cargo, apoyo, tipoTarea, cat.parametros),
      despues: evaluar(nuevo, quedan, cargo, apoyo, tipoTarea, p),
    };
  };

  const recTrabajo = new Map(TRABAJOS_RECOMENDADOS.map(t => [norm(t.nombre), t]));
  const existentes = new Map(cat.trabajos.map(t => [norm(t.nombre), t]));
  const trabajos: FilaTrabajo[] = [];
  for (const t of cat.trabajos) {
    const cargo = cargosHoy.get(t.cargo_principal_id);
    if (!t.activo || !cargo) continue;
    trabajos.push(fila(t, recTrabajo.get(norm(t.nombre)), cargo, (t.cargo_apoyo_id ? cargosHoy.get(t.cargo_apoyo_id) : null) ?? ayudante, t.tipo_tarea_clave));
  }
  for (const r of TRABAJOS_RECOMENDADOS) {
    const ya = existentes.get(norm(r.nombre));
    if (ya) { if (!ya.activo) faltan.push(r.nombre); continue; }
    const cargo = r.nuevo && porNombre.get(norm(r.nuevo.cargo)), apoyo = r.nuevo && porNombre.get(norm(r.nuevo.apoyo));
    if (!r.nuevo || !cargo || !apoyo) { faltan.push(r.nombre); continue; }
    // Después del último de su categoría, para verlo junto a los suyos.
    const i = trabajos.findLastIndex(x => x.categoria === r.categoria);
    trabajos.splice(i < 0 ? trabajos.length : i + 1, 0, fila(null, r, cargo, apoyo, mult.has(r.nuevo.tipoTarea) ? r.nuevo.tipoTarea : null));
  }

  const nombrePersona = new Map(cat.personas.filter(x => x.activo).map(x => [x.id, x.nombre]));
  const propias = cat.personaCargos.flatMap((a): PropiaHH[] => {
    const cargo = cargosHoy.get(a.cargo_id), persona = nombrePersona.get(a.persona_id);
    return a.activo && a.tarifa_base_propia && cargo?.activo && persona
      ? [{ clave: a.id, persona, cargo: cargo.nombre, estado: estadoTarifa(cargo, ind, p, a.tarifa_base_propia) }] : [];
  });

  // Como va a quedar todo: lo marcado con su valor nuevo y lo demás con el de hoy.
  const pierden = [
    ...cargos.filter(f => f.cargo.moneda_base !== 'USD' && estadoTarifa(quedan.get(f.clave)!, ind, p).rentabilidad === 'pierde').map(f => f.cargo.nombre),
    ...trabajos.filter(f => {
      const v = f.marcada ? f.nuevo : f.hoy;
      return !!v && evaluar(v, quedan, f.cargo, f.apoyo, f.tipoTarea, p).rentabilidad === 'pierde';
    }).map(f => f.nombre),
  ];
  return { horas, cargos, trabajos, propias, faltan, pierden };
}

/** Lo que impide aplicar (null = se puede). */
export function errorPropuesta(x: Propuesta): string | null {
  if (x.horas.marcada && !(x.horas.nueva > 0 && x.horas.nueva <= 744)) return 'Las horas facturables al mes tienen que estar entre 1 y 744.';
  for (const f of x.cargos) if (f.marcada && !(f.nueva > 0)) return `${f.cargo.nombre}: la tarifa tiene que ser mayor que 0.`;
  for (const f of x.trabajos) {
    if (!f.marcada) continue;
    if (!(f.nuevo.hh > 0)) return `${f.nombre}: faltan las horas.`;
    if (f.nuevo.mercadoMin !== null && f.nuevo.mercadoMax !== null && f.nuevo.mercadoMin > f.nuevo.mercadoMax) return `${f.nombre}: el mínimo de mercado es mayor que el máximo.`;
  }
  return null;
}

export const cuantosMarcados = (x: Propuesta) => (x.horas.marcada ? 1 : 0) + x.cargos.filter(f => f.marcada).length + x.trabajos.filter(f => f.marcada).length;

/** Lo que recibe hh_aplicar_tarifas(): solo lo marcado. */
export function datosParaAplicar(x: Propuesta) {
  const valores = (f: FilaTrabajo) => ({
    hh_referencia: f.nuevo.hh, hh_apoyo: f.apoyo ? f.nuevo.hhApoyo : 0, cargo_apoyo_id: f.apoyo && f.nuevo.hhApoyo > 0 ? f.apoyo.id : null,
    mercado_min_clp: f.nuevo.mercadoMin, mercado_max_clp: f.nuevo.mercadoMax, mercado_fuente: f.fuente, mercado_fecha: f.fecha,
  });
  const marcados = x.trabajos.filter(f => f.marcada);
  return {
    ...(x.horas.marcada ? { horas_facturables_mes: x.horas.nueva } : {}),
    cargos: x.cargos.filter(f => f.marcada).map(f => ({ id: f.clave, tarifa_base: f.nueva })),
    trabajos: marcados.filter(f => f.trabajo).map(f => ({ id: f.clave, ...valores(f) })),
    nuevos: marcados.filter(f => !f.trabajo).map(f => ({
      categoria: f.categoria, nombre: f.nombre, unidad: f.unidad, cargo_principal_id: f.cargo.id, tipo_tarea_clave: f.tipoTarea, ...valores(f),
    })),
  };
}
export type DatosTarifas = ReturnType<typeof datosParaAplicar>;

/** El borrador después de aplicar: lo aplicado queda como «el de hoy» (y ya no se vuelve a proponer). */
export function trasAplicar(b: Borrador, x: Propuesta): Borrador {
  const cargos = { ...b.cargos }, trabajos = { ...b.trabajos };
  for (const f of x.cargos) if (f.marcada) cargos[f.clave] = null;
  for (const f of x.trabajos) if (f.marcada) trabajos[f.clave] = null;
  return { ...b, horas: x.horas.marcada ? null : b.horas, cargos, trabajos };
}

const RENTABILIDAD = { pierde: 'Pierdes plata', bajo: 'Bajo tu utilidad mínima', rentable: 'Rentable' } as const;
const MERCADO = { bajo: 'Bajo mercado', dentro: 'En mercado', sobre: 'Sobre mercado' } as const;

/** La propuesta completa para descargarla en Excel, con los valores tal como están en la pantalla. */
export function hojasPropuesta(x: Propuesta, ind: Indicadores): { nombre: string; filas: Record<string, unknown>[] }[] {
  const enPesos = (v: number | null, c: CargoHH) => (v === null ? null : Math.round(v * (c.moneda_base === 'UF' ? ind.uf : ind.usd)));
  return [
    { nombre: 'Cargos', filas: x.cargos.map(f => ({
      Cargo: f.cargo.nombre, Moneda: f.cargo.moneda_base, 'Tarifa hoy': f.cargo.tarifa_base, 'Tarifa nueva': f.nueva,
      'Nueva CLP/h': f.estado.clp, 'Piso CLP/h': f.estado.piso, 'Equilibrio CLP/h': f.estado.equilibrio && Math.round(f.estado.equilibrio),
      'Mercado mín. CLP/h': enPesos(f.cargo.mercado_min, f.cargo), 'Mercado máx. CLP/h': enPesos(f.cargo.mercado_max, f.cargo),
      Estado: f.estado.multiplicadorMinimo ? `Necesita multiplicador × ${String(f.estado.multiplicadorMinimo).replace('.', ',')} o más` : f.estado.rentabilidad ? RENTABILIDAD[f.estado.rentabilidad] : '',
      'Contra el mercado': f.estado.mercado ? MERCADO[f.estado.mercado] : 'Sin referencia', Aplicar: f.marcada ? 'Sí' : 'No',
    })) },
    { nombre: 'Trabajos', filas: x.trabajos.map(f => ({
      Categoría: f.categoria, Trabajo: f.nombre, Unidad: f.unidad, Cargo: f.cargo.nombre,
      'Horas hoy': f.hoy?.hh ?? null, 'Horas nuevas': f.nuevo.hh, 'Ayudante hoy': f.hoy?.hhApoyo ?? null, 'Ayudante nuevas': f.nuevo.hhApoyo,
      'Precio hoy': f.antes?.precio ?? null, 'Precio nuevo': f.despues.precio, Piso: f.despues.piso, Equilibrio: f.despues.equilibrio,
      'Utilidad %': f.despues.utilidad === null ? null : Math.round(f.despues.utilidad * 1000) / 10,
      'Mercado mín.': f.nuevo.mercadoMin, 'Mercado máx.': f.nuevo.mercadoMax, Fuente: f.fuente ?? '',
      Estado: f.despues.rentabilidad ? RENTABILIDAD[f.despues.rentabilidad] : '',
      'Contra el mercado': f.despues.mercado ? MERCADO[f.despues.mercado] : 'Sin referencia', Aplicar: f.marcada ? 'Sí' : 'No',
    })) },
  ];
}
