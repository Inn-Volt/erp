'use client';

/**
 * Los datos de la factura al rendir un gasto (fase 45): proveedor, RUT, N° y, si hay, lo exento o el
 * impuesto específico. El neto y el IVA salen del total (o de lo que leyó la IA).
 */

import NumeroInput from '@/components/NumeroInput';
import type { FacturaGasto } from '@/lib/facturaGasto';
import { avisoRut, formatearRut } from '@/lib/rut';
import { INNVOLT_INFO } from '@/types';
import { formatCLP } from '@/utils';

export default function DatosFactura({ factura, otros, combustible, deIA, onCambio, onOtros }: {
  factura: FacturaGasto;
  /** Lo exento u otro impuesto. */
  otros: number;
  /** Es bencina: trae impuesto específico y su IVA no siempre se recupera. */
  combustible: boolean;
  /** Lo leyó la IA: va en amarillo para revisarlo. */
  deIA: boolean;
  onCambio: (p: Partial<FacturaGasto>) => void; onOtros: (v: number) => void;
}) {
  const lbl = { display: 'block', marginBottom: 6 } as const;
  const nota = { margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--muted)' } as const;
  const leido = (v: string) => (deIA && v ? { background: 'var(--y-soft)' } : undefined);
  const malRut = avisoRut(factura.rut);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '0.75rem', borderRadius: 10, border: '1px solid var(--border2)' }}>
      <p style={nota}>Tiene que decir <b style={{ color: 'var(--text)' }}>{INNVOLT_INFO.nombre} · {INNVOLT_INFO.rut}</b>.</p>
      <div><label className="label-muted" style={lbl}>Proveedor *</label>
        <input aria-label="Proveedor" className="input" style={leido(factura.proveedor)} value={factura.proveedor} onChange={e => onCambio({ proveedor: e.target.value })} placeholder="Quién te dio la factura" /></div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div><label className="label-muted" style={lbl}>RUT del proveedor *</label>
          <input aria-label="RUT del proveedor" className="input" style={leido(factura.rut)} value={factura.rut} onChange={e => onCambio({ rut: e.target.value })}
            onBlur={() => factura.rut && onCambio({ rut: formatearRut(factura.rut) })} placeholder="76.123.456-0" /></div>
        <div><label className="label-muted" style={lbl}>N° de factura *</label>
          <input aria-label="N° de factura" className="input" inputMode="numeric" style={leido(factura.folio)} value={factura.folio} onChange={e => onCambio({ folio: e.target.value })} /></div>
      </div>
      {malRut && <p style={{ ...nota, color: 'var(--danger)' }}>{malRut}</p>}
      <div><label className="label-muted" style={lbl}>{combustible ? 'Impuesto específico (si aparece)' : 'Exento u otro impuesto (si aparece)'}</label>
        <NumeroInput ariaLabel="Exento u otro impuesto" className="input" prefijo="$" value={otros} onChange={onOtros} /></div>
      <p style={nota}>Neto <b style={{ color: 'var(--text)' }}>{formatCLP(factura.neto)}</b> · IVA <b style={{ color: 'var(--text)' }}>{formatCLP(factura.iva)}</b>. Se anota sola en Compras: no la ingreses otra vez.</p>
      {combustible && <p style={nota}>El IVA de la bencina de un auto no se recupera; el de una camioneta de trabajo, sí. Confírmalo con el contador.</p>}
    </div>
  );
}
