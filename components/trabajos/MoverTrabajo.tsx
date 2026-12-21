'use client';

/**
 * Mover un trabajo: iniciar, terminar o volver a ejecución. Si falta pagar el anticipo, la base no lo
 * deja partir y aquí se pide por qué se parte igual (queda registrado en el trabajo, fase 15).
 */

import { useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import { Modal } from '@/components/cotizador/ui';
import { confirmar } from '@/components/Dialogos';
import { indicadoresDelDia } from '@/hooks/useValoresDia';
import { useToast } from '@/hooks/useToast';
import { enMonedaExtranjera } from '@/lib/cotizador/planCobro';
import { estadoTrabajo, type EstadoTrabajo, type HitoCobro } from '@/lib/cotizador/tipos';
import { anticipoPendienteDe, trabajosService } from '@/services/trabajos';
import { formatFolio } from '@/utils';

type Movible = { id: string; folio: number; /** Para poner al día la UF y el dólar si cobra en esas monedas. */ plan?: HitoCobro[] };

export function useMoverTrabajo(onListo: () => void) {
  const { success, error: toastError } = useToast();
  const [pide, setPide] = useState<(Movible & { falta: string }) | null>(null);
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState<string | null>(null);

  const mover = async (t: Movible, estado: EstadoTrabajo, sinAnticipo?: string) => {
    if (estado === 'terminado' && !(await confirmar(`¿Marcar ${formatFolio(t.folio)} como terminado? Lo que se cobra «al terminar» queda por cobrar.`))) return;
    setOcupado(t.id);
    try {
      if (estado === 'terminado' && t.plan?.some(h => h.cuando === 'terminar' && enMonedaExtranjera(h))) await indicadoresDelDia(true);
      await trabajosService.cambiarEstado(t.id, estado, sinAnticipo);
      success(`Trabajo ${estadoTrabajo(estado).nombre.toLowerCase()}`);
      setPide(null); setMotivo('');
      onListo();
    } catch (e) {
      const falta = anticipoPendienteDe(e);
      if (falta) setPide({ ...t, falta });
      else toastError(e instanceof Error ? e.message : 'No se pudo mover el trabajo');
    } finally { setOcupado(null); }
  };

  const modal = pide && (
    <Modal titulo="El anticipo no está pagado" ancho={460} onCerrar={() => setPide(null)} pie={<>
      <button className="btn btn-ghost" onClick={() => setPide(null)}>Esperar el pago</button>
      <button className="btn btn-primary" disabled={!motivo.trim() || !!ocupado} onClick={() => mover(pide, 'en_ejecucion', motivo.trim())}>
        {ocupado ? <Loader2 size={13} className="iv-spin" /> : <Play size={13} />} Partir igual</button>
    </>}>
      <p style={{ margin: 0, fontSize: 'var(--fs-md)' }}>{formatFolio(pide.folio)}: {pide.falta.charAt(0).toUpperCase() + pide.falta.slice(1)}</p>
      <textarea className="input" rows={3} autoFocus value={motivo} onChange={e => setMotivo(e.target.value)} style={{ resize: 'vertical' }} aria-label="Por qué se parte igual"
        placeholder="Ej.: el cliente transfirió hoy y llega mañana; urgencia acordada con gerencia…" />
      <p style={{ margin: 0, fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>
        Queda registrado en el trabajo. Si es un cliente de confianza, márcalo en su ficha y no se volverá a pedir.</p>
    </Modal>
  );

  return { mover, modal, ocupado };
}
