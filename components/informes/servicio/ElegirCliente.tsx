'use client';

/** El cliente del informe: se busca por nombre, empresa o RUT, o se escribe uno que todavía no está registrado. */

import { useEffect, useState } from 'react';
import { Check, Loader2, Search } from 'lucide-react';
import { clientesService } from '@/services/clientes';
import type { Cliente } from '@/types';
import { CAMPO } from './Dictado';

export interface ClienteInforme { cliente_id: string | null; cliente_nombre: string; cliente_rut: string | null; direccion?: string | null; contacto?: string | null }
export const datosCliente = (c: Cliente): ClienteInforme => ({
  cliente_id: c.id, cliente_nombre: c.nombre_cliente, cliente_rut: c.rut || null, direccion: c.direccion || null, contacto: c.contacto_nombre || null,
});

export default function ElegirCliente({ id, nombre, onElegir, autoFocus }: {
  id: string | null; nombre: string; onElegir: (c: ClienteInforme) => void; autoFocus?: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [lista, setLista] = useState<Cliente[]>([]);

  useEffect(() => {
    // Los signos que PostgREST usa para separar filtros no van en la búsqueda.
    const q = nombre.replace(/[,()%*"\\]/g, ' ').trim();
    if (!abierto || id || q.length < 2) { setLista([]); setBuscando(false); return; }
    let vivo = true;
    setBuscando(true);
    const t = setTimeout(() => {
      clientesService.search(q).catch(() => []).then(r => { if (vivo) { setLista(r); setBuscando(false); } });
    }, 250);
    return () => { vivo = false; clearTimeout(t); };
  }, [nombre, abierto, id]);

  return (
    <div className="relative">
      <div className="relative">
        <input className={`${CAMPO} pr-10`} value={nombre} autoFocus={autoFocus} autoComplete="off" aria-label="Cliente" placeholder="Busca o escribe el cliente"
          onFocus={() => setAbierto(true)} onBlur={() => setTimeout(() => setAbierto(false), 180)}
          onChange={e => { setAbierto(true); onElegir({ cliente_id: null, cliente_nombre: e.target.value, cliente_rut: null }); }} />
        <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-content-muted">
          {id ? <Check size={17} className="text-[var(--success)]" /> : buscando ? <Loader2 size={17} className="iv-spin" /> : <Search size={17} />}
        </span>
      </div>
      {abierto && lista.length > 0 && (
        <div className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-line bg-surface shadow-lg">
          {lista.map(c => (
            <button key={c.id} type="button" onMouseDown={e => e.preventDefault()} onClick={() => { onElegir(datosCliente(c)); setAbierto(false); }}
              className="flex min-h-12 w-full flex-col justify-center border-b border-line px-3.5 py-2 text-left last:border-0 hover:bg-surface-3">
              <span className="text-[0.95rem] font-semibold text-content">{c.nombre_cliente}</span>
              {(c.empresa || c.direccion) && <span className="text-[0.78rem] text-content-muted">{[c.empresa, c.direccion].filter(Boolean).join(' · ')}</span>}
            </button>
          ))}
        </div>
      )}
      {!id && nombre.trim().length > 1 && !abierto && <p className="mt-1.5 text-[0.8rem] text-content-muted">No está registrado como cliente: el informe sale igual, con este nombre.</p>}
    </div>
  );
}
