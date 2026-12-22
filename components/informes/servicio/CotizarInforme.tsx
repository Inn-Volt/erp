'use client';

/**
 * Del informe a la cotización (fase 37): lo que el informe deja por resolver, el botón para cotizarlo
 * (con la IA, que lee el informe y pregunta solo lo que falta) y las cotizaciones que ya salieron de él.
 * Lo ve quien puede cotizar.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { FileText, Sparkles } from 'lucide-react';
import { usePermisos } from '@/hooks/usePermisos';
import { useFase } from '@/lib/fases';
import { puntosPorHacer } from '@/lib/informeCotizacion';
import type { InformeServicio } from '@/lib/informeServicio';
import { informesServicio, type CotizacionDeInforme } from '@/services/informesServicio';
import { EstadoPill } from '@/components/cotizador/ui';
import { formatFolio } from '@/utils';

export default function CotizarInforme({ d }: { d: InformeServicio }) {
  const { puede } = usePermisos();
  const enlazadas = useFase(37);
  const [cotizaciones, setCotizaciones] = useState<CotizacionDeInforme[]>([]);
  useEffect(() => {
    if (!enlazadas) return;
    let vivo = true;
    informesServicio.cotizaciones(d.id).then(c => { if (vivo) setCotizaciones(c); }).catch(() => {});
    return () => { vivo = false; };
  }, [enlazadas, d.id]);

  if (!puede('cotizaciones.crear')) return null;
  const pendientes = puntosPorHacer(d);
  const altas = pendientes.filter(x => x.p.prioridad === 'alta').length;
  const conIA = puede('ia.usar');
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-[var(--y-brand)] bg-surface px-4 py-3.5" aria-label="Cotizar este informe">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-[200px] flex-1">
          <p className="m-0 font-semibold">
            {pendientes.length ? `${pendientes.length} ${pendientes.length === 1 ? 'punto' : 'puntos'} por resolver${altas ? ` · ${altas} de prioridad alta` : ''}` : 'Cotizar a partir de este informe'}
          </p>
          <p className="m-0 text-[13px] text-content-muted">
            {conIA ? 'La IA lee el informe, te pregunta solo lo que falta para el precio y arma la cotización con tu biblioteca.'
              : 'La cotización parte con el cliente, lo que se encontró y lo que se propone.'}
          </p>
        </div>
        <Link href={`/cotizador?informe=${d.id}`} className="btn btn-primary h-11 rounded-full">
          {conIA ? <Sparkles size={15} /> : <FileText size={15} />} {cotizaciones.length ? 'Otra cotización' : conIA ? 'Cotizar con IA' : 'Cotizar'}
        </Link>
      </div>
      {cotizaciones.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-line pt-3">
          <p className="m-0 text-[13px] font-semibold text-content-muted">Cotizaciones de este informe</p>
          {cotizaciones.map(c => (
            <Link key={c.id} href={`/cotizador?edit=${c.id}`} className="flex min-h-11 flex-wrap items-center gap-2 rounded-xl px-1 text-content no-underline hover:bg-surface-2">
              <b>{formatFolio(c.folio)}</b>
              <span className="min-w-0 flex-1 truncate">{c.titulo}</span>
              <EstadoPill estado={c.estado} />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
