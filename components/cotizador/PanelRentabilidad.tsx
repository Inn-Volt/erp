'use client';

/**
 * Panel «Lo que deja este trabajo» del cotizador (fases 27 y 38): a cuánto queda la hora y si paga los
 * sueldos de hoy, los presupuestados y la utilidad (semáforo); cuánto se gana de verdad y cuánto le toca a
 * cada uno; el aporte a la meta del mes, la utilidad contra la buscada y si lleva gastos de terreno.
 * Solo con permiso de ver costos y «Ver costos» marcado. Sin el equipo configurado, dice dónde hacerlo.
 * Las cuentas están en lib/cotizador/rentabilidad.ts y lib/costosEmpresa.ts.
 */

import Link from 'next/link';
import { AlertTriangle, CheckCircle2, CircleAlert } from 'lucide-react';
import RepartoTrabajo from '@/components/manoObra/RepartoTrabajo';
import type { Reparto } from '@/lib/costosEmpresa';
import { textoSemaforo, type Rentabilidad } from '@/lib/cotizador/rentabilidad';
import { formatCLP } from '@/utils';
import LoAprendido from './LoAprendido';
import s from './PanelRentabilidad.module.css';

const pct = (v: number | null) => (v === null ? '—' : `${new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 }).format(v)} %`);

export default function PanelRentabilidad({ r, reparto, onMarcarPropias, tipoTrabajo }: {
  /** null = todavía no se sabe lo que vale la hora (falta el equipo). */
  r: Rentabilidad | null; reparto: Reparto | null;
  /** Marca como hecha por el equipo la mano de obra que no dice quién la hace (null = no se puede editar). */
  onMarcarPropias: (() => void) | null;
  /** Fase 29: muestra lo aprendido en los trabajos cerrados de este tipo. */
  tipoTrabajo?: string | null;
}) {
  if (!r) {
    return (
      <div className={`panel-y ${s.panel}`}>
        <p className={`section-label ${s.titulo}`}>Lo que deja este trabajo</p>
        <p className={s.nota}>Para ver cuánto se gana, agrega a las personas y sus sueldos en <Link href="/equipo">Mano de obra y costos</Link>.</p>
      </div>
    );
  }
  return (
    <div className={`panel-y ${s.panel}`}>
      <p className={`section-label ${s.titulo}`}>Lo que deja este trabajo (interno)</p>
      {r.precioHoraPropia !== null && r.semaforoHoras ? (
        <div className={`${s.semaforo} ${s[r.semaforoHoras]}`}>
          {r.semaforoHoras === 'verde' ? <CheckCircle2 size={15} aria-hidden /> : r.semaforoHoras === 'ambar' ? <CircleAlert size={15} aria-hidden /> : <AlertTriangle size={15} aria-hidden />}
          <span>Cobras <b>{formatCLP(r.precioHoraPropia)}</b> la hora
            <small>{textoSemaforo(r)}. Vale {formatCLP(r.horaPresupuestada || 0)}{r.horaReal ? ` (${formatCLP(r.horaReal)} con los sueldos de hoy)` : ''}{r.horaObjetivo ? `; con la utilidad, ${formatCLP(r.horaObjetivo)}` : ''}.</small></span>
        </div>
      ) : (
        <p className={s.nota}>{r.sinMarcar > 0 ? 'Falta decir quién hace la mano de obra.' : 'Agrega la mano de obra del equipo para ver cuánto se gana.'}</p>
      )}
      {r.sinMarcar > 0 && <p className={s.aviso}>{r.sinMarcar} {r.sinMarcar === 1 ? 'línea de mano de obra no dice' : 'líneas de mano de obra no dicen'} si la hace el equipo o un externo.
        {onMarcarPropias && <> <button type="button" className="btn btn-ghost btn-xs" onClick={onMarcarPropias}>La hacemos nosotros</button></>}</p>}
      {r.propiasSinHoras > 0 && <p className={s.aviso}>{r.propiasSinHoras} {r.propiasSinHoras === 1 ? 'línea del equipo' : 'líneas del equipo'} sin horas por unidad: complétalas en la línea.</p>}
      {reparto && <RepartoTrabajo r={reparto} separaReal={r.horaReal !== null} />}
      <div className={s.fila}><span>Aporte a la meta del mes</span><b>{pct(r.aporteMeta)}</b></div>
      <div className={s.fila}><span>Utilidad / la buscada</span>
        <b className={r.utilidad !== null && r.utilidadObjetivo !== null && r.utilidad < r.utilidadObjetivo - 0.05 ? s.bajo : undefined}>{pct(r.utilidad)} / {pct(r.utilidadObjetivo)}</b></div>
      {!r.tieneOperacion && <p className={s.aviso}>No tiene gastos de terreno (bencina, colación, traslados).</p>}
      <LoAprendido tipoTrabajo={tipoTrabajo} />
    </div>
  );
}
