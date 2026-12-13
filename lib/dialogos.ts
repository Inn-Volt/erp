/**
 * Lo puro de los diálogos propios (components/Dialogos.tsx): el texto del botón sale de la pregunta,
 * para que diga lo que hace («¿Eliminar este gasto?» → «Eliminar»), y si es una acción que destruye.
 */

const DESTRUYEN = new Set(['eliminar', 'borrar', 'quitar', 'anular', 'descartar', 'desactivar', 'rechazar', 'vaciar', 'revocar', 'desvincular', 'cancelar']);

/** El verbo de la pregunta («¿Eliminar…?», «¿Seguro que quieres enviar…?»), con mayúscula. */
export function verboDe(pregunta: string): string | null {
  const t = pregunta.trim();
  const m = /^¿\s*(?:seguro que quieres |quieres |de verdad quieres )?([a-záéíóúñ]+(?:ar|er|ir))\b/i.exec(t);
  if (!m) return null;
  const v = m[1].toLowerCase();
  return v.charAt(0).toUpperCase() + v.slice(1);
}

export function esPeligro(pregunta: string): boolean {
  const v = verboDe(pregunta);
  return !!v && DESTRUYEN.has(v.toLowerCase());
}

/** El texto del botón de aceptar: el que se pidió, el verbo de la pregunta o «Aceptar». */
export function textoAceptar(pregunta: string, pedido?: string): string {
  if (pedido) return pedido;
  const v = verboDe(pregunta);
  // «¿Cancelar la OT?»: el botón no puede decir «Cancelar» (se confunde con no hacer nada).
  if (!v || v === 'Cancelar') return v === 'Cancelar' ? 'Sí, cancelar' : 'Aceptar';
  return v;
}
