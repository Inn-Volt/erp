/** Lee y guarda la propuesta de visita técnica (lib/propuestaVisita.ts), con los datos de la empresa que la emite. */

import { emisoraPrincipal, EMISORA_POR_DEFECTO } from '@/lib/empresa';
import { leerPropuesta, limpiarPropuesta, type PropuestaVisita } from '@/lib/propuestaVisita';
import { ajustesService } from '@/services/cotizador';
import { empresaService } from '@/services/empresa';
import type { DisenoPDF } from '@/components/pdf/CotizacionPDF';
import type { EmpresaInfo } from '@/types';

export interface DatosPropuesta { propuesta: PropuestaVisita; empresa: EmpresaInfo; diseno: DisenoPDF }

export const propuestaVisitaService = {
  async leer(): Promise<DatosPropuesta> {
    const [ajustes, emisoras] = await Promise.all([ajustesService.get(), empresaService.emisoras()]);
    const diseno = ajustes.pdf_diseno || {};
    return { propuesta: leerPropuesta(diseno.propuesta_visita), empresa: emisoraPrincipal(emisoras) || EMISORA_POR_DEFECTO, diseno };
  },

  /** Guarda solo la propuesta: el resto del diseño queda como esté en la base en ese momento. */
  async guardar(p: PropuestaVisita): Promise<PropuestaVisita> {
    const propuesta = limpiarPropuesta(p);
    const { pdf_diseno } = await ajustesService.get();
    await ajustesService.guardar({ pdf_diseno: { ...pdf_diseno, propuesta_visita: propuesta } });
    return propuesta;
  },
};
