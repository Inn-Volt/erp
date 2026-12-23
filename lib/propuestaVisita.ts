/**
 * La propuesta de visita técnica: un documento único que se escribe una vez y se manda a quien la pide.
 * No es una cotización: no lleva N° ni cliente, y no queda en la lista de cotizaciones.
 * Se guarda con el diseño de los PDF (ajustes_cotizacion.pdf_diseno.propuesta_visita).
 */

import { IVA } from '@/lib/cotizador/tipos';

/** `neto` vacío: todavía no tiene valor. 0: la visita no se cobra. */
export interface ValorVisita { id: string; nombre: string; detalle: string; neto: number | null }

export interface PropuestaVisita {
  titulo: string;
  introduccion: string;
  lugar: string;
  duracion: string;
  horario: string;
  entrega: string;
  valores: ValorVisita[];
  /** Quien contrata el trabajo no paga la visita: se le descuenta. */
  se_descuenta: boolean;
  /** Una cosa por línea. */
  incluye: string;
  /** Una condición por línea. */
  condiciones: string;
  /** Días que vale desde que se manda (0 = sin fecha). */
  dias_validez: number;
  /** Lo que acompaña al PDF en WhatsApp o en el correo. */
  mensaje: string;
}

export const DIAS_VALIDEZ_MAX = 365;

/** Con qué parte, hasta que se guarda una propia. El valor lo pone la empresa: no hay uno de ejemplo. */
export const PROPUESTA_BASE: PropuestaVisita = {
  titulo: 'Visita técnica y evaluación en terreno',
  introduccion: 'Antes de cotizar un trabajo vamos a verlo. En la visita revisamos la instalación, resolvemos tus dudas y definimos contigo qué conviene hacer. Con eso preparamos una cotización con el alcance, el plazo y el valor del trabajo.',
  lugar: 'Santiago y toda la Región Metropolitana',
  duracion: '1 a 2 horas, según el lugar',
  horario: 'Se coordina contigo',
  entrega: 'Cotización detallada del trabajo',
  valores: [{ id: 'visita', nombre: 'Visita técnica', detalle: 'Electricidad, automatización y corrientes débiles', neto: null }],
  se_descuenta: true,
  incluye: [
    'Traslado y visita de un técnico',
    'Revisión en terreno de la instalación o del lugar del trabajo',
    'Mediciones y fotos de lo revisado',
    'Recomendaciones y alternativas de solución',
    'Cotización detallada del trabajo recomendado',
  ].join('\n'),
  condiciones: [
    'Reparaciones, materiales y trámites se cotizan aparte',
    'La fecha se confirma con el pago de la visita',
    'Se necesita acceso al tablero y a los lugares por revisar',
    'Fuera de la Región Metropolitana se suma el traslado',
  ].join('\n'),
  dias_validez: 30,
  mensaje: 'Hola, gracias por escribirnos. Te envío nuestra propuesta de visita técnica, con lo que incluye y su valor. Si te acomoda, respóndeme con la dirección, qué necesitas y el horario que prefieres, y la agendamos.',
};

const TEXTOS = ['titulo', 'introduccion', 'lugar', 'duracion', 'horario', 'entrega', 'incluye', 'condiciones', 'mensaje'] as const;

/** Lo guardado, completo: lo que falte sale de la base. */
export function leerPropuesta(guardada: Partial<PropuestaVisita> | null | undefined): PropuestaVisita {
  const p = { ...PROPUESTA_BASE, ...guardada };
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

/** Qué falta para mandarla (null = está lista). */
export function faltaEnPropuesta(p: PropuestaVisita): string | null {
  const { titulo, valores } = limpiarPropuesta(p);
  if (!titulo) return 'Escribe el título de la propuesta.';
  if (!valores.length) return 'Agrega al menos un valor.';
  if (valores.some(v => !v.nombre)) return 'Ponle nombre a cada valor.';
  const sin = valores.find(v => v.neto === null);
  return sin ? `Falta el valor de «${sin.nombre}». Si no la cobras, escribe 0.` : null;
}

export function montosVisita(neto: number) {
  const iva = Math.round(neto * IVA / 100);
  return { neto, iva, total: neto + iva };
}

/** Las líneas de una lista; quien la escribe puede poner su propia viñeta. */
export const lineasDe = (texto: string) => texto.split('\n').map(x => x.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean);
