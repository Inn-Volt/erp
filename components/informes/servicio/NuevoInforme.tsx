'use client';

/** Empezar un informe: qué fue y para quién. Con eso ya se puede sacar fotos; lo demás se completa después. */

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, X } from 'lucide-react';
import { informesServicio, type InformeNuevo } from '@/services/informesServicio';
import { TIPOS_INFORME, type TipoInforme } from '@/lib/informeServicio';
import { useToast } from '@/hooks/useToast';
import { fechaLocal } from '@/utils';
import ElegirCliente, { type ClienteInforme } from './ElegirCliente';
import { horaAhora } from './PasoDatos';

export default function NuevoInforme({ base, onCerrar }: {
  /** Lo que ya se sabe si nace de una visita o de un trabajo (entonces no se pregunta el cliente). */
  base?: InformeNuevo; onCerrar: () => void;
}) {
  const router = useRouter();
  const { error: toastError } = useToast();
  const [cliente, setCliente] = useState<ClienteInforme>({ cliente_id: null, cliente_nombre: '', cliente_rut: null });
  const [creando, setCreando] = useState<TipoInforme | null>(null);

  const crear = async (tipo: TipoInforme) => {
    setCreando(tipo);
    try {
      // Hecho en terreno, la hora de llegada es la de ahora; si viene de una visita, la pone la visita.
      const id = await informesServicio.crear({ fecha: fechaLocal(), hora_inicio: horaAhora(), ...cliente, ...base, tipo });
      router.push(`/informes/${id}`);
    } catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo crear el informe'); setCreando(null); }
  };

  return (
    <div className="modal-overlay" onClick={e => { if (e.target === e.currentTarget && !creando) onCerrar(); }}>
      <div className="modal-box" role="dialog" aria-modal="true" aria-label="Nuevo informe">
        <div className="flex items-center justify-between gap-3 px-4 pt-4">
          <h2 className="m-0 text-[1.15rem] font-bold text-content">Nuevo informe</h2>
          <button type="button" className="btn btn-ghost h-11 w-11 p-0" onClick={onCerrar} aria-label="Cerrar"><X size={18} /></button>
        </div>
        <div className="flex flex-col gap-4 p-4">
          {!base && (
            <div className="flex flex-col gap-1.5">
              <p className="m-0 text-[0.9rem] font-semibold text-content">¿Para quién? <span className="font-normal text-content-muted">(lo puedes poner después)</span></p>
              <ElegirCliente id={cliente.cliente_id} nombre={cliente.cliente_nombre} onElegir={setCliente} />
            </div>
          )}
          <div className="flex flex-col gap-2">
            <p className="m-0 text-[0.9rem] font-semibold text-content">¿Qué fue?</p>
            {TIPOS_INFORME.map(t => (
              <button key={t.clave} type="button" disabled={!!creando} onClick={() => crear(t.clave)}
                className="flex min-h-14 items-center gap-3 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-left hover:border-[var(--y-brand)] hover:bg-surface-3 disabled:opacity-60">
                <span className="min-w-0 flex-1"><span className="block text-[0.98rem] font-semibold text-content">{t.nombre}</span><span className="block text-[0.82rem] text-content-muted">{t.ayuda}</span></span>
                {creando === t.clave && <Loader2 size={17} className="iv-spin shrink-0 text-content-muted" />}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
