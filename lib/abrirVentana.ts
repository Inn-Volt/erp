/**
 * Abre un documento o WhatsApp en otra pestaña. Cuando el enlace llega después de una espera (se pide
 * al servidor), el celular suele bloquear la pestaña nueva sin avisar: en ese caso se abre en esta.
 */
export function abrirVentana(url: string) {
  const v = window.open(url, '_blank');
  if (v) v.opener = null;
  else window.location.href = url;
}
