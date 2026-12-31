'use client';

/** Los informes de servicio de una visita, de un trabajo o de una solicitud (fase 46), y el botón para hacer uno con sus datos puestos. */

import { useCallback, useEffect, useState } from 'react';
import { FileText } from 'lucide-react';
import { useFase } from '@/lib/fases';
import { usePermisos } from '@/hooks/usePermisos';
import { informesServicio, type InformeNuevo, type InformeResumen } from '@/services/informesServicio';
import ListaInformes from './ListaInformes';
import NuevoInforme from './NuevoInforme';

export default function InformesServicioDe({ de, base, onCargados, compacto }: {
  de: { agendamiento_id: string } | { cotizacion_id: string } | { solicitud_id: string };
  base: InformeNuevo;
  onCargados?: (lista: InformeResumen[]) => void;
  /** Entre otros botones de un panel angosto. */
  compacto?: boolean;
}) {
  const { puede, puedeAlguno } = usePermisos();
  const fase34 = useFase(34);
  const [lista, setLista] = useState<InformeResumen[]>([]);
  const [nuevo, setNuevo] = useState(false);
  const ve = fase34 && puedeAlguno(['informes.ver', 'informes.crear']);
  const clave = JSON.stringify(de);
  const cargar = useCallback(() => {
    informesServicio.listar(JSON.parse(clave)).then(l => { setLista(l); onCargados?.(l); }).catch(() => {});
  }, [clave, onCargados]);
  useEffect(() => { if (ve) cargar(); }, [ve, cargar]);
  if (!ve || (!lista.length && !puede('informes.crear'))) return null;
  return (
    <div className="flex flex-col gap-2">
      {lista.length > 0 && <div className="overflow-hidden rounded-xl border border-line"><ListaInformes lista={lista} onBorrado={puede('informes.crear') ? cargar : undefined} /></div>}
      {puede('informes.crear') && <button type="button" className={compacto ? 'btn btn-ghost btn-sm w-full justify-center' : 'btn btn-primary h-12 rounded-xl md:self-start'} onClick={() => setNuevo(true)}><FileText size={compacto ? 13 : 16} /> Hacer informe para el cliente</button>}
      {nuevo && <NuevoInforme base={{ ...base, ...de }} onCerrar={() => setNuevo(false)} />}
    </div>
  );
}
