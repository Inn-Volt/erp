'use client';

/**
 * Las personas (Mano de obra y costos): el equipo con contrato, con su sueldo real, el presupuestado y
 * lo que vale su hora con cada uno; y los externos y de honorarios, con lo que cuesta su día.
 */

import { useState } from 'react';
import { HardHat, Pencil, Plus } from 'lucide-react';
import { Bloque, Vacio } from '@/components/Piezas';
import { costoMensual, costoPresupuestado, type ModeloCostos } from '@/lib/costosEmpresa';
import { costoExterno } from '@/lib/manoObra';
import type { Trabajador } from '@/services/manoObra';
import { formatCLP } from '@/utils';
import s from './manoObra.module.css';

export default function PersonasCosto({ equipo, modelo, retencion, onAbrir, onNueva }: {
  equipo: Trabajador[]; modelo: ModeloCostos; retencion: number; onAbrir: (t: Trabajador) => void; onNueva: () => void;
}) {
  const [conInactivos, setConInactivos] = useState(false);
  const inactivos = equipo.filter(t => !t.activo).length;
  const visibles = equipo.filter(t => t.activo || conInactivos);
  const internos = visibles.filter(t => t.tipo === 'interno'), externos = visibles.filter(t => t.tipo === 'externo');
  const nombre = (t: Trabajador, extra?: string) => (
    <span className={s.nombre}>{t.nombre}<small>{[t.oficio, extra, !t.activo && 'ya no trabaja aquí'].filter(Boolean).join(' · ') || '—'}</small></span>
  );
  const editar = (t: Trabajador) => <button className="btn btn-ghost btn-xs" aria-label={`Editar a ${t.nombre}`} onClick={() => onAbrir(t)}><Pencil size={13} /></button>;

  return (
    <Bloque titulo="Personas" accion={<button className="btn btn-primary btn-sm" onClick={onNueva}><Plus size={13} /> Agregar persona</button>}>
      {!visibles.length && <Vacio icono={HardHat} titulo="Agrega a quienes trabajan contigo">
        Con el sueldo de cada uno sale solo lo que vale su hora y lo mínimo que hay que facturar.</Vacio>}
      {internos.length > 0 && (
        <div className={s.tabla} role="table" aria-label="Equipo con contrato">
          <div className={s.cabeza} role="row">
            <span role="columnheader">Con contrato</span><span role="columnheader">Sueldo real</span><span role="columnheader">Sueldo presupuestado</span>
            <span role="columnheader">Lo que vale su hora</span><span />
          </div>
          {internos.map(t => {
            const m = modelo.porPersona.find(p => p.id === t.id);
            const liquido = Number(t.sueldo_liquido) || 0;
            return (
              <div key={t.id} className={s.persona} role="row">
                {nombre(t, m?.horas ? `${m.horas} h al mes` : 'no cobra horas')}
                <span className={s.dato} data-rotulo="Real">{formatCLP(liquido)}<small>cuesta {formatCLP(costoMensual(t))}</small></span>
                <span className={s.dato} data-rotulo="Presupuestado">{t.liquido_presupuestado ? <>{formatCLP(Number(t.liquido_presupuestado))}<small>costaría {formatCLP(costoPresupuestado(t))}</small></>
                  : <span className={s.suave}>igual al real</span>}</span>
                <span className={s.dato} data-rotulo="Su hora">{m?.horaPresupuestada ? <><b>{formatCLP(m.horaPresupuestada)}</b><small>{m.horaReal !== m.horaPresupuestada ? `${formatCLP(m.horaReal || 0)} con el real` : 'con gastos fijos'}</small></>
                  : <span className={s.suave}>{t.activo ? 'va en la de los demás' : '—'}</span>}</span>
                {editar(t)}
              </div>
            );
          })}
        </div>
      )}
      {externos.length > 0 && (
        <div className={s.tabla} role="table" aria-label="Honorarios y externos">
          <div className={s.cabeza} role="row">
            <span role="columnheader">Honorarios y externos</span><span role="columnheader">Se le paga por día</span><span role="columnheader">Te cuesta el día</span>
            <span role="columnheader">Te cuesta la hora</span><span />
          </div>
          {externos.map(t => {
            const dia = costoExterno(t.valor_jornada, t.honorarios, retencion);
            return (
              <div key={t.id} className={s.persona} role="row">
                {nombre(t, t.honorarios ? 'boleta de honorarios' : 'externo')}
                <span className={s.dato} data-rotulo="Se le paga">{formatCLP(Number(t.valor_jornada) || 0)}</span>
                <span className={s.dato} data-rotulo="Cuesta el día">{formatCLP(dia)}</span>
                <span className={s.dato} data-rotulo="Cuesta la hora"><b>{formatCLP(Math.round(dia / (Number(t.horas_dia) || 1)))}</b></span>
                {editar(t)}
              </div>
            );
          })}
        </div>
      )}
      {inactivos > 0 && <button className={`btn btn-ghost btn-xs ${s.inactivos}`} onClick={() => setConInactivos(v => !v)}>
        {conInactivos ? 'Ocultar a quienes ya no trabajan' : `Ver a quienes ya no trabajan (${inactivos})`}</button>}
    </Bloque>
  );
}
