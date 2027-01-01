'use client';

/**
 * «¿Vamos bien?»: el análisis de la cotización abierta, sin pasarla a trabajo. Se agrega la gente externa
 * (`children`: GenteDelProyecto) y responde si conviene, qué saldo queda para InnVolt y cuánto cubre de los gastos y
 * sueldos del mes, hasta dónde se puede bajar el precio y qué líneas bajan el resultado. Interno: solo para quien ve
 * costos, y no sale en el PDF. Las cuentas: lib/cotizador/vamosBien.ts.
 */

import Link from 'next/link';
import { AlertTriangle, CheckCircle2, CircleAlert, CircleHelp } from 'lucide-react';
import type { Respuesta, VamosBien as Analisis } from '@/lib/cotizador/vamosBien';
import { formatCLP } from '@/utils';
import { Modal } from './ui';
import s from './VamosBien.module.css';

const num = (v: number) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 }).format(v);
const pct = (v: number) => `${num(v)} %`;
const TITULO: Record<Respuesta, string> = { bien: 'Vas bien', justo: 'Vas justo', pierde: 'Pierdes plata', falta: 'Faltan datos para saberlo' };
const ICONO = { bien: CheckCircle2, justo: CircleAlert, pierde: AlertTriangle, falta: CircleHelp };
const tono = (v: number) => (v < -0.5 ? s.malo : undefined);

export default function VamosBien({ a, onCerrar, children }: {
  a: Analisis; onCerrar: () => void; children: React.ReactNode;
}) {
  const Icono = ICONO[a.respuesta];
  const t = a.total;
  // Lo que se puede bajar el precio (o lo que falta) hasta cada piso.
  const piso = (nombre: string, minimo: number) => {
    const d = t.venta - minimo;
    return (
      <div className={s.fila} key={nombre}><span>{nombre}<small>precio mínimo {formatCLP(minimo)}</small></span>
        <b className={d < -1 ? s.malo : undefined}>{d < -1 ? `faltan ${formatCLP(-d)}` : d <= 1 ? 'nada' : `${formatCLP(d)}${t.venta > 0 ? ` (${pct((d / t.venta) * 100)})` : ''}`}</b></div>
    );
  };
  return (
    <Modal titulo="¿Vamos bien? (interno, no sale en el PDF)" ancho={860} onCerrar={onCerrar}>
      <div className={`${s.respuesta} ${s[a.respuesta]}`} role="status">
        <Icono size={22} aria-hidden /><div><b>{TITULO[a.respuesta]}</b><span>{a.motivo}</span></div>
      </div>

      <section className={s.seccion}>
        <h3>Gente externa</h3>
        {children}
      </section>

      <section className={s.seccion}>
        <h3>Lo que queda para InnVolt</h3>
        <div className={s.fila}><span>Venta neta (sin IVA)</span><span>{formatCLP(t.venta)}</span></div>
        {t.material > 0 && <div className={s.fila}><span>Materiales</span><span>− {formatCLP(t.material)}</span></div>}
        {t.servicio > 0 && <div className={s.fila}><span>Servicios</span><span>− {formatCLP(t.servicio)}</span></div>}
        {t.operacion > 0 && <div className={s.fila}><span>Operación</span><span>− {formatCLP(t.operacion)}</span></div>}
        {a.operacion.length > 0 && (
          <details className={s.detalle}>
            <summary>Ver qué suma la operación</summary>
            {a.operacion.map(x => <div className={s.fila} key={x.id}><span>{x.descripcion || 'Sin nombre'}<small>{x.partida}</small></span><span>{formatCLP(x.costo)}</span></div>)}
          </details>
        )}
        {t.externa > 0 && <div className={s.fila}><span>Gente externa<small>{num(a.personasExternas)} {a.personasExternas === 1 ? 'persona' : 'personas'}</small></span><span>− {formatCLP(t.externa)}</span></div>}
        <div className={`${s.fila} ${s.suma}`}><span>Saldo</span><span className={t.saldo < 0 ? s.malo : s.bueno}>{formatCLP(t.saldo)}</span></div>
        {a.manoObra.costo > 0 && <p className={s.nota}>
          Calza con el cotizador: {formatCLP(a.utilidadCotizada)} de utilidad + {formatCLP(a.manoObra.costo)} de mano de obra cotizada{t.externa > 0 ? ` − ${formatCLP(t.externa)} de gente externa` : ', que no le pagas a nadie de afuera'}.</p>}
      </section>

      <section className={s.seccion}>
        <h3>Cuánto cubre de los gastos de InnVolt</h3>
        {a.mes ? <>
          <div className={s.fila}><span>Un mes de InnVolt cuesta</span><span>{formatCLP(a.mes.costo)}</span></div>
          <div className={s.fila}><span>El saldo cubre</span><b className={a.mes.pct > 0 ? s.bueno : s.malo}>{pct(a.mes.pct)} del mes</b></div>
          <div className={s.barra} aria-hidden><span style={{ width: `${Math.min(a.mes.pct, 100)}%` }} /></div>
          {a.mes.gastosFijos > 0 && <div className={s.fila}><span>Gastos fijos<small>{formatCLP(a.mes.cubreGastos)} de {formatCLP(a.mes.gastosFijos)}</small></span><span>{pct((a.mes.cubreGastos / a.mes.gastosFijos) * 100)}</span></div>}
          {a.mes.sueldos > 0 && <div className={s.fila}><span>Sueldos, con lo que queda después<small>{formatCLP(a.mes.cubreSueldos)} de {formatCLP(a.mes.sueldos)}</small></span><span>{pct((a.mes.cubreSueldos / a.mes.sueldos) * 100)}</span></div>}
          <div className={`${s.fila} ${s.suma}`}><span>{a.mes.diferencia < 0 ? 'Falta para pagar el mes' : 'Sobra después de pagar el mes'}</span><span>{formatCLP(Math.abs(a.mes.diferencia))}</span></div>
          {a.mes.costoHoy !== null && a.mes.pctHoy !== null && <p className={s.nota}>Con los sueldos de hoy el mes cuesta {formatCLP(a.mes.costoHoy)}, y el saldo cubre {pct(a.mes.pctHoy)}.</p>}
        </> : <p className={s.nota}>Para saberlo, agrega a las personas, sus sueldos y los gastos fijos en <Link href="/equipo">Mano de obra y costos</Link>.</p>}
      </section>

      {a.respuesta !== 'falta' && (
        <section className={s.seccion}>
          <h3>Cuánto puedes bajar el precio (neto)</h3>
          {piso('Y dejar la utilidad buscada', a.pisoUtilidad)}
          {piso('Antes de perder plata', a.pisoCostos)}
        </section>
      )}

      {a.filas.length > 0 && (
        <section className={s.seccion}>
          <h3>Por partida</h3>
          <div className={s.tabla}>
            <table>
              <thead><tr><th>Partida</th><th>Venta</th><th>Materiales</th><th>Servicios</th><th>Operación</th><th>Gente externa</th><th>Saldo</th></tr></thead>
              <tbody>{a.filas.map(f => <tr key={f.id}>{celdas(f)}</tr>)}</tbody>
              {a.filas.length > 1 && <tfoot><tr>{celdas(t)}</tr></tfoot>}
            </table>
          </div>
        </section>
      )}

      {(a.bajas.length > 0 || a.sinCosto.length > 0 || a.sinOperacion) && (
        <section className={s.seccion}>
          <h3>Para mirar</h3>
          <ul className={s.avisos}>
            {a.bajas.slice(0, 6).map(b => <li key={b.id}><b>{b.descripcion || 'Sin nombre'}</b>: deja {pct(b.utilidad)} y buscas {pct(b.buscada)}. Faltan {formatCLP(b.falta)}.</li>)}
            {a.bajas.length > 6 && <li>Y {a.bajas.length - 6} líneas más bajo la utilidad buscada.</li>}
            {a.sinCosto.length > 0 && <li>Sin costo: {a.sinCosto.slice(0, 4).join(', ')}{a.sinCosto.length > 4 ? ` y ${a.sinCosto.length - 4} más` : ''}.</li>}
            {a.sinOperacion && <li>No tiene gastos de terreno (bencina, colación, traslados).</li>}
          </ul>
        </section>
      )}
    </Modal>
  );
}

function celdas(f: Analisis['total']) {
  const m = (v: number) => (Math.abs(v) < 0.5 ? '—' : formatCLP(v));
  return <>
    <td>{f.nombre}</td><td>{m(f.venta)}</td><td>{m(f.material)}</td><td>{m(f.servicio)}</td><td>{m(f.operacion)}</td><td>{m(f.externa)}</td><td className={tono(f.saldo)}>{m(f.saldo)}</td>
  </>;
}
