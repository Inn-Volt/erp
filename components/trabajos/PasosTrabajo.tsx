/** En qué va un trabajo, de la aprobación al cierre: lo hecho con su fecha y lo que toca ahora con su botón. */

import { Check } from 'lucide-react';
import s from './PasosTrabajo.module.css';

export interface Paso { nombre: string; hecho: boolean; detalle?: string; accion?: { texto: string; hacer: () => void } | null }

export default function PasosTrabajo({ pasos }: { pasos: Paso[] }) {
  const ahora = pasos.findIndex(p => !p.hecho);
  return (
    <ol className={s.pasos}>
      {pasos.map((p, i) => (
        <li key={p.nombre} className={s.paso} data-estado={p.hecho ? 'hecho' : i === ahora ? 'ahora' : 'despues'} aria-current={i === ahora ? 'step' : undefined}>
          <span className={s.marca} aria-hidden>{p.hecho ? <Check size={13} strokeWidth={3} /> : i + 1}</span>
          <span className={s.texto}><b>{p.nombre}{p.hecho && <span className="sr-only"> (hecho)</span>}</b>{p.detalle && <span>{p.detalle}</span>}</span>
          {!p.hecho && p.accion && <button type="button" className={`btn btn-sm ${i === ahora ? 'btn-primary' : 'btn-ghost'}`} onClick={p.accion.hacer}>{p.accion.texto}</button>}
        </li>
      ))}
    </ol>
  );
}
