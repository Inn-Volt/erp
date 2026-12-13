'use client';

/**
 * Registro global (en memoria) de "hay cambios sin guardar".
 * ─────────────────────────────────────────────────────────────────────────────
 * Una pantalla con cambios pendientes (la cotización, el presupuesto de un proyecto, un cálculo
 * HH) lo marca, y el menú lateral pregunta antes de navegar a otra sección.
 * (El cierre/recarga de pestaña lo cubre `beforeunload` en cada pantalla.)
 */

import { useEffect } from 'react';

let sinGuardar: string | null = null;

/** `que`: lo que se perdería, para la pregunta («la cotización», «el presupuesto»…). */
export function marcarSinGuardar(v: boolean, que = 'la cotización'): void {
  sinGuardar = v ? que : null;
}

/** Marca mientras `sucio` y avisa también al cerrar o recargar la pestaña. */
export function useAvisoSinGuardar(sucio: boolean, que: string): void {
  useEffect(() => {
    marcarSinGuardar(sucio, que);
    if (!sucio) return;
    const aviso = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', aviso);
    return () => { window.removeEventListener('beforeunload', aviso); marcarSinGuardar(false); };
  }, [sucio, que]);
}

/** true si se puede salir (no hay cambios o el usuario confirmó). */
export function confirmarSalida(): boolean {
  if (!sinGuardar || typeof window === 'undefined') return true;
  const ok = window.confirm(`Tienes cambios sin guardar en ${sinGuardar}. ¿Salir de todos modos?`);
  if (ok) sinGuardar = null;
  return ok;
}
