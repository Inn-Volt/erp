'use client';

import { useEffect, useState } from 'react';

/**
 * El ancho de un elemento (no de la pantalla), al día cuando cambia: se abre o cierra el menú, se gira
 * la tablet… Para decidir el diseño según el espacio que de verdad hay. 0 hasta la primera medida.
 * Uso: const [medir, ancho] = useAncho(); <div ref={medir}>…  (sirve aunque el elemento aparezca después).
 */
export function useAncho<T extends HTMLElement = HTMLDivElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [ancho, setAncho] = useState(0);
  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setAncho(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, ancho] as const;
}
