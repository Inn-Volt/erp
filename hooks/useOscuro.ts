'use client';

import { useEffect, useState } from 'react';

/** ¿Está el modo oscuro? (la clase «dark» del documento). Para los gráficos, que no leen variables CSS. */
export function useOscuro() {
  const [oscuro, setOscuro] = useState(false);
  useEffect(() => {
    const ver = () => setOscuro(document.documentElement.classList.contains('dark'));
    ver();
    const obs = new MutationObserver(ver);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  return oscuro;
}
