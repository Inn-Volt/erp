'use client';

/** Finanzas → Año (fase 41): mes a mes con su total, y el impuesto anual que va quedando. */

import { Cifra, Cifras } from '@/components/Piezas';
import TablaAdaptable from '@/components/TablaAdaptable';
import type { MesFinanzas } from '@/lib/finanzas';
import { nombreMes } from '@/lib/meses';
import { pesos } from '@/lib/pesos';
import s from './finanzas.module.css';

export default function Ano({ meses, ano, onMes }: { meses: MesFinanzas[]; ano: string; onMes: (mes: string) => void }) {
  const suma = (f: (m: MesFinanzas) => number) => meses.reduce((t, m) => t + f(m), 0);
  const { anual, disponible } = meses[meses.length - 1], { anterior } = meses[0];
  const columnas: [string, (m: MesFinanzas) => number][] = [
    ['Ventas', m => m.entra.neto], ['Compras y gastos', m => m.gastos.neto], ['Sueldos y Previred', m => m.sueldos.total + m.sii.retenciones],
    ['Resultado', m => m.resultado], ['SII del mes', m => m.sii.total], ['Queda del mes', m => m.queda],
  ];
  return <>
    <Cifras>
      <Cifra titulo="Ventas del año" valor={pesos(suma(m => m.entra.neto))} detalle="Sin IVA" />
      <Cifra titulo={anual.resultado < 0 ? 'Pérdida' : 'Ganancia'} valor={pesos(anual.resultado)} color={anual.resultado < 0 ? 'var(--danger)' : undefined} detalle="Antes del impuesto anual" />
      <Cifra titulo="Impuesto anual" valor={pesos(anual.porPagar)} color="var(--warning)" detalle={anual.porPagar > 0 ? `ya reservado, se paga en abril de ${Number(ano) + 1}` : 'por ahora no hay que pagar'} />
      <Cifra titulo="Queda para InnVolt" valor={pesos(disponible)} color={disponible < 0 ? 'var(--danger)' : 'var(--success)'} detalle={anterior !== 0 ? `${pesos(anterior)} vienen de ${Number(ano) - 1}` : 'Con todo pagado y reservado'} />
    </Cifras>
    <div className="panel-y">
      <TablaAdaptable corte="medio">
        <table className={s.libro}>
          <thead><tr><th className={s.izq}>Mes</th>{columnas.map(([k]) => <th key={k}>{k}</th>)}<th>Disponible</th></tr></thead>
          <tbody>
            {meses.map(m => <tr key={m.mes}><td className={s.izq}><button type="button" onClick={() => onMes(m.mes)}>{nombreMes(m.mes)}</button></td>{columnas.map(([k, f]) => <td key={k}>{pesos(f(m))}</td>)}<td>{pesos(m.disponible)}</td></tr>)}
            {meses.length > 1 && <tr className={s.total}><td className={s.izq}>Total {ano}</td>{columnas.map(([k, f]) => <td key={k}>{pesos(suma(f))}</td>)}<td>{pesos(disponible)}</td></tr>}
          </tbody>
        </table>
      </TablaAdaptable>
    </div>
    <p className={s.nota} style={{ marginTop: 10 }}>
      Impuesto anual: {pesos(anual.impuesto)} sobre la ganancia, menos {pesos(anual.ppm)} que ya se pagan mes a mes como PPM. Es una estimación: lo confirma tu contador.</p>
  </>;
}
