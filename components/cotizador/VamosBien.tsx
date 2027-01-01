'use client';

/**
 * «¿Vamos bien?»: el análisis de la cotización abierta, sin pasarla a trabajo. Se agrega la gente externa
 * (`children`: GenteDelProyecto) y responde si conviene, qué saldo queda para InnVolt y cuánto cubre de los gastos y
 * sueldos del mes, hasta dónde se puede bajar el precio y qué líneas bajan el resultado. Interno: solo para quien ve
 * costos, y no sale en el PDF. Las cuentas: lib/cotizador/vamosBien.ts.
 */

import Link from 'next/link';
import { AlertTriangle, CheckCircle2, CircleAlert, CircleHelp } from 'lucide-react';
import type { CoberturaMes, Respuesta, VamosBien as Analisis } from '@/lib/cotizador/vamosBien';
import { formatCLP } from '@/utils';
import { Modal } from './ui';
import s from './VamosBien.module.css';

const num = (v: number) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 }).format(v);
const pct = (v: number) => `${num(v)} %`;
const TITULO: Record<Respuesta, string> = { bien: 'Vas bien', justo: 'Vas justo', pierde: 'Pierdes plata', falta: 'Faltan datos para saberlo' };
const ICONO = { bien: CheckCircle2, justo: CircleAlert, pierde: AlertTriangle, falta: CircleHelp };
const tono = (v: number) => (v < -0.5 ? s.malo : undefined);

export default function VamosBien({ a, onCerrar, onDelEquipo, children }: {
  a: Analisis; onCerrar: () => void;
  /** Marca esas líneas como hechas por el equipo (null = no se puede editar). */
  onDelEquipo: ((ids: string[]) => void) | null; children: React.ReactNode;
}) {
  const Icono = ICONO[a.respuesta];
  const t = a.total;
  const rebaja = t.venta - a.pisoUtilidad;
  return (
    <Modal titulo="¿Vamos bien? (interno, no sale en el PDF)" ancho={860} onCerrar={onCerrar}>
      <div className={`${s.respuesta} ${s[a.respuesta]}`} role="status">
        <Icono size={22} aria-hidden /><div><b>{TITULO[a.respuesta]}</b><span>{a.motivo}</span></div>
      </div>

      <section className={s.seccion}>
        <h3>Gente externa</h3>
        {a.sinPersona.length > 0 && <p className={s.aviso}><CircleAlert size={16} aria-hidden /><span>
          Dice «Horas externas» en {a.sinPersona.slice(0, 4).map(x => x.descripcion || 'una línea sin nombre').join(', ')}{a.sinPersona.length > 4 ? ` y ${a.sinPersona.length - 4} más` : ''}, pero falta agregar a quien lo hace y cuánto se le paga. Sin eso, el saldo sale más alto de lo real.
          {onDelEquipo && <> <button type="button" className="btn btn-ghost btn-xs" onClick={() => onDelEquipo(a.sinPersona.map(x => x.id))}>Lo hace nuestro equipo</button></>}</span></p>}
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
          <Cobertura real={a.mes.real} presupuestado={a.mes.presupuestado} />
          {!a.mes.real && <p className={s.nota}>Para verlo también con los sueldos de hoy, anótalos en <Link href="/equipo">Mano de obra y costos</Link>.</p>}
        </> : <p className={s.nota}>Para saberlo, agrega a las personas, sus sueldos y los gastos fijos en <Link href="/equipo">Mano de obra y costos</Link>.</p>}
      </section>

      {a.respuesta !== 'falta' && (
        <section className={s.seccion}>
          <h3>Si el cliente pide rebaja</h3>
          <div className={s.fila}><span>Hoy cobras (neto, sin IVA)</span><span>{formatCLP(t.venta)}</span></div>
          <div className={s.fila}><span>Lo mínimo para ganar lo que buscas
            <small>{rebaja < -1 ? `Hoy te faltan ${formatCLP(-rebaja)} para llegar.` : rebaja <= 1 ? 'Estás justo ahí: no conviene rebajar.' : `Puedes rebajar hasta ${formatCLP(rebaja)} (${pct((rebaja / t.venta) * 100)}).`}</small></span>
            <b className={rebaja < -1 ? s.malo : undefined}>{formatCLP(a.pisoUtilidad)}</b></div>
          <div className={s.fila}><span>Solo para pagar lo de afuera
            <small>Con este precio no queda nada para los sueldos ni los gastos de InnVolt. Bajo esto, pones plata de tu bolsillo.</small></span>
            <span>{formatCLP(a.pisoCostos)}</span></div>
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

/** El saldo contra un mes de InnVolt, con los sueldos reales y con los presupuestados (como en «Mano de obra y costos»). */
function Cobertura({ real, presupuestado }: { real: CoberturaMes | null; presupuestado: CoberturaMes }) {
  const cols = [...(real ? [{ nombre: 'Real', c: real }] : []), { nombre: 'Presupuestado', c: presupuestado }];
  const fila = (nombre: string, valor: (c: CoberturaMes) => React.ReactNode) => <tr><td>{nombre}</td>{cols.map(x => <td key={x.nombre}>{valor(x.c)}</td>)}</tr>;
  const parte = (cubre: number, de: number) => (de > 0 ? <>{pct((cubre / de) * 100)}<small>{formatCLP(cubre)} de {formatCLP(de)}</small></> : '—');
  return (
    <div className={`${s.tabla} ${s.mes}`}>
      <table>
        <thead><tr><th aria-label="Concepto" />{cols.map(x => <th key={x.nombre}>{x.nombre}</th>)}</tr></thead>
        <tbody>
          {fila('Un mes de InnVolt cuesta', c => formatCLP(c.costo))}
          {fila('El saldo cubre', c => <><b className={c.pct > 0 ? s.bueno : s.malo}>{pct(c.pct)}</b><div className={s.barra} aria-hidden><span style={{ width: `${Math.min(c.pct, 100)}%` }} /></div></>)}
          {fila('Gastos fijos', c => parte(c.cubreGastos, c.gastosFijos))}
          {fila('Sueldos, con lo que queda después', c => parte(c.cubreSueldos, c.sueldos))}
        </tbody>
        <tfoot>{fila('Después de pagar el mes', c => <span className={c.diferencia < 0 ? s.malo : s.bueno}>{c.diferencia < 0 ? 'faltan' : 'sobran'} {formatCLP(Math.abs(c.diferencia))}</span>)}</tfoot>
      </table>
    </div>
  );
}

function celdas(f: Analisis['total']) {
  const m = (v: number) => (Math.abs(v) < 0.5 ? '—' : formatCLP(v));
  return <>
    <td>{f.nombre}</td><td>{m(f.venta)}</td><td>{m(f.material)}</td><td>{m(f.servicio)}</td><td>{m(f.operacion)}</td><td>{m(f.externa)}</td><td className={tono(f.saldo)}>{m(f.saldo)}</td>
  </>;
}
