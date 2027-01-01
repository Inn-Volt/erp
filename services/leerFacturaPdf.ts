'use client';

/** Abre en el navegador el PDF que da el SII y lo lee (lib/leerFacturaSII.ts). El archivo no sale del equipo. */

import { leerFacturaSII, type FacturaLeida, type TrozoPdf } from '@/lib/leerFacturaSII';

/** Páginas que se leen: el SII repite el documento (copia cedible). */
const MAX_PAGINAS = 6;

/** Lo leído, o null si el PDF no trae texto (una hoja escaneada). */
export async function leerFacturaPdf(pdf: File): Promise<FacturaLeida | null> {
  const { getDocumentProxy } = await import('unpdf');
  const doc = await getDocumentProxy(new Uint8Array(await pdf.arrayBuffer()));
  try {
    const paginas: TrozoPdf[][] = [];
    for (let i = 1; i <= Math.min(doc.numPages, MAX_PAGINAS); i++) {
      const { items } = await (await doc.getPage(i)).getTextContent();
      paginas.push(items.flatMap(t => ('str' in t ? [{ texto: t.str, x: t.transform[4], y: t.transform[5], ancho: t.width }] : [])));
    }
    return paginas.flat().some(t => t.texto.trim()) ? leerFacturaSII(paginas) : null;
  } finally {
    await doc.loadingTask.destroy().catch(() => {});
  }
}
