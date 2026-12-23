'use client';

/** Las tasas con que se estiman los impuestos y desde qué mes se lleva la cuenta (las confirma el contador). */

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import NumeroInput from '@/components/NumeroInput';
import { Modal } from '@/components/cotizador/ui';
import type { DatosFinanzas } from '@/lib/finanzas';
import { mesDe } from '@/lib/meses';
import { finanzasService } from '@/services/finanzas';
import { useToast } from '@/hooks/useToast';
import s from './finanzas.module.css';

export default function AjustesFinanzas({ datos, onCerrar, onListo }: { datos: DatosFinanzas; onCerrar: () => void; onListo: () => void }) {
  const { success, error: toastError } = useToast();
  const [a, setA] = useState(datos.ajustes);
  const [guardando, setGuardando] = useState(false);
  const guardar = async () => {
    setGuardando(true);
    try { await finanzasService.guardarAjustes(a); success('Tasas guardadas'); onListo(); }
    catch (e) { toastError((e as { message?: string } | null)?.message || 'No se pudo guardar'); }
    finally { setGuardando(false); }
  };
  return (
    <Modal titulo="Tasas de impuestos" onCerrar={onCerrar} ancho={500} pie={<>
      <button className="btn btn-ghost" onClick={onCerrar}>Cancelar</button>
      <button className="btn btn-primary" disabled={guardando} onClick={guardar}>{guardando && <Loader2 size={14} className="iv-spin" />} Guardar</button>
    </>}>
      <p className={s.nota}>Vienen las del régimen Pro Pyme general (14 D N°3) para 2025 a 2027. Confírmalas con tu contador: depende del régimen en que quedó inscrita la empresa.</p>
      <div className={s.campos}>
        <div className={s.campo}><span className="label-muted">PPM (% de las ventas netas)</span>
          <NumeroInput className="input" sufijo="%" decimales={3} mostrarCero ariaLabel="PPM" value={a.ppmPct} onChange={v => setA(x => ({ ...x, ppmPct: v }))} />
          <span className={s.ayuda}>0,125 % el primer año y mientras se venda menos de 50.000 UF al año; sobre eso, 0,25 %.</span></div>
        <div className={s.campo}><span className="label-muted">Impuesto anual (% de la ganancia)</span>
          <NumeroInput className="input" sufijo="%" decimales={2} mostrarCero ariaLabel="Impuesto anual" value={a.tasaRentaPct} onChange={v => setA(x => ({ ...x, tasaRentaPct: v }))} />
          <span className={s.ayuda}>12,5 % hasta 2027 y 15 % desde 2028. En el régimen transparente pon 0: lo pagan los socios.</span></div>
        <label className={s.campo}><span className="label-muted">Se lleva la cuenta desde</span>
          <input className="input" type="month" value={a.desde} max={mesDe(datos.hoy)} onChange={e => e.target.value && setA(x => ({ ...x, desde: e.target.value }))} />
          <span className={s.ayuda}>Lo anterior a ese mes no se suma.</span></label>
      </div>
    </Modal>
  );
}
