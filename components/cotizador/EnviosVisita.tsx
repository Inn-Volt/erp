'use client';

/** Las propuestas de visita enviadas: en qué está cada una, quién la firmó, su enlace y su solicitud. */

import Link from 'next/link';
import { Ban, Copy, ExternalLink } from 'lucide-react';
import { confirmar } from '@/components/Dialogos';
import { Bloque, Chip, Fila, Vacio } from '@/components/Piezas';
import { useToast } from '@/hooks/useToast';
import { enlaceVisita, propuestaVisitaService, type EnvioVisita } from '@/services/propuestaVisita';
import { fechaLocal, formatDate } from '@/utils';

/** Lo más importante primero: si se firmó, si se anuló, si venció, si la abrió. */
function estadoDe(e: EnvioVisita): { texto: string; color: string } {
  if (e.estado === 'Aceptada') return { texto: 'Firmada', color: 'var(--success)' };
  if (e.estado === 'Anulada') return { texto: 'Anulada', color: 'var(--muted)' };
  if (e.valida_hasta && e.valida_hasta < fechaLocal()) return { texto: 'Vencida', color: 'var(--warning)' };
  return e.vista_at ? { texto: 'La abrió', color: 'var(--info)' } : { texto: 'Enviada', color: 'var(--muted)' };
}

export default function EnviosVisita({ envios, onCambio }: { envios: EnvioVisita[] | null; onCambio: () => void }) {
  const { success, error: toastError } = useToast();

  const copiar = async (e: EnvioVisita) => {
    try { await navigator.clipboard.writeText(enlaceVisita(e.token)); success('Enlace copiado'); }
    catch { toastError('No se pudo copiar el enlace.'); }
  };
  const anular = async (e: EnvioVisita) => {
    if (!(await confirmar({ mensaje: `¿Anular la propuesta enviada el ${formatDate(e.created_at)}? El enlace deja de servir.`, aceptar: 'Anular', peligro: true }))) return;
    try { await propuestaVisitaService.anular(e.id); success('Propuesta anulada'); onCambio(); }
    catch (x) { toastError((x as { message?: string })?.message || 'No se pudo anular'); }
  };

  return (
    <Bloque titulo="Enviadas">
      {!envios ? <div className="skeleton m-4" style={{ height: 60 }} />
        : !envios.length ? <Vacio titulo="Todavía no has enviado ninguna">Cada envío tiene su enlace. Cuando el cliente la firma, te llega como solicitud con sus datos.</Vacio>
        : envios.map(e => {
          const { texto, color } = estadoDe(e);
          return (
            <Fila key={e.id} titulo={e.nombre || `Enviada el ${formatDate(e.created_at)}`} lado={<Chip color={color}>{texto}</Chip>}
              detalle={e.aceptada_at ? `Firmó el ${formatDate(e.aceptada_at)}` : e.valida_hasta ? `Válida hasta el ${formatDate(e.valida_hasta)}` : 'Sin fecha de vencimiento'}
              acciones={<span className="flex shrink-0 items-center gap-1">
                {e.solicitud_id && <Link href={`/solicitudes?ver=${e.solicitud_id}`} className="btn btn-ghost btn-sm">Solicitud</Link>}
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
