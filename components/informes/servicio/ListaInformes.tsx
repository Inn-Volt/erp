'use client';

/** Informes de servicio en filas (la sección Informes, una visita o un trabajo). */

import Link from 'next/link';
import { Trash2 } from 'lucide-react';
import { folioServicio, tipoInforme } from '@/lib/informeServicio';
import { informesServicio, type InformeResumen } from '@/services/informesServicio';
import { useToast } from '@/hooks/useToast';
import { confirmar } from '@/components/Dialogos';
import { formatDate } from '@/utils';

export default function ListaInformes({ lista, nombres = {}, conCliente, onBorrado }: {
  lista: InformeResumen[];
  /** Nombre de cada técnico, para la sección general. */
  nombres?: Record<string, string>;
  conCliente?: boolean;
  /** Si viene, los borradores se pueden eliminar. */
  onBorrado?: (id: string) => void;
}) {
  const { error: toastError } = useToast();
  const eliminar = async (i: InformeResumen) => {
    if (!(await confirmar(`¿Eliminar el borrador ${folioServicio(i.folio)}${i.titulo ? ` (${i.titulo})` : ''} con sus fotos? No se puede deshacer.`))) return;
    try { await informesServicio.eliminar(i.id); onBorrado!(i.id); }
    catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo eliminar'); }
  };
  return (
    <div className="flex flex-col">
      {lista.map(i => {
        const listo = i.estado === 'terminado';
        const detalle = [folioServicio(i.folio), formatDate(i.fecha), conCliente ? i.titulo && tipoInforme(i.tipo).nombre : '', i.tecnico_id && nombres[i.tecnico_id]].filter(Boolean).join(' · ');
        return (
          <div key={i.id} className="flex items-center gap-2 border-b border-line last:border-0">
            <Link href={`/informes/${i.id}`} className="flex min-h-[4rem] min-w-0 flex-1 items-center gap-3 px-3.5 py-2.5 no-underline hover:bg-surface-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.95rem] font-semibold text-content">{i.titulo || tipoInforme(i.tipo).nombre}</span>
                {conCliente && <span className="block truncate text-[0.85rem] text-content">{i.cliente_nombre || 'Sin cliente'}</span>}
                <span className="block truncate text-[0.78rem] text-content-muted">{detalle}</span>
              </span>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[0.74rem] font-semibold ${listo ? 'bg-[var(--success-soft)] text-[var(--success)]' : 'bg-[var(--y-soft)] text-content'}`}>{listo ? (i.firmado_at ? 'Firmado' : 'Terminado') : 'Borrador'}</span>
            </Link>
            {onBorrado && !listo && <button type="button" className="btn btn-ghost btn-sm mr-2 shrink-0" onClick={() => eliminar(i)} aria-label={`Eliminar ${folioServicio(i.folio)}`}><Trash2 size={14} /></button>}
          </div>
        );
      })}
    </div>
  );
}
