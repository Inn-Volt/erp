'use client';

/** Las propuestas de visita enviadas: en qué está cada una, quién se registró o la firmó, su enlace, su cliente y su solicitud. */

import Link from 'next/link';
import { Ban, Copy, ExternalLink, MessageCircle, Pencil, RotateCcw } from 'lucide-react';
import { confirmar, pedirTexto } from '@/components/Dialogos';
import { Bloque, Chip, Fila, Vacio } from '@/components/Piezas';
import { useToast } from '@/hooks/useToast';
import { useFase } from '@/lib/fases';
import { telefonoWhatsApp } from '@/lib/telefono';
import { enlaceVisita, propuestaVisitaService, type EnvioVisita } from '@/services/propuestaVisita';
import { fechaLocal, formatDate } from '@/utils';

/** Lo más importante primero: si se firmó, si se anuló, si venció, si se registró, si la abrió. */
function estadoDe(e: EnvioVisita): { texto: string; color: string } {
  if (e.estado === 'Aceptada') return { texto: 'Firmada', color: 'var(--success)' };
  if (e.estado === 'Anulada') return { texto: 'Anulada', color: 'var(--muted)' };
  if (e.valida_hasta && e.valida_hasta < fechaLocal()) return { texto: 'Vencida', color: 'var(--warning)' };
  if (e.registrada_at) return { texto: 'Se registró', color: 'var(--y)' };
  return e.vista_at ? { texto: 'La abrió', color: 'var(--info)' } : { texto: 'Enviada', color: 'var(--muted)' };
}

/** El del cliente desde que deja sus datos; antes, el que se le puso al enviarla. */
const nombreDe = (e: EnvioVisita) => e.empresa || e.nombre || e.referencia || `Enviada el ${formatDate(e.created_at)}`;

/** Para el que dejó sus datos y no ha firmado. */
function recordatorio(e: EnvioVisita): string | null {
  const wa = telefonoWhatsApp(e.telefono);
  if (!wa || !e.registrada_at || estadoDe(e).texto !== 'Se registró') return null;
  const texto = `Hola ${(e.nombre || '').split(' ')[0]}, ya tenemos tus datos para la visita técnica. Falta tu firma para confirmarla, la puedes hacer aquí:\n${enlaceVisita(e.token)}`;
  return `https://wa.me/${wa}?text=${encodeURIComponent(texto)}`;
}

export default function EnviosVisita({ envios, onCambio }: { envios: EnvioVisita[] | null; onCambio: () => void }) {
  const { success, error: toastError } = useToast();
  const conNombre = useFase(46);

  const copiar = async (e: EnvioVisita) => {
    try { await navigator.clipboard.writeText(enlaceVisita(e.token)); success('Enlace copiado'); }
    catch { toastError('No se pudo copiar el enlace.'); }
  };
  const anular = async (e: EnvioVisita) => {
    if (!(await confirmar({ mensaje: `¿Anular la propuesta de «${nombreDe(e)}»? El enlace deja de servir.`, aceptar: 'Anular', peligro: true }))) return;
    try { await propuestaVisitaService.anular(e.id); success('Propuesta anulada'); onCambio(); }
    catch (x) { toastError((x as { message?: string })?.message || 'No se pudo anular'); }
  };
  const restaurar = async (e: EnvioVisita) => {
    if (!(await confirmar({ mensaje: `¿Restaurar la propuesta de «${nombreDe(e)}»? Su mismo enlace vuelve a servir y la validez parte de nuevo hoy. Mantiene el valor con que se envió.`, aceptar: 'Restaurar' }))) return;
    try { await propuestaVisitaService.restaurar(e.id); success('Propuesta restaurada'); onCambio(); }
    catch (x) { toastError((x as { message?: string })?.message || 'No se pudo restaurar'); }
  };
  const nombrar = async (e: EnvioVisita) => {
    const nombre = await pedirTexto({ titulo: '¿Para quién es?', mensaje: 'Solo lo ves tú. Cuando el cliente deje sus datos, se muestra su nombre.', valor: e.referencia || '', obligatorio: true, maximo: 120, aceptar: 'Guardar' });
    if (!nombre || nombre === e.referencia) return;
    try { await propuestaVisitaService.nombrar(e.id, nombre); success('Nombre guardado'); onCambio(); }
    catch (x) { toastError((x as { message?: string })?.message || 'No se pudo guardar el nombre'); }
  };

  return (
    <Bloque titulo="Enviadas">
      {!envios ? <div className="skeleton m-4" style={{ height: 60 }} />
        : !envios.length ? <Vacio titulo="Todavía no has enviado ninguna">Cada envío tiene su enlace. Cuando el cliente responde, te llega como solicitud con sus datos.</Vacio>
        : envios.map(e => {
          const { texto, color } = estadoDe(e), recordar = recordatorio(e);
          return (
            <Fila key={e.id} titulo={nombreDe(e)}
              detalle={<><Chip color={color}>{texto}</Chip> {e.aceptada_at ? `el ${formatDate(e.aceptada_at)}` : e.registrada_at ? `el ${formatDate(e.registrada_at)}, falta su firma` : texto === 'Anulada' ? 'El enlace no sirve' : e.valida_hasta ? `${texto === 'Vencida' ? 'Valía' : 'Vale'} hasta el ${formatDate(e.valida_hasta)}` : 'Sin fecha de vencimiento'}
                {e.referencia && (nombreDe(e) === e.referencia ? ` · Enviada el ${formatDate(e.created_at)}` : ` · La anotaste como «${e.referencia}»`)}</>}
              acciones={<span className="flex max-w-full shrink-0 flex-wrap items-center gap-1">
                {recordar && <a href={recordar} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm" title="Recordarle por WhatsApp que falta su firma"><MessageCircle size={13} /> Recordar</a>}
                {e.cliente_id && <Link href={`/clientes/${e.cliente_id}`} className="btn btn-ghost btn-sm">Cliente</Link>}
                {e.solicitud_id && <Link href={`/solicitudes?ver=${e.solicitud_id}`} className="btn btn-ghost btn-sm">Solicitud</Link>}
                {conNombre && !e.registrada_at && !e.aceptada_at && <button type="button" className="btn btn-ghost btn-sm" aria-label="Cambiar el nombre" title="Cambiar el nombre" onClick={() => nombrar(e)}><Pencil size={13} /></button>}
                {conNombre && (texto === 'Anulada' || texto === 'Vencida') && <button type="button" className="btn btn-ghost btn-sm" onClick={() => restaurar(e)}><RotateCcw size={13} /> Restaurar</button>}
                <a href={`${enlaceVisita(e.token)}?interno=1`} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm" aria-label="Ver como la ve el cliente" title="Ver como la ve el cliente"><ExternalLink size={13} /></a>
                {e.estado === 'Enviada' && <>
                  <button type="button" className="btn btn-ghost btn-sm" aria-label="Copiar el enlace" title="Copiar el enlace" onClick={() => copiar(e)}><Copy size={13} /></button>
                  <button type="button" className="btn btn-ghost btn-sm" aria-label="Anular" title="Anular" onClick={() => anular(e)}><Ban size={13} /></button>
                </>}
              </span>} />
          );
        })}
    </Bloque>
  );
}
