/**
 * Un error técnico (de Supabase, Postgres, la red o el navegador, casi siempre en inglés) en palabras
 * que entiende cualquiera. Los mensajes propios de InnVolt (en español) pasan tal cual.
 * Acepta el texto con un prefijo propio («No se pudo guardar: duplicate key…»): conserva el prefijo
 * y traduce solo lo técnico.
 */

const REGLAS: [RegExp, string][] = [
  [/failed to fetch|networkerror|load failed|network request failed|fetch failed|err_internet_disconnected/i,
    'No hay conexión con el servidor. Revisa internet e inténtalo de nuevo.'],
  [/jwt expired|invalid jwt|refresh token|auth session missing|not authenticated|session.*expired/i,
    'Tu sesión expiró. Vuelve a entrar.'],
  [/row-level security|permission denied|\b42501\b/i,
    'No tienes permiso para hacer esto. Pídeselo a quien administra InnVolt.'],
  [/duplicate key|unique constraint|\b23505\b/i,
    'Ya existe un registro con esos mismos datos.'],
  [/(update or delete|delete) on table .*foreign key/i,
    'No se puede borrar: hay otros registros que lo usan.'],
  [/foreign key constraint|\b23503\b/i,
    'Falta un dato relacionado, o ya no existe.'],
  [/not-null constraint|null value in column|\b23502\b/i,
    'Falta completar un dato obligatorio.'],
  [/check constraint|\b23514\b/i,
    'Algún dato no es válido. Revisa lo que ingresaste.'],
  [/value too long|\b22001\b/i,
    'Un texto es demasiado largo.'],
  [/invalid input syntax|invalid input value|out of range|\b22P02\b|\b22003\b|\b22008\b/i,
    'Algún dato tiene un formato no válido (un número o una fecha).'],
  [/statement timeout|canceling statement|timed? ?out|\b57014\b/i,
    'El servidor tardó demasiado en responder. Inténtalo de nuevo.'],
  [/does not exist|schema cache|could not find the (function|table)|PGRST20[2-5]|\b42P01\b|\b42883\b|\b42703\b/i,
    'Esta parte aún no está activa: falta correr un SQL en Supabase.'],
  [/payload too large|entity too large|exceeded the maximum allowed size|\b413\b/i,
    'El archivo es demasiado grande.'],
  [/rate limit|too many requests|\b429\b/i,
    'Demasiados intentos seguidos. Espera un momento y vuelve a intentarlo.'],
  [/invalid login credentials/i,
    'El correo o la contraseña no coinciden.'],
  [/email not confirmed/i,
    'Falta confirmar el correo: revisa tu bandeja de entrada.'],
];

/** Un texto en español (lo escribimos nosotros, o un trigger nuestro): no se traduce. */
const enEspanol = (s: string) => /[áéíóúñ¿¡]/i.test(s) || /\b(no se|ya existe|falta|debe|tiene que|solo|hay que)\b/i.test(s);

function traducir(tecnico: string): string | null {
  if (enEspanol(tecnico)) return null;
  for (const [re, texto] of REGLAS) if (re.test(tecnico)) return texto;
  return null;
}

export function errorLegible(mensaje: string): string {
  const m = (mensaje || '').trim();
  if (!m) return 'Algo salió mal. Inténtalo de nuevo.';
  // «Prefijo propio: detalle técnico» → el prefijo y el detalle traducido.
  const i = m.indexOf(': ');
  if (i > 0) {
    const prefijo = m.slice(0, i), detalle = m.slice(i + 2);
    const t = traducir(detalle);
    if (t) return enEspanol(prefijo) ? `${prefijo}: ${t}` : t;
  }
  return traducir(m) ?? m;
}
