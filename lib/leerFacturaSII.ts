/**
 * Lee el PDF de un documento emitido en el portal del SII (factura, exenta, boleta o nota de crédito)
 * para anotarlo sin escribirlo a mano. Sin IA: el PDF trae el texto, así que se ordena por su posición
 * en la hoja y se buscan los rótulos de siempre. Lo que no se encuentra queda en null (nunca se adivina)
 * y los montos solo se entregan si cuadran. Sin React ni Supabase (pruebas: tests/unit/leerFacturaSII.test.ts).
 */

import type { Desglose } from '@/lib/contabilidad';
import { fechaLeida, montoLeido } from '@/lib/leerDocumento';
import { limpiarRut, rutValido } from '@/lib/rut';
import { TIPOS_DOC, type TipoDoc } from '@/lib/facturacion';

/** Un trozo de texto del PDF: dónde parte (x), a qué altura (y, crece hacia arriba) y cuánto mide. */
export interface TrozoPdf { texto: string; x: number; y: number; ancho: number }
interface Linea { trozos: TrozoPdf[]; texto: string }

export interface FacturaLeida {
  /** null = no se reconoce (o es una guía, una nota de débito…). */
  tipo: TipoDoc | null;
  folio: string | null; fecha: string | null;
  emisorRut: string | null; receptorRut: string | null;
  /** El desglose, solo si cuadra. */
  montos: Desglose | null;
  /** El total, aunque el resto no se lea (las boletas suelen traer solo el total). */
  total: number | null;
}

const plano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

function unir(trozos: TrozoPdf[]): string {
  let s = '', fin = -Infinity;
  for (const t of trozos) {
    if (s && t.x - fin > 1) s += ' ';
    s += t.texto;
    fin = t.x + t.ancho;
  }
  return plano(s);
}

/** Los trozos de una página, en líneas de arriba abajo y cada una de izquierda a derecha. */
export function lineasDePagina(trozos: TrozoPdf[]): Linea[] {
  const filas: { y: number; trozos: TrozoPdf[] }[] = [];
  for (const t of [...trozos].filter(x => x.texto.trim()).sort((a, b) => b.y - a.y)) {
    const f = filas[filas.length - 1];
    if (f && f.y - t.y <= 3) f.trozos.push(t); else filas.push({ y: t.y, trozos: [t] });
  }
  return filas.map(f => { const o = f.trozos.sort((a, b) => a.x - b.x); return { trozos: o, texto: unir(o) }; });
}

const TITULOS: [RegExp, TipoDoc | null][] = [
  [/NOTA DE CREDITO/, 61], [/NOTA DE DEBITO|GUIA DE DESPACHO|FACTURA DE COMPRA|LIQUIDACION/, null],
  [/FACTURA (NO AFECTA O )?EXENTA/, 34], [/BOLETA (\S+ )?ELECTRONICA/, 39], [/FACTURA ELECTRONICA/, 33],
];
const FOLIO = /\bN(?:RO|UMERO|O)?\s?[°º.]{0,2}\s?:?\s?(\d[\d.]{0,12})(?![\d-])/g;
const NUM = '(\\d{1,3}(?:\\.\\d{3})+|\\d+)(?![\\d.]*\\s?%|[\\d,])';
const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];

/** El folio del recuadro: bajo el título y en su misma columna (al lado puede ir la dirección, «N° 45»). */
function buscarFolio(lineas: Linea[], i: number, re: RegExp): string | null {
  const inicio = lineas[i].trozos.find(t => re.test(plano(t.texto)));
  const en = (texto: string) => { const m = [...texto.matchAll(FOLIO)].pop(); return m ? m[1].replace(/\./g, '') : null; };
  for (const l of lineas.slice(i, i + 5)) {
    const f = en(inicio ? unir(l.trozos.filter(t => t.x >= inicio.x - 2)) : l.texto);
    if (f && /^\d{1,10}$/.test(f)) return f;
  }
  return null;
}

function buscarFecha(texto: string): string | null {
  const una = (s: string) => {
    const m = s.match(/^\s?(\d{1,2}) DE ([A-Z]+) DEL? (\d{4})/);
    if (m && MESES.includes(m[2])) return fechaLeida(`${m[1]}-${MESES.indexOf(m[2]) + 1}-${m[3]}`);
    return fechaLeida(s);
  };
  const m = /FECHA(?: DE)?(?: EMISION)?\s?:?\s?(?=\d)/g;
  for (const x of texto.matchAll(m)) { const f = una(texto.slice(x.index + x[0].length)); if (f) return f; }
  for (const x of texto.matchAll(/\b\d{1,2} DE [A-Z]+ DEL? \d{4}/g)) { const f = una(x[0]); if (f) return f; }
  return null;
}

function buscarMontos(lineas: Linea[], tipo: TipoDoc | null): { montos: Desglose | null; total: number | null } {
  // De abajo hacia arriba: los totales van al pie, y el detalle también puede hablar de «total».
  const todos = (rotulo: string) => {
    const re = new RegExp(`${rotulo}\\s?:?\\s?\\$?\\s?${NUM}`, 'g');
    return lineas.flatMap(l => [...l.texto.matchAll(re)].map(m => montoLeido(m[1]))).filter(v => v > 0).reverse();
  };
  const totales = todos('(?<!SUB ?)\\bTOTAL');
  const netos = [...todos('\\bNETO'), 0], exentos = [...todos('\\bEXENTO'), 0], ivas = [...todos('\\bI\\.?\\s?V\\.?\\s?A\\.?\\s?(?:\\(?\\s?19\\s?%\\s?\\)?)?'), 0];
  for (const total of totales) for (const neto of netos) for (const iva of ivas) for (const exento of exentos) {
    if (neto + iva + exento !== total || Math.abs(iva - neto * 0.19) > 2) continue;
    if ((tipo === 33 && !neto) || (tipo === 34 && neto)) continue;
    return { montos: { neto, exento, iva, total }, total };
  }
  const total = totales[0] ?? null;
  return { montos: tipo === 34 && total ? { neto: 0, exento: total, iva: 0, total } : null, total };
}

export function leerFacturaSII(paginas: TrozoPdf[][]): FacturaLeida {
  const lineas = paginas.flatMap(lineasDePagina);
  let tipo: TipoDoc | null = null, folio: string | null = null;
  // El primer título de la hoja manda: más abajo, una nota de crédito nombra la factura que corrige.
  for (let i = 0; i < lineas.length; i++) {
    const t = TITULOS.find(([re]) => re.test(lineas[i].texto));
    if (!t) continue;
    tipo = t[1];
    if (tipo) folio = buscarFolio(lineas, i, t[0]);
    break;
  }
  const texto = lineas.map(l => l.texto).join('\n');
  const ruts = [...texto.matchAll(/\b(\d{1,2}(?:\.?\d{3}){2})\s?-\s?([\dK])(?![\dK])/g)].map(m => limpiarRut(m[0])).filter(rutValido);
  const emisorRut = ruts[0] ?? null;
  return {
    tipo, folio, fecha: buscarFecha(texto), emisorRut, receptorRut: ruts.find(r => r !== emisorRut) ?? null,
    ...buscarMontos(lineas, tipo),
  };
}

export interface Revision {
  /** No es el documento que se está anotando: no se puede guardar con este PDF. */
  error: string | null;
  /** Para mirar antes de guardar. */
  avisos: string[];
  /** Los montos difieren de verdad (no por redondeo): se confirma antes de guardar. */
  otroMonto: boolean;
}

/** Compara lo leído con lo que se está anotando. */
export function revisarFactura(l: FacturaLeida, o: { tipo: TipoDoc; total: number; clienteRut?: string | null; empresas: string[] }): Revision {
  const r: Revision = { error: null, avisos: [], otroMonto: false };
  const propios = o.empresas.map(limpiarRut).filter(rutValido);
  if (l.tipo && l.tipo !== o.tipo) {
    r.error = `Este PDF es una ${TIPOS_DOC[l.tipo].nombre.toLowerCase()}, y estás anotando una ${TIPOS_DOC[o.tipo].nombre.toLowerCase()}.`;
  } else if (l.emisorRut && propios.length && !propios.includes(l.emisorRut)) {
    r.error = 'Este PDF no lo emitió tu empresa: el RUT de quien emite es otro.';
  }
  const cliente = limpiarRut(o.clienteRut || '');
  if (o.tipo !== 39 && l.receptorRut && rutValido(cliente) && l.receptorRut !== cliente) r.avisos.push('El RUT del cliente en el PDF no es el de este trabajo.');
  const faltan = [!l.tipo && 'el tipo de documento', !l.folio && 'el N°', !l.fecha && 'la fecha', !l.total && 'el total'].filter(Boolean);
  if (faltan.length) r.avisos.push(`No se pudo leer ${faltan.join(', ')}: revísalo a mano.`);
  if (l.total && !l.montos && o.tipo !== 39) r.avisos.push('El neto y el IVA del PDF no se pudieron leer: se usa el desglose del trabajo.');
  r.otroMonto = l.total !== null && Math.abs(l.total - o.total) > 2;
  return r;
}
