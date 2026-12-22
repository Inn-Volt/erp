'use client';

/**
 * El resultado de Mano de obra y costos: lo mínimo que hay que facturar al mes con los sueldos reales y
 * con los presupuestados, y la cuenta de dónde sale. Cambia mientras se escribe.
 */

import { minimoFacturar, tarifaConUtilidad, type NivelCosto } from '@/lib/costosEmpresa';
import { formatCLP } from '@/utils';
import s from './manoObra.module.css';

export default function ResumenCostos({ real, presupuestado, gastosFijos, horas, utilidad, parte, cotizaciones, conSueldos }: {
  /** null = la base todavía no separa el sueldo real del presupuestado. */
  real: NivelCosto | null; presupuestado: NivelCosto; gastosFijos: number; horas: number;
  /** La utilidad de mano de obra con que parte una cotización. */
  utilidad: number;
  /** Lo que quedó de cada peso vendido después de materiales, terceros y operación (null = sin historia). */
  parte: number | null; cotizaciones: number;
  /** Mostrar cuánto suman los sueldos. */
  conSueldos: boolean;
}) {
  const niveles = [...(real ? [{ clave: 'real', titulo: 'Real', v: real }] : []), { clave: 'presupuestado', titulo: 'Presupuestado', v: presupuestado }];
  const hora = (v: number | null) => (v ? formatCLP(v) : '—');
  const fila = (rotulo: string, valor: (v: NivelCosto) => string, fuerte = false) => (
    <tr className={fuerte ? s.fuerte : undefined}><th scope="row">{rotulo}</th>{niveles.map(x => <td key={x.clave}>{valor(x.v)}</td>)}</tr>
  );

  return (
    <section className={`panel-y ${s.resumen}`} aria-label="Lo mínimo que hay que facturar">
      <h2>Mínimo a facturar al mes</h2>
      <div className={s.minimos}>
        {niveles.map(x => {
          const m = minimoFacturar(x.v.metaMes, parte);
          return (
            <div key={x.clave} data-nivel={x.clave}>
              <small>{x.clave === 'real' ? 'Para no perder' : 'Para lo presupuestado'}</small>
              <b>{formatCLP(m.neto)}</b>
              <small>{formatCLP(m.conIva)} con IVA</small>
            </div>
          );
        })}
      </div>
      <p className={s.nota}>{parte !== null
        ? `De cada $100 que se vendieron quedaron $${Math.round(parte * 100)} después de materiales, terceros y terreno (${cotizaciones === 1 ? 'una cotización aprobada' : `${cotizaciones} cotizaciones aprobadas`} en los últimos 6 meses).`
        : 'Todavía no hay cotizaciones aprobadas que digan cuánto se va en materiales y cuánto queda por la mano de obra: esto es sin materiales, que van aparte.'}</p>
      <table className={s.cuenta}>
        <thead><tr><td />{niveles.map(x => <th key={x.clave} scope="col">{x.titulo}</th>)}</tr></thead>
        <tbody>
          {conSueldos && fila('Sueldos con leyes sociales', v => formatCLP(v.costoEquipo))}
          {fila('Gastos fijos', () => formatCLP(gastosFijos))}
          {fila('Costo base del mes', v => formatCLP(v.metaMes), true)}
          {fila(`Hora promedio (÷ ${horas} h)`, v => hora(v.tarifa), true)}
          {fila(`Hora con ${utilidad} % de utilidad`, v => hora(tarifaConUtilidad(v.tarifa, utilidad)))}
        </tbody>
      </table>
    </section>
  );
}
