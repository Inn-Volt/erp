'use client';

/**
 * La facturación de un trabajo (fase 36), en su cuenta: cuánto de lo cobrado ya tiene factura o
 * boleta, lo que falta facturar (y si viene de un mes anterior) y cada documento emitido. Desde aquí
 * se factura lo cobrado o, si el cliente lo pide, por adelantado.
 */

import { useEffect, useState } from 'react';
import { FileText, Receipt } from 'lucide-react';
import { Chip } from '@/components/Piezas';
import { estadoFacturacion, signoDoc, TIPOS_DOC } from '@/lib/facturacion';
import { mesDe } from '@/lib/meses';
import { abrirVentana } from '@/lib/abrirVentana';
import { documentosService, type DocumentoVenta } from '@/services/documentosVenta';
import { useToast } from '@/hooks/useToast';
import { fechaLocal, formatCLP, formatDate } from '@/utils';
import EmitirDocumento from './EmitirDocumento';

export default function FacturacionTrabajo({ cotId, abonos, puedeEmitir }: {
  cotId: string; abonos: { fecha: string; monto: number }[]; puedeEmitir: boolean;
}) {
  const { error: toastError } = useToast();
  const [docs, setDocs] = useState<DocumentoVenta[] | null>(null);
  const [facturando, setFacturando] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let vivo = true;
    documentosService.deTrabajo(cotId).then(d => { if (vivo) setDocs(d); }).catch(() => { if (vivo) setDocs(null); });
    return () => { vivo = false; };
  }, [cotId, abonos, version]);

  if (!docs) return null;
  const e = estadoFacturacion(abonos, docs, mesDe(fechaLocal()));
  const verPdf = async (path: string) => {
    const url = await documentosService.urlPdf(path);
    if (url) abrirVentana(url); else toastError('No se pudo abrir el PDF');
  };
  const fila = { display: 'flex', gap: 8, alignItems: 'center', fontSize: 'var(--fs-md)', padding: '0.35rem 0', borderBottom: '1px solid var(--border2)', color: 'var(--text)' } as const;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {facturando && <EmitirDocumento cotId={cotId} monto={e.pendiente} pendiente={e.pendiente}
        onCerrar={() => setFacturando(false)} onListo={() => { setFacturando(false); setVersion(v => v + 1); }} />}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span className="label-muted" style={{ flex: 1 }}>Facturación</span>
        {puedeEmitir && <button className={`btn btn-sm ${e.pendiente > 0 ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFacturando(true)}>
          <Receipt size={13} /> {e.pendiente > 0 ? `Facturar ${formatCLP(e.pendiente)}` : 'Facturar por adelantado'}</button>}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
        <span>Facturado <b style={{ fontVariantNumeric: 'tabular-nums' }}>{formatCLP(e.facturado)}</b> de {formatCLP(e.cobrado)} cobrado</span>
        {e.atrasado > 0 ? <Chip color="var(--danger)">Atrasado: {formatCLP(e.atrasado)} de un mes anterior</Chip>
          : e.pendiente > 0 ? <Chip color="var(--warning)">Falta facturar {formatCLP(e.pendiente)} este mes</Chip>
          : e.adelantado > 0 ? <Chip color="var(--info)">Facturado sin pagar: {formatCLP(e.adelantado)}</Chip>
          : e.cobrado > 0 ? <Chip color="var(--success)">Al día</Chip> : null}
      </div>
      {docs.map(d => (
        <div key={d.id} style={fila}>
          <span style={{ flex: 1, minWidth: 0 }}>{TIPOS_DOC[d.tipo].corto} N° {d.folio} · {formatDate(d.fecha)}</span>
          <b style={{ fontVariantNumeric: 'tabular-nums', color: d.tipo === 61 ? 'var(--danger)' : undefined }}>{formatCLP(signoDoc(d.tipo) * d.total)}</b>
          {d.pdf_path && <button className="btn btn-ghost btn-xs" aria-label="Ver el PDF" title="Ver el PDF" onClick={() => verPdf(d.pdf_path!)}><FileText size={13} /></button>}
        </div>
      ))}
    </div>
  );
}
