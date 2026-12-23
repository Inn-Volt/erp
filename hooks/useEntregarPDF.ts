'use client';

/** Un PDF que se arma en el navegador y se entrega: verlo en otra pestaña, bajarlo o compartirlo desde el teléfono (WhatsApp, correo…). */

import { useState } from 'react';
import { useToast } from '@/hooks/useToast';
import { abrirVentana } from '@/lib/abrirVentana';

export type Entrega = 'ver' | 'descargar' | 'compartir';

export const sePuedeCompartir = () => typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [new File([''], 'x.pdf', { type: 'application/pdf' })] });

/** `de`: de qué se arma. El PDF ya armado sirve mientras no cambie (cada cambio trae otro objeto). */
export function useEntregarPDF(de: unknown, armar: () => Promise<File>) {
  const { warning, error: toastError } = useToast();
  const [ocupado, setOcupado] = useState<Entrega | null>(null);
  const [listo, setListo] = useState<{ de: unknown; archivo: File } | null>(null);

  /** `texto`: el mensaje que acompaña al archivo cuando se comparte. */
  const entregar = async (que: Entrega, texto?: string) => {
    setOcupado(que);
    try {
      let archivo = listo && listo.de === de ? listo.archivo : null;
      if (!archivo) {
        archivo = await armar();
        setListo({ de, archivo });
      }
      if (que === 'ver') { abrirVentana(URL.createObjectURL(archivo)); return; }
      if (que === 'descargar') { (await import('file-saver')).saveAs(archivo); return; }
      await navigator.share({ files: [archivo], title: archivo.name.replace(/\.pdf$/, ''), ...(texto ? { text: texto } : {}) });
    } catch (e) {
      const nombre = (e as { name?: string })?.name;
      if (nombre === 'AbortError') return;   // cerró el menú de compartir
      // El teléfono solo deja compartir justo después de un toque, y armarlo tomó más que eso.
      if (nombre === 'NotAllowedError') { warning('El PDF está listo: toca «Compartir» otra vez.'); return; }
      toastError(e instanceof Error ? e.message : (e as { message?: string })?.message || 'No se pudo armar el PDF');
    } finally { setOcupado(null); }
  };

  return { ocupado, entregar };
}
