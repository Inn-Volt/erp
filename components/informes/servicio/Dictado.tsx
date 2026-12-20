'use client';

/**
 * Dictar en vez de escribir: se graba, se manda a transcribir y el texto se suma a lo que había.
 * Con mala señal el audio no se pierde: queda el botón para reintentar. El botón no aparece si el
 * servidor no tiene con qué transcribir o el navegador no graba (queda el micrófono del teclado).
 */

import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, RotateCcw, Square } from 'lucide-react';
import { ayudasIA, iaInforme, type AyudasIA } from '@/services/informesServicio';
import { sumarDictado } from '@/lib/informeServicio';
import { useToast } from '@/hooks/useToast';

/** Qué ayudas de IA hay (se pregunta una vez). */
export function useAyudasIA(): AyudasIA {
  const [a, setA] = useState<AyudasIA>({ redactar: false, dictar: false });
  useEffect(() => { let vivo = true; ayudasIA().then(x => { if (vivo) setA(x); }); return () => { vivo = false; }; }, []);
  return a;
}

const MAX_SEGUNDOS = 180;
const FORMATOS = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'];
const grabable = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
const reloj = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function BotonDictar({ onTexto, className = '' }: { onTexto: (dictado: string) => void; className?: string }) {
  const { error: toastError, warning } = useToast();
  const { dictar } = useAyudasIA();
  const [estado, setEstado] = useState<'listo' | 'grabando' | 'transcribiendo' | 'reintentar'>('listo');
  const [segundos, setSegundos] = useState(0);
  const grabadora = useRef<MediaRecorder | null>(null);
  const audio = useRef<Blob | null>(null);
  const entregar = useRef(onTexto);
  useEffect(() => { entregar.current = onTexto; }, [onTexto]);

  // Al salir de la pantalla se suelta el micrófono.
  useEffect(() => () => { grabadora.current?.stream.getTracks().forEach(t => t.stop()); }, []);
  useEffect(() => {
    if (estado !== 'grabando') return;
    const t = setInterval(() => setSegundos(s => s + 1), 1000);
    return () => clearInterval(t);
  }, [estado]);
  useEffect(() => { if (segundos >= MAX_SEGUNDOS && grabadora.current?.state === 'recording') grabadora.current.stop(); }, [segundos]);

  if (!dictar || !grabable()) return null;

  const transcribir = async () => {
    if (!audio.current) return;
    setEstado('transcribiendo');
    try {
      const t = await iaInforme.dictado(audio.current);
      audio.current = null;
      setEstado('listo');
      if (t) entregar.current(t); else warning('No se escuchó nada. Acerca el teléfono e inténtalo de nuevo.');
    } catch (e) {
      setEstado('reintentar');
      toastError(e instanceof Error ? e.message : 'No se pudo transcribir');
    }
  };
  const grabar = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = FORMATOS.find(f => MediaRecorder.isTypeSupported(f));
      const g = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 });
      const partes: Blob[] = [];
      g.ondataavailable = e => { if (e.data.size) partes.push(e.data); };
      g.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        audio.current = new Blob(partes, { type: g.mimeType || mimeType || 'audio/webm' });
        transcribir();
      };
      grabadora.current = g;
      setSegundos(0);
      g.start();
      setEstado('grabando');
    } catch { toastError('No se pudo usar el micrófono: revisa el permiso del navegador, o usa el micrófono del teclado.'); }
  };

  const base = `inline-flex h-11 items-center gap-2 rounded-full px-4 text-[0.9rem] font-semibold ${className}`;
  if (estado === 'grabando') {
    return (
      <button type="button" onClick={() => grabadora.current?.stop()} className={`${base} bg-red-600 text-white`} aria-label="Terminar el dictado">
        <Square size={14} fill="currentColor" /> {reloj(segundos)} · Listo
      </button>
    );
  }
  if (estado === 'transcribiendo') return <span className={`${base} bg-surface-3 text-content-muted`} role="status"><Loader2 size={15} className="iv-spin" /> Escribiendo…</span>;
  if (estado === 'reintentar') {
    return <button type="button" onClick={transcribir} className={`${base} border border-[var(--danger)] text-[var(--danger)]`}><RotateCcw size={15} /> Reintentar el dictado</button>;
  }
  return <button type="button" onClick={grabar} className={`${base} border border-line bg-surface text-content`}><Mic size={16} className="text-accent" /> Dictar</button>;
}

export const CAMPO = 'w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-base text-content outline-none focus:border-[var(--y-brand)] disabled:opacity-70';

/** Cuadro de texto que crece con lo escrito, con su botón de dictar. */
export function TextoDictado({ valor, onCambiar, placeholder, filas = 3, etiqueta, dictar = true }: {
  valor: string;
  /** Recibe cómo cambiar el valor de ese momento: el dictado llega después y no pisa lo que se siguió escribiendo. */
  onCambiar: (f: (v: string) => string) => void;
  placeholder?: string; filas?: number; etiqueta: string; dictar?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const t = ref.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight + 2}px`;
  }, [valor]);
  return (
    <div className="flex flex-col gap-2">
      <textarea ref={ref} rows={filas} aria-label={etiqueta} value={valor} placeholder={placeholder} onChange={e => { const v = e.target.value; onCambiar(() => v); }}
        className={`${CAMPO} resize-none leading-relaxed`} />
      {dictar && <div className="flex justify-end empty:hidden"><BotonDictar onTexto={t => onCambiar(v => sumarDictado(v, t))} /></div>}
    </div>
  );
}
