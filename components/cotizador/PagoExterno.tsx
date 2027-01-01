'use client';

/**
 * En una línea de mano de obra hecha por alguien de afuera: cómo se le paga (boleta, contrato por día o factura)
 * y cuánto recibe por día con lo que cuesta la línea. Si se escribe otro pago, cambia el costo de la línea
 * (y su precio, con la misma utilidad). Interno: no sale en el PDF. Las cuentas: lib/cotizador/pagoExterno.ts.
 */

import { useEffect, useMemo, useState } from 'react';
import NumeroInput from '@/components/NumeroInput';
import { aMoneda } from '@/lib/cotizador/calculo';
import { costoDePago, diasDePago, pagoDesdeCosto, type ParametrosPago } from '@/lib/cotizador/pagoExterno';
import type { FormaPago, Linea, Moneda } from '@/lib/cotizador/tipos';
import { retencionLegal } from '@/lib/manoObra';
import { PARAMETROS_VIGENTES } from '@/lib/remuneraciones';
import { manoObraService } from '@/services/manoObra';
import { remuneracionesService } from '@/services/remuneraciones';
import { formatCLP } from '@/utils';
import tp from './TarjetaPartida.module.css';

// La retención y los valores legales se piden una sola vez, aunque haya muchas líneas.
let pedido: Promise<ParametrosPago> | null = null;
const legal = (): ParametrosPago => ({ retencionPct: retencionLegal(new Date().getFullYear()), parametros: PARAMETROS_VIGENTES });
const pedir = () => (pedido ||= Promise.all([manoObraService.retencion().catch(() => null), remuneracionesService.parametros().catch(() => null)])
  .then(([r, x]) => { const l = legal(); return { retencionPct: r ?? l.retencionPct, parametros: x?.p ?? l.parametros }; }));

export default function PagoExterno({ l, moneda, valorUf, editable, onCambiar, onCosto }: {
  l: Linea; moneda: Moneda; valorUf?: number | null; editable: boolean;
  onCambiar: (patch: Partial<Linea>) => void; onCosto: (costo: number) => void;
}) {
  const [par, setPar] = useState<ParametrosPago>(legal);
  useEffect(() => { let vivo = true; pedir().then(x => { if (vivo) setPar(x); }); return () => { vivo = false; }; }, []);
  const forma = l.pago?.forma || null;
  const cantidad = Number(l.cantidad) || 0;
  const dias = diasDePago(l);
  const total = (l.costo || 0) * cantidad * (moneda === 'UF' ? Number(valorUf) || 0 : 1);
  const r = useMemo(() => (forma ? pagoDesdeCosto(forma, total, dias, par) : null), [forma, total, dias, par]);
  const pct = String(par.retencionPct).replace('.', ',');
  return (
    <>
      <select value={forma || ''} disabled={!editable} aria-label="Cómo se le paga" className={`input ${tp.recursoSelect}`}
        onChange={e => onCambiar({ pago: e.target.value ? { ...l.pago, forma: e.target.value as FormaPago } : null })}>
        <option value="">¿Cómo se le paga?</option>
        <option value="honorarios">Boleta de honorarios</option>
        <option value="contrato">Contrato por día</option>
        <option value="factura">Factura</option>
      </select>
      {forma && r && <>
        <label className={tp.pagoCampo}><span>Días</span>
          <NumeroInput className="input" min={0} decimales={1} disabled={!editable} value={dias} ariaLabel="Días que se le pagan"
            onChange={v => onCambiar({ pago: { forma, dias: v > 0 ? v : null } })} /></label>
        <label className={`${tp.pagoCampo} ${tp.pagoMonto}`}><span>{forma === 'factura' ? 'Cobra por día' : 'Recibe por día'}</span>
          <NumeroInput className="input" prefijo="$" min={0} decimales={0} disabled={!editable || !(cantidad > 0)} value={r.porDia}
            ariaLabel="Líquido por día" title="Si lo cambias, el costo y el precio de la línea se recalculan"
            onChange={v => { if (v > 0) onCosto(aMoneda(costoDePago(forma, v, dias, par) / cantidad, moneda, valorUf, true)); }} /></label>
        <p className={tp.pagoNota}>
          {total > 0 ? <>
            Le pagas <b>{formatCLP(r.recibe)}</b>{forma === 'factura' ? ' más IVA' : ' líquidos'}
            {forma === 'honorarios' ? ` y ${formatCLP(r.aparte)} de retención al SII (${pct} %)` : forma === 'contrato' ? ` y ${formatCLP(r.aparte)} en cotizaciones, aportes y vacaciones (estimado)` : ''}.
            {forma !== 'factura' && ` Te cuesta ${formatCLP(total)}.`}
            {r.bajoMinimo && <span className={tp.pagoAviso}> Queda bajo el sueldo mínimo: súbele el pago.</span>}
          </> : 'Escribe cuánto recibe por día y se calcula el costo.'}
        </p>
      </>}
    </>
  );
}
