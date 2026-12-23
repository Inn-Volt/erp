/**
 * Finanzas (fase 41): lo que entra, lo que sale y los impuestos de cada mes, juntando lo que ya se
 * anota en otras partes (abonos, facturas, compras, gastos rendidos, externos, fichas de sueldo y gastos
 * fijos) con los pagos y los planes de `movimientos_empresa`. Nada se escribe dos veces.
 *
 * Cada cosa cuenta en el mes al que corresponde, esté pagada o no: así el mes dice cuánto queda de verdad
 * cuando se pague todo. Lo que se espera (sueldos, Previred, gastos fijos, F29) sale solo; al registrar el
 * pago, lo pagado toma el lugar de lo esperado.
 *
 *   Entra            los abonos del mes + las ventas previstas + los aportes de los socios.
 *   Sale             compras, gastos, externos, gastos fijos, sueldos, bonos, Previred y retiros.
 *   SII del mes      IVA (ventas − compras con factura − remanente anterior) + PPM + retenciones (F29).
 *                    El IVA de las ventas sale de las facturas emitidas más lo cobrado que falta facturar;
 *                    sin la facturación activa, de los abonos. Una factura emitida antes de cobrar paga todo
 *                    su IVA en su mes: lo que llegue después ya no suma IVA.
 *   Resultado        lo que entra − lo que sale, todo sin IVA. Es la base del impuesto anual: el régimen
 *                    Pro Pyme (14 D N°3) paga por lo cobrado menos lo pagado, y lo comprado se rebaja entero.
 *   Impuesto anual   tasa × resultado acumulado del año − los PPM ya pagados. Se reserva mes a mes: un mes
 *                    con pérdida devuelve parte de lo reservado.
 *   Queda            Entra − Sale − SII − la reserva del impuesto anual.
 *   Disponible       lo que venía del mes anterior + lo que queda: pasa al mes siguiente.
 *
 * Es una estimación para manejar la empresa: los impuestos los confirma el contador.
 * Sin React ni Supabase (pruebas: tests/unit/finanzasMes.test.ts).
 */

import { f29Estimado } from '@/lib/contabilidad';
import { enlaceTrabajo } from '@/lib/enlaces';
import { estadoFacturacion, signoDoc, type DocVenta } from '@/lib/facturacion';
import { tipoDia } from '@/lib/feriados';
import { descuentos, type JornadaInterno } from '@/lib/manoObra';
import { finDeMes, mesDe, moverMes, nombreMes } from '@/lib/meses';
import { liquidar, normalizarEntrada, type EntradaRemuneracion, type ParametrosRemuneraciones } from '@/lib/remuneraciones';
import { sumarDias } from '@/utils';

export type TipoMov = 'sueldo' | 'bono' | 'previred' | 'impuesto' | 'renta' | 'gasto_fijo' | 'otro' | 'retiro' | 'aporte' | 'venta' | 'compra';
export const NOMBRE_TIPO: Record<TipoMov, string> = {
  sueldo: 'Sueldo', bono: 'Bono', previred: 'Previred', impuesto: 'Impuestos del mes (F29)', renta: 'Impuesto anual (renta)', gasto_fijo: 'Gasto fijo',
  otro: 'Otro pago', retiro: 'Retiro de socio', aporte: 'Aporte de socio', venta: 'Va a entrar', compra: 'Compra',
};

export interface Movimiento {
  id: string; tipo: TipoMov; estado: 'hecho' | 'previsto';
  /** El primer día del mes al que corresponde. */
  periodo: string; fecha: string | null; monto: number;
  /** Venta o compra prevista con factura. */
  con_iva: boolean;
  /** Con esto queda pagado el mes (false = es una parte y el resto sigue por pagar). */
  completo: boolean;
  concepto: string | null; trabajador_id: string | null; cotizacion_id: string | null; compra_id: string | null; nota: string | null;
}
export type MovimientoNuevo = Omit<Movimiento, 'id'>;

export interface PersonaFin {
  id: string; nombre: string; activa: boolean;
  /** Desde qué mes se espera su sueldo. */
  desde: string;
  /** Lo que recibe, lo que va a Previred (sus descuentos y los aportes de la empresa) y su impuesto único. */
  liquido: number; previred: number; impuesto: number;
}
export interface DatosFinanzas {
  hoy: string;
  ajustes: {
    ppmPct: number; tasaRentaPct: number;
    /** El primer mes que se cuenta («2026-12») y, dentro de él, el primer día (fase 42). */
    desde: string; dia: string;
    /** El mes en que parten los sueldos y los gastos fijos: antes solo cuenta lo que se registre (fase 42). */
    fijosDesde: string;
    /** Los trabajos (cotizaciones) que no entran en las cuentas (fase 42). */
    fuera: string[];
  };
  /** La facturación por abono está activa: el IVA sale de los documentos emitidos. */
  porDocumentos: boolean;
  abonos: { id: string; cotizacion_id: string; fecha: string; monto: number; ivaRatio: number; nombre: string; detalle: string }[];
  documentos: (Pick<DocVenta, 'tipo' | 'fecha' | 'neto' | 'exento' | 'iva' | 'total'> & { cotizacion_id: string | null })[];
  /** `signo`: −1 la nota de crédito. `credito`: su IVA se descuenta. */
  compras: { id: string; cotizacion_id: string | null; fecha: string; nombre: string; detalle: string; neto: number; iva: number; total: number; signo: 1 | -1; credito: boolean; pagada: boolean; vencimiento: string | null }[];
  gastos: { id: string; cotizacion_id: string | null; fecha: string; monto: number }[];
  /** Mano de obra externa: lo que recibe cada uno y lo que se retiene para el SII. */
  externos: { id: string; cotizacion_id: string | null; fecha: string; nombre: string; liquido: number; retencion: number; pagado: boolean }[];
  personas: PersonaFin[];
  fijos: { nombre: string; monto: number; desde?: string }[];
  movimientos: Movimiento[];
}

export type GrupoFila = 'entra' | 'gastos' | 'sueldos' | 'sii' | 'socios' | 'renta';
export interface FilaMes {
  clave: string; grupo: GrupoFila; nombre: string; origen: string;
  neto: number; iva: number; total: number;
  /** listo = ya se movió la plata · pendiente = falta pagarlo · previsto = es un plan. */
  estado: 'listo' | 'pendiente' | 'previsto';
  fecha: string | null; vence: string | null;
  /** El pago o el plan que se puede corregir. */
  mov?: Movimiento;
  /** Lo que falta pagar, listo para registrarlo. */
  pagar?: Pick<Movimiento, 'tipo' | 'concepto' | 'trabajador_id' | 'monto'>;
  href?: string;
}

export interface MesFinanzas {
  mes: string; filas: FilaMes[];
  entra: { total: number; neto: number; iva: number }; aportes: number;
  gastos: { total: number; neto: number; iva: number };
  sueldos: { liquidos: number; previred: number; total: number };
  retiros: number;
  /** Todo lo que sale de la cuenta, sin los impuestos. */
  sale: number;
  sii: {
    debito: number; credito: number; remanenteAnterior: number; ivaAPagar: number; remanente: number; ppm: number; retenciones: number;
    total: number; vence: string; pagado: boolean;
    /** Lo cobrado que todavía no tiene factura (su IVA ya está contado). */
    sinFactura: number;
    /** Lo ya facturado que el cliente todavía no paga, y su IVA (que se declara igual). Solo en el mes de hoy. */
    porCobrar: { total: number; iva: number };
  };
  /** Lo que se gana en el mes, sin IVA y antes del impuesto anual. */
  resultado: number;
  /** Lo que se guarda (o se libera, si es negativo) este mes para el impuesto anual. */
  reserva: number;
  /** El año hasta este mes: la declaración de abril. */
  anual: { resultado: number; impuesto: number; ppm: number; porPagar: number };
  queda: number;
  /** Lo que venía del mes anterior y lo que pasa al siguiente (anterior + queda). */
  anterior: number; disponible: number;
  /** Lo reservado en años anteriores para su impuesto anual, mientras no se paga. */
  apartado: number;
  /** Gastos rendidos que son la misma compra ya ingresada: se cuentan una vez. */
  repetidos: { cuantos: number; total: number };
}

const n = (v: unknown) => Math.round(Number(v) || 0);
const suma = <T>(l: T[], f: (x: T) => number) => l.reduce((s, x) => s + f(x), 0);
const diasEntre = (a: string, b: string) => Math.abs(Date.parse(`${a.slice(0, 10)}T00:00:00Z`) - Date.parse(`${b.slice(0, 10)}T00:00:00Z`)) / 86400000;

/** Previred en línea: el día 13 del mes siguiente, aunque sea feriado o fin de semana. */
export const vencePrevired = (mes: string) => `${moverMes(mes, 1)}-13`;
/** El F29 de quien factura electrónico y paga en línea: el día 20 del mes siguiente, o el primer día hábil después. */
export function venceF29(mes: string): string {
  let d = 20;
  const dia = () => `${moverMes(mes, 1)}-${d}`;
  while (tipoDia(dia()).tipo !== 'laboral') d++;
  return dia();
}

/** El sueldo de una ficha como sale de la cuenta (sin la provisión de la indemnización, que no se paga cada mes). */
export function sueldoDeFicha(t: JornadaInterno & { remuneracion?: EntradaRemuneracion | null }, p: ParametrosRemuneraciones): Pick<PersonaFin, 'liquido' | 'previred' | 'impuesto'> {
  if (t.remuneracion) {
    const l = liquidar(normalizarEntrada(t.remuneracion), p);
    return {
      liquido: l.liquido_a_pago + l.otros_descuentos,
      previred: l.afp + l.salud + l.cesantia + l.cotizacion_empleador + l.cesantia_empleador + l.mutual - l.asignacion_familiar,
      impuesto: l.impuesto,
    };
  }
  const d = descuentos(t);
  return {
    liquido: n(t.sueldo_liquido) + n((Number(t.colacion_dia) + Number(t.movilizacion_dia)) * Number(t.dias_mes)),
    previred: d.afp + d.salud + d.cesantia + d.otros + n((d.bruto * Number(t.aportes_pct)) / 100),
    impuesto: 0,
  };
}

/** El mes en que cuenta: un plan que no se cumplió pasa solo al mes de hoy. */
export const mesDelMovimiento = (m: Pick<Movimiento, 'estado' | 'periodo'>, hoy: string) => {
  const mes = mesDe(m.periodo);
  return m.estado === 'previsto' && mes < mesDe(hoy) ? mesDe(hoy) : mes;
};
/** Neto e IVA de un monto que viene con factura. */
export const conFactura = (total: number) => { const neto = Math.round(total / 1.19); return { neto, iva: Math.round(total) - neto }; };

/** Solo lo que se cuenta: desde el día en que parte la cuenta y sin los trabajos que quedan fuera. */
export function loQueCuenta(d: DatosFinanzas): DatosFinanzas {
  const fuera = new Set(d.ajustes.fuera);
  const cuenta = (x: { fecha: string; cotizacion_id: string | null }) => x.fecha.slice(0, 10) >= d.ajustes.dia && !(x.cotizacion_id && fuera.has(x.cotizacion_id));
  // La factura de un gasto fijo registrado a mano cuenta siempre: alguien dijo que va.
  const registradas = new Set(d.movimientos.map(m => m.compra_id));
  return { ...d, abonos: d.abonos.filter(cuenta), documentos: d.documentos.filter(cuenta), compras: d.compras.filter(c => cuenta(c) || registradas.has(c.id)),
    gastos: d.gastos.filter(cuenta), externos: d.externos.filter(cuenta) };
}

/** De cada venta planificada, cuánto está ya facturado (la factura se emitió antes de cobrar): eso no suma IVA de nuevo. */
function yaFacturado(d: DatosFinanzas): Map<string, number> {
  const cubierto = new Map<string, number>(), libre = new Map<string, number>();
  if (!d.porDocumentos) return cubierto;
  for (const m of d.movimientos.filter(x => x.tipo === 'venta' && x.cotizacion_id).sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''))) {
    const id = m.cotizacion_id!;
    const queda = libre.get(id) ?? estadoFacturacion(d.abonos.filter(a => a.cotizacion_id === id), d.documentos.filter(x => x.cotizacion_id === id), mesDe(d.hoy)).adelantado;
    const usa = Math.min(queda, m.monto);
    cubierto.set(m.id, usa); libre.set(id, queda - usa);
  }
  return cubierto;
}

/** Los meses desde que se lleva la cuenta hasta `hasta` (o el actual), en orden: cada uno sigue del anterior. */
export function mesesFinanzas(datos: DatosFinanzas, hasta: string): MesFinanzas[] {
  const d = loQueCuenta(datos), actual = mesDe(d.hoy), { desde } = d.ajustes;
  const facturado = yaFacturado(d), porMes = new Map<string, Movimiento[]>();
  for (const m of d.movimientos) { const k = mesDelMovimiento(m, d.hoy); porMes.set(k, [...(porMes.get(k) || []), m]); }

  const meses: MesFinanzas[] = [];
  for (let mes = desde; mes <= hasta; mes = moverMes(mes, 1)) {
    const antes = meses[meses.length - 1];
    meses.push(calcularMes({ d, mes, actual, movs: porMes.get(mes) || [], antes, facturado }));
  }
  return meses;
}

function calcularMes({ d, mes, actual, movs, antes, facturado }: {
  d: DatosFinanzas; mes: string; actual: string; movs: Movimiento[]; antes?: MesFinanzas; facturado: Map<string, number>;
}): MesFinanzas {
  const { abonos, documentos } = d, conFijos = mes >= d.ajustes.fijosDesde;
  const filas: FilaMes[] = [];
  const del = <T extends { fecha: string }>(l: T[]) => l.filter(x => mesDe(x.fecha) === mes);
  const pon = (f: Omit<FilaMes, 'neto' | 'iva' | 'fecha' | 'vence'> & Partial<Pick<FilaMes, 'neto' | 'iva' | 'fecha' | 'vence'>>) =>
    filas.push({ iva: 0, fecha: null, vence: null, ...f, neto: f.neto ?? f.total - (f.iva ?? 0) });
  const deTipo = (...t: TipoMov[]) => movs.filter(m => t.includes(m.tipo));
  const finMes = finDeMes(mes);
  const plan = (m: Movimiento) => ({ mov: m, estado: 'previsto' as const, fecha: m.fecha, origen: m.fecha && m.fecha < d.hoy ? 'Planificado: ya pasó la fecha' : 'Planificado' });

  /** Lo que se espera pagar y lo ya pagado de eso: las filas de cada pago más lo que falta. Devuelve cuánto es en total. */
  const esperado = (o: { clave: string; grupo: GrupoFila; tipo: TipoMov; nombre: string; origen: string; monto: number; vence: string; concepto?: string; trabajador_id?: string; pagos: Movimiento[]; aunqueCero?: boolean }) => {
    const { pagos } = o, pagado = suma(pagos, p => p.monto);
    for (const p of pagos) {
      // El que llegó con factura ya está en Compras: aquí solo deja de estar por pagar.
      if (p.compra_id) continue;
      pon({ clave: p.id, grupo: o.grupo, nombre: o.nombre, origen: p.monto === 0 ? 'No va este mes' : o.origen, total: p.monto, estado: 'listo', fecha: p.fecha, mov: p });
    }
    const falta = pagos.some(p => p.completo) ? 0 : Math.max(o.monto - pagado, 0);
    if (falta > 0 || (o.aunqueCero && !pagos.length)) {
      pon({ clave: o.clave, grupo: o.grupo, nombre: pagado > 0 ? `${o.nombre} (lo que falta)` : o.nombre, origen: o.origen, total: falta, estado: 'pendiente', vence: o.vence,
        pagar: { tipo: o.tipo, concepto: o.concepto ?? null, trabajador_id: o.trabajador_id ?? null, monto: falta } });
    }
    return pagado + falta;
  };

  // ── Lo que entra ──
  for (const a of del(abonos)) {
    pon({ clave: `abono-${a.id}`, grupo: 'entra', nombre: a.nombre, origen: a.detalle, total: n(a.monto), iva: n(a.monto * a.ivaRatio), estado: 'listo', fecha: a.fecha, href: enlaceTrabajo(a.cotizacion_id, 'cobranza') });
  }
  for (const m of deTipo('venta')) {
    const p = plan(m);
    pon({ ...p, clave: m.id, grupo: 'entra', nombre: m.concepto || 'Venta', origen: facturado.get(m.id) ? `${p.origen} · ya facturado` : p.origen, total: m.monto, iva: m.con_iva ? conFactura(m.monto).iva : 0 });
  }
  for (const m of deTipo('aporte', 'retiro')) {
    pon({ clave: m.id, grupo: 'socios', nombre: `${NOMBRE_TIPO[m.tipo]}: ${m.concepto}`, origen: m.nota || 'Socios', total: m.monto, estado: 'listo', fecha: m.fecha, mov: m, ...(m.estado === 'previsto' ? plan(m) : {}) });
  }

  // ── Compras y gastos ──
  const compras = del(d.compras);
  for (const c of compras) {
    const fijo = movs.find(m => m.compra_id === c.id);
    pon({ clave: `compra-${c.id}`, grupo: 'gastos', nombre: c.nombre, origen: fijo ? `Gasto fijo: ${fijo.concepto} · ${c.detalle}` : c.detalle, mov: fijo, total: c.signo * n(c.total), iva: c.credito ? c.signo * n(c.iva) : 0,
      estado: c.pagada || c.signo < 0 ? 'listo' : 'pendiente', fecha: c.fecha, vence: c.pagada ? null : c.vencimiento, href: '/compras' });
  }
  for (const m of deTipo('compra')) pon({ ...plan(m), clave: m.id, grupo: 'gastos', nombre: m.concepto || 'Compra', total: m.monto, iva: m.con_iva ? conFactura(m.monto).iva : 0 });
  for (const f of d.fijos) {
    const pagos = deTipo('gasto_fijo').filter(m => m.concepto === f.nombre);
    esperado({ clave: `fijo-${f.nombre}`, grupo: 'gastos', tipo: 'gasto_fijo', nombre: f.nombre, origen: 'Gasto fijo', monto: conFijos && (f.desde || '') <= mes ? n(f.monto) : 0, vence: finMes, concepto: f.nombre, pagos });
  }
  // Un gasto fijo que se pagó y después se quitó de la lista (o cambió de nombre) sigue contando en su mes.
  for (const m of deTipo('gasto_fijo').filter(x => !x.compra_id && !d.fijos.some(f => f.nombre === x.concepto))) {
    pon({ clave: m.id, grupo: 'gastos', nombre: m.concepto || 'Gasto fijo', origen: 'Gasto fijo', total: m.monto, estado: 'listo', fecha: m.fecha, mov: m });
  }
  for (const m of deTipo('otro')) pon({ clave: m.id, grupo: 'gastos', nombre: m.concepto || 'Otro pago', origen: 'Otro pago', total: m.monto, estado: 'listo', fecha: m.fecha, mov: m, ...(m.estado === 'previsto' ? plan(m) : {}) });
  const externos = del(d.externos);
  for (const e of externos) pon({ clave: `externo-${e.id}`, grupo: 'gastos', nombre: e.nombre, origen: e.retencion > 0 ? 'Externo con boleta (la retención va al SII)' : 'Externo', total: n(e.liquido), estado: e.pagado ? 'listo' : 'pendiente', fecha: e.fecha });
  // El gasto rendido que además se ingresó como compra (para recuperar el IVA) es el mismo: cuenta la compra.
  const libres = [...compras];
  const propios: DatosFinanzas['gastos'] = [], repetidos: DatosFinanzas['gastos'] = [];
  for (const g of del(d.gastos)) {
    const i = libres.findIndex(c => c.signo > 0 && n(c.total) === n(g.monto) && diasEntre(c.fecha, g.fecha) <= 3);
    if (i < 0) propios.push(g); else { libres.splice(i, 1); repetidos.push(g); }
  }
  if (propios.length) pon({ clave: 'rendidos', grupo: 'gastos', nombre: `Gastos rendidos (${propios.length})`, origen: 'Rendido por el equipo', total: suma(propios, g => n(g.monto)), estado: 'listo', href: '/gastos' });

  // ── Sueldos, bonos y Previred ──
  let liquidos = 0, previredEsperado = 0, retenciones = suma(externos, e => n(e.retencion));
  for (const p of d.personas) {
    const pagos = deTipo('sueldo').filter(m => m.trabajador_id === p.id);
    const bonos = deTipo('bono').filter(m => m.trabajador_id === p.id);
    const seEspera = conFijos && p.activa && p.desde <= mes;
    const sueldo = esperado({ clave: `sueldo-${p.id}`, grupo: 'sueldos', tipo: 'sueldo', nombre: p.nombre, origen: 'Sueldo líquido', monto: seEspera ? p.liquido : 0, vence: finMes, concepto: p.nombre, trabajador_id: p.id, pagos });
    liquidos += sueldo;
    // Las cotizaciones y el impuesto van en proporción a lo que se le paga (los bonos también son imponibles).
    const parte = p.liquido > 0 ? (sueldo + suma(bonos, b => b.monto)) / p.liquido : 0;
    previredEsperado += p.previred * parte;
    retenciones += p.impuesto * parte;
  }
  for (const m of [...deTipo('bono'), ...deTipo('sueldo').filter(x => !d.personas.some(p => p.id === x.trabajador_id))]) {
    liquidos += m.monto;
    pon({ clave: m.id, grupo: 'sueldos', nombre: m.concepto || '', origen: NOMBRE_TIPO[m.tipo], total: m.monto, estado: 'listo', fecha: m.fecha, mov: m, ...(m.estado === 'previsto' ? { ...plan(m), origen: 'Bono planificado' } : {}) });
  }
  const previred = esperado({ clave: 'previred', grupo: 'sueldos', tipo: 'previred', nombre: 'Previred', origen: 'AFP, salud, cesantía y aportes de la empresa', monto: n(previredEsperado), vence: vencePrevired(mes), pagos: deTipo('previred') });

  // ── Totales ──
  const totales = (g: GrupoFila) => { const l = filas.filter(f => f.grupo === g); return { total: suma(l, f => f.total), neto: suma(l, f => f.neto), iva: suma(l, f => f.iva) }; };
  const entra = totales('entra'), gastos = totales('gastos');
  const aportes = suma(deTipo('aporte'), m => m.monto), retiros = suma(deTipo('retiro'), m => m.monto);

  // ── El SII del mes ──
  let ventasIva = entra.iva, ventasNetas = entra.neto, sinFactura = 0;
  const porCobrar = { total: 0, iva: 0 };
  if (d.porDocumentos) {
    // De lo planificado, solo lo que falta facturar.
    const previstas = filas.filter(f => f.grupo === 'entra' && f.estado === 'previsto').map(f => {
      const parte = f.total > 0 ? 1 - (facturado.get(f.clave) || 0) / f.total : 1;
      return { iva: n(f.iva * parte), neto: n(f.neto * parte) };
    });
    const docs = del(documentos);
    ventasIva = suma(previstas, f => f.iva) + suma(docs, x => signoDoc(x.tipo) * n(x.iva));
    ventasNetas = suma(previstas, f => f.neto) + suma(docs, x => signoDoc(x.tipo) * (n(x.neto) + n(x.exento)));
    // Lo cobrado sin factura (de este mes o de antes) se factura ahora: su IVA cae en el mes de hoy.
    if (mes === actual) {
      for (const id of new Set([...abonos, ...documentos].map(a => a.cotizacion_id))) {
        if (!id) continue;
        const suyos = abonos.filter(a => a.cotizacion_id === id && mesDe(a.fecha) <= actual), suyas = documentos.filter(x => x.cotizacion_id === id);
        const { pendiente, adelantado } = estadoFacturacion(suyos, suyas, actual);
        const iva = n(pendiente * (suyos[0]?.ivaRatio || 0));
        sinFactura += pendiente; ventasIva += iva; ventasNetas += pendiente - iva;
        const emitido = suma(suyas, x => signoDoc(x.tipo) * n(x.total));
        if (adelantado > 0) { porCobrar.total += adelantado; porCobrar.iva += n((adelantado * suma(suyas, x => signoDoc(x.tipo) * n(x.iva))) / emitido); }
      }
    }
  }
  const remanenteAnterior = antes?.sii.remanente || 0;
  const f29 = f29Estimado({ debito: ventasIva, credito: gastos.iva, ventasNetas, ppmPct: d.ajustes.ppmPct, retenciones, remanenteAnterior });
  const pagosF29 = deTipo('impuesto');
  const sii = esperado({ clave: 'f29', grupo: 'sii', tipo: 'impuesto', nombre: 'F29: IVA, PPM y retenciones', origen: f29.total > 0 ? 'Impuestos del mes' : 'Sin pago, pero hay que declararlo igual',
    monto: f29.total, vence: venceF29(mes), pagos: pagosF29, aunqueCero: true });
  // El impuesto anual se paga con lo que se reservó durante el año anterior: solo baja (o sube) lo que queda la diferencia.
  const rentas = deTipo('renta');
  for (const m of rentas) pon({ clave: m.id, grupo: 'renta', nombre: 'Impuesto anual', origen: 'Sale de lo reservado el año anterior', total: m.monto, estado: 'listo', fecha: m.fecha, mov: m });

  // ── Resultado, impuesto anual y lo que queda ──
  const resultado = entra.neto - gastos.neto - liquidos - previred - n(retenciones);
  const mismoAno = antes?.mes.slice(0, 4) === mes.slice(0, 4) ? antes.anual : null;
  const delAno = { resultado: (mismoAno?.resultado || 0) + resultado, ppm: (mismoAno?.ppm || 0) + f29.ppm };
  const impuesto = n((Math.max(delAno.resultado, 0) * d.ajustes.tasaRentaPct) / 100);
  const porPagar = Math.max(impuesto - delAno.ppm, 0);
  const reserva = porPagar - (mismoAno?.porPagar || 0);
  const guardado = antes ? antes.apartado + (mismoAno ? 0 : antes.anual.porPagar) : 0;
  const diferenciaRenta = rentas.length ? guardado - suma(rentas, m => m.monto) : 0;
  const sale = gastos.total + liquidos + previred + retiros;
  const queda = entra.total + aportes - sale - sii - reserva + diferenciaRenta, anterior = antes?.disponible || 0;
  return {
    mes, filas, entra, aportes, gastos, sueldos: { liquidos, previred, total: liquidos + previred }, retiros, sale,
    sii: { debito: f29.debito, credito: f29.credito, remanenteAnterior, ivaAPagar: f29.ivaAPagar, remanente: f29.remanente, ppm: f29.ppm, retenciones: f29.retenciones,
      total: sii, vence: venceF29(mes), pagado: pagosF29.some(p => p.completo), sinFactura, porCobrar },
    resultado, reserva, anual: { ...delAno, impuesto, porPagar },
    queda, anterior, disponible: anterior + queda, apartado: rentas.length ? 0 : guardado,
    repetidos: { cuantos: repetidos.length, total: suma(repetidos, g => n(g.monto)) },
  };
}

export interface Vencimiento { tipo: 'previred' | 'impuesto'; mes: string; vence: string }
/** Desde cuántos días antes se avisa en el Inicio. */
const DIAS_AVISO = 5;
/** Lo de los meses ya cerrados (hasta tres atrás) que vence pronto o ya venció y no está pagado. */
export function vencimientosPendientes({ hoy, desde, fijosDesde, pagados, conSueldos }: { hoy: string; desde: string; fijosDesde: string; pagados: Pick<Movimiento, 'tipo' | 'periodo'>[]; conSueldos: boolean }): Vencimiento[] {
  const primero = moverMes(mesDe(hoy), -3), lista: Vencimiento[] = [];
  for (let mes = desde > primero ? desde : primero; mes < mesDe(hoy); mes = moverMes(mes, 1)) {
    for (const v of [{ tipo: 'previred' as const, mes, vence: vencePrevired(mes) }, { tipo: 'impuesto' as const, mes, vence: venceF29(mes) }]) {
      if (v.tipo === 'previred' && (!conSueldos || mes < fijosDesde)) continue;
      if (sumarDias(v.vence, -DIAS_AVISO) <= hoy && !pagados.some(p => p.tipo === v.tipo && mesDe(p.periodo) === mes)) lista.push(v);
    }
  }
  return lista;
}

/** Las hojas del Excel para el contador: el resumen (un mes por columna) y cada movimiento. */
export function hojasFinanzas(meses: MesFinanzas[], ajustes: DatosFinanzas['ajustes']): { nombre: string; filas: Record<string, unknown>[] }[] {
  const conceptos: [string, (m: MesFinanzas) => number][] = [
    ['Ventas sin IVA', m => m.entra.neto], ['Compras y gastos sin IVA', m => m.gastos.neto], ['Sueldos y bonos líquidos', m => m.sueldos.liquidos],
    ['Previred', m => m.sueldos.previred], ['Retenciones (impuesto único y honorarios)', m => m.sii.retenciones], ['Resultado antes del impuesto anual', m => m.resultado],
    ['IVA débito (ventas)', m => m.sii.debito], ['IVA crédito (compras)', m => m.sii.credito], ['Remanente del mes anterior', m => m.sii.remanenteAnterior],
    ['IVA a pagar', m => m.sii.ivaAPagar], ['Remanente para el mes siguiente', m => m.sii.remanente], [`PPM (${String(ajustes.ppmPct).replace('.', ',')} %)`, m => m.sii.ppm],
    ['Total del F29', m => m.sii.total], [`Reserva del impuesto anual (${String(ajustes.tasaRentaPct).replace('.', ',')} %)`, m => m.reserva],
    ['Aportes de los socios', m => m.aportes], ['Retiros de los socios', m => m.retiros], ['Queda del mes', m => m.queda],
    ['Viene del mes anterior', m => m.anterior], ['Disponible: pasa al mes siguiente', m => m.disponible],
  ];
  // Lo que pasa de un mes a otro: sumarlo no dice nada.
  const seArrastra = /^(Remanente|Viene|Disponible)/;
  const estados = { listo: 'Listo', pendiente: 'Por pagar', previsto: 'Planificado' };
  const grupos: Record<GrupoFila, string> = { entra: 'Entra', gastos: 'Compras y gastos', sueldos: 'Sueldos y Previred', sii: 'Impuestos del mes', socios: 'Socios', renta: 'Impuesto anual' };
  return [
    { nombre: 'Resumen', filas: conceptos.map(([Concepto, f]) => ({ Concepto, ...Object.fromEntries(meses.map(m => [nombreMes(m.mes), f(m)])),
      ...(meses.length > 1 ? { Total: seArrastra.test(Concepto) ? '' : suma(meses, f) } : {}) })) },
    { nombre: 'Movimientos', filas: meses.flatMap(m => m.filas.map(f => ({ Mes: nombreMes(m.mes), Fecha: f.fecha || '', Vence: f.vence || '', Tipo: grupos[f.grupo], Detalle: f.nombre, Origen: f.origen,
      Neto: f.neto, IVA: f.iva, Total: f.total, Estado: estados[f.estado] }))) },
  ];
}
