'use client';

/** La retención de honorarios y los valores legales con que se calcula lo que cuesta pagarle a un externo (lib/cotizador/gente.ts). */

import type { ParametrosPago } from '@/lib/cotizador/gente';
import { retencionLegal } from '@/lib/manoObra';
import { PARAMETROS_VIGENTES } from '@/lib/remuneraciones';
import { manoObraService } from '@/services/manoObra';
import { remuneracionesService } from '@/services/remuneraciones';

/** Los de la ley, mientras se leen los guardados o si no se pueden leer. */
export const parametrosLegales = (): ParametrosPago => ({ retencionPct: retencionLegal(new Date().getFullYear()), parametros: PARAMETROS_VIGENTES });

export async function parametrosPago(): Promise<ParametrosPago> {
  const [r, x] = await Promise.all([manoObraService.retencion().catch(() => null), remuneracionesService.parametros().catch(() => null)]);
  const l = parametrosLegales();
  return { retencionPct: r ?? l.retencionPct, parametros: x?.p ?? l.parametros };
}
