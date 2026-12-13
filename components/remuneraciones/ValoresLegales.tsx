'use client';

/**
 * Valores legales de las remuneraciones (fase 32): UF, UTM, sueldo mínimo, topes, tasas de AFP,
 * seguro de cesantía, cotización del empleador, mutual, asignación familiar y la tabla del impuesto
 * único. Al guardar se vuelve a calcular el costo de las fichas que usan la calculadora.
 * Los valores que trae la app están en lib/remuneraciones.ts (PARAMETROS_VIGENTES).
 */

import { useState } from 'react';
import { Check, Loader2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Modal } from '@/components/cotizador/ui';
import NumeroInput from '@/components/NumeroInput';
import { PARAMETROS_VIGENTES, pesos2, type Contrato, type ParametrosRemuneraciones } from '@/lib/remuneraciones';
import { useValoresDia } from '@/hooks/useValoresDia';
import { formatCLP } from '@/utils';

const lbl = { display: 'block', marginBottom: 5 } as const;
const grilla = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))', gap: 10 } as const;
const titulo = { margin: '4px 0 0', fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--muted)' } as const;
const CONTRATOS: [Contrato, string][] = [['indefinido', 'Indefinido'], ['plazo_fijo', 'Plazo fijo'], ['indefinido_11', 'Indefinido, 11 años o más']];

export default function ValoresLegales({ inicial, onCerrar, onGuardar }: {
  inicial: ParametrosRemuneraciones;
  onCerrar: () => void;
  /** Guarda (y recalcula las fichas); si falla, lanza el error. */
  onGuardar: (p: ParametrosRemuneraciones) => Promise<void>;
}) {
  const [p, setP] = useState<ParametrosRemuneraciones>(inicial);
  const [guardando, setGuardando] = useState(false);
  const hoy = useValoresDia();
  const set = (x: Partial<ParametrosRemuneraciones>) => setP(v => ({ ...v, ...x }));
  const numero = (k: keyof ParametrosRemuneraciones, t: string, o: { sufijo?: string; prefijo?: string; decimales?: number; ayuda?: string } = {}) => (
    <div><label className="label-muted" style={lbl} title={o.ayuda}>{t}</label>
      <NumeroInput className="input" prefijo={o.prefijo} sufijo={o.sufijo} decimales={o.decimales ?? 2} mostrarCero value={p[k] as number}
        onChange={v => set({ [k]: v ?? 0 } as Partial<ParametrosRemuneraciones>)} ariaLabel={t} /></div>
  );

  const guardar = async () => {
    setGuardando(true);
    try { await onGuardar(p); } finally { setGuardando(false); }
  };

  return (
    <Modal titulo="Valores legales de las remuneraciones" onCerrar={onCerrar} ancho={760} pie={<>
      <button className="btn btn-ghost" style={{ marginRight: 'auto' }} onClick={() => setP(PARAMETROS_VIGENTES)} title="Los valores que trae la app">
        <RotateCcw size={13} /> Valores de la app ({PARAMETROS_VIGENTES.vigencia})</button>
      <button className="btn btn-ghost" onClick={onCerrar}>Cancelar</button>
      <button className="btn btn-primary" onClick={guardar} disabled={guardando}>{guardando ? <Loader2 size={14} className="iv-spin" /> : <Check size={14} />} Guardar y recalcular</button>
    </>}>
      <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--muted)' }}>
        Revísalos cada mes en <a href="https://www.previred.com/indicadores-previsionales/" target="_blank" rel="noreferrer">Previred</a> (UF, topes, AFP, cesantía,
        asignación familiar) y en el <a href="https://www.sii.cl/valores_y_fechas/impuesto_2da_categoria/impuesto2026.htm" target="_blank" rel="noreferrer">SII</a> (UTM).
        Al guardar se vuelve a calcular el costo de las fichas que usan la calculadora.
      </p>

      <p style={titulo}>Valores del mes</p>
      <div style={grilla}>
        <div><label className="label-muted" style={lbl}>Mes</label>
          <input className="input" type="month" value={p.vigencia} onChange={ev => ev.target.value && set({ vigencia: ev.target.value })} /></div>
        <div><label className="label-muted" style={lbl} title="Previred usa la UF del último día del mes anterior">UF</label>
          <NumeroInput className="input" prefijo="$" decimales={2} value={p.uf} onChange={v => set({ uf: v ?? 0 })} ariaLabel="UF" />
          {hoy && Math.abs(hoy.uf - p.uf) >= 0.01 && <button type="button" className="btn btn-ghost btn-xs" style={{ marginTop: 4 }} onClick={() => set({ uf: hoy.uf })}>Usar la de hoy ({pesos2(hoy.uf)})</button>}</div>
        {numero('utm', 'UTM', { prefijo: '$', decimales: 0 })}
        {numero('sueldo_minimo', 'Sueldo mínimo', { prefijo: '$', decimales: 0, ayuda: 'Ingreso mínimo mensual de 18 a 65 años' })}
      </div>

      <p style={titulo}>Topes y tasas</p>
      <div style={grilla}>
        {numero('tope_imponible_uf', 'Tope imponible', { sufijo: 'UF', ayuda: `AFP, salud, SIS, mutual y cotización del empleador: ${formatCLP(p.tope_imponible_uf * p.uf)}` })}
        {numero('tope_cesantia_uf', 'Tope seguro de cesantía', { sufijo: 'UF', ayuda: formatCLP(p.tope_cesantia_uf * p.uf) })}
        {numero('cotizacion_empleador_pct', 'Cotización del empleador', { sufijo: '%', ayuda: 'Reforma de pensiones (Ley 21.735), incluye el SIS: 3,5 % desde agosto de 2026, 4,25 % desde agosto de 2027' })}
        {numero('fonasa_pct', 'Salud legal', { sufijo: '%' })}
        {numero('mutual_pct', 'Mutual básica', { sufijo: '%', ayuda: 'La de cada ficha puede ser otra (básica + adicional de la actividad)' })}
        {numero('gratificacion_tope_imm', 'Tope gratificación', { sufijo: 'IMM', ayuda: 'Sueldos mínimos al año (art. 50)' })}
      </div>

      <p style={titulo}>Seguro de cesantía</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 104px 104px', gap: '6px 8px', alignItems: 'center', maxWidth: 520 }}>
        <span /><span className="label-muted">Trabajador</span><span className="label-muted">Empleador</span>
        {CONTRATOS.map(([c, t]) => (
          <span key={c} style={{ display: 'contents' }}>
            <span style={{ fontSize: '0.84rem', color: 'var(--text)' }}>{t}</span>
            <NumeroInput className="input" sufijo="%" mostrarCero value={p.cesantia[c].trabajador} ariaLabel={`${t}: trabajador`}
              onChange={v => set({ cesantia: { ...p.cesantia, [c]: { ...p.cesantia[c], trabajador: v ?? 0 } } })} />
            <NumeroInput className="input" sufijo="%" mostrarCero value={p.cesantia[c].empleador} ariaLabel={`${t}: empleador`}
              onChange={v => set({ cesantia: { ...p.cesantia, [c]: { ...p.cesantia[c], empleador: v ?? 0 } } })} />
          </span>
        ))}
      </div>

      <p style={titulo}>AFP (10 % + comisión, de cargo del trabajador)</p>
      <div style={{ ...grilla, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 230px), 1fr))' }}>
        {p.afps.map((a, i) => (
          <div key={i} style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <input className="input" style={{ flex: 1, minWidth: 0 }} value={a.nombre} aria-label="Nombre de la AFP"
              onChange={ev => set({ afps: p.afps.map((x, k) => (k === i ? { ...x, nombre: ev.target.value } : x)) })} />
            <div style={{ width: 92 }}><NumeroInput className="input" sufijo="%" value={a.tasa} ariaLabel={`Tasa de ${a.nombre}`}
              onChange={v => set({ afps: p.afps.map((x, k) => (k === i ? { ...x, tasa: v ?? 0 } : x)) })} /></div>
            <button type="button" className="btn btn-ghost btn-xs" aria-label={`Quitar ${a.nombre}`} onClick={() => set({ afps: p.afps.filter((_, k) => k !== i) })}><Trash2 size={12} /></button>
          </div>
        ))}
        <button type="button" className="btn btn-ghost btn-sm" style={{ justifySelf: 'start' }} onClick={() => set({ afps: [...p.afps, { nombre: '', tasa: 10 }] })}><Plus size={13} /> AFP</button>
      </div>

      <p style={titulo}>Asignación familiar (por carga)</p>
      <div style={{ ...grilla, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 230px), 1fr))' }}>
        {p.asignacion_familiar.map((t, i) => (
          <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'flex-end' }}>
            <div style={{ flex: 1 }}><label className="label-muted" style={lbl}>Tramo {i + 1}: renta hasta</label>
              <NumeroInput className="input" prefijo="$" value={t.hasta} ariaLabel={`Tramo ${i + 1}: renta hasta`}
                onChange={v => set({ asignacion_familiar: p.asignacion_familiar.map((x, k) => (k === i ? { ...x, hasta: v ?? 0 } : x)) })} /></div>
            <div style={{ flex: 1 }}><label className="label-muted" style={lbl}>monto</label>
              <NumeroInput className="input" prefijo="$" value={t.monto} ariaLabel={`Tramo ${i + 1}: monto`}
                onChange={v => set({ asignacion_familiar: p.asignacion_familiar.map((x, k) => (k === i ? { ...x, monto: v ?? 0 } : x)) })} /></div>
          </div>
        ))}
      </div>

      <p style={titulo}>Impuesto único (tabla mensual, en UTM)</p>
      <div style={{ fontSize: '0.8rem', color: 'var(--text)', display: 'grid', gridTemplateColumns: 'auto auto auto', gap: '2px 16px', justifyContent: 'start' }}>
        <b>Hasta</b><b>Factor</b><b>Rebaja</b>
        {p.impuesto.map((t, i) => (
          <span key={i} style={{ display: 'contents' }}>
            <span>{t.hasta_utm === null ? 'y más' : `${t.hasta_utm.toLocaleString('es-CL')} UTM (${formatCLP(t.hasta_utm * p.utm)})`}</span>
            <span>{(t.factor * 100).toLocaleString('es-CL', { maximumFractionDigits: 2 })} %</span>
            <span>{t.rebaja_utm ? `${t.rebaja_utm.toLocaleString('es-CL')} UTM (${formatCLP(t.rebaja_utm * p.utm)})` : '—'}</span>
          </span>
        ))}
      </div>
      <p style={{ margin: 0, fontSize: '0.76rem', color: 'var(--muted)' }}>Los tramos en UTM solo cambian por ley; en pesos se mueven con la UTM de cada mes.</p>
    </Modal>
  );
}
