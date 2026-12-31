'use client';

/** El segundo paso para entrar: el código de 6 números de la app del celular. */

import { useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { entrarConCodigo, soloCodigo } from '@/lib/dobleFactor';

export default function CodigoDobleFactor({ onListo, onSalir }: { onListo: () => void; onSalir?: () => void }) {
  const [codigo, setCodigo] = useState('');
  const [revisando, setRevisando] = useState(false);
  const [error, setError] = useState('');

  const comprobar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setRevisando(true);
    try { await entrarConCodigo(codigo); onListo(); }
    catch (x) { setError(x instanceof Error ? x.message : 'No se pudo comprobar.'); setCodigo(''); setRevisando(false); }
  };

  return (
    <form onSubmit={comprobar} className="flex flex-col gap-4">
      <div>
        <h2 className="flex items-center gap-2 font-display text-lg font-bold text-content"><ShieldCheck size={17} /> Código de tu celular</h2>
        <p className="mt-1 text-sm text-content-muted">Abre tu app de códigos y escribe los 6 números de InnVolt.</p>
      </div>
      <input aria-label="Código de 6 números" className="input" value={codigo} onChange={e => setCodigo(soloCodigo(e.target.value))}
        inputMode="numeric" autoComplete="one-time-code" autoFocus required pattern="\d{6}" placeholder="000000"
        style={{ textAlign: 'center', letterSpacing: '0.4em', fontSize: '1.3rem' }} />
      {error && <p role="alert" className="rounded-lg border border-red-500/25 bg-red-500/10 px-3.5 py-2.5 text-sm font-medium" style={{ color: 'var(--danger)' }}>{error}</p>}
      <button type="submit" className="btn btn-primary w-full" disabled={revisando || codigo.length !== 6}>
        {revisando && <Loader2 size={15} className="iv-spin" />} Entrar
      </button>
      <p className="text-center text-sm text-content-muted">¿Perdiste el celular? Pídele al administrador que quite tu doble factor.</p>
      {onSalir && <button type="button" onClick={onSalir} className="text-sm text-content-muted transition hover:text-content">Entrar con otra cuenta</button>}
    </form>
  );
}
