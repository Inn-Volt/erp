'use client';

import { useEffect, useState } from 'react';

/**
 * Para una columna fija (sticky) con su propio scroll: deja en la variable CSS `--alto-libre` del
 * elemento cuánto alto hay desde su borde de arriba hasta el fondo de lo que se ve, dentro del área
 * que se desplaza (el <main> de la app, bajo la barra superior; si no hay, la ventana), menos `margen`.
 * Así la columna cabe entera en lo visible, esté o no pegada arriba, y no se corta abajo.
 * Se recalcula al desplazar y al cambiar el tamaño, sin volver a dibujar el componente.
 * Uso: const medir = useAltoLibre(activo); <aside ref={medir} style={{ maxHeight: 'var(--alto-libre, 80svh)' }}>…
 */
export function useAltoLibre<T extends HTMLElement = HTMLElement>(activo = true, margen = 12) {
  const [el, setEl] = useState<T | null>(null);
  useEffect(() => {
    if (!el || !activo) return;
    const area = el.closest('main');
    let cuadro = 0;
    const medir = () => {
      cuadro = 0;
      const arriba = area ? area.getBoundingClientRect().top : 0;
      const visible = area ? area.clientHeight : window.innerHeight;
      const desde = Math.max(el.getBoundingClientRect().top - arriba, margen);
      // Al menos la mitad de lo visible: si la columna empieza muy abajo, la página igual se desplaza.
      el.style.setProperty('--alto-libre', `${Math.round(Math.max(visible - desde - margen, visible / 2))}px`);
    };
    const pedir = () => { if (!cuadro) cuadro = requestAnimationFrame(medir); };
    medir();
    const objetivo: HTMLElement | Window = area || window;
    objetivo.addEventListener('scroll', pedir, { passive: true });
    window.addEventListener('resize', pedir);
    const ro = area && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(pedir) : null;
    if (ro && area) ro.observe(area);
    return () => {
      objetivo.removeEventListener('scroll', pedir);
      window.removeEventListener('resize', pedir);
      ro?.disconnect();
      if (cuadro) cancelAnimationFrame(cuadro);
      el.style.removeProperty('--alto-libre');
    };
  }, [el, activo, margen]);
  return setEl;
}
