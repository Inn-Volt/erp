'use client';

/**
 * Utilidad de este proyecto (fase 27): la utilidad por tipo con que entra todo lo nuevo de la
 * cotización (también lo del catálogo). Se propone la del último trabajo con el mismo cliente o la de
 * Ajustes; se cambia aquí, por partida o por ítem. «Aplicar a toda la cotización» se la pone a cada
 * línea de una vez (menos los cargos operacionales). Solo para quien ve costos.
 */

import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import NumeroInput from '@/components/NumeroInput';
import { TIPOS } from '@/lib/cotizador/utilidad';
import type { UtilidadesProyecto } from '@/lib/cotizador/margenes';
import type { CategoriaItem } from '@/types';
import s from './UtilidadProyecto.module.css';
import { confirmar } from '@/components/Dialogos';

export default function UtilidadProyecto({ valores, origen, editable, onCambiar, onAplicar }: {
  valores: UtilidadesProyecto;
  /** De dónde salió: «del último trabajo con este cliente», «la de Ajustes»… */
  origen: string;
  editable: boolean;
  onCambiar: (u: UtilidadesProyecto) => void;
  onAplicar: () => void;
}) {
  const [aplicada, setAplicada] = useState(false);
  const cambiar = (t: CategoriaItem, v: number) => { onCambiar({ ...valores, [t]: Math.min(Math.max(v, 0), 95) }); setAplicada(false); };
  return (
    <div className={s.caja}>
      <div className={s.grilla}>
        {TIPOS.map(t => (
          <label key={t.clave} className={s.campo}>
            <span className="label-muted">{t.nombre}</span>
            <NumeroInput className="input input-sm" sufijo="%" min={0} max={95} decimales={1} mostrarCero disabled={!editable}
              value={valores[t.clave]} onChange={v => cambiar(t.clave, v || 0)} ariaLabel={`Utilidad de ${t.nombre} en este proyecto`} />
          </label>
        ))}
      </div>
      <div className={s.pie}>
        <span className={s.origen}>{origen}. Cambia la de una partida o un ítem en su tarjeta.</span>
        {editable && (
          <button type="button" className="btn btn-ghost btn-xs" disabled={aplicada}
            onClick={async () => { if ((await confirmar('¿Poner esta utilidad a todas las líneas de la cotización? (Los cargos operacionales quedan igual.)'))) { onAplicar(); setAplicada(true); } }}>
            <RotateCcw size={12} /> {aplicada ? 'Aplicada' : 'Aplicar a toda la cotización'}</button>
        )}
      </div>
    </div>
  );
}
