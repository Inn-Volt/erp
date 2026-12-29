/**
 * «Revisar y enviar» (TecApp): lo rojo no deja enviar; lo ámbar avisa pero deja.
 * Cada aviso dice dónde está el problema (`ir`: id del elemento al que se salta).
 */

import type { Cliente } from '@/types';
import type { CotizacionDoc } from './tipos';
import { cobroDeMateriales, sinCobro, type Resultado } from './calculo';
import { revisarPlan } from './planCobro';
import { textoSemaforo, type Rentabilidad } from './rentabilidad';
import { pesos } from '@/lib/pesos';

/** `confirmar`: rojo que se puede enviar igual si se confirma (p. ej. vender con pérdida a sabiendas). */
export interface Aviso { nivel: 'rojo' | 'ambar'; texto: string; ir?: string; confirmar?: 'perdida' }

const CUENTA = /\b(cta\.?|cuenta)\s*(cte|corriente|vista|rut)?\b[^\n]{0,30}\d{6,}/i;
// Lo que la fuente Helvetica del PDF no imprime: emojis y símbolos fuera de Latin-1.
const NO_IMPRIMIBLE = /[^\u0000-ÿ–—‘’“”•…€]/u;

export function revisar(doc: CotizacionDoc, r: Resultado, cliente: Cliente | null, extra: {
  hoy: string; diasDeSiempre: number; correoContacto?: string | null; importante?: string | null; esQuienCotiza: boolean;
  /** Fase 28: con la facturación activa, avisa de lo exento. */
  facturacionActiva?: boolean;
  /** Fase 27: la rentabilidad con el modelo de costos (solo para quien cotiza viendo costos). */
  rentabilidad?: Rentabilidad | null;
}): Aviso[] {
  const a: Aviso[] = [];
  const lineas = doc.items || [];
  if (!lineas.length) a.push({ nivel: 'rojo', texto: 'La cotización no tiene ninguna línea.', ir: 'cot-presupuesto' });
  const cobro = cobroDeMateriales(lineas, doc.moneda);
  if (lineas.length && !(r.totales.total > 0)) a.push({ nivel: 'rojo', ir: 'cot-presupuesto',
    texto: cobro.fuera ? 'El total da $0: los materiales no se cobran y falta la mano de obra.' : 'El total da $0.' });
  else if (cobro.fuera) a.push({ nivel: 'ambar', ir: 'cot-presupuesto', texto: `${cobro.que === 'nada' ? 'Se cobra solo la mano de obra' : 'Hay materiales que no se cobran'}: ${
    cobro.fuera === 1 ? '1 material va en la lista, sin precio' : `${cobro.fuera} materiales van en la lista, sin precio`}.` });
  if (doc.moneda === 'UF' && !(Number(doc.valor_uf) > 0)) a.push({ nivel: 'rojo', texto: 'Está en UF y falta el valor de la UF.', ir: 'cot-bloque-cotizacion' });
  if (doc.valida_hasta_a_mano && doc.valida_hasta && doc.valida_hasta < extra.hoy) a.push({ nivel: 'rojo', texto: 'La «válida hasta» escrita a mano ya pasó.', ir: 'cot-bloque-cotizacion' });
  if (!cliente) a.push({ nivel: 'rojo', texto: 'Falta el cliente.', ir: 'cot-bloque-cliente' });
  if (cliente?.estado_pago === 'bloqueado') a.push({ nivel: 'rojo', texto: `El cliente está bloqueado por pagos pendientes${cliente.nota_pago ? `: ${cliente.nota_pago}` : ''}. Habla con Facturación.`, ir: 'cot-bloque-cliente' });
  if (cliente?.estado_pago === 'atrasado') a.push({ nivel: 'ambar', texto: `El cliente no está al día con sus pagos${cliente.nota_pago ? `: ${cliente.nota_pago}` : ''}.`, ir: 'cot-bloque-cliente' });
  const problemaPlan = doc.plan_cobro && doc.plan_cobro.length ? revisarPlan(doc.plan_cobro) : null;
  if (problemaPlan) a.push({ nivel: 'rojo', texto: `Forma de pago: ${problemaPlan}`, ir: 'cot-bloque-cotizacion' });

  // El descuento propio de cada partida (un cargo no lleva): cuenta para ver si algo queda bajo el costo.
  const pctPartida = new Map((doc.partidas || []).map(p => [p.id, p.tipo === 'cargo' ? 0 : Math.min(Math.max(Number(p.descuento) || 0, 0), 100)]));
  for (const l of lineas) {
    const c = r.lineas.get(l.id);
    const nombre = l.descripcion?.trim() || 'Una línea sin descripción';
    if (!l.descripcion?.trim()) a.push({ nivel: 'ambar', texto: 'Una línea no tiene descripción.', ir: `cot-partida-${l.partidaId}` });
    if (sinCobro(l)) continue;   // va en la lista, sin precio: no hay nada que revisarle
    // Una línea en $0 (sin precio o con 100 % de descuento) no sale: o se le pone precio o se quita.
    if (c && !(c.neto > 0)) a.push({ nivel: 'rojo', texto: `«${nombre}» sale en $0${c.precio > 0 ? ' (100 % de descuento)' : ''}: ponle precio o quítala.`, ir: `cot-partida-${l.partidaId}` });
    // Bajo el costo con todos los descuentos (el de la línea y el de su partida): se envía solo confirmándolo.
    const neto = c ? c.neto * (1 - (pctPartida.get(l.partidaId || '') || 0) / 100) : 0;
    if (extra.esQuienCotiza && c && c.neto > 0 && c.costoConImprevistos > 0 && neto < c.costoConImprevistos - 0.005) {
      a.push({ nivel: 'rojo', confirmar: 'perdida', ir: `cot-partida-${l.partidaId}`,
        texto: `«${nombre}» queda bajo el costo${(pctPartida.get(l.partidaId || '') || 0) > 0 || (l.descuento || 0) > 0 ? ' con los descuentos' : ''} (solo lo ves tú).` });
    }
    if (l.fuera && (l.costo || 0) > 0 && (l.ganancia === null || l.ganancia === undefined)) a.push({ nivel: 'ambar', texto: `«${l.descripcion || 'Una línea fuera del catálogo'}» no tiene ganancia: se vende a costo.`, ir: `cot-partida-${l.partidaId}` });
  }
  for (const p of doc.partidas || []) {
    if (!p.nombre?.trim()) a.push({ nivel: 'ambar', texto: 'Hay una partida sin nombre.', ir: `cot-partida-${p.id}` });
    if (!lineas.some(l => l.partidaId === p.id)) a.push({ nivel: 'ambar', texto: `La partida «${p.nombre || 'sin nombre'}» no tiene líneas.`, ir: `cot-partida-${p.id}` });
    else if ((pctPartida.get(p.id) || 0) >= 100) a.push({ nivel: 'rojo', texto: `La partida «${p.nombre || 'sin nombre'}» tiene 100 % de descuento: sale en $0.`, ir: `cot-partida-${p.id}` });
    if (doc.que_ve_cliente === 'partidas' && (Number(p.cantidad) !== 1 || p.unidad !== 'global') && r.partidas.get(p.id)?.valorUnitario === null) {
      a.push({ nivel: 'ambar', texto: `En «${p.nombre}» el valor unitario no da exacto: el PDF imprime solo el total.`, ir: `cot-partida-${p.id}` });
    }
  }
  if (cliente && !cliente.rut) a.push({ nivel: 'ambar', texto: 'El cliente no tiene RUT.', ir: 'cot-bloque-cliente' });
  if (cliente && !extra.correoContacto && !cliente.email && !cliente.telefono) a.push({ nivel: 'ambar', texto: 'No hay a quién mandarla: ni el contacto ni el cliente tienen correo o teléfono.', ir: 'cot-bloque-cliente' });
  if (!doc.descripcion_general?.trim()) a.push({ nivel: 'ambar', texto: 'Falta la introducción.', ir: 'cot-bloque-descripcion' });
  if (!doc.aclaraciones?.trim()) a.push({ nivel: 'ambar', texto: 'No hay aclaraciones y garantías.', ir: 'cot-bloque-aclaraciones' });
  const textos = [doc.descripcion_general, doc.aclaraciones, ...(doc.partidas || []).map(p => p.descripcion || ''), ...(doc.secciones || []).map(x => x.texto), extra.importante || ''];
  if (textos.some(t => CUENTA.test(t || ''))) a.push({ nivel: 'ambar', texto: 'Algo que se imprime parece una cuenta bancaria: los datos para transferir ya salen solos al final.', ir: 'cot-bloque-aclaraciones' });
  if ([doc.titulo, ...textos].some(t => NO_IMPRIMIBLE.test(t || ''))) a.push({ nivel: 'ambar', texto: 'Hay caracteres que el PDF no puede imprimir (emojis o símbolos como ★): saldrán como un cuadro.' });
  for (const x of doc.secciones || []) if (x.tipo === 'texto' && !x.texto?.trim()) a.push({ nivel: 'ambar', texto: `La sección «${x.titulo || 'sin título'}» está vacía.`, ir: 'cot-bloque-presentacion' });
  if (doc.valida_hasta_a_mano && doc.valida_hasta && doc.valida_hasta >= extra.hoy) {
    const dias = Math.round((new Date(doc.valida_hasta).getTime() - new Date(extra.hoy).getTime()) / 86_400_000);
    if (dias < extra.diasDeSiempre) a.push({ nivel: 'ambar', texto: `Validez corta: le quedan ${dias} día${dias === 1 ? '' : 's'}.`, ir: 'cot-bloque-cotizacion' });
  }
  // Fase 28: con la facturación activa, lo exento de IVA se confirma (como IV-0080, exenta porque no se facturaba).
  if (extra.facturacionActiva) {
    const cobradas = lineas.filter(l => !sinCobro(l));
    const exentas = cobradas.filter(l => !l.cargo && Number(l.iva) === 0);
    if (exentas.length) a.push({ nivel: 'ambar', ir: 'cot-presupuesto', texto: exentas.length === cobradas.length
      ? 'Toda la cotización va exenta de IVA y la facturación está activa: ¿de verdad es exenta?'
      : `${exentas.length} línea${exentas.length === 1 ? '' : 's'} exenta${exentas.length === 1 ? '' : 's'} de IVA y la facturación está activa: ¿de verdad ${exentas.length === 1 ? 'es exenta' : 'son exentas'}?` });
  }
  // Fase 27: ¿cubre la empresa? Solo avisa (ámbar), para quien cotiza viendo costos.
  const rt = extra.esQuienCotiza ? extra.rentabilidad : null;
  if (rt && lineas.length) {
    const pct = (v: number) => `${(Math.round(v * 10) / 10).toString().replace('.', ',')} %`;
    if (!rt.tieneOperacion) a.push({ nivel: 'ambar', texto: 'No tiene gastos de terreno (bencina, colación, traslados).', ir: 'cot-presupuesto' });
    if (rt.precioHoraPropia !== null && (rt.semaforoHoras === 'rojo' || rt.semaforoHoras === 'ambar')) {
      a.push({ nivel: 'ambar', ir: 'cot-presupuesto', texto: `La hora de mano de obra queda a ${pesos(rt.precioHoraPropia)}. ${textoSemaforo(rt)}.` });
    }
    if (rt.utilidad !== null && rt.utilidadObjetivo !== null && rt.utilidad < rt.utilidadObjetivo - 0.05) {
      a.push({ nivel: 'ambar', texto: `La utilidad queda bajo la buscada (${pct(rt.utilidad)} de ${pct(rt.utilidadObjetivo)}).`, ir: 'cot-presupuesto' });
    }
    if (rt.sinMarcar > 0) a.push({ nivel: 'ambar', texto: 'Hay mano de obra que no dice si la hace el equipo o un externo.', ir: 'cot-presupuesto' });
  }
  // Sin repetir el mismo texto.
  return a.filter((x, i) => a.findIndex(y => y.texto === x.texto) === i);
}

/** Llena una plantilla de mensaje: {cliente} {numero} {titulo} {total} {enlace} {vendedor} {empresa}. */
export function llenarMensaje(plantilla: string, datos: Record<string, string>): string {
  return plantilla.replace(/\{(\w+)\}/g, (_, k) => datos[k] ?? '');
}
