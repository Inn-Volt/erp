'use client';

/** El PDF de un informe de servicio: armarlo con sus fotos, descargarlo y compartirlo desde el teléfono. */

import { FileDown, Loader2, Share2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { folioServicio, pathsInforme, type InformeServicio } from '@/lib/informeServicio';
import { colaFotos } from '@/services/colaFotos';
import { comprimirImagen, fotosService } from '@/services/fotos';
import { vendedoresService } from '@/services/vendedores';
import { sePuedeCompartir, useEntregarPDF, type Entrega } from '@/hooks/useEntregarPDF';
import { useToast } from '@/hooks/useToast';
import { formatFolio, nombreArchivo } from '@/utils';
import type { EmpresaInfo } from '@/types';

/** A este tamaño se ven nítidas impresas y el PDF se puede mandar por WhatsApp. */
const LADO_PDF = 900;

const aDataUri = (b: Blob) => new Promise<string>((ok, mal) => {
  const r = new FileReader();
  r.onload = () => ok(r.result as string);
  r.onerror = () => mal(r.error);
  r.readAsDataURL(b);
});

/** Las imágenes listas para el PDF, por su path. De a pocas: un informe puede traer decenas y es un teléfono. */
async function imagenes(d: InformeServicio): Promise<Record<string, string>> {
  const paths = pathsInforme(d);
  const links = await fotosService.urls(paths.filter(p => !colaFotos.vista(p)));
  const listas: Record<string, string> = {};
  const faltan = [...paths];
  const tomar = async () => {
    for (let p = faltan.shift(); p; p = faltan.shift()) {
      try {
        const res = await fetch(colaFotos.vista(p) || links[p]);
        if (!res.ok) continue;
        const original = await res.blob();
        listas[p] = await aDataUri(p === d.firma_path ? original : await comprimirImagen(original, LADO_PDF));
      } catch { /* queda fuera: se avisa con `sinFoto` */ }
    }
  };
  await Promise.all([tomar(), tomar(), tomar()]);
  return listas;
}

async function armarPDF(d: InformeServicio): Promise<{ archivo: File; sinFoto: number }> {
  const [{ pdf }, { default: InformeServicioPDF }, empresas, personas, cotizacion, fotos] = await Promise.all([
    import('@react-pdf/renderer'), import('@/components/pdf/InformeServicioPDF'),
    supabase.from('empresas').select('*').limit(1),
    // Terminado, el nombre y el cargo quedaron fijos en el informe.
    d.estado === 'borrador' && d.tecnico_id ? vendedoresService.mapa() : null,
    d.cotizacion_id ? supabase.from('cotizaciones').select('folio').eq('id', d.cotizacion_id).maybeSingle() : null,
    imagenes(d),
  ]);
  if (empresas.error) throw empresas.error;
  const empresa = empresas.data?.[0] as EmpresaInfo | undefined;
  if (!empresa) throw new Error('Faltan los datos de la empresa en Configuración.');
  const persona = personas?.[d.tecnico_id!];
  const blob = await pdf(
    <InformeServicioPDF empresa={empresa} d={d} fotos={fotos} firma={d.firma_path ? fotos[d.firma_path] : null}
      responsable={{ nombre: persona?.nombre || d.responsable_nombre || '', cargo: persona?.cargo || d.responsable_cargo || '' }}
      documento={cotizacion?.data?.folio ? `Cotización ${formatFolio(cotizacion.data.folio)}` : null} />,
  ).toBlob();
  const nombre = ['Informe_Tecnico', nombreArchivo(d.titulo.trim() || d.cliente_nombre), d.estado === 'borrador' && 'BORRADOR'].filter(Boolean).join('_');
  return { archivo: new File([blob], `${folioServicio(d.folio)}_${nombre}.pdf`, { type: 'application/pdf' }), sinFoto: pathsInforme(d).filter(p => !fotos[p]).length };
}

export default function PDFInforme({ d }: { d: InformeServicio }) {
  const { warning } = useToast();
  const { ocupado, entregar } = useEntregarPDF(d, async () => {
    const { archivo, sinFoto } = await armarPDF(d);
    if (sinFoto) warning(`${sinFoto === 1 ? 'Una imagen no se pudo' : `${sinFoto} imágenes no se pudieron`} incluir en el PDF. Revisa tu conexión y vuelve a generarlo.`);
    return archivo;
  });

  const boton = (que: Entrega, Icono: typeof FileDown, texto: string, clase: string) => (
    <button type="button" className={`btn ${clase} h-12 min-w-0 flex-1 rounded-xl`} disabled={!!ocupado} onClick={() => entregar(que)}>
      {ocupado === que ? <Loader2 size={17} className="iv-spin" /> : <Icono size={17} />} {texto}</button>
  );
  const borrador = d.estado === 'borrador';
  return (
    <div className="flex flex-wrap gap-2.5">
      {!borrador && sePuedeCompartir() && boton('compartir', Share2, 'Compartir', 'btn-primary')}
      {boton('descargar', FileDown, borrador ? 'Ver cómo queda el PDF' : 'Descargar PDF', 'btn-ghost')}
    </div>
  );
}
