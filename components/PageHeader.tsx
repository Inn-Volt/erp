'use client';

/**
 * Encabezado de página: dónde se está, título, una frase y las acciones a la derecha.
 * El «dónde» sale solo del menú (lib/menu.ts); en el computador ya lo dice la barra de arriba, así que
 * se ve solo en el celular. En las fichas (un trabajo, un cliente, una visita) se pasa `volver`, y
 * `eyebrow` para lo que identifica a esa ficha (su folio).
 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { ubicacionDe } from '@/lib/menu';

export default function PageHeader({ eyebrow, title, subtitle, actions, volver }: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  volver?: { href: string; label: string };
}) {
  const aqui = ubicacionDe(usePathname());
  const atras = volver || (aqui?.ficha ? { href: aqui.opcion.href, label: aqui.opcion.label } : null);
  return (
    <div className="pg-header">
      <div style={{ minWidth: 0 }}>
        {(atras || eyebrow) ? (
          <p className="pg-eyebrow">
            {atras && <Link href={atras.href} className="pg-volver"><ChevronLeft size={14} aria-hidden /> {atras.label}</Link>}
            {eyebrow && <span>{eyebrow}</span>}
          </p>
        ) : aqui?.grupo && aqui.grupo !== aqui.opcion.label && <p className="pg-eyebrow pg-lugar">{aqui.grupo}</p>}
        <h1 className="pg-title">{title}</h1>
        {subtitle && <div className="pg-subtitle">{subtitle}</div>}
      </div>
      {actions && <div className="pg-actions">{actions}</div>}
    </div>
  );
}
