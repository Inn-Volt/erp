'use client';

/**
 * Paso 2, el que se usa parado frente al tablero: foto, dictar y al siguiente. Cada foto del botón
 * grande abre un punto nuevo. Solo el punto en que se está va abierto; los demás quedan en una línea.
 */

import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Camera, ChevronDown, Plus, Trash2 } from 'lucide-react';
import { nuevoPunto, PRIORIDADES, prioridad, puntoVacio, tipoInforme, tituloPunto, type PuntoInforme } from '@/lib/informeServicio';
import type { InformeAbierto } from '@/hooks/useInformeServicio';
import { colaFotos } from '@/services/colaFotos';
import { useToast } from '@/hooks/useToast';
import { confirmar } from '@/components/Dialogos';
import { CAMPO, TextoDictado } from './Dictado';
import FotosPunto, { BotonesFoto } from './FotosPunto';
import { chip } from './PasoDatos';

const idNuevo = () => Math.random().toString(36).slice(2, 10);

/** Los cambios a un punto, siempre sobre su última versión. */
export const usarPunto = (inf: Pick<InformeAbierto, 'cambiar'>) => (id: string, f: (p: PuntoInforme) => Partial<PuntoInforme>) =>
  inf.cambiar(x => ({ puntos: x.puntos.map(p => (p.id === id ? { ...p, ...f(p) } : p)) }));

export function PuntoPrioridad({ valor }: { valor: string }) {
  const p = prioridad(valor);
  return p ? <span className="shrink-0 rounded-full px-2.5 py-0.5 text-[0.74rem] font-semibold" style={{ color: p.color, background: `color-mix(in srgb, ${p.color} 12%, rgb(var(--surface)))` }}>{p.nombre}</span> : null;
}

export default function PasoPuntos({ inf }: { inf: InformeAbierto }) {
  const d = inf.d!;
  const def = tipoInforme(d.tipo);
  const { error: toastError } = useToast();
  const [abierto, setAbierto] = useState<string | null>(() => d.puntos[d.puntos.length - 1]?.id || null);
  const [ocupado, setOcupado] = useState(false);
  const editar = usarPunto(inf);

  useEffect(() => { if (abierto) document.getElementById(`punto-${abierto}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [abierto]);

  const sacar = async (archivos: File[], puntoId?: string) => {
    setOcupado(true);
    try {
      const fotos = (await inf.agregarFotos(archivos)).map(path => ({ path, caption: '' }));
      if (puntoId) { editar(puntoId, p => ({ fotos: [...p.fotos, ...fotos] })); return; }
      const p = nuevoPunto(idNuevo(), fotos);
      inf.cambiar(x => ({ puntos: [...x.puntos.filter(q => !puntoVacio(q)), p] }));
      setAbierto(p.id);
    } catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo guardar la foto'); }
    finally { setOcupado(false); }
  };
  const agregar = () => {
    const p = nuevoPunto(idNuevo());
    inf.cambiar(x => ({ puntos: [...x.puntos.filter(q => !puntoVacio(q)), p] }));
    setAbierto(p.id);
  };
  const borrar = async (p: PuntoInforme, n: number) => {
    if (!puntoVacio(p) && !(await confirmar(`¿Borrar «${tituloPunto(p, n, def)}»${p.fotos.length ? ` con ${p.fotos.length === 1 ? 'su foto' : `sus ${p.fotos.length} fotos`}` : ''}? No se puede deshacer.`))) return;
    inf.cambiar(x => ({ puntos: x.puntos.filter(q => q.id !== p.id) }));
    colaFotos.eliminar(...p.fotos.map(f => f.path));
  };
  const mover = (i: number, paso: 1 | -1) => inf.cambiar(x => {
    const l = [...x.puntos];
    [l[i], l[i + paso]] = [l[i + paso], l[i]];
    return { puntos: l };
  });

  return (
    <div className="flex flex-col gap-3">
      {d.puntos.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line px-5 py-10 text-center">
          <Camera size={30} className="text-accent" />
          <p className="m-0 text-[1.05rem] font-bold text-content">Saca la primera foto</p>
          <p className="m-0 max-w-sm text-[0.9rem] text-content-muted">Después dicta o escribe qué pasa ahí, como te salga. Repite por cada {def.punto.toLowerCase()}: la IA lo ordena y redacta al final.</p>
        </div>
      )}

      {d.puntos.map((p, i) => {
        const on = p.id === abierto;
        return (
          <section key={p.id} id={`punto-${p.id}`} className={`scroll-mt-3 rounded-2xl border bg-surface ${on ? 'border-[var(--y-brand)]' : 'border-line'}`}>
            <button type="button" aria-expanded={on} onClick={() => setAbierto(on ? null : p.id)} className="flex min-h-14 w-full items-center gap-3 px-3.5 py-2.5 text-left">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[var(--y-soft)] text-[0.85rem] font-bold text-content">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.95rem] font-semibold text-content">{tituloPunto(p, i + 1, def)}</span>
                {!on && p.fotos.length > 0 && <span className="text-[0.78rem] text-content-muted">{p.fotos.length} {p.fotos.length === 1 ? 'foto' : 'fotos'}</span>}
              </span>
              {!on && <PuntoPrioridad valor={p.prioridad} />}
              <ChevronDown size={18} className={`shrink-0 text-content-muted transition-transform ${on ? 'rotate-180' : ''}`} />
            </button>
            {on && (
              <div className="flex flex-col gap-3.5 px-3.5 pb-3.5">
                <FotosPunto fotos={p.fotos} verFoto={inf.verFoto} editable
                  onCambiar={(path, caption) => editar(p.id, q => ({ fotos: q.fotos.map(f => (f.path === path ? { ...f, caption } : f)) }))}
                  onBorrar={path => { editar(p.id, q => ({ fotos: q.fotos.filter(f => f.path !== path) })); colaFotos.eliminar(path); }} />
                <BotonesFoto ocupado={ocupado} onFotos={f => sacar(f, p.id)} texto={p.fotos.length ? 'Otra foto' : 'Foto'} />
                <TextoDictado etiqueta={`Nota de ${def.punto.toLowerCase()} ${i + 1}`} valor={p.nota} filas={4} placeholder={def.ejemplo} onCambiar={f => editar(p.id, q => ({ nota: f(q.nota) }))} />
                <div className="flex flex-wrap gap-2" role="group" aria-label="Prioridad">
                  {PRIORIDADES.map(x => (
                    <button key={x.clave} type="button" aria-pressed={p.prioridad === x.clave} className={`${chip(p.prioridad === x.clave)} inline-flex items-center gap-2`}
                      onClick={() => editar(p.id, q => ({ prioridad: q.prioridad === x.clave ? '' : x.clave }))}>
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: x.color }} />{x.nombre}</button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <input className={`${CAMPO} min-w-0 flex-1 py-2.5`} aria-label="Título" value={p.titulo} placeholder="Título (opcional)" onChange={e => { const titulo = e.target.value; editar(p.id, () => ({ titulo })); }} />
                  <button type="button" className="btn btn-ghost h-11 w-11 shrink-0 p-0" disabled={i === 0} onClick={() => mover(i, -1)} aria-label="Subir"><ArrowUp size={16} /></button>
                  <button type="button" className="btn btn-ghost h-11 w-11 shrink-0 p-0" disabled={i === d.puntos.length - 1} onClick={() => mover(i, 1)} aria-label="Bajar"><ArrowDown size={16} /></button>
                  <button type="button" className="btn btn-danger h-11 w-11 shrink-0 p-0" onClick={() => borrar(p, i + 1)} aria-label={`Borrar ${def.punto.toLowerCase()}`}><Trash2 size={16} /></button>
                </div>
              </div>
            )}
          </section>
        );
      })}

      <div className="flex flex-col gap-2 pt-1">
        <BotonesFoto principal ocupado={ocupado} onFotos={f => sacar(f)} texto={d.puntos.length ? `Foto de otro ${def.punto.toLowerCase()}` : 'Sacar foto'} />
        <button type="button" onClick={agregar} className="btn btn-ghost h-12 w-full rounded-xl"><Plus size={16} /> Agregar sin foto</button>
      </div>
    </div>
  );
}
