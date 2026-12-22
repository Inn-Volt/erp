'use client';

/**
 * Lo que «Mano de obra y costos» le entrega al cotizador: el equipo con lo que vale su hora, los gastos
 * de terreno, el modelo de costos y, para quien ve los sueldos, el detalle por persona. Se pide una vez.
 */

import { useEffect, useState } from 'react';
import { VALOR_KM_POR_OMISION, type ItemOperacion, type ModeloCostos } from '@/lib/costosEmpresa';
import { JORNADA_HORAS } from '@/lib/cotizador/herramientas';
import { esPropia, valorHoraDe, type PersonaRapida } from '@/lib/cotizador/rapida';
import { costosEmpresaService, type ModeloBD } from '@/services/costosEmpresa';

export interface CostosCotizar {
  modelo: ModeloBD | null; detalle: ModeloCostos | null;
  /** Quienes cobran sus horas y los externos (el sueldo de los demás ya va en la hora). Sin días puestos: cada herramienta los llena. */
  equipo: PersonaRapida[];
  /** Lo que vale la hora de quienes cobran las suyas. */
  valorHora: Map<string, number>;
  operacion: ItemOperacion[]; valorKm: number;
}
const VACIO: CostosCotizar = { modelo: null, detalle: null, equipo: [], valorHora: new Map(), operacion: [], valorKm: VALOR_KM_POR_OMISION };

export function useCostosCotizar(): CostosCotizar {
  const [c, setC] = useState(VACIO);
  useEffect(() => {
    let vivo = true;
    const s = costosEmpresaService;
    Promise.all([s.modelo(), s.detalle(), s.equipoParaCotizar(), s.parametros()]).then(([modelo, detalle, personas, par]) => {
      const equipo = personas.filter(p => p.costo_dia && (p.facturable || p.tipo === 'externo')).map((p): PersonaRapida => ({
        id: p.id, nombre: p.nombre, oficio: p.oficio, tipo: p.tipo, facturable: p.facturable, costoDia: p.costo_dia, horasFicha: p.horas_dia, dias: 0, horasDia: JORNADA_HORAS,
      }));
      if (vivo) setC({ modelo, detalle, equipo, valorHora: new Map(equipo.filter(esPropia).map(p => [p.id, valorHoraDe(p)])), operacion: par.operacion, valorKm: par.valorKm });
    }).catch(() => { /* sin costos: el cotizador sigue igual, sin el panel */ });
    return () => { vivo = false; };
  }, []);
  return c;
}
