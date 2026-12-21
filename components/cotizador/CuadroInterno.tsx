/** Resumen interno de la cotización (no sale en el PDF): el costo y la utilidad de cada categoría y del total. */

import { formatMonto, porcentaje, type Resultado } from '@/lib/cotizador/calculo';
import type { Moneda } from '@/lib/cotizador/tipos';
import { CATEGORIA_COLORS, CATEGORIA_LABELS } from '@/types';
import s from './CuadroInterno.module.css';

const tono = (utilidad: number) => ({ color: utilidad < 0 ? 'var(--danger)' : utilidad > 0 ? 'var(--success)' : undefined });

export default function CuadroInterno({ internos, moneda }: { internos: Resultado['internos']; moneda: Moneda }) {
  return (
    <div className={`panel-y ${s.panel}`}>
      <p className={`section-label ${s.titulo}`}>Interno (no sale en el PDF)</p>
      {internos.porCategoria.length > 0 && <p className={s.columna}>Costo</p>}
      {internos.porCategoria.map(c => (
        <div key={c.categoria} className={s.categoria}>
          <div className={s.fila}>
            <span className={s.nombre}><span className={s.color} style={{ background: CATEGORIA_COLORS[c.categoria] }} />{CATEGORIA_LABELS[c.categoria]}</span>
            <span>{formatMonto(c.costoConImprevistos, moneda)}</span>
          </div>
          <div className={`${s.fila} ${s.sub}`}><span>Utilidad</span><span style={tono(c.utilidad)}>{formatMonto(c.utilidad, moneda)}</span></div>
        </div>
      ))}
      <div className={s.total}>
        <div className={s.fila}><span>Costo total</span><b>{formatMonto(internos.costoConImprevistos, moneda)}</b></div>
        {internos.imprevistos > 0 && <div className={`${s.fila} ${s.sub}`}><span>de eso, imprevistos</span><span>{formatMonto(internos.imprevistos, moneda)}</span></div>}
        <div className={s.fila}><span>Utilidad</span><b style={tono(internos.utilidad)}>{formatMonto(internos.utilidad, moneda)} ({porcentaje(internos.margen)})</b></div>
      </div>
    </div>
  );
}
