'use client';

/** Paso 3 (solo cuando hubo un trabajo): cómo quedó, los materiales y lo que falte decir. */

import { Plus, X } from 'lucide-react';
import { RESULTADOS, type InformeServicio } from '@/lib/informeServicio';
import type { Cambiar } from '@/hooks/useInformeServicio';
import { CAMPO, TextoDictado } from './Dictado';
import { Campo, chip } from './PasoDatos';

export default function PasoCierre({ d, cambiar }: { d: InformeServicio; cambiar: Cambiar }) {
  const material = (i: number, c: Partial<InformeServicio['materiales'][number]>) =>
    cambiar(x => ({ materiales: x.materiales.map((m, j) => (j === i ? { ...m, ...c } : m)) }));
  return (
    <div className="flex flex-col gap-6">
      <Campo titulo="¿Cómo quedó?">
        <div className="grid grid-cols-2 gap-2">
          {RESULTADOS.map(r => (
            <button key={r.clave} type="button" aria-pressed={d.resultado === r.clave} className={`${chip(d.resultado === r.clave)} min-h-12 rounded-xl`}
              onClick={() => cambiar(x => ({ resultado: x.resultado === r.clave ? null : r.clave }))}>{r.nombre}</button>
          ))}
        </div>
      </Campo>
      <Campo titulo="Materiales usados" ayuda="(opcional)">
        {d.materiales.map((m, i) => (
          <div key={i} className="flex gap-2">
            <input className={`${CAMPO} min-w-0 flex-1`} aria-label={`Material ${i + 1}`} autoFocus={!m.descripcion && !m.cantidad} value={m.descripcion} placeholder="Ej.: automático 2x16 A" onChange={e => material(i, { descripcion: e.target.value })} />
            <input className={`${CAMPO} w-24 shrink-0`} aria-label={`Cantidad del material ${i + 1}`} value={m.cantidad} placeholder="Cant." onChange={e => material(i, { cantidad: e.target.value })} />
            <button type="button" className="btn btn-ghost h-[50px] w-11 shrink-0 p-0" aria-label={`Quitar el material ${i + 1}`} onClick={() => cambiar(x => ({ materiales: x.materiales.filter((_, j) => j !== i) }))}><X size={16} /></button>
          </div>
        ))}
        <button type="button" className="btn btn-ghost h-12 rounded-xl" onClick={() => cambiar(x => ({ materiales: [...x.materiales, { descripcion: '', cantidad: '' }] }))}><Plus size={16} /> Agregar material</button>
      </Campo>
      <Campo titulo="Algo más que el cliente deba saber" ayuda="(opcional)">
        <TextoDictado etiqueta="Notas de cierre" filas={3} valor={d.notas_cierre || ''} placeholder="Ej.: falta que el edificio autorice el corte para cambiar el general"
          onCambiar={f => cambiar(x => ({ notas_cierre: f(x.notas_cierre || '') }))} />
      </Campo>
    </div>
  );
}
