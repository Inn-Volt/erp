'use client';

/**
 * Los gastos rendidos en un informe o en una tarea, con el botón para rendir otro ahí mismo (fase 44).
 * Cada uno ve los suyos; quien paga las rendiciones los ve todos. No sale en el PDF del cliente.
 */

import { useCallback, useEffect, useState } from 'react';
import { Receipt } from 'lucide-react';
import NuevoGasto from '@/components/gastos/NuevoGasto';
import { useFase } from '@/lib/fases';
import type { DestinoGasto } from '@/lib/destinoGasto';
import { usePermisos } from '@/hooks/usePermisos';
import { CATEGORIAS_GASTO, gastosService, type Gasto } from '@/services/operacion';
import { formatCLP, formatDate } from '@/utils';

/** El botón «Rendir gasto» con su formulario, ya puesto en ese destino. */
export function RendirAqui({ destino, className = 'btn btn-ghost btn-sm', texto = 'Rendir gasto', onListo }: {
  destino: DestinoGasto; className?: string; texto?: string; onListo?: () => void;
}) {
  const { puede } = usePermisos();
  const aplicada = useFase(44);
  const [abierto, setAbierto] = useState(false);
  if (!aplicada || !puede('gastos.crear')) return null;
  return <>
    <button type="button" className={className} onClick={() => setAbierto(true)}><Receipt size={15} /> {texto}</button>
    {abierto && <NuevoGasto destinos={[destino]} destinoInicial={destino.valor} anticipos={[]}
      onClose={() => setAbierto(false)} onListo={() => { setAbierto(false); onListo?.(); }} />}
  </>;
}

export default function GastosDe({ destino }: { destino: DestinoGasto }) {
  const { puede } = usePermisos();
  const aplicada = useFase(44);
  const [gastos, setGastos] = useState<Gasto[]>([]);
  const cargar = useCallback(() => { gastosService.de(destino.valor).then(setGastos).catch(() => setGastos([])); }, [destino.valor]);
  useEffect(() => { if (aplicada) cargar(); }, [aplicada, cargar]);
  if (!aplicada || (!gastos.length && !puede('gastos.crear'))) return null;
  return (
    <div className="flex flex-col items-start gap-1.5 text-sm">
      {gastos.length > 0 && <p className="m-0 font-semibold text-content">Gastos rendidos: {formatCLP(gastos.reduce((s, g) => s + Number(g.monto), 0))}</p>}
      {gastos.map(g => (
        <p key={g.id} className="m-0 text-content">{formatCLP(Number(g.monto))} · {CATEGORIAS_GASTO.find(c => c.clave === g.categoria)?.nombre || g.categoria}{g.descripcion ? ` · ${g.descripcion}` : ''}
          <span className="text-content-muted"> · {formatDate(g.fecha)}</span></p>
      ))}
      <RendirAqui destino={destino} onListo={cargar} />
    </div>
  );
}
