'use client';

/**
 * El informe ya armado, para revisarlo antes de entregarlo: se genera con un toque y todo se puede
 * corregir ahí mismo. Lo que la IA no tuvo claro, o una cifra que no estaba en las notas, se marca.
 * Sin IA también sirve: cada punto parte con la nota y se escribe a mano.
 */

import { useState } from 'react';
import { AlertTriangle, Loader2, Plus, RefreshCw, RotateCcw, Sparkles } from 'lucide-react';
import {
  avisosPunto, CAMPOS_REDACCION, CAMPOS_TABLA, nombreResultado, textosPunto, tieneRedaccion, tipoInforme, tituloPunto, type PuntoInforme,
} from '@/lib/informeServicio';
import { ENSAYOS, esElectrico, limitacionesDe, propuestaDe, puntosDe, situacionDe } from '@/lib/informeServicioDoc';
import type { InformeAbierto } from '@/hooks/useInformeServicio';
import { useRedactarInforme } from '@/hooks/useRedactarInforme';
import { colaFotos } from '@/services/colaFotos';
import { confirmar } from '@/components/Dialogos';
import { CAMPO, TextoDictado, useAyudasIA } from './Dictado';
import FotosPunto from './FotosPunto';
import { Campo, chip } from './PasoDatos';
import PDFInforme from './PDFInforme';
import { PuntoPrioridad, usarPunto } from './PasoPuntos';

export default function PasoInforme({ inf }: { inf: InformeAbierto }) {
  const d = inf.d!;
  const def = tipoInforme(d.tipo);
  const { redactar: hayIA } = useAyudasIA();
  const { avance, error, redactar, pendientes } = useRedactarInforme(inf);
  const [aMano, setAMano] = useState(false);
  const puntos = puntosDe(d);
  const fotos = puntos.reduce((s, p) => s + p.fotos.length, 0);
  const armado = !!(d.resumen?.trim() || d.conclusion?.trim() || puntos.some(tieneRedaccion));

  const nombrePasos = def.trabajo ? 'Próximos pasos' : 'Consideraciones para ejecutar los trabajos';

  const generar = async () => {
    const primera = !d.resumen?.trim() && !d.conclusion?.trim();
    const cierre = primera || await confirmar({ mensaje: '¿Escribir de nuevo también los antecedentes y el cierre?', aceptar: 'Sí, de nuevo', cancelar: 'No, dejarlos' });
    if (pendientes.length || cierre) await redactar(pendientes, cierre);
  };

  if (!puntos.length) return <p className="py-10 text-center text-[0.95rem] text-content-muted">Todavía no hay nada que informar: vuelve a «{def.puntos}» y agrega al menos uno.</p>;

  const progreso = avance && (
    <div role="status" className="flex flex-col gap-3 rounded-2xl border border-[var(--y-brand)] bg-[var(--y-soft)] p-5">
      <p className="m-0 flex items-center gap-2.5 font-semibold text-content"><Loader2 size={18} className="iv-spin" /> {avance.texto}</p>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface"><div className="h-full rounded-full bg-[var(--y-brand)] transition-[width] duration-500" style={{ width: `${Math.max(6, (avance.hechos / avance.total) * 100)}%` }} /></div>
    </div>
  );
  const fallo = error && <p role="alert" className="m-0 rounded-xl border border-[var(--danger)] px-3.5 py-3 text-[0.88rem] text-content">{error}</p>;

  if (!armado && !aMano) {
    return (
      <div className="flex flex-col gap-4">
        {progreso || (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface px-5 py-8 text-center">
            <p className="m-0 text-[1.1rem] font-bold text-content">{puntos.length} {(puntos.length === 1 ? def.punto : def.puntos).toLowerCase()}{fotos ? ` y ${fotos} ${fotos === 1 ? 'foto' : 'fotos'}` : ''}</p>
            {hayIA ? (
              <>
                <p className="m-0 max-w-md text-[0.9rem] text-content-muted">La IA ordena tus notas y redacta el informe completo. Después lo revisas y corriges lo que quieras.</p>
                <button type="button" onClick={generar} className="btn btn-primary mt-1 h-14 w-full max-w-md rounded-xl text-base"><Sparkles size={18} /> Generar informe</button>
                <button type="button" onClick={() => setAMano(true)} className="btn btn-ghost h-11 rounded-xl">Escribirlo a mano</button>
              </>
            ) : (
              <>
                <p className="m-0 max-w-md text-[0.9rem] text-content-muted">La redacción con IA no está disponible ahora. El informe sale igual con lo que anotaste.</p>
                <button type="button" onClick={() => setAMano(true)} className="btn btn-primary h-12 rounded-xl">Revisar y completar</button>
              </>
            )}
          </div>
        )}
        {fallo}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {progreso}
      {fallo}
      {!avance && hayIA && (pendientes.length > 0 && armado ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-[var(--y-soft)] px-4 py-3">
          <p className="m-0 min-w-0 flex-1 text-[0.9rem] text-content">{pendientes.length === 1 ? 'Un punto cambió o es nuevo' : `${pendientes.length} puntos cambiaron o son nuevos`}: falta redactar.</p>
          <button type="button" onClick={generar} className="btn btn-primary h-11 rounded-full"><Sparkles size={15} /> Actualizar</button>
        </div>
      ) : (
        <button type="button" onClick={generar} className="btn btn-ghost h-11 self-start rounded-full">
          {armado ? <><RefreshCw size={15} /> Reescribir antecedentes y cierre</> : <><Sparkles size={15} /> Generar con IA</>}</button>
      ))}

      <Campo titulo="Título"><input className={`${CAMPO} font-semibold`} aria-label="Título del informe" value={d.titulo} placeholder="De qué trata el informe" onChange={e => inf.cambiar(() => ({ titulo: e.target.value }))} /></Campo>
      <div className="grid gap-5 sm:grid-cols-2">
        <Campo titulo="Servicio realizado"><TextoDictado etiqueta="Servicio realizado" dictar={false} filas={2} valor={d.subtitulo || ''} placeholder={def.nombre} onCambiar={f => inf.cambiar(x => ({ subtitulo: f(x.subtitulo || '') }))} /></Campo>
        <Campo titulo={def.trabajo ? 'Instalación intervenida' : 'Instalación inspeccionada'}><TextoDictado etiqueta="Instalación" dictar={false} filas={2} valor={d.instalacion || ''} placeholder="Ej.: tableros y alumbrado de los espacios comunes" onCambiar={f => inf.cambiar(x => ({ instalacion: f(x.instalacion || '') }))} /></Campo>
      </div>
      <Campo titulo="Antecedentes y objetivo"><TextoDictado etiqueta="Antecedentes y objetivo" dictar={false} filas={4} valor={d.resumen || ''} placeholder="A qué se fue, qué se revisó y lo más importante" onCambiar={f => inf.cambiar(x => ({ resumen: f(x.resumen || '') }))} /></Campo>

      <h2 className="m-0 mt-2 text-[1.1rem] font-bold text-content">{def.puntos}</h2>
      {puntos.map((p, i) => <PuntoRevisado key={p.id} p={p} n={i + 1} inf={inf} conIA={hayIA && !avance} onRedactar={() => redactar([p.id], false)} />)}

      {def.trabajo && d.resultado && <p className="m-0 text-[0.95rem] text-content">Resultado: <b>{nombreResultado(d.resultado)}</b></p>}
      {def.trabajo && <Campo titulo="Conclusión"><TextoDictado etiqueta="Conclusión" dictar={false} filas={3} valor={d.conclusion || ''} placeholder="Cómo queda la instalación o el servicio" onCambiar={f => inf.cambiar(x => ({ conclusion: f(x.conclusion || '') }))} /></Campo>}
      <Campo titulo={nombrePasos} ayuda="(una línea por cada una)"><TextoDictado etiqueta={nombrePasos} dictar={false} filas={3} valor={d.proximos_pasos || ''}
        placeholder={def.trabajo ? 'Cambiar el diferencial del tablero\nRotular los circuitos' : 'Coordinar los cortes de luz con la administración'} onCambiar={f => inf.cambiar(x => ({ proximos_pasos: f(x.proximos_pasos || '') }))} /></Campo>
      <Limitaciones inf={inf} />
      <PDFInforme d={d} />
    </div>
  );
}

/** Lo que cierra el documento. Sale de los datos; se puede corregir a mano. */
function Limitaciones({ inf }: { inf: InformeAbierto }) {
  const d = inf.d!;
  const aMano = !!d.limitaciones?.trim();
  return (
    <>
      {esElectrico(d) && !aMano && (
        <Campo titulo="¿Qué mediciones hiciste?" ayuda="(el informe declara las que no)">
          <div className="flex flex-wrap gap-2">
            {ENSAYOS.map(e => {
              const on = d.ensayos.includes(e.clave);
              return <button key={e.clave} type="button" aria-pressed={on} className={chip(on)} onClick={() => inf.cambiar(x => ({ ensayos: on ? x.ensayos.filter(k => k !== e.clave) : [...x.ensayos, e.clave] }))}>{e.nombre}</button>;
            })}
          </div>
        </Campo>
      )}
      <details className="rounded-2xl border border-line bg-surface px-4 py-3">
        <summary className="cursor-pointer text-[0.9rem] font-semibold text-content">Observaciones y limitaciones{aMano ? ' (corregidas a mano)' : ''}</summary>
        <div className="mt-3 flex flex-col items-start gap-2 [&>div]:w-full">
          <TextoDictado etiqueta="Observaciones y limitaciones" dictar={false} filas={8} valor={limitacionesDe(d)} onCambiar={f => inf.cambiar(x => ({ limitaciones: f(limitacionesDe(x)) }))} />
          {aMano && <button type="button" className="btn btn-ghost btn-sm rounded-full" onClick={() => inf.cambiar(() => ({ limitaciones: null }))}><RotateCcw size={13} /> Volver al texto de siempre</button>}
        </div>
      </details>
    </>
  );
}

function PuntoRevisado({ p, n, inf, conIA, onRedactar }: { p: PuntoInforme; n: number; inf: InformeAbierto; conIA: boolean; onRedactar: () => void }) {
  const def = tipoInforme(inf.d!.tipo);
  const editar = usarPunto(inf);
  const [verNota, setVerNota] = useState(false);
  const [extra, setExtra] = useState<string[]>([]);
  const t = textosPunto(p);
  const visibles = CAMPOS_REDACCION.filter(c => t[c.clave].trim() || extra.includes(c.clave) || (c.clave === 'observacion' && !tieneRedaccion(p)));
  const avisos = avisosPunto(p);
  // Solo lo que de verdad se imprime: la tabla de resumen lleva dos puntos o más, y la propuesta lo que hay que hacer.
  const enTablas = CAMPOS_TABLA.filter(c => (c.clave === 'situacion' ? puntosDe(inf.d!).length > 1 : p.prioridad !== 'bien' && (p.recomendacion.trim() || p.propuesta.trim())));
  return (
    <section className="flex flex-col gap-3.5 rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        <span className="mt-2 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[var(--y-soft)] text-[0.85rem] font-bold text-content">{n}</span>
        <input className="min-w-0 flex-1 border-0 border-b border-line bg-transparent py-2 text-[1.02rem] font-bold text-content outline-none focus:border-[var(--y-brand)]" aria-label={`Título del punto ${n}`}
          value={p.titulo} placeholder={tituloPunto(p, n, def)} onChange={e => { const titulo = e.target.value; editar(p.id, () => ({ titulo })); }} />
        <span className="mt-2"><PuntoPrioridad valor={p.prioridad} /></span>
      </div>
      {avisos.length > 0 && (
        <div className="flex gap-2.5 rounded-xl border border-[#d97706] px-3 py-2.5 text-[0.86rem] text-content" role="note">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-[#d97706]" />
          <div className="flex flex-col gap-1">{avisos.map(a => <span key={a}>{a}</span>)}</div>
        </div>
      )}
      {visibles.map(c => (
        <Campo key={c.clave} titulo={c.etiqueta}>
          <TextoDictado etiqueta={`${c.etiqueta}, punto ${n}`} dictar={false} filas={2} valor={t[c.clave]}
            onCambiar={f => editar(p.id, q => ({ ...textosDe(q), [c.clave]: f(textosPunto(q)[c.clave]) }))} />
        </Campo>
      ))}
      {enTablas.map(c => (
        <Campo key={c.clave} titulo={c.etiqueta}>
          <TextoDictado etiqueta={`${c.etiqueta}, punto ${n}`} dictar={false} filas={1} valor={p[c.clave]} placeholder={c.clave === 'situacion' ? situacionDe(p) : propuestaDe(p)}
            onCambiar={f => editar(p.id, q => ({ [c.clave]: f(q[c.clave]) }))} />
        </Campo>
      ))}
      <FotosPunto fotos={p.fotos} verFoto={inf.verFoto} editable
        onCambiar={(path, caption) => editar(p.id, q => ({ fotos: q.fotos.map(f => (f.path === path ? { ...f, caption } : f)) }))}
        onBorrar={path => { editar(p.id, q => ({ fotos: q.fotos.filter(f => f.path !== path) })); colaFotos.eliminar(path); }} />
      <div className="flex flex-wrap gap-2">
        {CAMPOS_REDACCION.filter(c => !visibles.includes(c)).map(c => (
          <button key={c.clave} type="button" className="btn btn-ghost btn-sm rounded-full" onClick={() => setExtra(e => [...e, c.clave])}><Plus size={13} /> {c.etiqueta}</button>
        ))}
        {p.nota.trim() && <button type="button" className="btn btn-ghost btn-sm rounded-full" aria-expanded={verNota} onClick={() => setVerNota(v => !v)}>{verNota ? 'Ocultar mi nota' : 'Ver mi nota'}</button>}
        {conIA && p.nota.trim() && <button type="button" className="btn btn-ghost btn-sm rounded-full" onClick={onRedactar}><Sparkles size={13} /> Redactar de nuevo</button>}
      </div>
      {verNota && <p className="m-0 whitespace-pre-wrap rounded-xl bg-surface-3 px-3 py-2.5 text-[0.88rem] text-content-muted">{p.nota}</p>}
    </section>
  );
}

/** Los cuatro textos de un punto (al corregir uno sin redactar, la nota pasa a ser el texto). */
const textosDe = (p: PuntoInforme) => { const { observacion, trabajo, riesgo, recomendacion } = textosPunto(p); return { observacion, trabajo, riesgo, recomendacion }; };
