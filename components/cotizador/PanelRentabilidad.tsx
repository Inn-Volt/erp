'use client';

/**
 * Panel «Rentabilidad» del cotizador (fase 27): ¿esta cotización cubre la empresa? Precio por hora
 * propia contra la tarifa de equilibrio y la utilidad del proyecto (semáforo), margen de contribución,
 * horas propias que paga, aporte a la meta del mes, utilidad contra la buscada y si lleva operación.
 * Solo con permiso de ver costos y «Ver costos» marcado. Sin modelo de costos (fase 26), lo dice.
 * La cuenta está en lib/cotizador/rentabilidad.ts.
 */

import Link from 'next/link';
import { AlertTriangle, CheckCircle2, CircleAlert } from 'lucide-react';
import type { Rentabilidad } from '@/lib/cotizador/rentabilidad';
import { formatCLP } from '@/utils';
import LoAprendido from './LoAprendido';
import s from './PanelRentabilidad.module.css';

const pct = (v: number | null) => (v === null ? '—' : `${new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 }).format(v)} %`);
const TEXTO_SEMAFORO = {
  verde: 'Cubre los costos y la utilidad del proyecto',
  ambar: 'Cubre los costos, pero queda bajo la utilidad del proyecto',
  rojo: 'Bajo el equilibrio: estas horas pierden plata',
} as const;

export default function PanelRentabilidad({ r, conModelo, equilibrio, tipoTrabajo }: {
  r: Rentabilidad; conModelo: boolean; equilibrio: number | null;
  /** Fase 29: muestra lo aprendido en los trabajos cerrados de este tipo. */
  tipoTrabajo?: string | null;
}) {
  if (!conModelo) {
    return (
      <div className={`panel-y ${s.panel}`}>
        <p className={`section-label ${s.titulo}`}>Rentabilidad</p>
        <p className={s.nota}>Para ver si la cotización cubre la empresa, configura el modelo en <Link href="/costos-empresa">Costos de la empresa</Link>.</p>
      </div>
    );
  }
  return (
    <div className={`panel-y ${s.panel}`}>
      <p className={`section-label ${s.titulo}`}>Rentabilidad (interno)</p>
      {r.precioHoraPropia !== null && r.semaforoHoras ? (
        <div className={`${s.semaforo} ${s[r.semaforoHoras]}`}>
          {r.semaforoHoras === 'verde' ? <CheckCircle2 size={15} aria-hidden /> : r.semaforoHoras === 'ambar' ? <CircleAlert size={15} aria-hidden /> : <AlertTriangle size={15} aria-hidden />}
          <span><b>{formatCLP(r.precioHoraPropia)}</b> por hora propia ({new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 }).format(r.horasPropias)} h)
            <small>{TEXTO_SEMAFORO[r.semaforoHoras]} · equilibrio {formatCLP(equilibrio || 0)}{r.horaObjetivo ? ` · con la utilidad del proyecto ${formatCLP(r.horaObjetivo)}` : ''}</small></span>
        </div>
      ) : (
        <p className={s.nota}>Sin horas propias marcadas: en cada línea de mano de obra elige «Propias» y sus horas por unidad.</p>
      )}
      <div className={s.fila}><span>Margen de contribución</span><b>{formatCLP(r.contribucion)}</b></div>
      <div className={s.fila}><span>Paga horas propias</span><b>{r.horasQuePaga === null ? '—' : `${Math.floor(r.horasQuePaga)} h`}</b></div>
      <div className={s.fila}><span>Aporte a la meta del mes</span><b>{pct(r.aporteMeta)}</b></div>
      <div className={s.fila}><span>Utilidad / la buscada</span>
        <b className={r.utilidad !== null && r.utilidadObjetivo !== null && r.utilidad < r.utilidadObjetivo - 0.05 ? s.bajo : undefined}>{pct(r.utilidad)} / {pct(r.utilidadObjetivo)}</b></div>
      {!r.tieneOperacion && <p className={s.aviso}>No tiene operación (bencina, colación, traslados).</p>}
      {r.sinMarcar > 0 && <p className={s.aviso}>{r.sinMarcar} {r.sinMarcar === 1 ? 'línea' : 'líneas'} de mano de obra sin decir si las horas son propias o externas.</p>}
      {r.propiasSinHoras > 0 && <p className={s.aviso}>{r.propiasSinHoras} {r.propiasSinHoras === 1 ? 'línea propia' : 'líneas propias'} sin horas por unidad.</p>}
      <LoAprendido tipoTrabajo={tipoTrabajo} />
    </div>
  );
}
