'use client';

/**
 * «¿Vamos bien?»: el análisis de la cotización abierta, sin pasarla a trabajo. Se agrega quién hará el trabajo
 * (`children`: GenteDelProyecto) y responde si conviene, cuánto cuesta mantener la empresa y qué parte paga esta cotización, lo que deja cada partida,
 * hasta dónde se puede bajar el precio y qué líneas bajan el resultado. Interno: solo para quien ve costos,
 * y no sale en el PDF. Las cuentas: lib/cotizador/vamosBien.ts.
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
        <h3>Quién hará el trabajo</h3>
        {children}
        {(a.gente.cobra > 0 || a.gente.costoExternos + t.empresa > 0) && (
          <p className={s.nota}>La cotización cobra {formatCLP(a.gente.cobra)} por mano de obra. Esta gente te cuesta {formatCLP(a.gente.costoExternos + t.empresa)}.</p>
        )}
      </section>

      <section className={s.seccion}>
        <h3>Lo que deja esta cotización</h3>
        <div className={s.fila}><span>Venta neta (sin IVA)</span><span>{formatCLP(t.venta)}</span></div>
        <div className={s.fila}><span>Materiales, servicios y operación</span><span>− {formatCLP(t.venta - t.queda - a.gente.costoExternos)}</span></div>
        {a.gente.externos.size > 0 && <div className={s.fila}><span>Gente externa<small>{num(a.gente.personasExternas)} {a.gente.personasExternas === 1 ? 'persona' : 'personas'}</small></span><span>− {formatCLP(a.gente.costoExternos)}</span></div>}
        <div className={`${s.fila} ${s.suma}`}><span>Queda</span><span className={tono(t.queda)}>{formatCLP(t.queda)}</span></div>
        <div className={s.fila}><span>Mantener la empresa durante el trabajo<small>{num(t.horas)} h del equipo: sueldos presupuestados y gastos fijos</small></span><span>− {formatCLP(t.empresa)}</span></div>
        <div className={`${s.fila} ${s.suma}`}><span>Resultado</span><span className={t.resultado < 0 ? s.malo : s.bueno}>{formatCLP(t.resultado)}</span></div>
      </section>

      <section className={s.seccion}>
        <h3>Mantener la empresa</h3>
        {a.mes ? <>
          <div className={s.fila}><span>Cuesta al mes<small>{a.mes.costoReal !== null ? `con los sueldos de hoy, ${formatCLP(a.mes.costoReal)} · ` : ''}gastos fijos {formatCLP(a.mes.gastosFijos)}</small></span><b>{formatCLP(a.mes.costo)}</b></div>
          <div className={s.fila}><span>Esta cotización paga</span><b className={tono(a.mes.paga)}>{pct(a.mes.paga)} del mes</b></div>
          {a.mes.ocupa !== null && t.horas > 0 && <div className={s.fila}><span>Y ocupa</span><b>{pct(a.mes.ocupa)} de las horas del mes</b></div>}
          <p className={s.nota}>
            {a.mes.cuantas === null ? 'Como está, no aporta nada a mantener la empresa.'
              : a.mes.cuantas === 1 ? 'Con esta sola cotización se paga el mes.' : `Se necesitan ${a.mes.cuantas} como esta para pagar un mes.`}
            {a.mes.ocupa !== null && t.horas > 0 && a.mes.cuantas !== null && (a.mes.paga >= a.mes.ocupa
              ? ' Paga más de lo que ocupa: hay tiempo para juntarlas.' : ' Ocupa más de lo que paga: con puros trabajos así, no alcanza el mes.')}
          </p>
        </> : <p className={s.nota}>Para saberlo, agrega a las personas, sus sueldos y los gastos fijos en <Link href="/equipo">Mano de obra y costos</Link>.</p>}
      </section>

      {a.respuesta !== 'falta' && (
        <section className={s.seccion}>
          <h3>Cuánto puedes bajar el precio (neto)</h3>
          {piso('Y dejar la utilidad buscada', a.pisoUtilidad)}
          {t.horas > 0 && piso('Y mantener la empresa, sin utilidad', a.pisoEmpresa)}
          {piso(t.horas > 0 ? 'Antes de perder plata, con los sueldos de hoy' : 'Antes de perder plata', a.pisoReal)}
        </section>
      )}

      {a.filas.length > 0 && (
        <section className={s.seccion}>
          <h3>Por partida</h3>
          <div className={s.tabla}>
            <table>
              <thead><tr><th>Partida</th><th>Venta</th><th>Materiales</th><th title="De externos; la del equipo va en «Empresa»">M. de obra ext.</th><th>Servicios</th><th>Operación</th>
                <th title="Las horas del equipo: sueldos presupuestados y gastos fijos">Empresa</th><th>Resultado</th></tr></thead>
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
    <td>{f.nombre}</td><td>{m(f.venta)}</td><td>{m(f.costos.material)}</td><td>{m(f.costos.mano_obra)}</td><td>{m(f.costos.servicio)}</td><td>{m(f.costos.operacion)}</td>
    <td>{m(f.empresa)}</td><td className={tono(f.resultado)}>{m(f.resultado)}</td>
  </>;
}
