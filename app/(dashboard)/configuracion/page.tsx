'use client';

/** Configuración: la portada con todo lo que se ajusta de vez en cuando. Las fichas salen de lib/menu.ts. */

import Link from 'next/link';
import PageHeader from '@/components/PageHeader';
import { CONFIGURACION, visibles } from '@/lib/menu';
import { usePermisos } from '@/hooks/usePermisos';

const VERSION = '3.0';

export default function ConfiguracionPage() {
  const { puedeAlguno } = usePermisos();
  return (
    <div className="anim-in">
      <PageHeader title="Configuración" subtitle="Lo que se ajusta de vez en cuando: precios, textos, datos de la empresa y quién entra." />
      <div className="flex flex-col gap-6">
        {visibles(CONFIGURACION, puedeAlguno).map(g => (
          <section key={g.grupo}>
            <h2 className="mb-2 font-display text-base font-bold text-content">{g.grupo}</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {g.items.map(o => (
                <Link key={o.href} href={o.href} className="flex items-start gap-3 rounded-xl border border-line bg-surface p-4 transition hover:border-content-muted">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-accent"><o.icono size={19} aria-hidden /></span>
                  <span className="min-w-0">
                    <span className="block text-base font-semibold text-content">{o.label}</span>
                    <span className="mt-0.5 block text-[13px] text-content-muted">{o.ayuda}</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
      <p className="mt-6 text-xs text-content-muted">InnVolt ERP {VERSION}</p>
    </div>
  );
}
