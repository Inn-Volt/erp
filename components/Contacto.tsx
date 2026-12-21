/** Llamar, escribir por WhatsApp o mandar un correo, a un toque. Muestra solo lo que hay. */

import { Mail, MessageCircle, Phone } from 'lucide-react';
import { telefonoLlamar, telefonoWhatsApp } from '@/lib/telefono';

export default function Contacto({ telefono, email }: { telefono?: string | null; email?: string | null }) {
  const llamar = telefonoLlamar(telefono), wa = telefonoWhatsApp(telefono);
  return <>
    {llamar && <a className="btn btn-ghost btn-sm" href={`tel:${llamar}`} title={telefono || undefined}><Phone size={14} aria-hidden /> Llamar</a>}
    {wa && <a className="btn btn-ghost btn-sm" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer"><MessageCircle size={14} aria-hidden /> WhatsApp</a>}
    {email && <a className="btn btn-ghost btn-sm" href={`mailto:${email}`} title={email}><Mail size={14} aria-hidden /> Correo</a>}
  </>;
}
