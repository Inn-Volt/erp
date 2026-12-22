'use client';

/**
 * La mano de obra de una partida: quiénes del equipo van y cuántos días, cada uno con lo que vale su hora
 * (Mano de obra y costos); gente de paso que no está en el equipo (un ayudante por unos días, con o sin
 * boleta de honorarios), y los gastos de esos días en terreno, que van aparte en los cargos.
 */

import { useEffect, useState } from 'react';
import { HardHat, Plus, Trash2 } from 'lucide-react';
import NumeroInput from '@/components/NumeroInput';
import { operacionDelDia, tarifaConUtilidad } from '@/lib/costosEmpresa';
import { costoDiaDePaso, costoDiaRapida, esPropia, lineaDePaso, lineaDePersona, valorHoraDe, type PersonaDePaso, type PersonaRapida } from '@/lib/cotizador/rapida';
import type { Linea, Moneda } from '@/lib/cotizador/tipos';
import { RETENCION_HONORARIOS } from '@/lib/manoObra';
import { manoObraService } from '@/services/manoObra';
import type { CostosCotizar } from '@/hooks/useCostosCotizar';
import { formatCLP } from '@/utils';
import { Modal } from './ui';
import s from './CotizacionRapida.module.css';

const DE_PASO: PersonaDePaso = { descripcion: 'Ayudante', personas: 1, liquidoDia: 0, honorarios: true, dias: 1 };

export default function ManoDeObraModal({ costos, destino, utilidad, conOperacion, onCerrar, onAgregar }: {
  costos: CostosCotizar; destino: { partidaId: string; moneda: Moneda; valorUf?: number | null };
  /** La utilidad de mano de obra del proyecto. */
  utilidad: number;
  /** La cotización ya tiene gastos de terreno: no se proponen otra vez. */
  conOperacion: boolean;
  onCerrar: () => void; onAgregar: (r: { lineas: Linea[]; operacion: { dias: number; porDia: number } | null }) => void;
}) {
  const [equipo, setEquipo] = useState<PersonaRapida[]>(costos.equipo);
  const [dePaso, setDePaso] = useState<PersonaDePaso[]>(costos.equipo.length ? [] : [DE_PASO]);
  const [retencion, setRetencion] = useState(RETENCION_HONORARIOS);
  const [terreno, setTerreno] = useState(!conOperacion);
  useEffect(() => { manoObraService.retencion().then(v => { if (v !== null) setRetencion(v); }).catch(() => {}); }, []);

  const van = equipo.filter(p => p.dias > 0), pasan = dePaso.filter(x => x.dias > 0 && x.liquidoDia > 0 && x.personas > 0);
  const dias = Math.max(0, ...van.map(p => p.dias), ...pasan.map(x => x.dias));
  const cuantos = van.length + pasan.reduce((t, x) => t + x.personas, 0);
  const porDia = operacionDelDia(costos.operacion, cuantos);
  const costo = van.reduce((t, p) => t + costoDiaRapida(p) * p.dias, 0) + pasan.reduce((t, x) => t + costoDiaDePaso(x, retencion) * x.dias, 0);
  const horas = van.filter(esPropia).reduce((t, p) => t + p.dias * p.horasDia, 0);
  const setPersona = (id: string, x: Partial<PersonaRapida>) => setEquipo(ps => ps.map(p => (p.id === id ? { ...p, ...x } : p)));
  const setPaso = (i: number, x: Partial<PersonaDePaso>) => setDePaso(v => v.map((y, j) => (j === i ? { ...y, ...x } : y)));

  return (
    <Modal titulo={<><HardHat size={15} /> Mano de obra</>} onCerrar={onCerrar} ancho={720} pie={<>
      <button className="btn btn-ghost" onClick={onCerrar}>Cancelar</button>
      <button className="btn btn-primary" disabled={!(costo > 0)} onClick={() => onAgregar({
        lineas: [...van.map(p => lineaDePersona(p, destino)), ...pasan.map(x => lineaDePaso(x, retencion, destino))],
        operacion: terreno && dias > 0 && porDia > 0 ? { dias, porDia } : null,
      })}><Plus size={14} /> Agregar a la partida</button>
    </>}>
      {equipo.length > 0 && <section className={s.paso}>
        <h3>¿Quiénes van y cuántos días?</h3>
        {equipo.map(p => (
          <div key={p.id} className={s.persona}>
            <span className={s.nombre}>{p.nombre}<small>{esPropia(p) ? `${formatCLP(Math.round(valorHoraDe(p)))} la hora` : `${formatCLP(p.costoDia || 0)} el día`}{p.tipo === 'externo' ? ' · externo' : ''}</small></span>
            <label className={s.mini}><span>Días</span>
              <NumeroInput className="input input-sm" min={0} decimales={1} mostrarCero value={p.dias} onChange={v => setPersona(p.id, { dias: v })} ariaLabel={`Días de ${p.nombre}`} /></label>
            {esPropia(p) && <label className={s.mini}><span>Horas al día</span>
              <NumeroInput className="input input-sm" min={1} max={12} decimales={1} value={p.horasDia} onChange={v => setPersona(p.id, { horasDia: v })} ariaLabel={`Horas al día de ${p.nombre}`} /></label>}
          </div>
        ))}
      </section>}

      <section className={s.paso}>
        <h3>Gente de paso</h3>
        {dePaso.map((x, i) => (
          <div key={i} className={s.persona}>
            <label className={s.nombre}><span className="label-muted">Quién</span>
              <input className="input input-sm" value={x.descripcion} maxLength={80} onChange={e => setPaso(i, { descripcion: e.target.value })} /></label>
            <label className={s.mini}><span>Personas</span>
              <NumeroInput className="input input-sm" min={1} decimales={0} value={x.personas} onChange={v => setPaso(i, { personas: Math.round(v) })} /></label>
            <label className={s.mini}><span>Líquido al día</span>
              <NumeroInput className="input input-sm" prefijo="$" value={x.liquidoDia} onChange={v => setPaso(i, { liquidoDia: v })} /></label>
            <label className={s.mini}><span>Días</span>
              <NumeroInput className="input input-sm" min={0} decimales={1} mostrarCero value={x.dias} onChange={v => setPaso(i, { dias: v })} /></label>
            <label className={s.marca}><input type="checkbox" checked={x.honorarios} onChange={e => setPaso(i, { honorarios: e.target.checked })} /> Con boleta</label>
            <button type="button" className="btn btn-ghost btn-xs" aria-label={`Quitar a ${x.descripcion}`} onClick={() => setDePaso(v => v.filter((_, j) => j !== i))}><Trash2 size={13} /></button>
          </div>
        ))}
        <div><button type="button" className="btn btn-ghost btn-sm" onClick={() => setDePaso(v => [...v, DE_PASO])}><Plus size={13} /> Alguien que no está en el equipo</button></div>
      </section>

      {costos.operacion.length > 0 && dias > 0 && porDia > 0 && (
        <label className={s.marca}><input type="checkbox" checked={terreno} onChange={e => setTerreno(e.target.checked)} />
          Agregar los gastos de terreno: {String(dias).replace('.', ',')} {dias === 1 ? 'día' : 'días'} a {formatCLP(porDia)}{conOperacion ? ' (la cotización ya tiene gastos de terreno)' : ''}</label>
      )}
      <section className={`${s.paso} ${s.resultado}`} aria-live="polite">
        <p className={s.total}>Cuesta <b>{formatCLP(costo)}</b>{horas > 0 ? ` · ${String(horas).replace('.', ',')} horas propias` : ''}</p>
        {costo > 0 && <p className={s.nota}>Con {String(utilidad).replace('.', ',')} % de utilidad se cobra {formatCLP(tarifaConUtilidad(costo, utilidad) || 0)} neto. En la línea se puede cambiar.</p>}
      </section>
    </Modal>
  );
}
