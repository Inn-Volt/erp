/**
 * Pesos chilenos con separador de miles y el signo delante: «-$19.827» (el formato del navegador
 * escribe «$-19.827»). Sin decimales, salvo que se pidan.
 */
export function pesos(v: number, decimales = 0): string {
  const f = 10 ** decimales;
  const x = Math.round((Number(v) || 0) * f) / f;
  return `${x < 0 ? '-' : ''}$${Math.abs(x).toLocaleString('es-CL', { maximumFractionDigits: decimales })}`;
}
