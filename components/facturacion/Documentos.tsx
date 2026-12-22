'use client';

/**
 * Finanzas → Cobranza → «Documentos» (fase 36): las facturas, boletas y notas de crédito emitidas,
 * mes a mes, con lo que suman. En cada una: su PDF, la nota de crédito para anularla o corregirla y,
 * si se anotó a mano, corregir su N° o fecha o borrar la anotación (lo emitido no se borra del SII).
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, FileMinus2, FileText, Loader2, Paperclip, Pencil, Save, Trash2 } from 'lucide-react';
import FaltaSQL from '@/components/FaltaSQL';
import { Modal } from '@/components/cotizador/ui';
import { confirmar } from '@/components/Dialogos';
import { Chip, Cifra, Cifras, Datos, Fila, Vacio } from '@/components/Piezas';
import { enlaceTrabajo } from '@/lib/enlaces';
import { COD_REF, facturadoDe, folioValido, restanteDe, signoDoc, TIPOS_DOC } from '@/lib/facturacion';
import { finDeMes, mesDe, moverMes, nombreMes } from '@/lib/meses';
import { formatearRut } from '@/lib/rut';
import { abrirVentana } from '@/lib/abrirVentana';
import { documentosService, faltaFase36, type DocumentoVenta, type OrigenDoc } from '@/services/documentosVenta';
import { usePermisos } from '@/hooks/usePermisos';
import { useToast } from '@/hooks/useToast';
import { fechaLocal, formatCLP, formatDate } from '@/utils';
import EmitirDocumento from './EmitirDocumento';
import s from './Facturacion.module.css';

const ORIGEN: Record<OrigenDoc, string> = { sii: 'Emitido en el SII y anotado aquí', openfactura: 'Emitido con OpenFactura', anterior: 'Anotado antes en «Por facturar»' };
const iv = (d: DocumentoVenta) => (d.cotizaciones ? `IV-${String(d.cotizaciones.folio).padStart(4, '0')}` : '');

function Ficha({ d, puedeGestionar, onCerrar, onCambio, onNotaCredito }: {
  d: DocumentoVenta; puedeGestionar: boolean; onCerrar: () => void; onCambio: () => void; onNotaCredito: () => void;
}) {
  const { success, error: toastError } = useToast();
  const [delTrabajo, setDelTrabajo] = useState<DocumentoVenta[] | null>(null);
  const [editando, setEditando] = useState(false);
  const [folio, setFolio] = useState(d.folio);
  const [fecha, setFecha] = useState(d.fecha);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    if (!d.cotizacion_id) { setDelTrabajo([d]); return; }
    documentosService.deTrabajo(d.cotizacion_id).then(setDelTrabajo).catch(() => setDelTrabajo([d]));
  }, [d]);

  const notas = (delTrabajo || []).filter(x => x.referencia_id === d.id);
  const corrige = d.referencia_id ? (delTrabajo || []).find(x => x.id === d.referencia_id) : null;
  const restante = delTrabajo ? restanteDe(d, delTrabajo) : 0;
  const aMano = d.origen === 'sii';
  const hacer = async (f: () => Promise<void>, ok: string) => {
    setOcupado(true);
    try { await f(); success(ok); onCambio(); }
    catch (e) { toastError(e instanceof Error ? e.message : (e as { message?: string } | null)?.message || 'No se pudo guardar'); }
    finally { setOcupado(false); }
  };
  const verPdf = async () => {
    const url = d.pdf_path ? await documentosService.urlPdf(d.pdf_path) : null;
    if (url) abrirVentana(url); else toastError('No se pudo abrir el PDF');
  };
  const adjuntar = (f: File | undefined) => f && hacer(async () => { await documentosService.corregir(d.id, { pdf_path: await documentosService.subirPdf(f) }); }, 'PDF adjuntado');
  const guardar = () => {
    if (!folioValido(folio)) { toastError('El N° son solo números (el folio que dio el SII).'); return; }
    hacer(() => documentosService.corregir(d.id, { folio: folio.trim(), fecha }), 'Corregido');
  };
  const borrar = async () => {
    if (!(await confirmar(`¿Borrar la anotación de la ${TIPOS_DOC[d.tipo].corto.toLowerCase()} N° ${d.folio}? Solo se borra de la app: si el documento existe en el SII, no se borra así, se anula con una nota de crédito.`))) return;
    hacer(() => documentosService.borrar(d), 'Anotación borrada');
  };

  return (
    <Modal titulo={`${TIPOS_DOC[d.tipo].corto} N° ${d.folio}`} onCerrar={onCerrar} ancho={560} pie={puedeGestionar ? <>
      {aMano && !notas.length && <button className="btn btn-ghost" disabled={ocupado} onClick={borrar}><Trash2 size={14} /> Borrar la anotación</button>}
      {aMano && !editando && <button className="btn btn-ghost" onClick={() => setEditando(true)}><Pencil size={14} /> Corregir N° o fecha</button>}
      {d.tipo !== 61 && restante > 0 && d.cotizacion_id && <button className="btn btn-primary" onClick={onNotaCredito}><FileMinus2 size={14} /> Nota de crédito</button>}
    </> : undefined}>
      <Datos filas={[
        ['Documento', TIPOS_DOC[d.tipo].nombre],
        ['Fecha', formatDate(d.fecha)],
        ['Cliente', [d.clientes?.nombre_cliente, d.clientes?.rut ? formatearRut(d.clientes.rut) : ''].filter(Boolean).join(' · ')],
        ['Trabajo', d.cotizacion_id ? <Link href={enlaceTrabajo(d.cotizacion_id, 'cobranza')}>{iv(d)} {d.cotizaciones?.titulo || ''}</Link> : null],
        ['Dice', d.glosa],
        ['Neto', d.neto ? formatCLP(d.neto) : null],
        ['Exento', d.exento ? formatCLP(d.exento) : null],
        ['IVA', d.iva ? formatCLP(d.iva) : null],
        ['Total', <b key="t">{formatCLP(d.total)}</b>],
        ['Orden de compra', d.oc],
        ['HES', d.hes],
        ['Corrige', corrige ? `${COD_REF[d.cod_ref || 1]}: ${TIPOS_DOC[corrige.tipo].corto.toLowerCase()} N° ${corrige.folio}` : null],
        ['Notas de crédito', notas.length ? notas.map(x => `N° ${x.folio} (${formatCLP(x.total)})`).join(', ') : null],
        ['Origen', ORIGEN[d.origen]],
      ]} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {d.pdf_path && <button className="btn btn-ghost btn-sm" onClick={verPdf}><FileText size={13} /> Ver el PDF</button>}
        {!d.pdf_path && aMano && puedeGestionar && (
          <label className="btn btn-ghost btn-sm">{ocupado ? <Loader2 size={13} className="iv-spin" /> : <Paperclip size={13} />} Adjuntar el PDF
            <input type="file" accept="application/pdf,image/*" hidden onChange={e => adjuntar(e.target.files?.[0])} /></label>
        )}
      </div>
      {editando && (
        <div className={s.campos}>
          <label><span className="label-muted">N°</span><input className="input" inputMode="numeric" value={folio} onChange={e => setFolio(e.target.value.replace(/\D/g, ''))} /></label>
          <label><span className="label-muted">Fecha</span><input className="input" type="date" value={fecha} max={fechaLocal()} onChange={e => setFecha(e.target.value)} /></label>
          <button className="btn btn-primary btn-sm" style={{ alignSelf: 'end' }} disabled={ocupado} onClick={guardar}><Save size={13} /> Guardar</button>
        </div>
      )}
    </Modal>
  );
}

export default function Documentos({ onCambio }: { onCambio?: () => void }) {
  const { puede } = usePermisos();
  const { error: toastError } = useToast();
  const [mes, setMes] = useState(mesDe(fechaLocal()));
  const [docs, setDocs] = useState<DocumentoVenta[] | null>(null);
  const [falta, setFalta] = useState(false);
  const [abierto, setAbierto] = useState<DocumentoVenta | null>(null);
  const [notaDe, setNotaDe] = useState<DocumentoVenta | null>(null);

  const cargar = useCallback(async () => {
    try { setDocs(await documentosService.listar({ desde: `${mes}-01`, hasta: finDeMes(mes) })); }
    catch (e) {
      if (faltaFase36(e)) setFalta(true);
      else { toastError(e instanceof Error ? e.message : 'No se pudieron cargar los documentos'); setDocs([]); }
    }
  }, [mes, toastError]);
  useEffect(() => { cargar(); }, [cargar]);

  if (falta) return <FaltaSQL archivo="supabase_fase36_facturacion.sql" />;
  const lista = docs || [];
  const suma = (k: 'neto' | 'exento' | 'iva') => lista.reduce((t, d) => t + signoDoc(d.tipo) * d[k], 0);
  const cambio = () => { setAbierto(null); setNotaDe(null); cargar(); onCambio?.(); };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {abierto && <Ficha d={abierto} puedeGestionar={puede('facturacion.gestionar')} onCerrar={() => setAbierto(null)} onCambio={cambio}
        onNotaCredito={() => { setNotaDe(abierto); setAbierto(null); }} />}
      {notaDe?.cotizacion_id && <EmitirDocumento cotId={notaDe.cotizacion_id} monto={0} referencia={notaDe} onCerrar={() => setNotaDe(null)} onListo={cambio} />}

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <button className="btn btn-ghost btn-sm" onClick={() => setMes(m => moverMes(m, -1))} aria-label="Mes anterior"><ChevronLeft size={15} /></button>
        <input className="input" type="month" value={mes} onChange={e => e.target.value && setMes(e.target.value)} style={{ width: 205 }} aria-label="Mes" />
        <button className="btn btn-ghost btn-sm" onClick={() => setMes(m => moverMes(m, 1))} aria-label="Mes siguiente" disabled={mes >= mesDe(fechaLocal())}><ChevronRight size={15} /></button>
        <b style={{ color: 'var(--text)', textTransform: 'capitalize' }}>{nombreMes(mes)}</b>
      </div>

      <Cifras>
        <Cifra titulo="Ventas netas" valor={formatCLP(suma('neto') + suma('exento'))} detalle={`${lista.length} documento${lista.length === 1 ? '' : 's'}`} />
        <Cifra titulo="IVA (débito)" valor={formatCLP(suma('iva'))} />
        <Cifra titulo="Total facturado" valor={formatCLP(facturadoDe(lista))} />
      </Cifras>

      <section className="panel-y">
        {!docs ? <div style={{ padding: '1.2rem' }}><div className="skeleton" style={{ height: 120 }} /></div>
          : lista.length === 0 ? <Vacio icono={FileText} titulo={`Sin documentos en ${nombreMes(mes)}`}>Las facturas y boletas que emitas o anotes aparecen aquí.</Vacio>
          : lista.map(d => (
            <Fila key={d.id} onClick={() => setAbierto(d)} folio={`N° ${d.folio}`}
              titulo={`${TIPOS_DOC[d.tipo].corto} · ${d.clientes?.nombre_cliente || 'Sin cliente'}`}
              detalle={[formatDate(d.fecha), iv(d), d.glosa].filter(Boolean).join(' · ')}
              lado={<><b style={{ color: d.tipo === 61 ? 'var(--danger)' : undefined }}>{formatCLP(signoDoc(d.tipo) * d.total)}</b>
                {d.tipo === 61 && <Chip color="var(--danger)">Nota de crédito</Chip>}</>} />
          ))}
      </section>
    </div>
  );
}
