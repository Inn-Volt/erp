'use client';

/**
 * Las fotos de un punto: sacar con la cámara o elegir de la galería. Quedan en el teléfono al tiro y
 * suben solas. Al tocar una se ve grande, se le escribe (o la IA propone) su descripción, o se borra.
 */

import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, ChevronLeft, ChevronRight, Images, Loader2, Sparkles, Trash2, X } from 'lucide-react';
import type { FotoInforme } from '@/services/informes';
import { iaInforme } from '@/services/informesServicio';
import { useToast } from '@/hooks/useToast';
import { confirmar } from '@/components/Dialogos';
import { CAMPO, useAyudasIA } from './Dictado';

/** Los dos botones para agregar fotos. `onFotos` recibe los archivos elegidos. */
export function BotonesFoto({ onFotos, ocupado, principal, texto = 'Foto' }: { onFotos: (f: File[]) => void; ocupado?: boolean; principal?: boolean; texto?: string }) {
  const camara = useRef<HTMLInputElement>(null), galeria = useRef<HTMLInputElement>(null);
  const elegir = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = [...(e.target.files || [])];
    e.target.value = '';
    if (f.length) onFotos(f);
  };
  return (
    <div className={`flex gap-2 ${principal ? 'w-full' : ''}`}>
      <input ref={camara} type="file" accept="image/*" capture="environment" hidden onChange={elegir} />
      <input ref={galeria} type="file" accept="image/*" multiple hidden onChange={elegir} />
      <button type="button" disabled={ocupado} onClick={() => camara.current?.click()}
        className={principal ? 'btn btn-primary h-14 flex-1 rounded-xl text-base' : 'btn btn-ghost h-11 rounded-full'}>
        {ocupado ? <Loader2 size={17} className="iv-spin" /> : <Camera size={17} />} {texto}</button>
      <button type="button" disabled={ocupado} onClick={() => galeria.current?.click()} aria-label="Elegir fotos de la galería" title="Elegir de la galería"
        className={`btn btn-ghost ${principal ? 'h-14 rounded-xl px-4' : 'h-11 rounded-full'}`}><Images size={17} />{!principal && <span>Galería</span>}</button>
    </div>
  );
}

export default function FotosPunto({ fotos, verFoto, onCambiar, onBorrar, editable }: {
  fotos: FotoInforme[]; verFoto: (path: string) => string; editable: boolean;
  onCambiar: (path: string, caption: string) => void; onBorrar: (path: string) => void;
}) {
  const [abierta, setAbierta] = useState<string | null>(null);
  const i = fotos.findIndex(f => f.path === abierta);
  if (!fotos.length) return null;
  return (
    <>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {fotos.map((f, n) => {
          const src = verFoto(f.path);
          return (
            <button key={f.path} type="button" onClick={() => setAbierta(f.path)} aria-label={`Foto ${n + 1}${f.caption ? `: ${f.caption}` : ''}`}
              className="relative aspect-square overflow-hidden rounded-xl border border-line bg-surface-3 p-0">
              {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <Loader2 size={18} className="iv-spin absolute inset-0 m-auto text-content-muted" />}
              {f.caption && <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1.5 py-0.5 text-left text-[0.7rem] text-white">{f.caption}</span>}
            </button>
          );
        })}
      </div>
      {i >= 0 && (
        <Visor foto={fotos[i]} n={i + 1} total={fotos.length} src={verFoto(fotos[i].path)} editable={editable}
          onCaption={c => onCambiar(fotos[i].path, c)} onMover={paso => setAbierta(fotos[i + paso].path)} onCerrar={() => setAbierta(null)}
          onBorrar={async () => {
            if (!(await confirmar('¿Borrar esta foto? No se puede deshacer.'))) return;
            setAbierta(fotos[i + 1]?.path || fotos[i - 1]?.path || null);
            onBorrar(fotos[i].path);
          }} />
      )}
    </>
  );
}

function Visor({ foto, n, total, src, editable, onCaption, onMover, onBorrar, onCerrar }: {
  foto: FotoInforme; n: number; total: number; src: string; editable: boolean;
  onCaption: (c: string) => void; onMover: (paso: 1 | -1) => void; onBorrar: () => void; onCerrar: () => void;
}) {
  const { error: toastError, warning } = useToast();
  const { redactar } = useAyudasIA();
  const [leyendo, setLeyendo] = useState(false);
  const describir = async () => {
    setLeyendo(true);
    try {
      const t = await iaInforme.foto(await fetch(src).then(r => r.blob()));
      if (t) onCaption(t); else warning('No se distingue bien: escríbelo tú.');
    } catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo leer la foto'); }
    finally { setLeyendo(false); }
  };
  const flecha = 'btn btn-ghost h-11 w-11 shrink-0 rounded-full p-0';
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Foto ${n} de ${total}`} className="fixed inset-x-0 top-0 flex h-dvh flex-col bg-black" style={{ zIndex: 10010 }}>
      <div className="flex items-center justify-between px-3 pb-2 text-white" style={{ paddingTop: 'calc(0.6rem + env(safe-area-inset-top, 0px))' }}>
        <span className="text-[0.9rem]">Foto {n} de {total}</span>
        <button type="button" onClick={onCerrar} aria-label="Cerrar la foto" className="grid h-11 w-11 place-items-center rounded-full bg-white/15 text-white"><X size={20} /></button>
      </div>
      <div className="min-h-0 flex-1">{src && <img src={src} alt={foto.caption || `Foto ${n}`} className="h-full w-full object-contain" />}</div>
      <div className="flex flex-col gap-2.5 rounded-t-2xl bg-surface p-3.5" style={{ paddingBottom: 'calc(0.9rem + env(safe-area-inset-bottom, 0px))' }}>
        <input className={CAMPO} aria-label="Descripción de la foto" placeholder="Qué se ve en la foto" value={foto.caption} disabled={!editable} onChange={e => onCaption(e.target.value)} />
        <div className="flex items-center gap-2">
          <button type="button" className={flecha} disabled={n === 1} onClick={() => onMover(-1)} aria-label="Foto anterior"><ChevronLeft size={18} /></button>
          <button type="button" className={flecha} disabled={n === total} onClick={() => onMover(1)} aria-label="Foto siguiente"><ChevronRight size={18} /></button>
          <span className="flex-1" />
          {editable && redactar && <button type="button" className="btn btn-ghost h-11 rounded-full" disabled={leyendo || !src} onClick={describir}>{leyendo ? <Loader2 size={15} className="iv-spin" /> : <Sparkles size={15} />} Describir</button>}
          {editable && <button type="button" className="btn btn-danger h-11 w-11 shrink-0 rounded-full p-0" onClick={onBorrar} aria-label="Borrar la foto"><Trash2 size={16} /></button>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
