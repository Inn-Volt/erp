'use client';

/**
 * Envoltorio de una tabla que, cuando no cabe, pasa a fichas: cada fila una ficha y cada celda con
 * el nombre de su columna (sale del encabezado, así que no hay que repetirlo en cada <td>). Se adapta
 * al ancho de la tabla (container query), no al de la pantalla. Con espacio, es la misma tabla, con
 * desplazamiento lateral si hiciera falta.
 *   <TablaAdaptable corte="medio"><table className="iv-table">…</table></TablaAdaptable>
 * corte: bajo qué ancho pasa a fichas (chico 560 px, medio 760 px, grande 960 px).
 * La primera celda de cada fila es el título de la ficha; una celda vacía no se muestra.
 */

import { useEffect, useRef } from 'react';
import s from './TablaAdaptable.module.css';

export default function TablaAdaptable({ children, corte = 'medio', className, style }: {
  children: React.ReactNode; corte?: 'chico' | 'medio' | 'grande'; className?: string; style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const raiz = ref.current;
    if (!raiz) return;
    const etiquetar = () => {
      for (const tabla of Array.from(raiz.querySelectorAll('table'))) {
        const cab = tabla.tHead?.rows[tabla.tHead.rows.length - 1];
        const nombres: string[] = [];
        if (cab) for (const th of Array.from(cab.cells)) for (let i = 0; i < th.colSpan; i++) nombres.push((th.textContent || '').trim());
        const filas = [...Array.from(tabla.tBodies).flatMap(b => Array.from(b.rows)), ...(tabla.tFoot ? Array.from(tabla.tFoot.rows) : [])];
        for (const tr of filas) {
          let col = 0;
          for (const td of Array.from(tr.cells)) {
            // Una celda que ocupa varias columnas (totales, «sin datos») no lleva nombre.
            const nombre = td.colSpan > 1 ? '' : nombres[col] || '';
            if (td.getAttribute('data-columna') !== nombre) td.setAttribute('data-columna', nombre);
            col += td.colSpan;
          }
        }
      }
    };
    etiquetar();
    const obs = new MutationObserver(etiquetar);
    obs.observe(raiz, { childList: true, subtree: true, characterData: true });
    return () => obs.disconnect();
  }, []);
  return <div ref={ref} className={`${s.marco} ${s[corte]} ${className || ''}`} style={style}>{children}</div>;
}
