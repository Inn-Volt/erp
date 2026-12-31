/**
 * ¿Este error de la base es porque falta algo (una tabla, columna o función de un SQL que no se ha corrido)?
 * Un corte de internet, un servidor caído o una sesión vencida NO son eso: ahí no se sabe, y no hay que
 * suponer que los datos están vacíos.
 */
const CODIGOS = ['42P01', '42703', '42883', 'PGRST200', 'PGRST202', 'PGRST204', 'PGRST205'];
export const faltaEnBase = (e: unknown): boolean => CODIGOS.includes(String((e as { code?: unknown } | null)?.code ?? ''));

/** Falta en la base, o la persona no tiene permiso: se sigue sin ese dato. Cualquier otro error es una falla. */
export const noDisponible = (e: unknown): boolean => faltaEnBase(e) || (e as { code?: unknown } | null)?.code === '42501';

/**
 * La respuesta a «¿la base tiene esto?»: sí, no, o null si no se pudo saber.
 * Las consultas `head` no traen el código del error, así que se mira el estado HTTP; y cuando falta la
 * tabla, supabase-js entrega 204 sin error.
 */
export function respuestaDeFase(r: { error: unknown; status: number }): boolean | null {
  if (!r.error) return r.status !== 204;
  if (faltaEnBase(r.error) || [400, 403, 404].includes(r.status)) return false;
  return null;
}
