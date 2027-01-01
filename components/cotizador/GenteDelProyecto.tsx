'use client';

/**
 * En «¿Vamos bien?»: la gente externa. De cada uno se escribe quién es, se marca qué hace de la mano de obra de la
 * cotización (sus horas salen de ahí; lo que marcan varios se reparte) y cómo y cuánto se le paga. Responde cuánto gana
 * o pierde InnVolt con esa persona. Interno: no cambia el precio. Las cuentas: lib/cotizador/gente.ts.
 */

import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import NumeroInput from '@/components/NumeroInput';
import { nuevoId } from '@/lib/cotizador/calculo';
import { esAuto, FORMAS, jornada, PAGO_POR, textoTramos, type OpcionManoObra, type RepartoHoras } from '@/lib/cotizador/gente';
import type { VamosBien } from '@/lib/cotizador/vamosBien';
import type { FormaPago, GenteProyecto, PagoPor, PartidaCot, PersonaExterna, Tramo } from '@/lib/cotizador/tipos';
import { formatCLP } from '@/utils';
import s from './GenteDelProyecto.module.css';

const num = (v: number) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 }).format(v);
const plural = (v: number, uno: string, varios: string) => `${num(v)} ${v === 1 ? uno : varios}`;
const DIA: Tramo = { dias: 1, horas: 8 };

export default function GenteDelProyecto({ gente, a, partidas, editable, seGuarda, onCambiar, onAjustarHH }: {
  gente: GenteProyecto | null | undefined; a: Pick<VamosBien, 'externos' | 'opciones' | 'gente' | 'reparto' | 'cotizadoPor' | 'total'>; partidas: PartidaCot[];
  editable: boolean; seGuarda: boolean; onCambiar: (g: GenteProyecto) => void;
  /** Cambia el costo de la hora de esas líneas en la cotización y devuelve cómo deshacerlo. */
  onAjustarHH: (lineas: string[], factor: number) => () => void;
}) {
  /** Lo último que se aplicó, para deshacerlo: el pago de antes o cómo volver la cotización. */
  const [hecho, setHecho] = useState<{ id: string; valor: number } | { id: string; volver: () => void } | null>(null);
  const externos = gente?.externos || [];
  const normales = partidas.filter(p => p.tipo !== 'cargo');
  const cambiar = (id: string, c: Partial<PersonaExterna>) => onCambiar({ externos: externos.map(x => (x.id === id ? { ...x, ...c } : x)) });
  const agregar = () => onCambiar({ externos: [...externos, {
    id: nuevoId(), nombre: '', personas: 1, forma: 'honorarios', por: 'dia', valor: 0, tramos: [DIA], partidaId: null, lineas: [], auto: true,
  }] });

  return (
    <div className={s.lista}>
      {externos.map((x, i) => {
        const c = a.externos.get(x.id), auto = esAuto(x, a.reparto), hace = a.reparto.de.get(x.id);
        const tramos = a.gente.find(y => y.id === x.id)?.tramos || x.tramos;
        const cotizadas = [...(hace?.values() || [])].reduce((t, y) => t + y.horas, 0);
        const cot = a.cotizadoPor.get(x.id), deja = cot && c && !c.falta ? cot.cobra - c.costo : null;
        return (
          <div key={x.id} className={s.persona} role="group" aria-label={x.nombre || `Externo ${i + 1}`}>
            <div className={s.campos}>
              <label className={s.ancho}><span>Nombre</span>
                <input className="input" value={x.nombre} disabled={!editable} placeholder="Juan Pérez" onChange={e => cambiar(x.id, { nombre: e.target.value })} /></label>
              <label><span>Cómo se le paga</span>
                <select className="input" value={x.forma} disabled={!editable} onChange={e => cambiar(x.id, { forma: e.target.value as FormaPago })}>
                  {Object.entries(FORMAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select></label>
              <label><span>Se le paga</span>
                <select className="input" value={x.por} disabled={!editable} onChange={e => cambiar(x.id, { por: e.target.value as PagoPor })}>
                  {Object.entries(PAGO_POR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select></label>
              <label><span>{x.forma === 'factura' ? 'Cobra' : 'Recibe'}{x.personas > 1 ? ' cada una' : ''} ({x.forma === 'factura' ? 'neto' : 'líquido'})</span>
                <NumeroInput className="input" prefijo="$" min={0} decimales={0} disabled={!editable} value={x.valor} onChange={v => cambiar(x.id, { valor: v })} /></label>
              <label><span>Personas</span>
                <NumeroInput className="input" min={0} decimales={0} disabled={!editable} value={x.personas} onChange={v => cambiar(x.id, { personas: v })} /></label>
            </div>

            <QueHace x={x} externos={externos} opciones={a.opciones} reparto={a.reparto} editable={editable} onCambiar={y => cambiar(x.id, y)} />

            {auto ? (
              <SusHoras x={x} cotizadas={cotizadas} tramos={tramos} editable={editable} onCambiar={y => cambiar(x.id, y)} />
            ) : <>
              {!hace?.size && normales.length > 1 && <div className={s.campos}><label className={s.ancho}><span>Partida</span>
                <select className="input" value={x.partidaId || ''} disabled={!editable} onChange={e => cambiar(x.id, { partidaId: e.target.value || null })}>
                  <option value="">Todo el proyecto</option>
                  {normales.map((p, k) => <option key={p.id} value={p.id}>{k + 1}. {p.nombre || 'Sin nombre'}</option>)}
                </select></label></div>}
              <Dias tramos={x.tramos} editable={editable} onCambiar={t => cambiar(x.id, { tramos: t })} />
              {!!hace?.size && <p className={s.nota}>En la cotización le tocan {num(cotizadas)} h; aquí son {num((c?.horas || 0) * x.personas)} h.
                {editable && <> <button type="button" className="btn btn-ghost btn-xs" onClick={() => cambiar(x.id, { auto: true })}>Usar las de la cotización</button></>}</p>}
            </>}

            <div className={s.pie}>
              <p>{!c || c.falta ? <span className={s.falta}>Falta {c?.falta || 'llenar los datos'}.</span> : <>
                {x.forma === 'factura' ? 'Cobra' : x.personas > 1 ? 'Reciben entre todas' : 'Recibe'} <b>{formatCLP(c.recibe)}</b>{x.forma === 'factura' ? ' más IVA' : ''}
                {x.forma === 'honorarios' ? ` + ${formatCLP(c.aparte)} de retención` : x.forma === 'contrato' ? ` + ${formatCLP(c.aparte)} de cotizaciones, aportes y vacaciones (estimado)` : ''}.
                {' '}Te cuesta <b>{formatCLP(c.costo)}</b>.
                {c.bajoMinimo && <span className={s.aviso}> Queda bajo el sueldo mínimo: súbele el pago.</span>}
              </>}</p>
              {editable && <button type="button" className="btn btn-ghost btn-xs" aria-label={`Quitar a ${x.nombre || 'esta persona'}`}
                onClick={() => onCambiar({ externos: externos.filter(y => y.id !== x.id) })}><Trash2 size={13} /></button>}
            </div>
            {deja !== null && <p className={`${s.deja} ${deja < 0 ? s.pierde : ''}`}>
              Cobras {formatCLP(cot!.cobra)} por lo que {x.personas > 1 ? 'hacen' : 'hace'} y te cuesta {formatCLP(c!.costo)}: <b>{deja < 0 ? `InnVolt pierde ${formatCLP(-deja)}` : `InnVolt gana ${formatCLP(deja)}`}</b>{deja >= 0 && cot!.ajuste ? `, ${formatCLP(c!.costo - cot!.costo)} menos de lo que planeaste` : ''}.</p>}
            {cot && <Arreglar x={x} costo={c && !c.falta ? c.costo : null} cot={cot} horas={cotizadas} neto={a.total.venta} editable={editable}
              onPago={valor => { setHecho({ id: x.id, valor: x.valor }); cambiar(x.id, { valor }); }}
              onCotizacion={j => setHecho({ id: x.id, volver: onAjustarHH(j.lineas, j.factor) })} />}
            {hecho?.id === x.id && editable && <p className={s.nota}>{'volver' in hecho ? 'Se cambió la HH en la cotización.' : 'Se cambió el pago.'}{' '}
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => { if ('volver' in hecho) hecho.volver(); else cambiar(x.id, { valor: hecho.valor }); setHecho(null); }}>Deshacer</button></p>}
          </div>
        );
      })}
      {editable && <button type="button" className={`btn btn-ghost ${s.agregar}`} onClick={agregar}><Plus size={14} /> Gente externa</button>}

      {!externos.length && <p className={s.nota}>Sin gente externa, se entiende que todo lo hace nuestro equipo. Agrega solo a quienes les pagas aparte.</p>}
      {!editable && <p className={s.nota}>Para cambiar a la gente, la cotización tiene que estar en borrador.</p>}
      {editable && !seGuarda && <p className={s.aviso}>Puedes calcular, pero la gente no se guardará hasta ejecutar la fase 47 en Supabase.</p>}
    </div>
  );
}

/** Cuánto trabaja cada persona según la cotización, con sus horas extra (el campo se abre solo si hacen falta). */
function SusHoras({ x, cotizadas, tramos, editable, onCambiar }: {
  x: PersonaExterna; cotizadas: number; tramos: Tramo[]; editable: boolean; onCambiar: (c: Partial<PersonaExterna>) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const varias = x.personas > 1, extra = x.extra || 0, conExtra = abierto || extra > 0;
  const { horas } = jornada(tramos);
  return (
    <div className={s.horas}>
      <p>{horas > 0 ? <><b>{varias ? 'Cada una trabaja' : 'Trabaja'} {num(horas)} h:</b> {textoTramos(tramos)}</>
        : 'La cotización no dice cuántas horas toma: escríbelas en «Qué hace» o ajusta los días.'}</p>
      {horas > 0 && (varias || extra > 0) && <p className={s.nota}>{num(cotizadas)} h de la cotización{varias ? ` entre ${num(x.personas)} personas` : ''}{extra > 0 ? `, más ${num(extra)} h extra${varias ? ' cada una' : ''}` : ''}.</p>}
      {editable && <div className={s.dias}>
        {conExtra ? <span className={s.tramo}>Horas extra{varias ? ' de cada una' : ''}
          <NumeroInput className="input" min={0} decimales={1} value={extra} autoFocus={abierto} ariaLabel="Horas extra de cada persona" onChange={v => onCambiar({ extra: v || null })} /> h
          <button type="button" className={s.quitar} aria-label="Quitar las horas extra" onClick={() => { setAbierto(false); onCambiar({ extra: null }); }}><X size={13} /></button></span>
          : <button type="button" className="btn btn-ghost btn-xs" onClick={() => setAbierto(true)}><Plus size={12} /> Agregar horas extra</button>}
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => onCambiar({ auto: false, extra: null, tramos: tramos.length ? tramos : [DIA] })}>Ajustar los días</button>
      </div>}
    </div>
  );
}

type Cotizado = VamosBien['cotizadoPor'] extends Map<string, infer T> ? T : never;
/** Cuando cuesta más que lo cotizado: pagarle lo sugerido o subir la HH en la cotización, cada una con lo que dejaría
 *  (a la vista si se pierde; cerrado si igual se gana).
 *  Si cuesta lo cotizado o menos, solo la referencia de cuánto pagarle. */
function Arreglar({ x, costo, cot, horas, neto, editable, onPago, onCotizacion }: {
  x: PersonaExterna; costo: number | null; cot: Cotizado; horas: number; neto: number; editable: boolean;
  onPago: (valor: number) => void; onCotizacion: (j: NonNullable<Cotizado['ajuste']>) => void;
}) {
  const { sugerido, maximo, ajuste: j } = cot;
  if (!(cot.costo > 0)) return null;
  const por = `${x.personas > 1 ? ' cada una' : ''} ${PAGO_POR[x.por].toLowerCase()}`;
  const hora = (v: number) => (horas > 0 ? `${formatCLP(v / horas)} la hora` : formatCLP(v));
  const queda = (v: number) => <span className={v < 0 ? s.queda : undefined}>{v < 0 ? 'InnVolt perdería ' : 'InnVolt ganaría '}<b>{formatCLP(Math.abs(v))}</b></span>;
  const sinAlcanzar = x.forma === 'contrato' ? 'Lo que cotizaste no alcanza para este contrato sobre el sueldo mínimo.' : 'Lo que cotizaste no alcanza para pagarle.';
  if (!j || costo === null) {
    return <div className={s.sugerido}>
      <p>{sugerido === null ? sinAlcanzar : <>Pago sugerido: <b>{formatCLP(sugerido)}</b>{por}. Así te cuesta lo que cotizaste ({formatCLP(cot.costo)}).</>}
        {maximo !== null && maximo > (sugerido || 0) && ` Hasta ${formatCLP(maximo)} no pierdes.`}</p>
      {editable && sugerido !== null && !x.valor && <button type="button" className="btn btn-ghost btn-xs" onClick={() => onPago(sugerido)}>Usar este pago</button>}
    </div>;
  }
  return (
    // Si igual se gana, es solo una mejora: queda cerrada. Si se pierde, se muestra de inmediato.
    <details className={`${s.arreglar} ${cot.cobra < costo ? s.alerta : ''}`} key={cot.cobra < costo ? 'pierde' : 'gana'} open={cot.cobra < costo || undefined}>
      <summary>{cot.cobra < costo ? 'Cómo no perder' : 'Cómo ganar lo planeado (opcional)'}</summary>
      <p>Te cuesta <b>{formatCLP(costo - cot.costo)}</b> más de lo que cotizaste: {hora(costo)}, y en la cotización {hora(cot.costo)}. {editable && 'Puedes:'}</p>
      <div className={s.salidas}>
        <div>
          <b>Pagarle lo sugerido</b>
          {sugerido === null ? <p>{sinAlcanzar}</p> : <p>{formatCLP(sugerido)}{por}, en vez de {formatCLP(x.valor)}. El precio al cliente no cambia.</p>}
          {maximo !== null && maximo < x.valor && maximo > (sugerido || 0) && <p>Hasta {formatCLP(maximo)} no pierdes.</p>}
          {sugerido !== null && <p>{queda(cot.dejaSugerido)}</p>}
          {editable && sugerido !== null && <button type="button" className="btn btn-ghost btn-xs" onClick={() => onPago(sugerido)}>Usar este pago</button>}
        </div>
        <div>
          <b>Subir la HH en la cotización</b>
          <p>Su costo pasa de {formatCLP(horas > 0 ? cot.costo / horas : cot.costo)} a {hora(costo)}, con la misma utilidad.
            El precio sube {formatCLP(j.neto - neto)}: de {formatCLP(neto)} a {formatCLP(j.neto)} neto.</p>
          {j.compartidas && <p>Sube la hora completa de esas líneas, también la parte que hacen otros.</p>}
          <p>{queda(j.deja)}</p>
          {editable && <button type="button" className="btn btn-ghost btn-xs" onClick={() => onCotizacion(j)}>Cambiar la cotización</button>}
        </div>
      </div>
    </details>
  );
}

/** Marcar lo que hace: por trabajo en todo el proyecto, por partida entera o línea por línea, con sus horas. */
function QueHace({ x, externos, opciones, reparto, editable, onCambiar }: {
  x: PersonaExterna; externos: PersonaExterna[]; opciones: OpcionManoObra[]; reparto: RepartoHoras; editable: boolean; onCambiar: (c: Partial<PersonaExterna>) => void;
}) {
  const sueltas = opciones.filter(o => o.partida !== null), suyas = sueltas.filter(o => x.lineas?.includes(o.clave));
  const [abierta, setAbierta] = useState(!suyas.length);   // alguien nuevo parte con la lista a la vista
  if (!sueltas.length) return null;
  const comunes = opciones.filter(o => o.partida === null);
  // Un grupo por partida: dos partidas pueden llamarse igual.
  const grupos = [...new Set(sueltas.map(o => o.partidaId))].map(id => sueltas.filter(o => o.partidaId === id));
  const marcar = (ids: string[], si: boolean) => {
    const quedan = suyas.map(o => o.clave).filter(id => !ids.includes(id)), lineas = si ? [...quedan, ...ids] : quedan;
    const horas = Object.fromEntries(Object.entries(x.horas || {}).filter(([id]) => lineas.includes(id)));
    onCambiar({ lineas, horas, partidaId: null, ...(suyas.length ? {} : { auto: true }) });
  };
  const casilla = (ids: string[], nombre: string, clase?: string) => {
    const van = ids.filter(id => x.lineas?.includes(id)).length;
    return <label className={clase}><input type="checkbox" disabled={!editable} checked={van === ids.length} ref={e => { if (e) e.indeterminate = van > 0 && van < ids.length; }}
      onChange={e => marcar(ids, e.target.checked)} /> <span>{nombre}</span></label>;
  };
  const h = (v: number) => (v > 0 ? ` (${num(v)} h)` : '');
  const nombres = [...new Set(suyas.map(o => o.nombre))], cuantas = new Set(suyas.map(o => o.partidaId)).size;
  return (
    <details className={s.queHace} open={abierta} onToggle={e => setAbierta(e.currentTarget.open)}>
      <summary><span>Qué hace:</span> {suyas.length ? <b>{nombres.join(', ')}{cuantas > 1 ? ` en ${cuantas} partidas` : ` en ${suyas[0].partida}`}</b> : 'marca todo lo que hará'}</summary>
      <div className={s.opciones}>
        {comunes.length > 0 && <div className={s.grupo}><p>En todo el proyecto</p>{comunes.map(o => <div key={o.clave} className={s.opcion}>{casilla(o.lineas, `${o.nombre}${h(o.horas)}`)}</div>)}</div>}
        {grupos.map(os => (
          <div key={os[0].clave} className={s.grupo}>
            {os.length > 1 ? casilla(os.map(o => o.clave), os[0].partida!, s.partida) : <p>{os[0].partida}</p>}
            {os.map(o => {
              const mia = reparto.de.get(x.id)?.get(o.clave), otros = externos.filter(y => y.id !== x.id && y.lineas?.includes(o.clave));
              const equipo = (reparto.equipo.get(o.clave) || 0) * o.horas;
              return (
                <div key={o.clave} className={s.opcion}>
                  {casilla([o.clave], `${o.nombre}${h(o.horas)}`)}
                  {mia && <span className={s.tramo}>hace <NumeroInput className="input" min={0} decimales={2} disabled={!editable} value={mia.horas} ariaLabel={`Horas que hace de ${o.nombre}`}
                    onChange={v => onCambiar({ horas: { ...x.horas, [o.clave]: v } })}
                    onVacio={() => onCambiar({ horas: Object.fromEntries(Object.entries(x.horas || {}).filter(([id]) => id !== o.clave)) })} /> h</span>}
                  {(otros.length > 0 || (mia && equipo > 0)) && <small>{[
                    otros.length > 0 && `${mia ? 'También' : 'Lo hace'} ${otros.map(y => `${y.nombre || 'otra persona'} (${num(reparto.de.get(y.id)?.get(o.clave)?.horas || 0)} h)`).join(', ')}`,
                    mia && equipo > 0 && `${num(equipo)} h quedan para nuestro equipo`].filter(Boolean).join('. ')}</small>}
                </div>
              );
            })}
          </div>
        ))}
        <p className={s.nota}>Si dos personas marcan lo mismo, se reparte por igual. Para otra división, escribe las horas que hace cada una.</p>
      </div>
    </details>
  );
}

/** «4 días de 3 h», «6 días de 5 h»… y el total. */
function Dias({ tramos, editable, onCambiar }: { tramos: Tramo[]; editable: boolean; onCambiar: (t: Tramo[]) => void }) {
  const t = jornada(tramos);
  const cambiar = (i: number, c: Partial<Tramo>) => onCambiar(tramos.map((x, k) => (k === i ? { ...x, ...c } : x)));
  return (
    <div className={s.dias}>
      {tramos.map((x, i) => (
        <span key={i} className={s.tramo}>
          <NumeroInput className="input" min={0} decimales={1} disabled={!editable} value={x.dias} ariaLabel="Cuántos días" onChange={v => cambiar(i, { dias: v })} /> {x.dias === 1 ? 'día' : 'días'} de
          <NumeroInput className="input" min={0} max={24} decimales={2} disabled={!editable} value={x.horas} ariaLabel="Horas de cada día" onChange={v => cambiar(i, { horas: v })} /> h
          {editable && tramos.length > 1 && <button type="button" className={s.quitar} aria-label="Quitar estos días" onClick={() => onCambiar(tramos.filter((_, k) => k !== i))}><X size={13} /></button>}
        </span>
      ))}
      {editable && <button type="button" className="btn btn-ghost btn-xs" onClick={() => onCambiar([...tramos, { dias: 1, horas: 5 }])}><Plus size={12} /> Días con otras horas</button>}
      {tramos.length > 1 && <span className={s.nota}>{plural(t.dias, 'día', 'días')}, {num(t.horas)} h</span>}
    </div>
  );
}
