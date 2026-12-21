'use client';

/**
 * «Crear» desde cualquier pantalla: en el computador, el botón de la barra de arriba; en el celular,
 * el «+» del medio de la barra de abajo, que abre una hoja con botones grandes. Las opciones salen de
 * lib/menu.ts y cada persona ve solo lo que puede crear.
 */

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, X } from 'lucide-react';
import { CREAR, type Accion } from '@/lib/menu';
import { usePermisos } from '@/hooks/usePermisos';
import { confirmarSalida } from '@/hooks/useSinGuardar';

export default function BotonCrear({ celular }: { celular?: boolean }) {
  const router = useRouter();
  const { puedeAlguno } = usePermisos();
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const opciones = CREAR.filter(a => a.principal && (!a.permisos.length || puedeAlguno(a.permisos)));

  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false); };
    const afuera = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false); };
    window.addEventListener('keydown', tecla);
    document.addEventListener('mousedown', afuera);
    return () => { window.removeEventListener('keydown', tecla); document.removeEventListener('mousedown', afuera); };
  }, [abierto]);

  if (!opciones.length) return null;
  const ir = (a: Accion) => {
    if (!confirmarSalida()) return;
    setAbierto(false);
    router.push(a.href);
  };

  if (celular) {
    return (
      <div ref={caja} className="flex flex-1 justify-center">
        <button type="button" onClick={() => setAbierto(a => !a)} aria-expanded={abierto} aria-label="Crear"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-innvolt text-innvolt-ink shadow-md">
          <Plus size={24} aria-hidden className={`transition-transform motion-reduce:transition-none ${abierto ? 'rotate-45' : ''}`} />
        </button>
        {abierto && (
          <div className="fixed inset-0 z-[190] bg-black/45" onClick={() => setAbierto(false)}>
            <div role="dialog" aria-modal="true" aria-label="Crear" onClick={e => e.stopPropagation()}
              className="absolute inset-x-0 bottom-0 rounded-t-2xl bg-surface p-4" style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))' }}>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-content">¿Qué quieres crear?</h2>
                <button type="button" onClick={() => setAbierto(false)} aria-label="Cerrar" className="flex h-10 w-10 items-center justify-center rounded-lg text-content-muted"><X size={20} /></button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {opciones.map(a => (
                  <button key={a.href} type="button" onClick={() => ir(a)}
                    className="flex min-h-20 flex-col items-start justify-between gap-2 rounded-xl border border-line bg-surface p-3 text-left text-sm font-medium text-content active:bg-surface-3">
                    <a.icono size={20} className="text-accent" aria-hidden />{a.titulo}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={caja} className="relative hidden md:block">
      <button type="button" className="btn btn-primary" style={{ height: 36 }} onClick={() => setAbierto(a => !a)} aria-haspopup="menu" aria-expanded={abierto}>
        <Plus size={16} aria-hidden /> Crear
      </button>
      {abierto && (
        <div role="menu" aria-label="Crear" className="absolute right-0 top-full z-[180] mt-1.5 w-60 rounded-xl border border-line bg-surface p-1.5 shadow-xl">
          {opciones.map(a => (
            <button key={a.href} type="button" role="menuitem" onClick={() => ir(a)}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-content hover:bg-surface-3">
              <a.icono size={16} className="text-accent" aria-hidden />{a.titulo}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
