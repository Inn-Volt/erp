/**
 * La propuesta de visita técnica: un documento único que se escribe una vez y se manda a quien la pide.
 * No es una cotización: no lleva N° ni cliente, y no queda en la lista de cotizaciones.
 * El texto se guarda con el diseño de los PDF (ajustes_cotizacion.pdf_diseno.propuesta_visita); cada
 * envío guarda su copia y su enlace en propuestas_visita (fase 39), para aceptarla y firmarla en línea.
 */

import { enPesos, formatMonto, qm } from '@/lib/cotizador/calculo';
import { IVA, type Moneda } from '@/lib/cotizador/tipos';
import { rutValido } from '@/lib/rut';
import { formatDate, sumarDias } from '@/utils';

/** `neto` en la moneda de la propuesta. Vacío: todavía no tiene valor. 0: la visita no se cobra. */
export interface ValorVisita { id: string; nombre: string; detalle: string; neto: number | null }

export interface PropuestaVisita {
  titulo: string;
  introduccion: string;
  lugar: string;
  duracion: string;
  horario: string;
  entrega: string;
  moneda: Moneda;
  valores: ValorVisita[];
  /** Quien contrata el trabajo no paga la visita: se le descuenta. */
  se_descuenta: boolean;
  forma_pago: string;
  /** Una cosa por línea, como lo que no incluye y las condiciones. */
  incluye: string;
  no_incluye: string;
  condiciones: string;
  /** Lleva «Importante» y las aclaraciones y garantías de Ajustes de cotización. */
  con_aclaraciones: boolean;
  /** Días que vale desde que se manda (0 = sin fecha). */
  dias_validez: number;
  /** Lo que acompaña al PDF en WhatsApp o en el correo. */
  mensaje: string;
}

export const DIAS_VALIDEZ_MAX = 365;

/** Con qué parte, hasta que se guarda una propia: lo que InnVolt ofrece en sus cotizaciones de visita. */
export const PROPUESTA_BASE: PropuestaVisita = {
  titulo: 'Visita técnica de levantamiento y diagnóstico',
  introduccion: 'Visita a terreno para revisar el estado actual de las instalaciones, identificar los requerimientos del cliente y reunir los antecedentes necesarios para definir la solución.',
  lugar: 'Santiago y toda la Región Metropolitana',
  duracion: '1 a 2 horas, según el lugar',
  horario: 'Lunes a viernes, de 09:00 a 18:00 horas',
  entrega: 'Informe técnico y cotización detallada',
  moneda: 'UF',
  valores: [{ id: 'visita', nombre: 'Visita técnica de levantamiento', detalle: 'Levantamiento, diagnóstico y registro de antecedentes, con traslado incluido', neto: 1.68 }],   // UF 2 con IVA incluido
  se_descuenta: false,
  forma_pago: '50 % al aprobar y 50 % al terminar la visita.',
  incluye: [
    'Una visita de un técnico a terreno',
    'Inspección visual y revisión de los requerimientos con el cliente',
    'Registro fotográfico y mediciones básicas, si corresponden',
    'Traslado',
    'Informe técnico del estado de las instalaciones',
    'Cotización detallada del requerimiento',
  ].join('\n'),
  no_incluye: [
    'Materiales, reparaciones ni instalaciones',
    'Proyectos, planos ni memorias de cálculo',
    'Certificaciones ni trámites',
  ].join('\n'),
  condiciones: [
    'La fecha se agenda según disponibilidad y con el pago inicial',
    'Fuera de la Región Metropolitana puede haber costos de traslado, alojamiento y alimentación',
    'Los trabajos adicionales se cotizan por separado',
  ].join('\n'),
  con_aclaraciones: true,
  dias_validez: 15,
  mensaje: 'Hola, gracias por escribirnos. Te envío nuestra propuesta de visita técnica, con lo que incluye y su valor. Si te acomoda, la agendamos.',
};

const TEXTOS = ['titulo', 'introduccion', 'lugar', 'duracion', 'horario', 'entrega', 'forma_pago', 'incluye', 'no_incluye', 'condiciones', 'mensaje'] as const;

/** Lo guardado, completo: lo que falte sale de la base (las primeras se guardaron sin moneda: eran en pesos). */
export function leerPropuesta(guardada: Partial<PropuestaVisita> | null | undefined): PropuestaVisita {
  const p = { ...PROPUESTA_BASE, ...(guardada ? { moneda: 'CLP' as const, ...guardada } : {}) };
  return { ...p, valores: p.valores.length ? p.valores : PROPUESTA_BASE.valores };
}

/** Lo que se guarda y se imprime: sin espacios de más ni filas de valores vacías. */
export function limpiarPropuesta(p: PropuestaVisita): PropuestaVisita {
  const textos = Object.fromEntries(TEXTOS.map(k => [k, p[k].trim()])) as Pick<PropuestaVisita, (typeof TEXTOS)[number]>;
  return {
    ...p, ...textos,
    valores: p.valores.map(v => ({ ...v, nombre: v.nombre.trim(), detalle: v.detalle.trim() })).filter(v => v.nombre || v.detalle || v.neto !== null),
    dias_validez: Math.min(Math.max(Math.round(p.dias_validez) || 0, 0), DIAS_VALIDEZ_MAX),
  };
}

/** ¿Dice lo mismo que la base? (para ofrecer volver a ella) */
export function esPropuestaBase(p: PropuestaVisita): boolean {
  const claves = [...TEXTOS, 'moneda', 'se_descuenta', 'con_aclaraciones', 'dias_validez'] as const;
  const base = PROPUESTA_BASE.valores;
  return claves.every(k => p[k] === PROPUESTA_BASE[k]) && p.valores.length === base.length
    && p.valores.every((v, i) => v.nombre === base[i].nombre && v.detalle === base[i].detalle && v.neto === base[i].neto);
}

/** Qué falta para mandarla (null = está lista). */
export function faltaEnPropuesta(p: PropuestaVisita): string | null {
  const { titulo, valores } = limpiarPropuesta(p);
  if (!titulo) return 'Escribe el título de la propuesta.';
  if (!valores.length) return 'Agrega al menos un valor.';
  if (valores.some(v => !v.nombre)) return 'Ponle nombre a cada valor.';
  const sin = valores.find(v => v.neto === null);
  return sin ? `Falta el valor de «${sin.nombre}». Si no la cobras, escribe 0.` : null;
}

export function montosVisita(neto: number, moneda: Moneda) {
  const iva = qm(neto * IVA / 100, moneda);
  return { neto, iva, total: qm(neto + iva, moneda) };
}

/** Lo que paga el cliente, escrito: «UF 1,75», «$47.600» o «Sin costo». */
export const totalVisita = (v: ValorVisita, moneda: Moneda) => (v.neto ? formatMonto(montosVisita(v.neto, moneda).total, moneda) : 'Sin costo');

/** La UF con que se pasa a pesos una propuesta en UF, y de qué día es. */
export interface UfDelDia { valor: number; fecha: string }

/** «Equivale a $72.767 (UF 41.598,15 al 21-12-2026)», o null si no está en UF o falta el valor de la UF. */
export function equivalenteVisita(v: ValorVisita, moneda: Moneda, uf: UfDelDia | null | undefined): string | null {
  const total = moneda === 'UF' && v.neto ? enPesos(v.neto, 0, uf?.valor).totalClp : null;
  return total && uf ? `Equivale a ${formatMonto(total, 'CLP')} (${formatMonto(uf.valor, 'UF')} al ${formatDate(uf.fecha)})` : null;
}

/** La misma propuesta en la otra moneda. Sin el valor de la UF no se puede convertir: los montos quedan por escribir. */
export function cambiarMoneda(p: PropuestaVisita, moneda: Moneda, valorUf: number | null): PropuestaVisita {
  if (moneda === p.moneda) return p;
  const pasar = (neto: number) => qm(moneda === 'UF' ? neto / valorUf! : neto * valorUf!, moneda);
  return { ...p, moneda, valores: p.valores.map(v => ({ ...v, neto: !v.neto ? v.neto : valorUf ? pasar(v.neto) : null })) };
}

/** Las líneas de una lista; quien la escribe puede poner su propia viñeta. */
export const lineasDe = (texto: string) => texto.split('\n').map(x => x.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean);

/** Hasta cuándo vale lo que se manda ese día (AAAA-MM-DD), o null si no tiene fecha. */
export const venceVisita = (p: PropuestaVisita, fecha: string) => (p.dias_validez > 0 ? sumarDias(fecha, p.dias_validez) : null);

/** Lo que escribe el cliente al registrarse desde el enlace: ahí recién se sabe quién es. Con eso se arma su ficha (fase 40). */
export interface DatosRegistro {
  nombre: string;
  /** Vacía si es una persona. */
  empresa: string;
  rut: string; telefono: string; correo: string;
  /** Dónde es la visita. */
  direccion: string;
  necesita: string; horario: string;
}
export interface DatosAceptacion extends DatosRegistro {
  /** Cuál de los valores elige. */
  valor_id: string;
  /** PNG (data URI). */
  firma: string;
}

/** Qué falta para registrarse (null = está completo). Lo revisan la página del cliente y el servidor. */
export function faltaParaRegistrar(d: DatosRegistro): string | null {
  if (d.nombre.trim().length < 3) return 'Escribe tu nombre y apellido.';
  if (d.rut.trim() && !rutValido(d.rut)) return 'Revisa el RUT: el dígito verificador no calza.';
  if (d.telefono.replace(/\D/g, '').length < 8) return 'Escribe un teléfono para coordinar la visita.';
  if (d.correo.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correo.trim())) return 'Revisa el correo.';
  if (d.direccion.trim().length < 4) return 'Escribe la dirección de la visita.';
  return d.necesita.trim().length < 4 ? 'Cuéntanos qué necesitas revisar.' : null;
}

/** Qué falta para aceptarla y firmarla. */
export function faltaParaAceptar(d: DatosAceptacion, valores: ValorVisita[]): string | null {
  if (!valores.some(v => v.id === d.valor_id)) return 'Elige qué visita quieres.';
  return faltaParaRegistrar(d) || (d.firma ? null : 'Falta tu firma.');
}
