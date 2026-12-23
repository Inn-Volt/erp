'use client';

/**
 * Los ajustes de Finanzas: las tasas con que se estiman los impuestos (las confirma el contador) y qué se
 * cuenta: desde qué día, desde qué mes van los sueldos y qué trabajos quedan fuera (fase 42).
 */

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import NumeroInput from '@/components/NumeroInput';
import { Modal } from '@/components/cotizador/ui';
import { finDeMes, mesDe } from '@/lib/meses';
import { finanzasService, type CargaFinanzas } from '@/services/finanzas';
import { useToast } from '@/hooks/useToast';
import s from './finanzas.module.css';

export default function AjustesFinanzas({ carga, onCerrar, onListo }: { carga: CargaFinanzas; onCerrar: () => void; onListo: () => void }) {
  const { success, error: toastError } = useToast();
  const { datos, paraElegir } = carga;
  const [a, setA] = useState(datos.ajustes);
  const [guardando, setGuardando] = useState(false);
  // Los que ya están fuera, primero; el orden no cambia mientras se marca.
  const [trabajos] = useState(() => [...(paraElegir || [])].sort((x, y) => Number(datos.ajustes.fuera.includes(y.id)) - Number(datos.ajustes.fuera.includes(x.id))));
  const partir = (dia: string) => setA(x => ({ ...x, dia, desde: mesDe(dia), fijosDesde: x.fijosDesde < mesDe(dia) ? mesDe(dia) : x.fijosDesde }));
  const marcar = (id: string) => setA(x => ({ ...x, fuera: x.fuera.includes(id) ? x.fuera.filter(f => f !== id) : [...x.fuera, id] }));
  const guardar = async () => {
    setGuardando(true);
    try { await finanzasService.guardarAjustes(a); success('Ajustes guardados'); onListo(); }
    catch (e) { toastError((e as { message?: string } | null)?.message || 'No se pudo guardar'); }
    finally { setGuardando(false); }
  };
  return (
    <Modal titulo="Ajustes de Finanzas" onCerrar={onCerrar} ancho={560} pie={<>
      <button className="btn btn-ghost" onClick={onCerrar}>Cancelar</button>
      <button className="btn btn-primary" disabled={guardando} onClick={guardar}>{guardando && <Loader2 size={14} className="iv-spin" />} Guardar</button>
    </>}>
      <h3 className={s.seccion}>Qué se cuenta</h3>
      {paraElegir ? <>
        <div className={s.campos}>
          <label className={s.campo}><span className="label-muted">Desde qué día</span>
            <input className="input" type="date" value={a.dia} max={finDeMes(mesDe(datos.hoy))} onChange={e => e.target.value && partir(e.target.value)} />
            <span className={s.ayuda}>Los abonos, las compras y los gastos de antes no se suman. Siguen en sus pantallas.</span></label>
          <label className={s.campo}><span className="label-muted">Sueldos y gastos fijos desde</span>
            <input className="input" type="month" value={a.fijosDesde} min={a.desde} onChange={e => e.target.value && setA(x => ({ ...x, fijosDesde: e.target.value }))} />
            <span className={s.ayuda}>Antes de ese mes solo cuenta lo que registres con «Registrar pago».</span></label>
        </div>
        {trabajos.length > 0 && <div className={s.campo}>
          <span className="label-muted" id="trabajos-fuera">Trabajos que quedan fuera</span>
          <div className={s.lista} role="group" aria-labelledby="trabajos-fuera">
            {trabajos.map(t => (
              <label key={t.id} className={s.check}><input type="checkbox" checked={a.fuera.includes(t.id)} onChange={() => marcar(t.id)} />
                <span>{t.folio} · {t.nombre}<span className={s.origen}>{t.titulo}</span></span></label>
            ))}
          </div>
          <span className={s.ayuda}>Marca los que no son de la empresa: ni sus abonos ni sus costos entran aquí, y no se pide facturarlos.</span>
        </div>}
      </> : <>
        <label className={s.campo}><span className="label-muted">Se lleva la cuenta desde</span>
          <input className="input" type="month" value={a.desde} max={mesDe(datos.hoy)} onChange={e => e.target.value && partir(`${e.target.value}-01`)} />
          <span className={s.ayuda}>Lo anterior a ese mes no se suma.</span></label>
        <p className={s.nota}>Para partir desde un día, dejar los sueldos para más adelante o sacar un trabajo de las cuentas, corre <b>supabase_fase42_finanzas_desde.sql</b> en Supabase.</p>
      </>}

      <h3 className={s.seccion}>Tasas de impuestos</h3>
      <p className={s.nota}>Vienen las del régimen Pro Pyme general (14 D N°3) para 2025 a 2027. Confírmalas con tu contador: depende del régimen en que quedó inscrita la empresa.</p>
      <div className={s.campos}>
        <div className={s.campo}><span className="label-muted">PPM (% de las ventas netas)</span>
          <NumeroInput className="input" sufijo="%" decimales={3} mostrarCero ariaLabel="PPM" value={a.ppmPct} onChange={v => setA(x => ({ ...x, ppmPct: v }))} />
          <span className={s.ayuda}>0,125 % el primer año y mientras se venda menos de 50.000 UF al año; sobre eso, 0,25 %.</span></div>
        <div className={s.campo}><span className="label-muted">Impuesto anual (% de la ganancia)</span>
          <NumeroInput className="input" sufijo="%" decimales={2} mostrarCero ariaLabel="Impuesto anual" value={a.tasaRentaPct} onChange={v => setA(x => ({ ...x, tasaRentaPct: v }))} />
          <span className={s.ayuda}>12,5 % hasta 2027 y 15 % desde 2028. En el régimen transparente pon 0: lo pagan los socios.</span></div>
      </div>
    </Modal>
  );
}
