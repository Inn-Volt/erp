/**
 * Los textos fijos del informe técnico (formato IT-0019): lo que no redacta la IA ni escribe la
 * persona, sino que sale de los datos. Sin base de datos ni pantalla; lo usan el PDF y la revisión.
 */

import { prioridad, puntoVacio, textosPunto, tipoInforme, tituloPunto, type InformeServicio, type Prioridad, type PuntoInforme } from '@/lib/informeServicio';

/** Mediciones que se pueden marcar como hechas. Las básicas que falten se declaran en las limitaciones. */
export const ENSAYOS: { clave: string; nombre: string; texto: string; basico?: boolean }[] = [
  { clave: 'corriente', nombre: 'Corriente', texto: 'corriente', basico: true },
  { clave: 'tension', nombre: 'Tensión', texto: 'tensión' },
  { clave: 'temperatura', nombre: 'Temperatura', texto: 'temperatura' },
  { clave: 'diferencial', nombre: 'Disparo de diferenciales', texto: 'disparo de los interruptores diferenciales' },
  { clave: 'aislacion', nombre: 'Aislación', texto: 'resistencia de aislación', basico: true },
  { clave: 'continuidad', nombre: 'Continuidad', texto: 'continuidad del conductor de protección', basico: true },
  { clave: 'tierra', nombre: 'Puesta a tierra', texto: 'resistencia de puesta a tierra', basico: true },
];

/** ¿Es un servicio eléctrico? (solo ahí corresponde hablar del reglamento, los ensayos y la SEC). */
export const esElectrico = (i: Pick<InformeServicio, 'servicios'>) =>
  i.servicios.some(s => s === 'electricidad' || s === 'iluminacion' || s === 'energias_renovables');

export const enumerar = (l: string[], nexo = 'y') => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} ${nexo} ${l[l.length - 1]}`);

/** «15 de diciembre de 2026», o con el día: «martes 15 de diciembre de 2026». */
export const fechaLarga = (iso: string, conDia = false) =>
  new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('es-CL', { ...(conDia ? { weekday: 'long' as const } : {}), day: 'numeric', month: 'long', year: 'numeric' }).replace(',', '');

const NUMEROS = ['cero', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce'];
export const enLetras = (n: number) => NUMEROS[n] || String(n);

/** La primera frase de un texto, cortada en una palabra si es muy larga. */
export function primeraFrase(t: string, max: number): string {
  const frase = (t.trim().match(/^[\s\S]*?[.!?](?=\s|$)/)?.[0] || t.trim()).replace(/\s+/g, ' ');
  if (frase.length <= max) return frase;
  return `${frase.slice(0, max).replace(/\s+\S*$/, '').replace(/[,;:.]$/, '')}…`;
}

export const puntosDe = (i: Pick<InformeServicio, 'puntos'>) => i.puntos.filter(p => !puntoVacio(p));

/** Lo que va en la tabla de resumen y en la de la propuesta. */
export const situacionDe = (p: PuntoInforme) => p.situacion.trim() || primeraFrase(textosPunto(p).observacion || textosPunto(p).trabajo, 120);
export const propuestaDe = (p: PuntoInforme) => p.propuesta.trim() || primeraFrase(p.recomendacion, 170);

const ORDEN: Record<Prioridad | '', number> = { alta: 0, media: 1, '': 2, baja: 3, bien: 4 };
/** Las partidas propuestas: los puntos con algo por hacer, de lo más urgente a lo menos. */
export function partidas(i: Pick<InformeServicio, 'puntos' | 'tipo'>): { titulo: string; descripcion: string; prioridad: Prioridad | '' }[] {
  const def = tipoInforme(i.tipo);
  return puntosDe(i).map((p, n) => ({ titulo: tituloPunto(p, n + 1, def), descripcion: p.prioridad === 'bien' ? '' : propuestaDe(p), prioridad: p.prioridad }))
    .filter(p => p.descripcion).sort((a, b) => ORDEN[a.prioridad] - ORDEN[b.prioridad]);
}

/** Qué significa cada prioridad usada en el informe (la nota bajo la tabla). */
export const leyendaPrioridades = (i: Pick<InformeServicio, 'puntos'>) =>
  (['alta', 'media', 'baja', 'bien'] as Prioridad[]).filter(c => puntosDe(i).some(p => p.prioridad === c)).map(c => prioridad(c)!);

/** Lo que cierra los antecedentes: de qué sirve el informe y con qué reglamento se trabaja. */
export function alcance(i: InformeServicio): string {
  const { trabajo } = tipoInforme(i.tipo);
  return [
    trabajo ? 'Este informe describe lo encontrado, los trabajos ejecutados y lo que se recomienda a continuación.'
      : 'Este informe describe lo observado, entrega las recomendaciones técnicas para cada punto y propone las partidas para resolverlos.',
    esElectrico(i) && 'Los trabajos se rigen por el Reglamento de Seguridad de las Instalaciones de Consumo de Energía Eléctrica (D.S. N°8/2019) y por los Pliegos Técnicos Normativos RIC de la Superintendencia de Electricidad y Combustibles.',
  ].filter(Boolean).join(' ');
}

/** Observaciones y limitaciones: un párrafo por línea, cada uno parte con su nombre y un punto. */
export function limitacionesBase(i: InformeServicio): string {
  const { trabajo } = tipoInforme(i.tipo);
  const electrico = esElectrico(i);
  const hechos = ENSAYOS.filter(e => i.ensayos.includes(e.clave)).map(e => e.texto);
  const faltan = ENSAYOS.filter(e => e.basico && !i.ensayos.includes(e.clave)).map(e => e.texto);
  const visita = `durante la visita del ${fechaLarga(i.fecha)}`;
  const inspeccion = 'la inspección visual de los elementos accesibles';
  const mediciones = hechos.length ? `en las mediciones de ${enumerar(hechos)}` : '';
  const sustento = trabajo ? `${inspeccion}${mediciones && `, ${mediciones}`} y en los trabajos ejecutados`
    : mediciones ? `${inspeccion} y ${mediciones}, realizadas` : `${inspeccion}, realizada`;
  return [
    `Base del informe. Este informe se sustenta en ${sustento} ${visita}.`,
    !trabajo && electrico && faltan.length && `Ensayos no ejecutados. No se realizaron mediciones de ${enumerar(faltan, 'ni')}. Se recomienda incorporarlas antes de ejecutar los trabajos.`,
    !trabajo && 'Dimensionamiento. Las capacidades, medidas y cantidades definitivas de equipos y materiales se determinan en la ingeniería de detalle, previa verificación en terreno. Este informe no define dichos valores.',
    'Condiciones ocultas. Cualquier condición no visible que se detecte al intervenir la instalación será evaluada técnicamente y comunicada al cliente. Su resolución constituye alcance adicional, sujeto a cotización complementaria.',
    'Vigencia. Las condiciones descritas corresponden a la fecha de la visita. Las modificaciones posteriores de la instalación ejecutadas por terceros no quedan cubiertas por este informe.',
    `Uso del documento. ${trabajo ? 'Este informe deja constancia del servicio realizado.' : 'Este informe constituye un antecedente técnico para la toma de decisiones del cliente y la preparación de la cotización.'}${electrico ? ' No constituye por sí mismo certificación de la instalación ni declaración ante la SEC.' : ''}`,
  ].filter(Boolean).join('\n');
}
export const limitacionesDe = (i: InformeServicio) => i.limitaciones?.trim() || limitacionesBase(i);
