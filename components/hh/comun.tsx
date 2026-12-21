'use client';

/** Piezas compartidas de la Calculadora HH (fase 23). */

import { useState } from 'react';
import { AlertTriangle, CheckCircle2, CircleAlert, CircleHelp, Equal, Minus, Plus, TrendingDown, TrendingUp, X } from 'lucide-react';
import { formatCLP } from '@/utils';
import type { EstadoTarifa, PosicionMercado, Rentabilidad } from '@/lib/hh/calculo';
import type { IndicadoresDia } from '@/lib/hh/indicadores';
import type { CatalogoHH } from '@/services/hh';
import s from './hh.module.css';

/** Lo que recibe cada pestaña. */
export interface PropsPestana {
  cat: CatalogoHH;
  /** La UF y el dólar de hoy (números). */
  valores: { uf: number; usd: number };
  /** Con su fuente y su fecha. */
  dia: IndicadoresDia;
  onCambio: () => Promise<void> | void;
}

export function Interruptor({ activo, onChange, disabled, etiqueta }: { activo: boolean; onChange: () => void; disabled?: boolean; etiqueta: string }) {
  return (
    <button type="button" role="switch" aria-checked={activo} aria-label={etiqueta} title={etiqueta} onClick={onChange} disabled={disabled}
      style={{
        width: 44, height: 26, borderRadius: 999, flexShrink: 0, position: 'relative', border: 'none',
        background: activo ? 'var(--y-brand)' : 'var(--bg3)', boxShadow: 'inset 0 0 0 1px var(--border2)',
        cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1, transition: 'background .15s',
      }}>
      <span style={{ position: 'absolute', top: 3, left: activo ? 21 : 3, width: 20, height: 20, borderRadius: '50%', background: activo ? 'var(--on-accent)' : 'var(--muted)', transition: 'left .15s' }} />
    </button>
  );
}

const RENTABILIDAD = {
  pierde: { Icono: AlertTriangle, texto: 'Pierdes plata', fondo: 'var(--danger-soft)', color: 'var(--danger)' },
  bajo: { Icono: CircleAlert, texto: 'Bajo tu utilidad mínima', fondo: 'var(--y-soft)', color: 'var(--warning)' },
  rentable: { Icono: CheckCircle2, texto: 'Rentable', fondo: 'var(--success-soft)', color: 'var(--success)' },
} as const;
/** Si un precio deja plata (siempre con texto e ícono). `detalle`: con qué se comparó. */
export function ChipRentabilidad({ r, detalle }: { r: Rentabilidad; detalle?: string }) {
  const { Icono, texto, fondo, color } = RENTABILIDAD[r];
  return <span className="badge" style={{ background: fondo, color, gap: 4 }}><Icono size={12} aria-hidden /> {texto}{detalle ? `: ${detalle}` : ''}</span>;
}

/** Cómo queda contra el mercado; sin rango dice «Sin referencia». */
export function ChipMercado({ m }: { m: PosicionMercado }) {
  const Icono = m === 'bajo' ? TrendingDown : m === 'sobre' ? TrendingUp : m === 'dentro' ? Equal : CircleHelp;
  return (
    <span className="badge" style={{ background: 'var(--bg3)', color: m ? 'var(--text)' : 'var(--muted)', gap: 4 }}>
      <Icono size={12} aria-hidden /> {m === 'bajo' ? 'Bajo mercado' : m === 'sobre' ? 'Sobre mercado' : m === 'dentro' ? 'En mercado' : 'Sin referencia'}
    </span>
  );
}

/** En software la hora puede quedar bajo el piso porque se cobra con multiplicador: cuál hace falta. */
export function ChipMultiplicador({ m }: { m: number }) {
  return (
    <span className="badge" style={{ background: 'var(--bg3)', color: 'var(--text)', gap: 4 }} title="Se cobran las horas de mercado aunque con IA te tome menos">
      <CircleAlert size={12} aria-hidden /> Necesita multiplicador × {String(m).replace('.', ',')} o más
    </span>
  );
}

/** Las alertas de una tarifa por hora: si no deja la utilidad mínima y si está fuera del rango de mercado. */
export function AlertasTarifa({ e }: { e: EstadoTarifa }) {
  const alerta = e.multiplicadorMinimo ? <ChipMultiplicador m={e.multiplicadorMinimo} />
    : e.rentabilidad === 'pierde' ? <ChipRentabilidad r="pierde" detalle={`cuesta ${formatCLP(Math.round(e.equilibrio!))}/h`} />
      : e.rentabilidad === 'bajo' ? <ChipRentabilidad r="bajo" detalle={`el piso es ${formatCLP(e.piso!)}/h`} /> : null;
  const mercado = e.mercado === 'bajo' || e.mercado === 'sobre' ? <ChipMercado m={e.mercado} /> : null;
  return alerta || mercado ? <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>{alerta}{mercado}</span> : null;
}

/** Un campo con su etiqueta arriba (y una ayuda corta debajo, si la hay). */
export function Campo({ etiqueta, children, ayuda, ancho }: { etiqueta: string; children: React.ReactNode; ayuda?: React.ReactNode; ancho?: number | string }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0, width: ancho }}>
      <span className="label-muted">{etiqueta}</span>
      {children}
      {ayuda && <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)', lineHeight: 1.4 }}>{ayuda}</span>}
    </label>
  );
}

/** Cantidad con botones − y + (cómodo con el dedo). Acepta decimales con coma. */
export function Cantidad({ valor, onCambio, min = 0, paso = 1, grande, etiqueta }: {
  valor: number; onCambio: (v: number) => void; min?: number; paso?: number; grande?: boolean; etiqueta: string;
}) {
  // Mientras se escribe se conserva el texto tal cual («1,» para llegar a «1,5»).
  const [texto, setTexto] = useState<string | null>(null);
  const fijar = (v: number) => onCambio(Math.max(min, Math.round(v * 100) / 100));
  return (
    <span className={`${s.stepper} ${grande ? s.stepperGrande : ''}`}>
      <button type="button" onClick={() => fijar(valor - paso)} disabled={valor - paso < min} aria-label={`Menos ${etiqueta}`}><Minus size={15} /></button>
      <input inputMode="decimal" aria-label={etiqueta} value={texto ?? String(valor).replace('.', ',')}
        onFocus={e => { setTexto(String(valor).replace('.', ',')); e.target.select(); }}
        onBlur={() => setTexto(null)}
        onChange={e => {
          setTexto(e.target.value);
          const v = Number(e.target.value.replace(/\./g, '').replace(',', '.'));
          if (e.target.value.trim() && Number.isFinite(v)) fijar(v);
        }} />
      <button type="button" onClick={() => fijar(valor + paso)} aria-label={`Más ${etiqueta}`}><Plus size={15} /></button>
    </span>
  );
}

/** Ventana: en el celular sube desde abajo y ocupa casi toda la pantalla. Esc la cierra (CerrarConEscape). */
export function Hoja({ titulo, onCerrar, children, pie, ancho = 560 }: {
  titulo: React.ReactNode; onCerrar: () => void; children: React.ReactNode; pie?: React.ReactNode; ancho?: number;
}) {
  return (
    <div className="modal-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className={`modal-box ${s.hoja}`} role="dialog" aria-modal="true" aria-label={typeof titulo === 'string' ? titulo : undefined}
        style={{ maxWidth: ancho, width: `min(95vw, ${ancho}px)` }}>
        <div className={s.hojaCabeza}>
          <h2>{titulo}</h2>
          <button type="button" className={s.iconoBtn} onClick={onCerrar} aria-label="Cerrar"><X size={18} /></button>
        </div>
        <div className={s.hojaCuerpo}>{children}</div>
        {pie && <div className={s.hojaPie}>{pie}</div>}
      </div>
    </div>
  );
}

/** Fecha AAAA-MM-DD → DD-MM-AAAA. */
export const fechaCL = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const [a, m, d] = iso.slice(0, 10).split('-');
  return `${d}-${m}-${a}`;
};

/** Porcentaje es-CL con hasta 1 decimal: 0,25 → «25 %». */
export const pctCL = (v: number) => `${new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 }).format(v * 100)} %`;

/** Mensaje con su ícono para una sección vacía o un aviso. */
export function Vacio({ children }: { children: React.ReactNode }) {
  return <div className={`panel ${s.vacio}`}>{children}</div>;
}
