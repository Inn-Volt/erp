'use client';

/**
 * Facturar un trabajo (fase 36): lo cobrado sin factura, por adelantado, o una nota de crédito de un
 * documento ya emitido. Dos caminos:
 * - Con OpenFactura configurado (la boleta no): se emite desde aquí y queda anotada sola.
 * - En el portal del SII: los datos listos para copiar (receptor, detalle, montos, referencias) y,
 *   ya emitida, se sube el PDF que dio el SII: de ahí salen el N°, la fecha y los montos (también se
 *   puede escribir el N° a mano, sin PDF).
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, CheckCircle2, Copy, ExternalLink, Info, Loader2, Receipt, Save } from 'lucide-react';
import { Modal } from '@/components/cotizador/ui';
import NumeroInput from '@/components/NumeroInput';
import { confirmar } from '@/components/Dialogos';
import { estadoDTE } from '@/components/facturacion/FacturaElectronica';
import { enlaceCliente } from '@/lib/enlaces';
import { rutSII } from '@/lib/dte';
import { rutValido } from '@/lib/rut';
import {
  COD_REF, facturadoDe, folioValido, montosDocumento, restanteDe, textoDocumento, tipoSugerido, TIPOS_DOC, TIPOS_VENTA,
  type CodRef, type TipoDoc,
} from '@/lib/facturacion';
import { revisarFactura, type FacturaLeida } from '@/lib/leerFacturaSII';
import { leerFacturaPdf } from '@/services/leerFacturaPdf';
import { documentosService, type DocumentoVenta, type TrabajoFactura } from '@/services/documentosVenta';
import { useToast } from '@/hooks/useToast';
import { fechaLocal, formatCLP, formatDate } from '@/utils';
import s from './Facturacion.module.css';

const SII_FACTURA = 'https://www.sii.cl/servicios_online/1039-.html';
const SII_BOLETA = 'https://www.sii.cl/';
const AYUDA_TIPO: Record<TipoDoc, string> = {
  33: 'A una empresa (o a quien la pida), con RUT y giro.',
  39: 'A una persona: el precio ya incluye el IVA.',
  34: 'Solo si el trabajo no lleva IVA.',
  61: 'Anula o corrige un documento ya emitido.',
};
const RUTA_SII: Record<TipoDoc, string> = {
  33: 'Factura electrónica → Sistema de facturación gratuito del SII → Emitir documento → Factura electrónica.',
  34: 'Factura electrónica → Sistema de facturación gratuito del SII → Emitir documento → Factura no afecta o exenta electrónica.',
  61: 'Factura electrónica → Sistema de facturación gratuito del SII → Emitir documento → Nota de crédito electrónica.',
  39: 'Boleta de ventas y servicios electrónica → Sistema de emisión de boletas electrónicas (o la app e-Boleta).',
};
const digitos = (v: number) => String(Math.round(v));

function Copiable({ rotulo, valor, copia }: { rotulo: string; valor: string | null | undefined; copia?: string }) {
  const { success, error: toastError } = useToast();
  if (!valor) return null;
  const copiar = async () => {
    try { await navigator.clipboard.writeText(copia ?? valor); success(`${rotulo}: copiado`); }
    catch { toastError('No se pudo copiar: selecciónalo y cópialo a mano'); }
  };
  return (
    <div className={s.copiable}>
      <span className={s.rotulo}>{rotulo}</span>
      <span className={s.valor}>{valor}</span>
      <button type="button" className="btn btn-ghost btn-xs" onClick={copiar} aria-label={`Copiar ${rotulo}`} title="Copiar"><Copy size={13} /></button>
    </div>
  );
}

export default function EmitirDocumento({ cotId, monto: montoInicial, pendiente, referencia, onCerrar, onListo }: {
  cotId: string;
  /** Lo que se propone facturar (lo cobrado sin factura). En una nota de crédito no se usa. */
  monto: number;
  /** Lo cobrado sin factura del trabajo: si se factura más, se avisa que se adelanta el IVA. */
  pendiente?: number;
  /** La factura o boleta que corrige (nota de crédito). */
  referencia?: DocumentoVenta | null;
  onCerrar: () => void; onListo: () => void;
}) {
  const { success, warning, error: toastError } = useToast();
  const [t, setT] = useState<TrabajoFactura | null>(null);
  const [docs, setDocs] = useState<DocumentoVenta[] | null>(null);
  const [conOpenFactura, setConOpenFactura] = useState(false);
  const [tipo, setTipo] = useState<TipoDoc>(referencia ? 61 : 33);
  const [monto, setMonto] = useState(Math.max(Math.round(montoInicial), 0));
  const [codRef, setCodRef] = useState<CodRef>(1);
  const [razon, setRazon] = useState('');
  const [texto, setTexto] = useState<{ nombre: string; descripcion: string } | null>(null);
  const [oc, setOc] = useState('');
  const [hes, setHes] = useState('');
  const [paso, setPaso] = useState<'datos' | 'sii'>('datos');
  const [folio, setFolio] = useState('');
  const [fecha, setFecha] = useState(fechaLocal());
  const [pdf, setPdf] = useState<File | null>(null);
  // Lo que dice el PDF: «vacio» = no trae texto (una foto o una hoja escaneada).
  const [lectura, setLectura] = useState<FacturaLeida | 'leyendo' | 'vacio' | null>(null);
  const [empresas, setEmpresas] = useState<string[]>([]);
  const turno = useRef(0);
  const [ocupado, setOcupado] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  // Un solo id por documento: si se reintenta la emisión, OpenFactura no emite dos veces.
  const idEmision = useRef(crypto.randomUUID());

  useEffect(() => {
    let vivo = true;
    Promise.all([documentosService.trabajo(cotId), documentosService.deTrabajo(cotId), estadoDTE()])
      .then(([tt, dd, e]) => {
        if (!vivo) return;
        setT(tt); setDocs(dd); setConOpenFactura(!!e.configurado);
        if (!referencia && tt) setTipo(tipoSugerido(tt.clientes, tt));
      })
      .catch(e => { if (vivo) setFalla(e instanceof Error ? e.message : 'No se pudo cargar el trabajo'); });
    return () => { vivo = false; };
  }, [cotId, referencia]);

  useEffect(() => { documentosService.rutsEmpresa().then(setEmpresas).catch(() => {}); }, []);

  const elegirPdf = async (f: File | null) => {
    const n = ++turno.current;
    // Lo que puso el PDF anterior no se queda pegado.
    if (lectura && typeof lectura === 'object' && folio === lectura.folio) { setFolio(''); setFecha(fechaLocal()); }
    setPdf(f); setLectura(null);
    if (!f) return;
    if (f.type !== 'application/pdf') { setLectura('vacio'); return; }
    setLectura('leyendo');
    const l = await leerFacturaPdf(f).catch(() => null);
    if (n !== turno.current) return;   // ya se eligió otro archivo
    setLectura(l ?? 'vacio');
    if (!l || revisarFactura(l, { tipo, total: montos.total, clienteRut: t?.clientes?.rut, empresas }).error) return;
    if (l.folio) setFolio(l.folio);
    if (l.fecha && l.fecha <= fechaLocal()) setFecha(l.fecha);
  };

  const restante = referencia && docs ? restanteDe(referencia, docs) : 0;
  const montoDoc = referencia && codRef === 1 ? restante : monto;
  const montos = useMemo(() => montosDocumento(tipo, montoDoc, t, referencia), [tipo, montoDoc, t, referencia]);
  const folioIV = t ? `IV-${String(t.folio).padStart(4, '0')}` : '';
  const sugerido = useMemo(() => {
    if (!t || !docs) return { nombre: '', descripcion: '' };
    if (referencia) {
      const nombre = `${COD_REF[codRef]}: ${TIPOS_DOC[referencia.tipo].corto.toLowerCase()} N° ${referencia.folio}`;
      return { nombre, descripcion: `${folioIV}${t.titulo ? ` «${t.titulo}»` : ''}. ${razon.trim()}`.trim() };
    }
    return textoDocumento({ folio: folioIV, titulo: t.titulo, totalContrato: Number(t.total_clp ?? t.total ?? 0), monto: montoDoc, anteriores: docs });
  }, [t, docs, referencia, codRef, razon, folioIV, montoDoc]);
  const { nombre, descripcion } = texto ?? sugerido;

  if (!t || !docs) {
    return (
      <Modal titulo="Facturar" onCerrar={onCerrar}>
        {falla ? <p style={{ margin: 0, color: 'var(--danger)' }}>{falla}</p> : <div className="skeleton" style={{ height: 160 }} />}
      </Modal>
    );
  }

  const c = t.clientes;
  const conReceptor = tipo !== 39;
  const faltanCliente = conReceptor ? [
    !rutValido(c?.rut) && 'RUT', !c?.giro?.trim() && 'giro', !c?.direccion?.trim() && 'dirección', !c?.comuna?.trim() && 'comuna',
  ].filter(Boolean) as string[] : [];
  const conVenta = !referencia && (t.partidas || []).some(p => p.tipo === 'venta');
  // Lo que falta para facturar el trabajo entero (hay clientes que piden una sola factura).
  const todo = referencia ? 0 : Math.max(Math.round(Number(t.total_clp ?? t.total ?? 0)) - facturadoDe(docs), 0);
  const adelanta = !referencia && pendiente !== undefined && montoDoc > pendiente ? montoDoc - pendiente : 0;
  const automatico = conOpenFactura && tipo !== 39;
  const error = montoDoc <= 0 ? 'El monto tiene que ser mayor a cero.'
    : referencia && montoDoc > restante ? `La nota de crédito no puede pasar de ${formatCLP(restante)} (lo que queda del documento).`
    : !nombre.trim() ? 'Escribe qué dice el documento.' : null;

  // Con el PDF leído mandan sus montos: es lo que quedó en el SII.
  const leida = lectura && typeof lectura === 'object' ? lectura : null;
  const revision = leida ? revisarFactura(leida, { tipo, total: montos.total, clienteRut: c?.rut, empresas }) : null;
  const aAnotar = leida?.montos ?? (leida?.total ? montosDocumento(tipo, leida.total, t, referencia) : montos);

  const referencias = { oc: (tipo === 33 || tipo === 34) && oc.trim() ? oc.trim() : null, hes: (tipo === 33 || tipo === 34) && hes.trim() ? hes.trim() : null };
  const emitirAqui = async () => {
    if (error) { toastError(error); return; }
    const que = TIPOS_DOC[tipo].nombre.toLowerCase();
    if (!(await confirmar(`¿Emitir la ${que} por ${formatCLP(montoDoc)} ante el SII? No se puede deshacer: se corrige con una nota de crédito.`))) return;
    setOcupado(true);
    try {
      const r = await documentosService.emitir({
        id: idEmision.current, cotizacion_id: t.id, tipo: tipo as 33 | 34 | 61, monto: montoDoc, nombre: nombre.trim(), descripcion: descripcion.trim(),
        ...referencias, referencia_id: referencia?.id ?? null, cod_ref: referencia ? codRef : null, razon: razon.trim() || null,
      });
      if (r.aviso) warning(r.aviso); else success(`${TIPOS_DOC[tipo].corto} N° ${r.folio} emitida`);
      onListo();
    } catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo emitir'); }
    finally { setOcupado(false); }
  };
  const anotar = async () => {
    if (error) { toastError(error); return; }
    if (!folioValido(folio)) { toastError('Escribe el N° que dio el SII (solo números).'); return; }
    if (!fecha || fecha > fechaLocal()) { toastError('La fecha no puede ser futura.'); return; }
    if (lectura === 'leyendo') return;
    if (revision?.error) { toastError(revision.error); return; }
    if (referencia && aAnotar.total > restante) { toastError(`La nota de crédito no puede pasar de ${formatCLP(restante)} (lo que queda del documento).`); return; }
    if (revision?.otroMonto && !(await confirmar(`El PDF dice ${formatCLP(aAnotar.total)} y aquí ibas a facturar ${formatCLP(montos.total)}. ¿Anotar con el monto del PDF?`))) return;
    setOcupado(true);
    try {
      const pdf_path = pdf ? await documentosService.subirPdf(pdf) : null;
      await documentosService.anotar({
        cotizacion_id: t.id, tipo, folio: folio.trim(), fecha, ...aAnotar, glosa: nombre.trim(),
        referencia_id: referencia?.id ?? null, cod_ref: referencia ? codRef : null, ...referencias, pdf_path,
      });
      success(`${TIPOS_DOC[tipo].corto} N° ${folio.trim()} anotada`);
      onListo();
    } catch (e) {
      const m = e instanceof Error ? e.message : (e as { message?: string } | null)?.message || '';
      toastError(/documentos_venta_folio|duplicate key/.test(m) ? `Ya hay un documento ${TIPOS_DOC[tipo].corto.toLowerCase()} con el N° ${folio.trim()}.` : m || 'No se pudo anotar');
    } finally { setOcupado(false); }
  };

  const titulo = referencia ? `Nota de crédito de la ${TIPOS_DOC[referencia.tipo].corto.toLowerCase()} N° ${referencia.folio}` : `Facturar ${folioIV}`;
  const pie = paso === 'datos' ? <>
    <button className="btn btn-ghost" onClick={onCerrar}>Cancelar</button>
    <button className={automatico ? 'btn btn-ghost' : 'btn btn-primary'} disabled={!!error} onClick={() => setPaso('sii')}>
      Emitir en el SII <ExternalLink size={13} /></button>
    {automatico && <button className="btn btn-primary" disabled={!!error || ocupado} onClick={emitirAqui}>
      {ocupado ? <Loader2 size={14} className="iv-spin" /> : <Receipt size={14} />} Emitir con OpenFactura</button>}
  </> : <>
    <button className="btn btn-ghost" onClick={() => setPaso('datos')}><ArrowLeft size={14} /> Volver</button>
    <button className="btn btn-primary" disabled={ocupado || lectura === 'leyendo' || !!revision?.error} onClick={anotar}>{ocupado ? <Loader2 size={14} className="iv-spin" /> : <Save size={14} />} Anotar</button>
  </>;

  return (
    <Modal titulo={titulo} onCerrar={onCerrar} ancho={620} pie={pie}>
      <p style={{ margin: 0, fontSize: 'var(--fs-md)', color: 'var(--muted)' }}>
        {t.titulo || 'Trabajo'} · {c?.empresa || c?.nombre_cliente || 'Sin cliente'}</p>

      {paso === 'datos' ? <>
        {referencia ? (
          <div className={s.tipos} role="group" aria-label="Qué hace la nota de crédito">
            {([1, 3] as CodRef[]).map(k => (
              <button key={k} type="button" className={s.tipo} aria-pressed={codRef === k} onClick={() => setCodRef(k)}>
                {COD_REF[k]}<small>{k === 1 ? `Deja en cero los ${formatCLP(restante)} que quedan (por ejemplo, un RUT equivocado).` : 'Baja el monto: un descuento o un error en el precio.'}</small></button>
            ))}
          </div>
        ) : (
          <div className={s.tipos} role="group" aria-label="Documento">
            {TIPOS_VENTA.map(k => (
              <button key={k} type="button" className={s.tipo} aria-pressed={tipo === k} onClick={() => setTipo(k)}>
                {TIPOS_DOC[k].corto}<small>{AYUDA_TIPO[k]}</small></button>
            ))}
          </div>
        )}

        <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <span className="label-muted">{referencia ? 'Monto de la nota de crédito (con IVA)' : tipo === 34 ? 'Monto' : 'Monto con IVA'}</span>
          {referencia && codRef === 1
            ? <b style={{ fontSize: 'var(--fs-lg)', color: 'var(--text)' }}>{formatCLP(restante)}</b>
            : <NumeroInput className="input" value={monto} onChange={v => setMonto(Math.max(Math.round(v), 0))} />}
        </label>
        {todo > 0 && todo !== monto && <button type="button" className="btn btn-ghost btn-xs" style={{ alignSelf: 'flex-start' }} onClick={() => setMonto(todo)}>
          {docs.length ? 'Todo lo que falta' : 'Todo el trabajo'}: {formatCLP(todo)}</button>}
        <div className={s.desglose}>
          {montos.neto > 0 && <span>Neto <b>{formatCLP(montos.neto)}</b></span>}
          {montos.exento > 0 && <span>Exento <b>{formatCLP(montos.exento)}</b></span>}
          {montos.iva > 0 && <span>IVA <b>{formatCLP(montos.iva)}</b></span>}
          <span>Total <b>{formatCLP(montos.total)}</b></span>
        </div>

        {referencia && <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <span className="label-muted">Por qué (sale en la nota de crédito)</span>
          <input className="input" value={razon} maxLength={90} onChange={e => { setRazon(e.target.value); setTexto(null); }}
            placeholder={codRef === 1 ? 'RUT del cliente equivocado' : 'Descuento acordado con el cliente'} />
        </label>}

        {adelanta > 0 && (
          <div className={s.aviso} style={{ '--tono': 'var(--info)' } as React.CSSProperties}><Info size={15} aria-hidden />
            <span>Facturas {formatCLP(adelanta)} más de lo que el cliente ha pagado: el IVA de esa parte lo pagas este mes aunque todavía no te paguen.</span></div>
        )}
        {conVenta && (
          <div className={s.aviso} style={{ '--tono': 'var(--info)' } as React.CSSProperties}><Info size={15} aria-hidden />
            <span>Esta cotización incluye venta de productos: esa parte se factura al entregarlos, aunque el cliente todavía no pague.</span></div>
        )}
        {faltanCliente.length > 0 && (
          <div className={s.aviso}><AlertTriangle size={15} aria-hidden />
            <span>A la ficha del cliente le falta: {faltanCliente.join(', ')}. La factura los pide.{' '}
              {t.cliente_id && <a href={enlaceCliente(t.cliente_id)} target="_blank" rel="noreferrer">Completar la ficha</a>}
              {tipo === 33 && ' Si es una persona sin giro, emite una boleta.'}</span></div>
        )}

        <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <span className="label-muted">Lo que dice el documento</span>
          <input className="input" value={nombre} maxLength={80} onChange={e => setTexto({ nombre: e.target.value, descripcion })} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <span className="label-muted">Detalle</span>
          <textarea className="input" rows={3} value={descripcion} maxLength={1000} onChange={e => setTexto({ nombre, descripcion: e.target.value })} />
        </label>
        {(tipo === 33 || tipo === 34) && (
          <div className={s.campos}>
            <label><span className="label-muted">Orden de compra (si la pidió)</span><input className="input" value={oc} maxLength={40} onChange={e => setOc(e.target.value)} /></label>
            <label><span className="label-muted">HES (si la pidió)</span><input className="input" value={hes} maxLength={40} onChange={e => setHes(e.target.value)} /></label>
          </div>
        )}
        {error && monto > 0 && <p style={{ margin: 0, color: 'var(--danger)', fontSize: 'var(--fs-sm)' }}>{error}</p>}
      </> : <>
        <div className={s.aviso} style={{ '--tono': 'var(--info)' } as React.CSSProperties}><Info size={15} aria-hidden />
          <span>En sii.cl → Servicios online → {RUTA_SII[tipo]} Copia estos datos y, cuando la emitas, sube abajo el PDF que te da el SII.{' '}
            <a href={tipo === 39 ? SII_BOLETA : SII_FACTURA} target="_blank" rel="noreferrer">Abrir el SII <ExternalLink size={11} /></a></span></div>

        {conReceptor && (
          <section className={s.grupo}><h3>Cliente (receptor)</h3>
            <Copiable rotulo="RUT" valor={c?.rut ? rutSII(c.rut) : null} />
            <Copiable rotulo="Razón social" valor={c?.empresa || c?.nombre_cliente} />
            <Copiable rotulo="Giro" valor={c?.giro} />
            <Copiable rotulo="Dirección" valor={c?.direccion} />
            <Copiable rotulo="Comuna" valor={c?.comuna} />
            <Copiable rotulo="Ciudad" valor={c?.ciudad} />
          </section>
        )}
        <section className={s.grupo}><h3>Detalle</h3>
          <Copiable rotulo={tipo === 39 ? 'Detalle' : 'Producto o servicio'} valor={nombre.trim()} />
          {tipo !== 39 && <Copiable rotulo="Descripción" valor={descripcion.trim()} />}
          {tipo === 39 ? <Copiable rotulo="Monto total (con IVA)" valor={formatCLP(montos.total)} copia={digitos(montos.total)} /> : <>
            {montos.neto > 0 && <Copiable rotulo="Precio (neto, cantidad 1)" valor={formatCLP(montos.neto)} copia={digitos(montos.neto)} />}
            {montos.exento > 0 && <Copiable rotulo={montos.neto > 0 ? 'Otra línea, exenta' : 'Precio (exento, cantidad 1)'} valor={formatCLP(montos.exento)} copia={digitos(montos.exento)} />}
          </>}
        </section>
        {(referencia || referencias.oc || referencias.hes) && (
          <section className={s.grupo}><h3>Referencias</h3>
            {referencia && <>
              <Copiable rotulo="Documento" valor={`${TIPOS_DOC[referencia.tipo].nombre} N° ${referencia.folio} del ${formatDate(referencia.fecha)}`} copia={referencia.folio} />
              <Copiable rotulo="Código" valor={codRef === 1 ? 'Anula documento de referencia' : 'Corrige montos'} />
              <Copiable rotulo="Razón" valor={razon.trim() || COD_REF[codRef]} />
            </>}
            <Copiable rotulo="Orden de compra (801)" valor={referencias.oc} />
            <Copiable rotulo="HES" valor={referencias.hes} />
          </section>
        )}
        <p className={s.desglose} style={{ margin: 0 }}>
          El SII debería mostrar:{montos.neto > 0 && <span>neto <b>{formatCLP(montos.neto)}</b></span>}
          {montos.exento > 0 && <span>exento <b>{formatCLP(montos.exento)}</b></span>}
          {montos.iva > 0 && <span>IVA <b>{formatCLP(montos.iva)}</b></span>}<span>total <b>{formatCLP(montos.total)}</b></span>
        </p>

        <section className={s.grupo}><h3>Ya la emití: anotar</h3>
          <div className={s.anotar}>
            <label className={s.pdf}><span className="label-muted">PDF que te dio el SII (rellena lo de abajo)</span>
              <input className="input" type="file" accept="application/pdf,image/*" onChange={e => elegirPdf(e.target.files?.[0] || null)} /></label>
            <div role="status">
              {lectura === 'leyendo' && <span className={s.desglose}><Loader2 size={14} className="iv-spin" /> Leyendo el PDF…</span>}
              {lectura === 'vacio' && <div className={s.aviso}><AlertTriangle size={15} aria-hidden />
                <span>Este archivo no trae texto que leer. Se adjunta igual: escribe el N° y la fecha.</span></div>}
              {revision?.error && <div className={s.aviso} style={{ '--tono': 'var(--danger)' } as React.CSSProperties}><AlertTriangle size={15} aria-hidden />
                <span>{revision.error}</span></div>}
              {revision && !revision.error && (revision.avisos.length > 0 || revision.otroMonto) && <div className={s.aviso}><AlertTriangle size={15} aria-hidden />
                <span>{[revision.otroMonto && `El PDF dice ${formatCLP(aAnotar.total)} y aquí ibas a facturar ${formatCLP(montos.total)}.`, ...revision.avisos].filter(Boolean).join(' ')}</span></div>}
              {revision && !revision.error && !revision.avisos.length && !revision.otroMonto && (
                <div className={s.aviso} style={{ '--tono': 'var(--success)' } as React.CSSProperties}><CheckCircle2 size={15} aria-hidden />
                  <span>Leído y calza con el trabajo: total {formatCLP(aAnotar.total)}. Revisa y aprieta «Anotar».</span></div>)}
            </div>
            <div className={s.campos}>
              <label><span className="label-muted">N° que dio el SII</span>
                <input className="input" inputMode="numeric" value={folio} onChange={e => setFolio(e.target.value.replace(/\D/g, ''))} /></label>
              <label><span className="label-muted">Fecha</span>
                <input className="input" type="date" value={fecha} max={fechaLocal()} onChange={e => setFecha(e.target.value)} /></label>
            </div>
          </div>
        </section>
      </>}
    </Modal>
  );
}
