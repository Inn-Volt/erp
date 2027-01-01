'use client';

/**
 * En «¿Vamos bien?»: quién hará el trabajo. A cada externo se le pone cuántos son, cómo y cuánto se le paga y qué
 * días trabaja, con las horas de cada grupo de días; del equipo propio, solo sus días: lo que cuesta sale de lo que
 * cuesta la empresa al mes. Interno: no cambia el precio. Las cuentas: lib/cotizador/gente.ts.
 */

import { Plus, Trash2, X } from 'lucide-react';
import NumeroInput from '@/components/NumeroInput';
import { nuevoId } from '@/lib/cotizador/calculo';
import { FORMAS, horasEquipo, jornada, PAGO_POR, type CostoPersona } from '@/lib/cotizador/gente';
import type { FormaPago, GenteProyecto, PagoPor, PartidaCot, PersonaExterna, Tramo } from '@/lib/cotizador/tipos';
import { formatCLP } from '@/utils';
import s from './GenteDelProyecto.module.css';

const num = (v: number) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 }).format(v);
const plural = (v: number, uno: string, varios: string) => `${num(v)} ${v === 1 ? uno : varios}`;
const DIA: Tramo = { dias: 1, horas: 8 };
const VACIA: GenteProyecto = { externos: [], equipo: null };

export default function GenteDelProyecto({ gente, costos, partidas, valorHora, editable, seGuarda, onCambiar }: {
  gente: GenteProyecto | null | undefined; costos: Map<string, CostoPersona>; partidas: PartidaCot[];
  /** Lo que vale la hora de la empresa, con sueldos y gastos fijos (null = sin el equipo configurado). */
  valorHora: number | null;
  editable: boolean; seGuarda: boolean; onCambiar: (g: GenteProyecto) => void;
}) {
  const g = gente || VACIA;
  const normales = partidas.filter(p => p.tipo !== 'cargo');
  const cambiar = (id: string, c: Partial<PersonaExterna>) => onCambiar({ ...g, externos: g.externos.map(x => (x.id === id ? { ...x, ...c } : x)) });
  const agregar = () => onCambiar({ ...g, externos: [...g.externos, {
    id: nuevoId(), nombre: '', personas: 1, forma: 'honorarios', por: 'dia', valor: 0, tramos: g.externos.at(-1)?.tramos.map(t => ({ ...t })) || [DIA], partidaId: null,
  }] });
  const cambiarEquipo = (c: Partial<NonNullable<GenteProyecto['equipo']>>) =>
    onCambiar({ ...g, equipo: { personas: 1, tramos: [DIA], ...g.equipo, ...c, valorHora } });
  const horas = horasEquipo(g.equipo);

  return (
    <div className={s.lista}>
      {g.externos.map((x, i) => {
        const c = costos.get(x.id);
        return (
          <div key={x.id} className={s.persona} role="group" aria-label={x.nombre || `Externo ${i + 1}`}>
            <div className={s.campos}>
              <label className={s.ancho}><span>Quién o qué hace</span>
                <input className="input" value={x.nombre} disabled={!editable} placeholder="Ayudante eléctrico" onChange={e => cambiar(x.id, { nombre: e.target.value })} /></label>
              <label><span>Personas</span>
                <NumeroInput className="input" min={0} decimales={0} disabled={!editable} value={x.personas} onChange={v => cambiar(x.id, { personas: v })} /></label>
              {normales.length > 1 && <label><span>Partida</span>
                <select className="input" value={x.partidaId || ''} disabled={!editable} onChange={e => cambiar(x.id, { partidaId: e.target.value || null })}>
                  <option value="">Todo el proyecto</option>
                  {normales.map((p, k) => <option key={p.id} value={p.id}>{k + 1}. {p.nombre || 'Sin nombre'}</option>)}
                </select></label>}
              <label><span>Cómo se le paga</span>
                <select className="input" value={x.forma} disabled={!editable} onChange={e => cambiar(x.id, { forma: e.target.value as FormaPago })}>
                  {Object.entries(FORMAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select></label>
              <label><span>Se le paga</span>
                <select className="input" value={x.por} disabled={!editable} onChange={e => cambiar(x.id, { por: e.target.value as PagoPor })}>
                  {Object.entries(PAGO_POR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select></label>
              <label><span>{x.forma === 'factura' ? 'Cobra cada una (neto)' : 'Recibe cada una (líquido)'}</span>
                <NumeroInput className="input" prefijo="$" min={0} decimales={0} disabled={!editable} value={x.valor} onChange={v => cambiar(x.id, { valor: v })} /></label>
            </div>
            <Dias tramos={x.tramos} editable={editable} onCambiar={tramos => cambiar(x.id, { tramos })} />
            <div className={s.pie}>
              <p>{!c || c.falta ? <span className={s.falta}>Falta {c?.falta || 'llenar los datos'}.</span> : <>
                {x.forma === 'factura' ? 'Cobra' : x.personas > 1 ? 'Reciben entre todas' : 'Recibe'} <b>{formatCLP(c.recibe)}</b>{x.forma === 'factura' ? ' más IVA' : ''}
                {x.forma === 'honorarios' ? ` + ${formatCLP(c.aparte)} de retención` : x.forma === 'contrato' ? ` + ${formatCLP(c.aparte)} de cotizaciones, aportes y vacaciones (estimado)` : ''}.
                {' '}Te cuesta <b>{formatCLP(c.costo)}</b>.
                {c.bajoMinimo && <span className={s.aviso}> Queda bajo el sueldo mínimo: súbele el pago.</span>}
              </>}</p>
              {editable && <button type="button" className="btn btn-ghost btn-xs" aria-label={`Quitar a ${x.nombre || 'esta persona'}`}
                onClick={() => onCambiar({ ...g, externos: g.externos.filter(y => y.id !== x.id) })}><Trash2 size={13} /></button>}
            </div>
          </div>
        );
      })}
      {editable && <button type="button" className={`btn btn-ghost ${s.agregar}`} onClick={agregar}><Plus size={14} /> Gente externa</button>}

      {g.equipo ? (
        <div className={s.persona} role="group" aria-label="Nuestro equipo">
          <div className={s.pie}><b>Nuestro equipo</b>
            {editable && <button type="button" className="btn btn-ghost btn-xs" aria-label="Quitar a nuestro equipo" onClick={() => onCambiar({ ...g, equipo: null })}><Trash2 size={13} /></button>}</div>
          <div className={s.campos}>
            <label><span>Personas</span>
              <NumeroInput className="input" min={0} decimales={0} disabled={!editable} value={g.equipo.personas} onChange={v => cambiarEquipo({ personas: v })} /></label>
          </div>
          <Dias tramos={g.equipo.tramos} editable={editable} onCambiar={tramos => cambiarEquipo({ tramos })} />
          <p className={s.nota}>{valorHora ? <>{num(horas)} h en total × {formatCLP(valorHora)}, lo que cuesta cada hora de la empresa. Son <b>{formatCLP(horas * valorHora)}</b>.</>
            : 'Falta saber cuánto cuesta la empresa: complétalo en «Mano de obra y costos».'}</p>
        </div>
      ) : editable && <button type="button" className={`btn btn-ghost ${s.agregar}`} onClick={() => cambiarEquipo({})}><Plus size={14} /> Días de nuestro equipo</button>}

      {!editable && <p className={s.nota}>Para cambiar a la gente, la cotización tiene que estar en borrador.</p>}
      {editable && !seGuarda && <p className={s.aviso}>Puedes calcular, pero la gente no se guardará hasta ejecutar la fase 47 en Supabase.</p>}
    </div>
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
          <NumeroInput className="input" min={0} max={24} decimales={1} disabled={!editable} value={x.horas} ariaLabel="Horas de cada día" onChange={v => cambiar(i, { horas: v })} /> h
          {editable && tramos.length > 1 && <button type="button" className={s.quitar} aria-label="Quitar estos días" onClick={() => onCambiar(tramos.filter((_, k) => k !== i))}><X size={13} /></button>}
        </span>
      ))}
      {editable && <button type="button" className="btn btn-ghost btn-xs" onClick={() => onCambiar([...tramos, { dias: 1, horas: 5 }])}><Plus size={12} /> Días con otras horas</button>}
      {tramos.length > 1 && <span className={s.nota}>{plural(t.dias, 'día', 'días')}, {num(t.horas)} h</span>}
    </div>
  );
}
