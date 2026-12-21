'use client';

import { useSearchParams } from 'next/navigation';

/** La parte abierta de una ficha, guardada en la dirección (?ver=): al recargar, volver o compartir el enlace se abre la misma. */
export function useParte<T extends string>(partes: readonly T[]): [T, (p: T) => void] {
  const pedida = useSearchParams().get('ver') as T | null;
  const parte = pedida && partes.includes(pedida) ? pedida : partes[0];
  return [parte, p => window.history.replaceState(null, '', p === partes[0] ? window.location.pathname : `?ver=${p}`)];
}
