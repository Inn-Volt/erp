import type { Metadata } from 'next';

/** Lo que se ve al mandar el enlace por WhatsApp. No se indexa: cada enlace es de una sola persona. */
const titulo = 'Propuesta de visita técnica · InnVolt';
const description = 'Revisa la propuesta, acéptala y fírmala en línea.';
export const metadata: Metadata = { title: titulo, description, openGraph: { title: titulo, description }, robots: { index: false, follow: false } };

export default function PropuestaClienteLayout({ children }: { children: React.ReactNode }) { return children; }
