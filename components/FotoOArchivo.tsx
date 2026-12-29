'use client';

/**
 * Los dos botones para adjuntar un respaldo: «Tomar foto» abre la cámara del celular y «Subir archivo»
 * deja elegir una foto ya guardada o un PDF.
 */

import { Camera, Paperclip } from 'lucide-react';

export default function FotoOArchivo({ onElegir, resaltar }: { onElegir: (f: File) => void; resaltar?: boolean }) {
  const elegir = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';   // para poder elegir el mismo archivo otra vez
    if (f) onElegir(f);
  };
  const estilo = { cursor: 'pointer', borderColor: resaltar ? 'var(--y-brand)' : undefined };
  return <>
    <label className="btn btn-ghost" style={estilo}><Camera size={14} /> Tomar foto
      <input type="file" hidden accept="image/*" capture="environment" onChange={elegir} /></label>
    <label className="btn btn-ghost" style={estilo}><Paperclip size={14} /> Subir archivo
      <input type="file" hidden accept="image/*,application/pdf" onChange={elegir} /></label>
  </>;
}
