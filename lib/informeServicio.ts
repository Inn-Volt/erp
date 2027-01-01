/**
 * Informe de servicio para el cliente (fase 34): las reglas, sin base de datos ni pantalla.
 * ─────────────────────────────────────────────────────────────────────────────
 * El informe se arma por PUNTOS (un hallazgo o un trabajo), como se escriben en terreno: una nota
 * rápida y sus fotos. De cada nota la IA saca la redacción para el cliente (qué se observó, qué se
 * hizo, por qué importa y qué se recomienda). La nota original nunca se pierde ni se reemplaza.
 * La IA puede equivocarse: toda cifra de la redacción que no esté en la nota se avisa.
 */

import type { FotoInforme } from '@/services/informes';
import type { TipoServicio } from '@/types/solicitud';

export type TipoInforme = 'levantamiento' | 'correctivo' | 'instalacion' | 'mantencion' | 'inspeccion' | 'otro';
export type Prioridad = 'alta' | 'media' | 'baja' | 'bien';
export type Resultado = 'solucionado' | 'parcial' | 'no_solucionado' | 'otra_visita';

export interface DefTipo {
  clave: TipoInforme; nombre: string; ayuda: string;
  /** Cómo se llama cada punto, y un ejemplo de nota para orientar. */
  punto: string; puntos: string; ejemplo: string;
  /** ¿Se ejecutó un trabajo? (pide el resultado y los materiales). */
  trabajo: boolean;
  /** En el documento: título de la sección de los puntos, y cómo se dice («se realizó …»). */
  seccion: string; visita: string;
}
export const TIPOS_INFORME: DefTipo[] = [
  { clave: 'levantamiento', nombre: 'Levantamiento y diagnóstico', ayuda: 'Fui a revisar y digo qué encontré', punto: 'Hallazgo', puntos: 'Hallazgos', trabajo: false,
    seccion: 'Estado actual de las instalaciones', visita: 'una visita de levantamiento y diagnóstico',
    ejemplo: 'Ej.: tablero de servicios comunes sin tapa, cables a la vista, diferencial no dispara al probar. Hay que cambiarlo.' },
  { clave: 'correctivo', nombre: 'Reparación de falla', ayuda: 'Llamaron por un problema y lo atendí', punto: 'Falla', puntos: 'Fallas atendidas', trabajo: true,
    seccion: 'Fallas atendidas', visita: 'la atención de una falla',
    ejemplo: 'Ej.: portón no abría, fuente de 12 V quemada. Cambié la fuente y probé 10 aperturas, quedó funcionando.' },
  { clave: 'instalacion', nombre: 'Instalación', ayuda: 'Instalé o dejé funcionando algo nuevo', punto: 'Trabajo', puntos: 'Trabajos realizados', trabajo: true,
    seccion: 'Trabajos ejecutados', visita: 'un trabajo de instalación',
    ejemplo: 'Ej.: instalé 4 cámaras en acceso y estacionamiento, canalizadas en conduit, grabando en el NVR.' },
  { clave: 'mantencion', nombre: 'Mantención', ayuda: 'Revisión y limpieza programada', punto: 'Equipo', puntos: 'Equipos y trabajos', trabajo: true,
    seccion: 'Mantención realizada', visita: 'un servicio de mantención',
    ejemplo: 'Ej.: tablero general: reapriete de conexiones y limpieza. Un automático muy caliente, conviene cambiarlo.' },
  { clave: 'inspeccion', nombre: 'Inspección', ayuda: 'Reviso el estado o el trabajo de otro', punto: 'Punto revisado', puntos: 'Puntos revisados', trabajo: false,
    seccion: 'Estado de los puntos revisados', visita: 'una visita de inspección',
    ejemplo: 'Ej.: canalización del piso 3 sin tapas en 2 cajas de paso. El resto quedó bien.' },
  { clave: 'otro', nombre: 'Otro servicio', ayuda: 'Cualquier otro trabajo', punto: 'Punto', puntos: 'Detalle del servicio', trabajo: true,
    seccion: 'Detalle del servicio', visita: 'un servicio técnico',
    ejemplo: 'Escribe o dicta como te salga: la IA lo ordena después.' },
];
export const tipoInforme = (clave?: string | null): DefTipo => TIPOS_INFORME.find(t => t.clave === clave) || TIPOS_INFORME[TIPOS_INFORME.length - 1];

export const PRIORIDADES: { clave: Prioridad; nombre: string; color: string; significa: string }[] = [
  { clave: 'alta', nombre: 'Alta', color: '#c0392b', significa: 'riesgo para las personas o la instalación; abordar a la brevedad' },
  { clave: 'media', nombre: 'Media', color: '#b26a00', significa: 'funcionamiento y seguridad' },
  { clave: 'baja', nombre: 'Baja', color: '#3b7d3b', significa: 'eficiencia y mejoras' },
  { clave: 'bien', nombre: 'Conforme', color: '#1f5fbf', significa: 'en buen estado' },
];
export const prioridad = (clave?: string | null) => PRIORIDADES.find(p => p.clave === clave) || null;

export const RESULTADOS: { clave: Resultado; nombre: string }[] = [
  { clave: 'solucionado', nombre: 'Solucionado' },
  { clave: 'parcial', nombre: 'Solucionado en parte' },
  { clave: 'no_solucionado', nombre: 'No solucionado' },
  { clave: 'otra_visita', nombre: 'Requiere otra visita' },
];
export const nombreResultado = (clave?: string | null) => RESULTADOS.find(r => r.clave === clave)?.nombre || '';

/** Los textos de un punto que lee el cliente. */
export interface Redaccion {
  observacion: string; trabajo: string; riesgo: string; recomendacion: string;
  /** Una línea para la tabla de resumen y otra para la de la propuesta. Vacías: salen de la primera frase. */
  situacion: string; propuesta: string;
}
export const CAMPOS_REDACCION: { clave: keyof Redaccion; etiqueta: string }[] = [
  { clave: 'observacion', etiqueta: 'Qué se observó' },
  { clave: 'trabajo', etiqueta: 'Trabajo realizado' },
  { clave: 'riesgo', etiqueta: 'Por qué es importante' },
  { clave: 'recomendacion', etiqueta: 'Recomendación' },
];
export const CAMPOS_TABLA: { clave: keyof Redaccion; etiqueta: string }[] = [
  { clave: 'situacion', etiqueta: 'En la tabla de resumen' },
  { clave: 'propuesta', etiqueta: 'En la tabla de la propuesta' },
];

export interface PuntoInforme extends Redaccion {
  id: string;
  titulo: string;
  /** Lo que se anotó o dictó en terreno. */
  nota: string;
  prioridad: Prioridad | '';
  fotos: FotoInforme[];
  /** La nota de la que salió la redacción ('' = sin redactar): si cambió, se vuelve a redactar. */
  base: string;
  /** Lo que la IA no tuvo claro (solo lo ve quien hace el informe). */
  revisar: string;
}
export interface MaterialInforme { descripcion: string; cantidad: string }

export interface InformeServicio {
  id: string; folio: number; estado: 'borrador' | 'terminado';
  tipo: TipoInforme; servicios: TipoServicio[]; titulo: string;
  /** Portada: qué servicio fue y qué instalación se revisó o intervino. */
  subtitulo: string | null; instalacion: string | null;
  cliente_id: string | null; cliente_nombre: string; cliente_rut: string | null;
  direccion: string | null; contacto: string | null;
  agendamiento_id: string | null; cotizacion_id: string | null;
  /** Fase 46: de qué solicitud salió. */
  solicitud_id?: string | null;
  tecnico_id: string | null;
  /** Nombre y cargo del responsable: los copia la base desde su cuenta y quedan fijos al terminar. */
  responsable_nombre: string | null; responsable_cargo: string | null;
  fecha: string; hora_inicio: string | null; hora_termino: string | null;
  motivo: string | null; puntos: PuntoInforme[]; materiales: MaterialInforme[];
  notas_cierre: string | null; resultado: Resultado | null;
  resumen: string | null; conclusion: string | null; proximos_pasos: string | null;
  /** Mediciones hechas. `limitaciones`: el texto corregido a mano (null = el de siempre, lib/informeServicioDoc.ts). */
  ensayos: string[]; limitaciones: string | null;
  recibido_por: string | null; recibido_rut: string | null; firma_path: string | null; firmado_at: string | null;
  terminado_at: string | null; created_by: string | null; created_at: string; updated_at: string;
}

export const folioServicio = (n: number) => `IT-${String(n || 0).padStart(4, '0')}`;
export const carpetaInforme = (id: string) => `informes/${id}`;

export const nuevoPunto = (id: string, fotos: FotoInforme[] = []): PuntoInforme => ({
  id, titulo: '', nota: '', prioridad: '', fotos, observacion: '', trabajo: '', riesgo: '', recomendacion: '', situacion: '', propuesta: '', base: '', revisar: '',
});

/** Lo que se lee del punto al redactar: la nota; sin nota, lo que dicen sus fotos. */
export const fuentePunto = (p: PuntoInforme) =>
  p.nota.trim() || p.fotos.map(f => f.caption.trim()).filter(Boolean).join('. ');
export const puntoVacio = (p: PuntoInforme) => !p.titulo.trim() && !p.nota.trim() && !p.fotos.length && !tieneRedaccion(p);
export const tieneRedaccion = (p: Redaccion) => CAMPOS_REDACCION.some(c => p[c.clave].trim());
/** ¿Hay algo que redactar (nuevo, o la nota cambió desde la última redacción)? */
export const porRedactar = (p: PuntoInforme) => !!fuentePunto(p) && fuentePunto(p) !== p.base;

/** Lo que va al documento: la redacción; si no hay, la nota tal cual. */
export const textosPunto = (p: PuntoInforme): Redaccion =>
  tieneRedaccion(p) ? p : { observacion: p.nota.trim(), trabajo: '', riesgo: '', recomendacion: '', situacion: p.situacion, propuesta: p.propuesta };

/** El título del punto, o el comienzo de la nota si todavía no tiene. */
export const tituloPunto = (p: PuntoInforme, n: number, def: DefTipo) => {
  if (p.titulo.trim()) return p.titulo.trim();
  const inicio = p.nota.trim().split(/[\n.;:]/)[0].trim();
  if (!inicio) return `${def.punto} ${n}`;
  return inicio.length > 60 ? `${inicio.slice(0, 57).trimEnd()}…` : inicio;
};

export const lineas = (t?: string | null) => (t || '').split('\n').map(x => x.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, '').trim()).filter(Boolean);

/** Todas las fotos y la firma del informe (para pedir sus links o borrarlas). */
export const pathsInforme = (i: Pick<InformeServicio, 'puntos' | 'firma_path'>): string[] =>
  [...i.puntos.flatMap(p => p.fotos.map(f => f.path)), i.firma_path || ''].filter(Boolean);

/** Qué falta para terminarlo. */
export function faltaParaTerminar(i: InformeServicio): string[] {
  const f: string[] = [];
  if (!i.cliente_nombre.trim()) f.push('el cliente');
  if (!i.puntos.some(p => !puntoVacio(p))) f.push('al menos un punto');
  return f;
}

// ── Redacción con IA ─────────────────────────────────────────────────────────
/** Puntos por consulta: la respuesta tiene que caber en los ~10 s de Netlify y en el cupo por minuto. */
export const PUNTOS_POR_LOTE = 3;
export const MAX_NOTA = 2500;

export const enLotes = <T,>(lista: T[], n = PUNTOS_POR_LOTE): T[][] =>
  Array.from({ length: Math.ceil(lista.length / n) }, (_, i) => lista.slice(i * n, i * n + n));

export interface PuntoParaIA { titulo: string; nota: string; prioridad: string; fotos: string[] }
export const puntoParaIA = (p: PuntoInforme): PuntoParaIA => ({
  titulo: p.titulo.trim(), nota: fuentePunto(p).slice(0, MAX_NOTA), prioridad: p.prioridad, fotos: p.fotos.map(f => f.caption.trim()).filter(Boolean),
});

export interface PuntoRedactado extends Redaccion { titulo: string; prioridad: Prioridad | ''; revisar: string }
export interface CierreRedactado { titulo: string; subtitulo: string; instalacion: string; resumen: string; conclusion: string; proximos_pasos: string }

const texto = (v: unknown, max = 1600) => (typeof v === 'string' ? imprimible(v).replace(/[ \t]+/g, ' ').trim().slice(0, max) : '');
/** «No aplica», «sin información»… no es un texto para el cliente: queda vacío. */
const util = (v: unknown, max?: number) => {
  const t = texto(v, max);
  return /^(n\/?a|no aplica|no corresponde|ningun[oa]|sin (informaci[oó]n|datos|observaciones)|no (se )?(indica|especifica|informa)\w*|-+)\.?$/i.test(t) ? '' : t;
};

/** La respuesta de la IA para un lote, en el orden en que se mandó (null = no vino ese punto). */
export function normalizarPuntos(crudo: unknown, cuantos: number): (PuntoRedactado | null)[] {
  const filas = ((crudo as { puntos?: unknown } | null)?.puntos);
  const out: (PuntoRedactado | null)[] = Array(cuantos).fill(null);
  if (!Array.isArray(filas)) return out;
  for (const f of filas as Record<string, unknown>[]) {
    const n = Number(f?.n);
    if (!Number.isInteger(n) || n < 1 || n > cuantos || out[n - 1]) continue;
    const r: PuntoRedactado = {
      titulo: texto(f.titulo, 90).replace(/\.$/, ''), observacion: util(f.observacion), trabajo: util(f.trabajo), riesgo: util(f.riesgo), recomendacion: util(f.recomendacion),
      situacion: util(f.situacion, 160), propuesta: util(f.propuesta, 220),
      prioridad: prioridad(String(f.prioridad ?? ''))?.clave || '', revisar: util(f.revisar, 300),
    };
    if (tieneRedaccion(r)) out[n - 1] = r;
  }
  return out;
}

const linea = (v: unknown, max: number) => util(v, max).replace(/\.$/, '');

export function normalizarCierre(crudo: unknown): CierreRedactado {
  const c = (crudo || {}) as Record<string, unknown>;
  const pasos = Array.isArray(c.proximos_pasos) ? c.proximos_pasos.map(x => util(x, 300)).filter(Boolean) : [];
  return { titulo: linea(c.titulo, 110), subtitulo: linea(c.subtitulo, 130), instalacion: linea(c.instalacion, 130), resumen: util(c.resumen), conclusion: util(c.conclusion), proximos_pasos: pasos.slice(0, 8).join('\n') };
}

/** El punto con su redacción nueva. Lo que la persona ya puso (título, prioridad) manda. `base`: la nota que se mandó. */
export const conRedaccion = (p: PuntoInforme, r: PuntoRedactado, base = fuentePunto(p)): PuntoInforme => ({
  ...p, titulo: p.titulo.trim() || r.titulo, prioridad: p.prioridad || r.prioridad,
  observacion: r.observacion, trabajo: r.trabajo, riesgo: r.riesgo, recomendacion: r.recomendacion, situacion: r.situacion, propuesta: r.propuesta,
  revisar: r.revisar, base,
});

/** Un punto en una línea, para que la IA escriba el resumen y la conclusión. */
export const puntoEnLinea = (p: PuntoInforme, n: number, def: DefTipo) => {
  const t = textosPunto(p);
  return [`${prioridad(p.prioridad) ? `[${prioridad(p.prioridad)!.nombre}] ` : ''}${tituloPunto(p, n, def)}`,
    t.observacion, t.trabajo && `Se hizo: ${t.trabajo}`, t.recomendacion && `Recomendación: ${t.recomendacion}`].filter(Boolean).join('. ').slice(0, 600);
};

// ── Control de cifras: la IA no puede inventar un amperaje ni una cantidad ───
const PALABRAS: Record<string, string> = {
  un: '1', uno: '1', una: '1', primer: '1', primero: '1', primera: '1', dos: '2', segundo: '2', segunda: '2', ambos: '2', ambas: '2', tres: '3', tercer: '3', tercero: '3', tercera: '3',
  cuatro: '4', cuarto: '4', cinco: '5', quinto: '5', seis: '6', siete: '7', ocho: '8', nueve: '9', diez: '10', once: '11', doce: '12', quince: '15', veinte: '20',
};
const normalizarCifra = (n: string) => {
  // 1.500 → 1500 (miles) · 2,5 y 2.5 → 2.5 · 03 → 3
  const x = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(n) ? n.replace(/\./g, '').replace(',', '.') : n.replace(',', '.');
  const v = Number(x);
  return Number.isFinite(v) ? String(v) : x;
};
const cifrasDe = (t: string): Map<string, string> => {
  const m = new Map<string, string>();
  for (const [n] of t.matchAll(/\d+(?:[.,]\d+)*/g)) if (!m.has(normalizarCifra(n))) m.set(normalizarCifra(n), n);
  return m;
};

/** Cifras de la redacción que no están en lo anotado, y las anotadas que la redacción no trae. */
export function compararCifras(fuente: string, redaccion: string): { nuevas: string[]; faltan: string[] } {
  const enPalabras = (t: string) => new Set((t.toLowerCase().match(/[a-záéíóúñ]+/g) || []).map(w => PALABRAS[w]).filter(Boolean));
  const a = cifrasDe(fuente), b = cifrasDe(redaccion), pa = enPalabras(fuente), pb = enPalabras(redaccion);
  return {
    nuevas: [...b].filter(([k]) => !a.has(k) && !pa.has(k)).map(([, v]) => v),
    faltan: [...a].filter(([k]) => !b.has(k) && !pb.has(k)).map(([, v]) => v),
  };
}

/** Los avisos de un punto redactado: lo que la IA no tuvo claro y las cifras que no calzan con la nota. */
export function avisosPunto(p: PuntoInforme): string[] {
  if (!p.base || !tieneRedaccion(p)) return [];
  const fuente = [p.titulo, p.nota, ...p.fotos.map(f => f.caption)].join('\n');
  const { nuevas, faltan } = compararCifras(fuente, [...CAMPOS_REDACCION, ...CAMPOS_TABLA].map(c => p[c.clave]).join('\n'));
  const a: string[] = [];
  if (nuevas.length) a.push(`La redacción dice ${nuevas.map(x => `«${x}»`).join(', ')} y no está en tu nota.`);
  if (faltan.length) a.push(`Anotaste ${faltan.map(x => `«${x}»`).join(', ')} y no quedó en la redacción.`);
  if (p.revisar.trim()) a.push(p.revisar.trim());
  return a;
}

// ── Dictado ──────────────────────────────────────────────────────────────────
/** Lo que el transcriptor inventa cuando no hay voz (créditos de subtítulos, despedidas). */
const RUIDO = /^(\W*(subt[ií]tulos?( realizados| creados)? por[^.]*|amara\.org|(muchas )?gracias( por ver( el v[ií]deo)?)?|suscr[ií]bete[^.]*|¡?hasta la pr[oó]xima!?)\W*)+$/i;
export const limpiarDictado = (t: string) => {
  const s = (t || '').replace(/\s+/g, ' ').trim();
  return RUIDO.test(s) ? '' : s;
};
/** Suma lo dictado a lo que ya estaba escrito. */
export const sumarDictado = (actual: string, dictado: string) => {
  const a = actual.trimEnd();
  return !a ? dictado : `${a}${/[.!?:;,\n]$/.test(a) ? '' : '.'} ${dictado}`;
};

// ── Documento ────────────────────────────────────────────────────────────────
const REEMPLAZOS: [RegExp, string][] = [
  [/Ω/g, ' ohm'], [/≥/g, '>='], [/≤/g, '<='], [/≈/g, 'aprox. '], [/→/g, '->'], [/[\u2010\u2011\u2212]/g, '-'], [/[\u00a0\u2007\u2009\u202f]/g, ' '], [/μ/g, 'µ'],
];
/** Deja solo lo que la letra del PDF (Helvetica) puede imprimir: sin emojis ni símbolos raros. */
export function soloImprimible(t: string): string {
  return REEMPLAZOS.reduce((s, [re, por]) => s.replace(re, por), t.normalize('NFC'))
    .replace(/[^\n\u0020-\u007e\u00a1-\u00ff–—‘’“”•…€]/gu, '');
}
/** Lo mismo, y sin espacios repetidos (para lo que escribe una persona o la IA). */
export const imprimible = (t: string) => soloImprimible(t).replace(/ {2,}/g, ' ');
