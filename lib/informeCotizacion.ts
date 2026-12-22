/**
 * Del informe de servicio a la cotización (fase 37), sin base de datos ni pantalla:
 *   · lo que lee la IA de «Cotizar con IA» para preguntar lo que falta y armar el plan;
 *   · cómo se nombra el informe en el chat y la introducción de la cotización;
 *   · qué puntos tienen algo por hacer: lo «Conforme» y lo ya resuelto en la visita no se cotizan.
 */

import { TIPO_SERVICIO_LABEL } from '@/types/solicitud';
import { formatDate } from '@/utils';
import { folioServicio, lineas, nombreResultado, prioridad, textosPunto, tipoInforme, tituloPunto, type InformeServicio, type PuntoInforme } from '@/lib/informeServicio';
import { propuestaDe, puntosDe, situacionDe } from '@/lib/informeServicioDoc';

/** Con esto empieza lo que lee la IA: así sabe que el requerimiento es un informe técnico. */
export const MARCA_INFORME = 'INFORME TÉCNICO';
/** Lo más largo que se le manda (cabe en lo que acepta /api/cotizar-ia/conversar). */
export const MAX_TEXTO_INFORME = 7000;

export type InformeACotizar = Pick<InformeServicio, 'folio' | 'tipo' | 'fecha' | 'titulo' | 'cliente_nombre' | 'direccion' | 'instalacion' | 'servicios' | 'motivo'
  | 'resumen' | 'puntos' | 'materiales' | 'resultado' | 'conclusion' | 'notas_cierre' | 'proximos_pasos'>;

/** Un punto por hacer: tiene prioridad (y no es «Conforme») o una recomendación. */
export const porHacer = (p: PuntoInforme) => p.prioridad !== 'bien' && (!!p.prioridad || !!propuestaDe(p));

const ORDEN: Record<PuntoInforme['prioridad'], number> = { alta: 0, media: 1, '': 2, baja: 3, bien: 4 };
/** Los puntos por hacer con su número en el informe, de lo más urgente a lo menos. */
export const puntosPorHacer = (i: Pick<InformeServicio, 'puntos'>) =>
  puntosDe(i).map((p, k) => ({ n: k + 1, p })).filter(x => porHacer(x.p)).sort((a, b) => ORDEN[a.p.prioridad] - ORDEN[b.p.prioridad] || a.n - b.n);

/** Las fotos que conviene llevar a la cotización: las de los puntos por hacer. */
export const fotosParaCotizar = (i: Pick<InformeServicio, 'puntos'>) => puntosPorHacer(i).flatMap(x => x.p.fotos);

const corta = (t: string | null | undefined, max: number) => {
  const s = (t || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
};
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Cómo se nombra el informe en el chat: «Informe IT-0019 · 5 puntos · 2 de prioridad alta». */
export function etiquetaInforme(i: Pick<InformeServicio, 'folio' | 'puntos'>): string {
  const todos = puntosDe(i);
  const altas = todos.filter(p => p.prioridad === 'alta').length;
  return [`Informe ${folioServicio(i.folio)}`, todos.length && plural(todos.length, 'punto', 'puntos'), altas && `${altas} de prioridad alta`].filter(Boolean).join(' · ');
}

/** Lo que lee la IA: los datos de la visita, los puntos por resolver (los urgentes primero) y el cierre. */
export function textoParaIA(i: InformeACotizar): string {
  const def = tipoInforme(i.tipo);
  const todos = puntosDe(i).map((p, k) => ({ n: k + 1, p }));
  const servicios = i.servicios.map(s => TIPO_SERVICIO_LABEL[s] || s).join(', ');
  const cabeza = [
    `${MARCA_INFORME} ${folioServicio(i.folio)} — ${def.nombre}, del ${formatDate(i.fecha)}.`,
    [i.cliente_nombre.trim() && `Cliente: ${i.cliente_nombre.trim()}`, i.direccion?.trim() && `Dirección: ${i.direccion.trim()}`,
      i.instalacion?.trim() && `Instalación: ${corta(i.instalacion, 200)}`, servicios && `Servicios: ${servicios}`].filter(Boolean).join(' · '),
    i.titulo.trim() && `Título: ${corta(i.titulo, 200)}`,
    i.motivo?.trim() && `Motivo de la visita: ${corta(i.motivo, 400)}`,
    i.resumen?.trim() && `Antecedentes: ${corta(i.resumen, 700)}`,
  ].filter(Boolean).join('\n');

  const bloque = ({ n, p }: { n: number; p: PuntoInforme }) => {
    const t = textosPunto(p);
    const fotos = p.fotos.map(f => f.caption.trim()).filter(Boolean).join('; ');
    return [
      `Punto ${n} — ${tituloPunto(p, n, def)}${p.prioridad ? ` · prioridad ${prioridad(p.prioridad)!.nombre.toLowerCase()}` : ''}`,
      t.observacion.trim() && `  Se observó: ${corta(t.observacion, 450)}`,
      t.trabajo.trim() && `  Se hizo en la visita: ${corta(t.trabajo, 300)}`,
      t.riesgo.trim() && `  Por qué importa: ${corta(t.riesgo, 300)}`,
      t.recomendacion.trim() && `  Recomendación: ${corta(t.recomendacion, 450)}`,
      p.propuesta.trim() && p.propuesta.trim() !== t.recomendacion.trim() && `  Propuesta: ${corta(p.propuesta, 250)}`,
      fotos && `  Fotos: ${corta(fotos, 250)}`,
    ].filter(Boolean).join('\n');
  };

  const pendientes = puntosPorHacer(i);
  const resueltos = todos.filter(x => x.p.prioridad !== 'bien' && !porHacer(x.p));
  const conformes = todos.filter(x => x.p.prioridad === 'bien');
  const pasos = lineas(i.proximos_pasos);
  const materiales = def.trabajo ? i.materiales.filter(m => m.descripcion.trim()) : [];
  const cola = [
    resueltos.length && `YA RESUELTO EN LA VISITA (no se cotiza, salvo que el vendedor lo pida):\n${resueltos.map(x => `- Punto ${x.n}: ${corta(tituloPunto(x.p, x.n, def), 90)}${textosPunto(x.p).trabajo.trim() ? ` — ${corta(textosPunto(x.p).trabajo, 160)}` : ''}`).join('\n')}`,
    conformes.length && `EN BUEN ESTADO (no se cotiza): ${conformes.map(x => `punto ${x.n} (${corta(tituloPunto(x.p, x.n, def), 60)})`).join(', ')}.`,
    materiales.length && `Materiales usados en la visita: ${corta(materiales.map(m => `${m.descripcion.trim()}${m.cantidad.trim() ? ` (${m.cantidad.trim()})` : ''}`).join(', '), 400)}`,
    def.trabajo && i.resultado && `Resultado de la visita: ${nombreResultado(i.resultado)}`,
    (i.conclusion?.trim() || i.notas_cierre?.trim()) && `Conclusión: ${corta(i.conclusion?.trim() || i.notas_cierre, 500)}`,
    pasos.length && `Próximos pasos que recomienda el informe:\n${pasos.slice(0, 10).map((x, k) => `${k + 1}) ${corta(x, 200)}`).join('\n')}`,
  ].filter(Boolean).join('\n\n');

  // Los puntos entran de lo más urgente a lo menos mientras quepan; lo que no cabe se nombra.
  const titulo = `PUNTOS POR RESOLVER (${pendientes.length}):`;
  let libre = MAX_TEXTO_INFORME - cabeza.length - cola.length - titulo.length - 200;
  const entran: string[] = [];
  const quedan: string[] = [];
  for (const x of pendientes) {
    const b = bloque(x);
    if (b.length + 2 <= libre) { entran.push(b); libre -= b.length + 2; } else quedan.push(`punto ${x.n} (${corta(tituloPunto(x.p, x.n, def), 50)})`);
  }
  const cuerpo = pendientes.length
    ? [titulo, ...entran, quedan.length ? `Además, de menor prioridad: ${quedan.join(', ')}.` : ''].filter(Boolean).join('\n\n')
    : 'El informe no trae puntos por resolver: pregunta qué se quiere cotizar.';
  const texto = [cabeza, cuerpo, cola].filter(Boolean).join('\n\n');
  return texto.length > MAX_TEXTO_INFORME ? `${texto.slice(0, MAX_TEXTO_INFORME - 1)}…` : texto;
}

/** La introducción de la cotización: de dónde sale, lo que se encontró y lo que se propone. */
export function introCotizacion(i: Pick<InformeServicio, 'folio' | 'fecha' | 'direccion' | 'puntos'>): string {
  const pendientes = puntosPorHacer(i);
  const vinetas = (xs: string[]) => xs.filter(Boolean).slice(0, 8).map(t => `- ${t}`);
  const encontrado = vinetas(pendientes.map(x => situacionDe(x.p)));
  const propuesto = vinetas(pendientes.map(x => propuestaDe(x.p)));
  return [
    `Según el informe técnico ${folioServicio(i.folio)} del ${formatDate(i.fecha)}${i.direccion?.trim() ? `, en ${i.direccion.trim()}` : ''}.`,
    encontrado.length && ['**Lo que encontramos:**', ...encontrado].join('\n'),
    propuesto.length && ['**Lo que proponemos:**', ...propuesto].join('\n'),
  ].filter(Boolean).join('\n\n');
}
