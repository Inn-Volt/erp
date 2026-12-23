'use client';

/**
 * Los gastos de la empresa (Mano de obra y costos): los fijos de cada mes (en pesos o en UF), los de cada
 * día en terreno con el valor del kilómetro, y con qué parte una cotización: las horas que se cobran al
 * mes, la retención de honorarios y la utilidad por tipo.
 */

import { Plus, Trash2 } from 'lucide-react';
import NumeroInput from '@/components/NumeroInput';
import { Bloque } from '@/components/Piezas';
import { operacionDelDia, pareceSueldo, type GastoFijo, type ItemOperacion } from '@/lib/costosEmpresa';
import { GASTOS_SUGERIDOS, montoGastoCLP, TIPOS, totalGastosFijos } from '@/lib/cotizador/utilidad';
import { retencionLegal } from '@/lib/manoObra';
import type { ParametrosCostos } from '@/services/costosEmpresa';
import { mesDe } from '@/lib/meses';
import { fechaLocal, formatCLP } from '@/utils';
import s from './manoObra.module.css';

const OPERACION_SUGERIDA: ItemOperacion[] = [
  { nombre: 'Colación', monto: 0, porPersona: true }, { nombre: 'Bencina', monto: 0 }, { nombre: 'Estacionamiento y peajes', monto: 0 },
];

/** Botones para agregar lo que casi siempre hay y todavía no está. */
function Sugeridos({ nombres, onAgregar }: { nombres: string[]; onAgregar: (nombre: string) => void }) {
  if (!nombres.length) return null;
  return <div className={s.sugeridos}>{nombres.map(x => <button key={x} type="button" className="btn btn-ghost btn-xs" onClick={() => onAgregar(x)}><Plus size={11} /> {x}</button>)}</div>;
}

export default function GastosEmpresa({ par, onPar, uf, conUF, retencion, onRetencion }: {
  par: ParametrosCostos; onPar: (x: Partial<ParametrosCostos>) => void; uf: number;
  /** La base ya entiende los gastos en UF (fase 32). */
  conUF: boolean;
  /** null = quien mira no ve los sueldos ni la retención. */
  retencion: number | null; onRetencion: (v: number) => void;
}) {
  const setGasto = (i: number, x: Partial<GastoFijo>) => onPar({ gastos: par.gastos.map((g, j) => (j === i ? { ...g, ...x } : g)) });
  const agregar = (nombre: string) => onPar({ gastos: [...par.gastos, { nombre, monto: 0, desde: mesDe(fechaLocal()) }] });
  const setOperacion = (i: number, x: Partial<ItemOperacion>) => onPar({ operacion: par.operacion.map((g, j) => (j === i ? { ...g, ...x } : g)) });
  const faltan = <T extends string>(todos: T[], hay: { nombre: string }[]) => todos.filter(t => !hay.some(h => h.nombre.trim().toLowerCase() === t.toLowerCase()));
  const uno = operacionDelDia(par.operacion, 1), dos = operacionDelDia(par.operacion, 2);
  const legal = retencionLegal(new Date().getFullYear());

  return <>
    <Bloque titulo="Gastos fijos del mes" accion={<span className={s.totalCabeza}>{formatCLP(totalGastosFijos(par.gastos, uf))}</span>} relleno>
      <div className={s.lista}>
        <p className={s.nota}>Lo que se paga aunque no haya trabajos. Los sueldos no van aquí: se suman aparte.</p>
        {par.gastos.map((g, i) => (
          <div key={i} className={s.gasto}>
            <input className="input" value={g.nombre} onChange={e => setGasto(i, { nombre: e.target.value })} placeholder="Gasto" aria-label="Nombre del gasto fijo" />
            {(conUF || g.moneda === 'UF') && <select className="input" value={g.moneda === 'UF' ? 'UF' : 'CLP'} aria-label={`Moneda de ${g.nombre || 'este gasto'}`}
              onChange={e => setGasto(i, { moneda: e.target.value === 'UF' ? 'UF' : undefined, monto: 0 })}><option value="CLP">$</option><option value="UF">UF</option></select>}
            <NumeroInput className="input" ariaLabel={`Monto de ${g.nombre || 'este gasto'}`} value={g.monto || null} {...(g.moneda === 'UF' ? { sufijo: 'UF', decimales: 2 } : { prefijo: '$' })}
              onChange={monto => setGasto(i, { monto })} onVacio={() => setGasto(i, { monto: 0 })} />
            <button type="button" className="btn btn-ghost btn-xs" aria-label={`Quitar ${g.nombre || 'este gasto'}`} onClick={() => onPar({ gastos: par.gastos.filter((_, j) => j !== i) })}><Trash2 size={13} /></button>
            {g.moneda === 'UF' && g.monto > 0 && <small>{formatCLP(montoGastoCLP(g, uf))} con la UF de hoy</small>}
            {pareceSueldo(g.nombre) && g.monto > 0 && <small className={s.ojo}>Parece un sueldo: si esa persona está arriba y cobra horas, se contaría dos veces.</small>}
          </div>
        ))}
        <Sugeridos nombres={faltan(GASTOS_SUGERIDOS, par.gastos)} onAgregar={agregar} />
        <button type="button" className={`btn btn-ghost btn-sm ${s.agregar}`} onClick={() => agregar('')}><Plus size={13} /> Otro gasto fijo</button>
      </div>
    </Bloque>

    <Bloque titulo="Gastos operacionales" accion={<span className={s.totalCabeza}>{formatCLP(uno)} el día</span>} relleno>
      <div className={s.lista}>
        <p className={s.nota}>Lo que se gasta cada día que se sale a terreno. Se propone en cada cotización, aparte de la mano de obra.</p>
        {par.operacion.map((g, i) => (
          <div key={i} className={s.gasto}>
            <input className="input" value={g.nombre} onChange={e => setOperacion(i, { nombre: e.target.value })} placeholder="Gasto" aria-label="Nombre del gasto operacional" />
            <select className="input" value={g.porPersona ? 'persona' : 'dia'} aria-label={`Cómo se cuenta ${g.nombre || 'este gasto'}`} data-ancho
              onChange={e => setOperacion(i, { porPersona: e.target.value === 'persona' })}><option value="dia">por día</option><option value="persona">por persona</option></select>
            <NumeroInput className="input" prefijo="$" ariaLabel={`Monto de ${g.nombre || 'este gasto'}`} value={g.monto || null} onChange={monto => setOperacion(i, { monto })} onVacio={() => setOperacion(i, { monto: 0 })} />
            <button type="button" className="btn btn-ghost btn-xs" aria-label={`Quitar ${g.nombre || 'este gasto'}`} onClick={() => onPar({ operacion: par.operacion.filter((_, j) => j !== i) })}><Trash2 size={13} /></button>
          </div>
        ))}
        <Sugeridos nombres={faltan(OPERACION_SUGERIDA.map(x => x.nombre), par.operacion)}
          onAgregar={nombre => onPar({ operacion: [...par.operacion, OPERACION_SUGERIDA.find(x => x.nombre === nombre)!] })} />
        <button type="button" className={`btn btn-ghost btn-sm ${s.agregar}`} onClick={() => onPar({ operacion: [...par.operacion, { nombre: '', monto: 0 }] })}><Plus size={13} /> Otro gasto por día</button>
        {dos !== uno && <p className={s.nota}>Con dos personas: <b>{formatCLP(dos)}</b> el día.</p>}
        <div className={s.campos}>
          <label className={s.campo}><span className="label-muted" title="Bencina y desgaste: lo usa el cálculo del traslado">Cada kilómetro de viaje</span>
            <NumeroInput className="input" prefijo="$" value={par.valorKm} onChange={valorKm => onPar({ valorKm })} /></label>
        </div>
      </div>
    </Bloque>

    <Bloque titulo="Para cotizar" relleno>
      <div className={s.lista}>
        <div className={s.campos}>
          <label className={s.campo}><span className="label-muted" title="Las que de verdad se cobran: también se cotiza, se compra y se hacen trámites. Cada persona puede tener las suyas">Horas que cobra cada persona al mes</span>
            <NumeroInput className="input" sufijo="h" min={1} max={300} value={par.horasFacturables} onChange={horasFacturables => onPar({ horasFacturables })} /></label>
          {retencion !== null && <label className={s.campo}><span className="label-muted">Retención de honorarios</span>
            <NumeroInput className="input" sufijo="%" max={99} value={retencion} onChange={onRetencion} />
            {retencion !== legal && <button type="button" className={`btn btn-ghost btn-xs ${s.agregar}`} onClick={() => onRetencion(legal)}>Usar la de este año: {String(legal).replace('.', ',')} %</button>}</label>}
        </div>
        <p className={s.nota}>Utilidad con que parte una cotización nueva (de lo que paga el cliente, lo que queda para InnVolt). En cada cotización se cambia.</p>
        <div className={s.campos}>
          {TIPOS.map(t => <label key={t.clave} className={s.campo}><span className="label-muted">{t.nombre}</span>
            <NumeroInput className="input" sufijo="%" decimales={1} mostrarCero max={95} value={par.utilidades[t.clave]} onChange={v => onPar({ utilidades: { ...par.utilidades, [t.clave]: v } })} /></label>)}
        </div>
      </div>
    </Bloque>
  </>;
}
