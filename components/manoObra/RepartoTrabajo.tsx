'use client';

/**
 * Lo que deja un trabajo: cuánto queda después de materiales y terceros, cuánto de eso es sueldo de hoy y
 * gastos fijos, lo que de verdad se gana y lo que quedaría con los sueldos presupuestados. A quien ve los
 * sueldos le muestra además cuánto le toca a cada persona. La cuenta: repartoTrabajo() de lib/costosEmpresa.ts.
 */

import type { Reparto } from '@/lib/costosEmpresa';
import { formatCLP } from '@/utils';
import s from './manoObra.module.css';

const horas = (v: number) => `${String(Math.round(v * 10) / 10).replace('.', ',')} h`;

export default function RepartoTrabajo({ r, separaReal }: { r: Reparto; /** La base ya distingue el sueldo real del presupuestado. */ separaReal: boolean }) {
  const monto = (v: number) => <b className={v < 0 ? s.pierde : undefined}>{formatCLP(v)}</b>;
  return (
    <div className={s.reparto}>
      <div><span>Queda después de materiales y terceros</span>{monto(r.contribucion)}</div>
      <div><span>Sueldos de {horas(r.horas)}{separaReal ? ', los de hoy' : ''}</span><span>− {formatCLP(r.sueldosReales)}</span></div>
      <div><span>Su parte de los gastos fijos</span><span>− {formatCLP(r.gastosFijos)}</span></div>
      <div className={s.gana}><span>{r.sobreReal < 0 ? 'Se pierde' : 'Se gana de verdad'}</span>{monto(r.sobreReal)}</div>
      {separaReal && r.sueldosPresupuestados !== r.sueldosReales && (
        <div><span>Pagando los sueldos presupuestados queda</span>{monto(r.utilidad)}</div>
      )}
      {r.personas.length > 0 && <>
        <p>Lo que cada uno gana con este trabajo (líquido)</p>
        {r.personas.map(p => (
          <div key={p.id}>
            <span>{p.nombre}<small>{horas(p.horas)}{p.real !== p.presupuestado ? ` · hoy ${formatCLP(p.real)}, presupuestado ${formatCLP(p.presupuestado)}` : ''}</small></span>
            <b>{formatCLP(p.alcanza)}</b>
          </div>
        ))}
        {r.nivel === 'pierde' && <p className={s.pierde}>El trabajo no alcanza a pagar ni eso.</p>}
      </>}
    </div>
  );
}
