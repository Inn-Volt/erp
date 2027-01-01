'use client';

/**
 * En una línea de mano de obra hecha por alguien de afuera: cómo se le paga (boleta, contrato por día o factura)
 * y cuánto recibe por día con lo que cuesta la línea. Si se escribe otro pago, cambia el costo de la línea
 * (y su precio, con la misma utilidad). Interno: no sale en el PDF. Las cuentas: lib/cotizador/pagoExterno.ts.
 */

import { useMemo } from 'react';
import NumeroInput from '@/components/NumeroInput';
import { aMoneda } from '@/lib/cotizador/calculo';
import { costoDePago, diasDePago, pagoDesdeCosto } from '@/lib/cotizador/pagoExterno';
import type { FormaPago, Linea, Moneda } from '@/lib/cotizador/tipos';
import { useParametrosPago } from '@/hooks/useParametrosPago';
import { formatCLP } from '@/utils';
import tp from './TarjetaPartida.module.css';

export default function PagoExterno({ l, moneda, valorUf, editable, onCambiar, onCosto }: {
  l: Linea; moneda: Moneda; valorUf?: number | null; editable: boolean;
  onCambiar: (patch: Partial<Linea>) => void; onCosto: (costo: number) => void;
}) {
  const par = useParametrosPago();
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
