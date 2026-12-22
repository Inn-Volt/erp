'use client';

/**
 * Ventas → Cotizador (el de TecApp, adaptado a InnVolt).
 *   /cotizador                      nueva
 *   /cotizador?edit=<id>            abrir una
 *   /cotizador?clone=<id>           clonar (copia nueva en borrador)
 *   /cotizador?cliente=<id>         nueva para ese cliente
 *   /cotizador?solicitud=<id>       nueva desde una solicitud analizada con IA
 *   /cotizador?visita=<id>          nueva desde una visita de la agenda (lo que se vio y sus fotos)
 *   /cotizador?ot=<id>              nueva desde una OT (de antes)
 *   /cotizador?hh=<id>              nueva desde un anteproyecto de la Calculadora HH
 *   /cotizador?informe=<id>         nueva desde un informe de servicio: la IA lo lee y pregunta lo que falta
 */

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import EditorCotizacion from '@/components/cotizador/EditorCotizacion';

function Cotizador() {
  const sp = useSearchParams();
  const id = sp.get('edit');
  const clone = sp.get('clone');
  return (
    <EditorCotizacion key={id || clone || 'nueva'} id={id} clonarDe={clone}
      clienteInicial={sp.get('cliente')} solicitudInicial={sp.get('solicitud')} otInicial={sp.get('ot')} visitaInicial={sp.get('visita')} proyectoInicial={sp.get('proyecto')} hhInicial={sp.get('hh')} informeInicial={sp.get('informe')} rapidaInicial={sp.get('rapida') === '1'} />
  );
}

export default function CotizadorPage() {
  return (
    <Suspense fallback={<div style={{ padding: '3rem', display: 'flex', justifyContent: 'center' }}><Loader2 className="iv-spin" /></div>}>
      <Cotizador />
    </Suspense>
  );
}
