'use client';

import { useEffect, useState } from 'react';
import type { ParametrosPago } from '@/lib/cotizador/gente';
import { parametrosLegales, parametrosPago } from '@/services/parametrosPago';

/** Con qué se calcula lo que cuesta pagarle a un externo: los de la ley hasta que llegan los guardados. */
export function useParametrosPago(): ParametrosPago {
  const [par, setPar] = useState<ParametrosPago>(parametrosLegales);
  useEffect(() => { let vivo = true; parametrosPago().then(x => { if (vivo) setPar(x); }); return () => { vivo = false; }; }, []);
  return par;
}
