/** Un teléfono chileno para wa.me: solo dígitos y con 56 ('' si no hay). */
export function telefonoWhatsApp(tel?: string | null): string {
  const d = (tel || '').replace(/\D/g, '');
  if (!d || d.startsWith('56')) return d;
  if (d.length === 9 && d.startsWith('9')) return `56${d}`;
  if (d.length === 8) return `569${d}`;
  return d;
}
/** Para el enlace tel: (conserva el +). */
export const telefonoLlamar = (tel?: string | null) => (tel || '').replace(/[^\d+]/g, '');
