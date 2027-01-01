'use client';

/** La retención de honorarios y los valores legales con que se calcula el pago a un externo (lib/cotizador/pagoExterno.ts). */

import { useEffect, useState } from 'react';
import type { ParametrosPago } from '@/lib/cotizador/pagoExterno';
import { retencionLegal } from '@/lib/manoObra';
import { PARAMETROS_VIGENTES } from '@/lib/remuneraciones';
import { manoObraService } from '@/services/manoObra';
import { remuneracionesService } from '@/services/remuneraciones';

const legal = (): ParametrosPago => ({ retencionPct: retencionLegal(new Date().getFullYear()), parametros: PARAMETROS_VIGENTES });
let pedido: { desde: number; valor: Promise<ParametrosPago> } | null = null;

/** Se pide una vez aunque haya muchas líneas; pasado un minuto se vuelve a pedir (pudo cambiar en «Mano de obra y costos»). */
export function parametrosPago(): Promise<ParametrosPago> {
  if (!pedido || Date.now() - pedido.desde > 60000) {
    pedido = { desde: Date.now(), valor: Promise.all([manoObraService.retencion().catch(() => null), remuneracionesService.parametros().catch(() => null)])
      .then(([r, x]) => { const l = legal(); return { retencionPct: r ?? l.retencionPct, parametros: x?.p ?? l.parametros }; }) };
  }
  return pedido.valor;
}

export function useParametrosPago(): ParametrosPago {
  const [par, setPar] = useState<ParametrosPago>(legal);
  useEffect(() => { let vivo = true; parametrosPago().then(x => { if (vivo) setPar(x); }); return () => { vivo = false; }; }, []);
  return par;
}
