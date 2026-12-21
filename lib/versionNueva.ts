/**
 * ¿La pestaña quedó con una versión anterior de la app? Al publicar una nueva, los archivos de la
 * anterior dejan de existir: una pantalla que todavía no se había abierto no carga. No es una falla:
 * se arregla recargando.
 */
export const esVersionAnterior = (e: unknown) =>
  e instanceof Error && (e.name === 'ChunkLoadError' || /failed to load chunk|loading (css )?chunk|dynamically imported module/i.test(e.message));

const RECARGA = 'innvolt-recarga-version';
/**
 * Recarga para tomar la versión nueva; `false` si ya se recargó por esto hace menos de un minuto
 * (sin red el archivo tampoco carga: así no queda recargando sin fin).
 */
export function recargarVersion(): boolean {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RECARGA) || 0) < 60_000) return false;
    sessionStorage.setItem(RECARGA, String(Date.now()));
  } catch { return false; }
  window.location.reload();
  return true;
}
