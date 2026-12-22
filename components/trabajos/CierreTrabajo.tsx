'use client';

/**
 * Cierre del trabajo (fase 29): la foto del trabajo (lo cotizado contra lo real, horas propias y su
 * valor, desvío de materiales, operación no presupuestada), la causa del desvío y lo aprendido. Se
 * guarda (o se recalcula) sin cambiar ningún dato del trabajo, y se baja en Excel. Lo aprendido se
 * muestra al cotizar el próximo trabajo del mismo tipo.
 */

import { useState } from 'react';
import { Check, Download, Loader2 } from 'lucide-react';
import { Modal } from '@/components/cotizador/ui';
import { CAUSAS_CIERRE, type CausaCierre, type ResumenCierre } from '@/lib/horaPropia';
import { nombreTipo, type TipoCosto } from '@/lib/controlProyecto';
import { descargarExcel } from '@/lib/excel';
import { cierresService, type CierreTrabajo as Cierre } from '@/services/cierres';
import { useToast } from '@/hooks/useToast';
import { fechaLocal, formatCLP } from '@/utils';
import s from './CierreTrabajo.module.css';

const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')} %`);

export default function CierreTrabajo({ cotId, folio, resumen, cierre, onCerrar, onGuardado }: {
  cotId: string; folio: string; resumen: ResumenCierre; cierre: Cierre | null;
  onCerrar: () => void; onGuardado: () => void;
}) {
  const { success, error: toastError } = useToast();
  const [causa, setCausa] = useState<CausaCierre | ''>(cierre?.causa || '');
  const [texto, setTexto] = useState(cierre?.aprendizaje || '');
  const [guardando, setGuardando] = useState(false);
  const r = resumen;
  const tipos = Object.entries(r.porTipo) as [TipoCosto, { presupuesto: number; real: number }][];

  const guardar = async () => {
    setGuardando(true);
    try {
      await cierresService.guardar(cotId, { resumen: r, causa: causa || null, aprendizaje: texto });
      success(cierre ? 'Cierre recalculado' : 'Trabajo cerrado');
      onGuardado();
    } catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo guardar el cierre'); }
    finally { setGuardando(false); }
  };
  const excel = () => descargarExcel([
    { nombre: 'Cierre', filas: [
      { Concepto: 'Venta neta', Valor: r.venta },
      { Concepto: 'Costo cotizado', Valor: r.costoCotizado }, { Concepto: 'Costo real', Valor: r.costoReal },
      { Concepto: 'Utilidad cotizada %', Valor: r.utilidadCotizada ?? '' }, { Concepto: 'Utilidad real %', Valor: r.utilidadReal ?? '' },
      { Concepto: 'Horas propias cotizadas', Valor: r.horasPropiasCotizadas }, { Concepto: 'Horas propias reales', Valor: r.horasPropiasReales },
      { Concepto: 'Valor de la hora propia', Valor: r.valorHoraPropia ?? '' },
      { Concepto: 'Desvío de materiales %', Valor: r.desvioMateriales ?? '' },
      { Concepto: 'Operación no presupuestada', Valor: r.operacionNoPresupuestada },
      { Concepto: 'Causa', Valor: CAUSAS_CIERRE.find(c => c.clave === causa)?.nombre || '' },
      { Concepto: 'Lo aprendido', Valor: texto },
    ] },
    { nombre: 'Por tipo', filas: tipos.map(([t, c]) => ({ Tipo: nombreTipo(t), Presupuesto: c.presupuesto, Real: c.real, Diferencia: c.real - c.presupuesto })) },
  ], `Cierre_${folio}_${fechaLocal()}.xlsx`);

  return (
    <Modal titulo={`Cierre del trabajo · ${folio}`} onCerrar={onCerrar} ancho={620} pie={<>
      <button className="btn btn-ghost" onClick={excel}><Download size={14} /> Excel</button>
      <button className="btn btn-primary" disabled={guardando} onClick={guardar}>
        {guardando ? <Loader2 size={14} className="iv-spin" /> : <Check size={14} />} {cierre ? 'Recalcular y guardar' : 'Cerrar el trabajo'}</button>
    </>}>
      <p className={s.ayuda}>Cerrar guarda la foto de hoy: no cambia ningún dato del trabajo y se puede recalcular después.</p>
      <div className={s.kpis}>
        <div><span>Utilidad</span><b>{pct(r.utilidadReal)}</b><small>cotizada {pct(r.utilidadCotizada)}</small></div>
        <div><span>Hora propia</span><b>{r.valorHoraPropia !== null ? formatCLP(r.valorHoraPropia) : '—'}</b>
          <small>{r.horasPropiasReales} h reales de {r.horasPropiasCotizadas} cotizadas</small></div>
        <div><span>Materiales</span><b>{r.desvioMateriales === null ? '—' : pct(Math.abs(r.desvioMateriales))}</b><small>{(r.desvioMateriales || 0) < 0 ? 'bajo' : 'sobre'} lo presupuestado</small></div>
        <div><span>Operación sin presupuesto</span><b>{formatCLP(r.operacionNoPresupuestada)}</b></div>
      </div>
      {tipos.length > 0 && (
        <table className={s.tabla}>
          <thead><tr><th>Tipo</th><th>Presupuesto</th><th>Real</th></tr></thead>
          <tbody>{tipos.map(([t, c]) => <tr key={t}><td>{nombreTipo(t)}</td><td>{formatCLP(c.presupuesto)}</td><td className={c.real > c.presupuesto ? s.sobre : undefined}>{formatCLP(c.real)}</td></tr>)}</tbody>
        </table>
      )}
      <label className={s.campo}><span className="label-muted">¿Por qué se desvió?</span>
        <select className="input" value={causa} onChange={e => setCausa(e.target.value as CausaCierre | '')}>
          <option value="">Elegir…</option>{CAUSAS_CIERRE.map(c => <option key={c.clave} value={c.clave}>{c.nombre}</option>)}</select></label>
      <label className={s.campo}><span className="label-muted">Lo aprendido (para la próxima cotización)</span>
        <textarea className="input" rows={3} maxLength={2000} value={texto} onChange={e => setTexto(e.target.value)}
          placeholder="Ej.: en locales comerciales, cotizar 30 % más de cable y 2 días más de trabajo" /></label>
    </Modal>
  );
}
