'use client';

/**
 * Cotización pública para el CLIENTE (/c/<token>).
 * ─────────────────────────────────────────────────────────────────────────────
 * Sin login: el token del link es la llave. El cliente revisa la propuesta,
 * descarga el PDF y la ACEPTA (o indica por qué no) desde su celular.
 * Diseño fijo en claro (como el PDF), independiente del tema del ERP.
 */

import { planActivo, planEnPalabras } from '@/lib/cotizador/planCobro';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, XCircle, Loader2, Clock, AlertTriangle, FileText } from 'lucide-react';
import type { CotizacionPublica } from '@/types/publico';
import { MOTIVOS_PERDIDA } from '@/types';
import { formatMoneda, formatDate, formatFolio } from '@/utils';
import TextoFormato from '@/components/TextoFormato';
import { calcular, cantidadLegible, partidasConPrecio, sinCobro } from '@/lib/cotizador/calculo';
import { materialesSinCobro, NOTA_SIN_COBRO, TITULO_SIN_COBRO } from '@/lib/cotizador/herramientas';
import type { CotizacionDoc } from '@/lib/cotizador/tipos';
import FirmaPad from '@/components/FirmaPad';
import { Aviso, BarraFija, BotonAceptar, btnPrim, btnSec, C, Contacto, Espera, Estado, Hoja, input, Tarjeta, TarjetaPlegable } from '@/components/publico/Piezas';
import { avisoRut } from '@/lib/rut';

/** Texto con formato (negrita, cursiva, títulos, listas), como en el PDF. */
function Texto({ texto }: { texto: string }) {
  return <TextoFormato texto={texto} style={{ fontSize: 14, lineHeight: 1.6, color: '#333' }} />;
}

export default function CotizacionClientePage() {
  const { token } = useParams<{ token: string }>();
  const [cot, setCot] = useState<CotizacionPublica | null>(null);
  const [error, setError] = useState('');
  const [modo, setModo] = useState<'ver' | 'aceptar' | 'rechazar' | 'listo'>('ver');
  const [enviando, setEnviando] = useState(false);
  const [genPDF, setGenPDF] = useState(false);
  const [verCond, setVerCond] = useState(false);
  const [form, setForm] = useState({ nombre: '', rut: '', comentario: '', motivo: '', acepto: false, firma: '' });
  const [msgFinal, setMsgFinal] = useState('');
  // Un problema al descargar o responder: se dice en la misma página (antes, una ventana del navegador).
  const [aviso, setAviso] = useState('');

  const cargar = useCallback(async () => {
    try {
      const interno = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('interno') === '1';
      const res = await fetch(`/api/publico/cotizacion/${token}${interno ? '?interno=1' : ''}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) { setError(data?.error || 'No se pudo cargar la cotización.'); return; }
      setCot(data);
      setForm(f => ({ ...f, nombre: f.nombre || data.cliente.contacto_nombre || data.cliente.nombre_cliente || '', rut: f.rut || data.cliente.rut || '' }));
    } catch { setError('Error de conexión. Revisa tu internet e intenta de nuevo.'); }
  }, [token]);
  useEffect(() => { cargar(); }, [cargar]);

  // La cotización como la arma el ERP (con los precios congelados) y sus cuentas.
  const doc: CotizacionDoc | null = useMemo(() => cot ? {
    id: '', folio: cot.folio, estado: cot.estado, revision: cot.revision || 0, titulo: cot.titulo, cliente_id: null,
    items: cot.items, partidas: cot.partidas, moneda: cot.moneda, valor_uf: cot.valor_uf, fecha_valor_uf: cot.fecha_valor_uf,
    que_ve_cliente: cot.que_ve_cliente, titulo_valorizacion: cot.titulo_valorizacion, descripcion_general: cot.descripcion_general,
    aclaraciones: cot.aclaraciones, secciones: cot.secciones, fecha_emision: cot.fecha_emision, valida_hasta: cot.vence,
    subtotal: 0, iva: 0, total: 0, created_at: cot.created_at, incluir_fotos: cot.fotos.length > 0,
  } : null, [cot]);
  const t = useMemo(() => {
    if (!doc) return null;
    const r = calcular(doc.items, doc.partidas, doc.moneda, doc.valor_uf);
    return { r, subtotal: r.totales.subtotal, neto: r.totales.neto, total: r.totales.total, descuento: r.totales.descuento, iva: r.totales.iva,
      afecto: r.totales.afecto, exento: r.totales.exento };
  }, [doc]);

  const fmt = (v: number) => formatMoneda(v, cot?.moneda || 'CLP');

  const descargarPDF = async () => {
    if (!cot || !doc) return;
    setGenPDF(true);
    try {
      const [{ pdf }, { default: CotizacionPDF, nombrePDF }, { saveAs }] = await Promise.all([
        import('@react-pdf/renderer'), import('@/components/pdf/CotizacionPDF'), import('file-saver'),
      ]);
      const cliente = { id: '', estado: 'activo' as const, ...cot.cliente };
      const blob = await pdf(
        <CotizacionPDF doc={doc} cliente={cliente} empresa={cot.empresa} vendedor={cot.vendedor}
          sucursal={cot.sucursal} contacto={cot.contacto} importante={cot.importante} correoAceptar={cot.correo_aceptar}
          enlace={typeof window !== 'undefined' ? window.location.href.split('?')[0] : null}
          marca={cot.estado === 'Anulada' ? 'ANULADA' : null} fotos={cot.fotos} planCobro={cot.plan_cobro} diseno={cot.pdf_diseno} referencia={cot.referencia}
          aceptacion={cot.estado === 'Aprobada' && cot.respondida_por && cot.respondida_at
            ? { nombre: cot.respondida_por, rut: cot.respondida_rut, fecha: cot.respondida_at, firma: cot.respuesta_firma }
            : null} />,
      ).toBlob();
      saveAs(blob, nombrePDF(doc, cot.cliente.nombre_cliente));
    } catch { setAviso('No se pudo generar el PDF. Intenta nuevamente.'); }
    finally { setGenPDF(false); }
  };

  const responder = async (accion: 'aceptar' | 'rechazar') => {
    setEnviando(true);
    try {
      const res = await fetch(`/api/publico/cotizacion/${token}/responder`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion, nombre: form.nombre, rut: form.rut, comentario: form.comentario, motivo: form.motivo, firma: accion === 'aceptar' ? form.firma : '' }),
      });
      const data = await res.json();
      if (!res.ok) { setAviso(data?.error || 'No se pudo enviar tu respuesta.'); return; }
      setAviso('');
      setMsgFinal(accion === 'aceptar'
        ? '¡Gracias! Recibimos tu aceptación. Te contactaremos para coordinar el inicio de los trabajos.'
        : 'Gracias por tu respuesta. Si más adelante quieres retomar el proyecto, estaremos disponibles.');
      setModo('listo');
      cargar();
    } catch { setAviso('No hay conexión. Revisa tu internet e intenta nuevamente.'); }
    finally { setEnviando(false); }
  };

  if (error || !cot || !t) return <Espera error={error} />;

  const pendiente = cot.estado === 'Enviada' && cot.responde_en_linea;
  const aceptada = cot.estado === 'Aprobada';
  const sueltos = cot.items.filter(i => !i.partidaId && !sinCobro(i));
  const listaMateriales = materialesSinCobro(cot.items, cot.partidas);

  return (
    <Hoja empresa={cot.empresa} titulo={`Cotización ${formatFolio(cot.folio)}`} conBarra={pendiente && cot.vigente && modo === 'ver'}
      detalle={`Emitida ${formatDate(cot.fecha_emision || cot.created_at)}${cot.revision ? ` · Revisión ${cot.revision}` : ''}`}
      fuera={<>
        {pendiente && cot.vigente && modo === 'ver' && (
          <BarraFija>
            <button type="button" style={{ ...btnSec, flex: '0 0 auto', padding: '0 14px' }} onClick={() => setModo('rechazar')} title="No me interesa"><XCircle size={18} /></button>
            <button type="button" style={{ ...btnSec, flex: '0 0 auto', padding: '0 14px' }} onClick={descargarPDF} disabled={genPDF} title="Descargar PDF">{genPDF ? <Loader2 size={18} className="iv-spin" /> : <FileText size={18} />}</button>
            <BotonAceptar onClick={() => setModo('aceptar')}>Aceptar cotización</BotonAceptar>
          </BarraFija>
        )}
        <Aviso texto={aviso} onCerrar={() => setAviso('')} />
      </>}>
        {/* Estado */}
        {modo === 'listo' ? <Estado tono="ok" icono={<CheckCircle2 size={22} />}><strong>{msgFinal}</strong></Estado>
          : aceptada ? <Estado tono="ok" icono={<CheckCircle2 size={18} />}><strong>Cotización aceptada{cot.respondida_por ? ` por ${cot.respondida_por}` : ''}{cot.respondida_at ? ` el ${formatDate(cot.respondida_at)}` : ''}.</strong></Estado>
          : cot.estado === 'Rechazada' ? <Estado tono="gris">Esta cotización fue marcada como no aceptada.</Estado>
          : cot.estado === 'Anulada' ? <Estado tono="gris">Esta cotización fue anulada: ya no corresponde.</Estado>
          : cot.estado === 'Borrador' ? <Estado tono="aviso">Esta cotización se está actualizando: te enviaremos la nueva versión.</Estado>
          : !cot.vigente ? <Estado tono="mal" icono={<AlertTriangle size={18} />}>Esta cotización venció el {formatDate(cot.vence)}. Escríbenos y la actualizamos.</Estado>
          : <Estado tono="aviso" icono={<Clock size={16} />}>Oferta válida hasta el <strong>{formatDate(cot.vence)}</strong></Estado>}

        {/* Inversión total */}
        <section style={{ background: C.dark, color: '#fff', borderRadius: 14, padding: '20px 20px', marginBottom: 12 }}>
          <p style={{ fontSize: 12, fontWeight: 800, letterSpacing: 2.2, color: C.spark }}>INVERSIÓN TOTAL</p>
          <p style={{ fontSize: 34, fontWeight: 800, lineHeight: 1.15, marginTop: 4 }}>{fmt(t.total)}</p>
          <p style={{ fontSize: 13, color: '#cfcfcf', marginTop: 4 }}>
            {t.iva > 0 ? `Neto ${fmt(t.neto)} + IVA ${fmt(t.iva)}` : 'Valor neto'}
            {t.descuento > 0 ? ` · Incluye un ahorro de ${fmt(t.descuento)}` : ''}
          </p>
          <p style={{ fontSize: 13, color: '#cfcfcf', marginTop: 8 }}>Preparada para <strong style={{ color: '#fff' }}>{cot.cliente.nombre_cliente}</strong>{cot.cliente.empresa ? ` · ${cot.cliente.empresa}` : ''}</p>
        </section>

        <h1 style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.25, margin: '4px 0 12px' }}>{cot.titulo}</h1>
        {cot.descripcion_general.trim() && (
          <Tarjeta titulo="Introducción"><Texto texto={cot.descripcion_general} /></Tarjeta>
        )}
        {cot.secciones.filter(x => x.tipo === 'texto' && x.texto.trim()).map(x => (
          <Tarjeta key={x.clave} titulo={x.titulo || undefined}><Texto texto={x.texto} /></Tarjeta>
        ))}

        {/* Detalle: tarjetas apiladas (se leen bien en celular) */}
        <Tarjeta titulo="Detalle">
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {partidasConPrecio(cot.partidas, cot.items).map(p => {
              const its = cot.items.filter(i => i.partidaId === p.id && !sinCobro(i));
              // Lo que paga por la partida, con sus descuentos (el de cada línea y el de la partida).
              const pc = t.r.partidas.get(p.id);
              const bruto = pc?.neto || 0;
              return (
                <div key={p.id} style={{ padding: '12px 0', borderBottom: `1px solid ${C.line}` }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                    <strong style={{ fontSize: 15 }}>{p.nombre || 'Partida'}</strong>
                    {cot.que_ve_cliente !== 'total' && <strong style={{ whiteSpace: 'nowrap' }}>{fmt(bruto)}</strong>}
                  </div>
                  {p.descripcion && <TextoFormato texto={p.descripcion} style={{ fontSize: 13, color: C.muted, marginTop: 3 }} />}
                  <p style={{ fontSize: 12, color: C.faint, marginTop: 3 }}>{p.cantidad} {p.unidad}
                    {cot.que_ve_cliente !== 'total' && (pc?.descuento || 0) > 0 ? ` · incluye un descuento de ${fmt(pc!.descuento)}` : ''}</p>
                  {cot.que_ve_cliente === 'detalle' && its.length > 0 && (
                    <ul style={{ margin: '6px 0 0', paddingLeft: 16, fontSize: 12, color: C.muted }}>
                      {its.map(i => <li key={i.id}>{i.descripcion} — {i.cantidad} {i.unidad}</li>)}
                    </ul>
                  )}
                </div>
              );
            })}
            {sueltos.map(i => (
              <div key={i.id} style={{ padding: '12px 0', borderBottom: `1px solid ${C.line}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ fontSize: 14 }}>{i.descripcion}</span>
                  <strong style={{ whiteSpace: 'nowrap' }}>{fmt(t.r.lineas.get(i.id)?.neto ?? (i.precio || 0) * (i.cantidad || 0))}</strong>
                </div>
                <p style={{ fontSize: 12, color: C.faint, marginTop: 2 }}>{i.cantidad} {i.unidad} × {fmt(i.precio || 0)}{(i.descuento || 0) > 0 ? ` · descuento ${i.descuento}%` : ''}</p>
              </div>
            ))}
          </div>
          {/* Totales */}
          <div style={{ marginTop: 12, marginLeft: 'auto', maxWidth: 320, fontSize: 14 }}>
            {[
              ['Subtotal', fmt(t.subtotal)],
              ...(t.descuento > 0 ? [['Descuento', `- ${fmt(t.descuento)}`]] : []),
              ...(t.exento > 0 ? [['Neto afecto', fmt(t.afecto)], ['Exento (sin IVA)', fmt(t.exento)]] : [['Neto', fmt(t.neto)]]),
              ...(t.iva > 0 ? [['IVA 19 %', fmt(t.iva)]] : []),
            ].map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', color: C.muted }}><span>{k}</span><span style={{ color: C.ink, fontWeight: 600 }}>{v}</span></div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px', marginTop: 6, background: C.dark, color: '#fff', borderRadius: 8, borderTop: `3px solid ${C.spark}` }}>
              <strong>TOTAL</strong><strong>{fmt(t.total)}</strong>
            </div>
          </div>
        </Tarjeta>

        {listaMateriales.length > 0 && (
          <Tarjeta titulo={TITULO_SIN_COBRO}>
            <p style={{ fontSize: 13, color: C.muted, margin: '0 0 8px' }}>{NOTA_SIN_COBRO}</p>
            <ul style={{ margin: 0, padding: 0, listStyle: 'none', fontSize: 14 }}>
              {listaMateriales.map((x, i) => (
                <li key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 0', borderTop: i ? `1px solid ${C.line}` : 'none' }}>
                  <span>{x.descripcion}</span><strong style={{ whiteSpace: 'nowrap' }}>{cantidadLegible(x.cantidad)} {x.unidad}</strong>
                </li>
              ))}
            </ul>
          </Tarjeta>
        )}

        {cot.fotos.length > 0 && (
          <Tarjeta titulo="Registro fotográfico de la visita">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 150px), 1fr))', gap: 8 }}>
              {cot.fotos.map((f, i) => (
                <figure key={i} style={{ margin: 0 }}>
                  { }
                  <img src={f.url} alt={f.caption || `Foto ${i + 1}`} style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 8, border: `1px solid ${C.line}` }} />
                  {f.caption && <figcaption style={{ fontSize: 12, color: C.muted, marginTop: 3 }}>{f.caption}</figcaption>}
                </figure>
              ))}
            </div>
          </Tarjeta>
        )}

        {planActivo(cot.plan_cobro) && (
          <Tarjeta titulo="Forma de pago">
            <p style={{ fontSize: 14, color: '#333', margin: 0 }}>{(() => { const t = planEnPalabras(cot.plan_cobro || []); return t[0].toUpperCase() + t.slice(1) + '.'; })()}</p>
          </Tarjeta>
        )}

        {cot.aclaraciones.trim() && (
          <TarjetaPlegable titulo="Aclaraciones y garantías" abierta={verCond} onAlternar={() => setVerCond(v => !v)}><Texto texto={cot.aclaraciones} /></TarjetaPlegable>
        )}

        {/* Formularios de respuesta */}
        {modo === 'aceptar' && (
          <Tarjeta titulo="Aceptar cotización">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input style={input} placeholder="Nombre de quien acepta *" value={form.nombre} onChange={e => setForm(f => ({ ...f, nombre: e.target.value }))} />
              <input style={input} placeholder="RUT (opcional)" value={form.rut} onChange={e => setForm(f => ({ ...f, rut: e.target.value }))} />
              {avisoRut(form.rut) && <span style={{ fontSize: 13, color: C.bad }}>{avisoRut(form.rut)}</span>}
              <textarea style={{ ...input, resize: 'vertical' }} rows={3} placeholder="Comentario o fecha preferida de inicio (opcional)" value={form.comentario} onChange={e => setForm(f => ({ ...f, comentario: e.target.value }))} />
              <div>
                <p style={{ fontSize: 14, fontWeight: 600, color: C.ink, marginBottom: 6 }}>Firma <span style={{ fontWeight: 400, color: C.muted }}>(opcional)</span></p>
                <FirmaPad onChange={firma => setForm(f => ({ ...f, firma }))} colorBorde="#c4c4c0" colorTexto={C.muted} />
              </div>
              <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, color: C.muted }}>
                <input type="checkbox" checked={form.acepto} onChange={e => setForm(f => ({ ...f, acepto: e.target.checked }))} style={{ marginTop: 3 }} />
                Acepto la cotización {formatFolio(cot.folio)} por {fmt(t.total)} y sus condiciones comerciales.
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <button style={btnSec} onClick={() => setModo('ver')}>Volver</button>
                <BotonAceptar disabled={!form.acepto || form.nombre.trim().length < 3} enviando={enviando} onClick={() => responder('aceptar')}>Confirmar aceptación</BotonAceptar>
              </div>
            </div>
          </Tarjeta>
        )}
        {modo === 'rechazar' && (
          <Tarjeta titulo="¿Por qué no avanzas con esta propuesta?">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {MOTIVOS_PERDIDA.filter(m => m !== 'Sin respuesta del cliente').map(m => (
                <button key={m} onClick={() => setForm(f => ({ ...f, motivo: m }))}
                  style={{ textAlign: 'left', padding: '11px 12px', borderRadius: 8, fontSize: 14, cursor: 'pointer', border: `1px solid ${form.motivo === m ? C.ink : C.line}`, background: form.motivo === m ? '#f4f4f4' : '#fff', fontWeight: form.motivo === m ? 700 : 400, color: C.ink }}>
                  {m}
                </button>
              ))}
              <textarea style={{ ...input, resize: 'vertical' }} rows={2} placeholder="Comentario (opcional): nos ayuda a mejorar" value={form.comentario} onChange={e => setForm(f => ({ ...f, comentario: e.target.value }))} />
              <div style={{ display: 'flex', gap: 8 }}>
                <button style={btnSec} onClick={() => setModo('ver')}>Volver</button>
                <button style={{ ...btnPrim, opacity: form.motivo ? 1 : 0.5 }} disabled={!form.motivo || enviando} onClick={() => responder('rechazar')}>
                  {enviando ? <Loader2 size={18} className="iv-spin" /> : <XCircle size={18} />} Enviar respuesta
                </button>
              </div>
            </div>
          </Tarjeta>
        )}

        <Contacto vendedor={cot.vendedor} empresa={cot.empresa} asunto={`Cotización ${formatFolio(cot.folio)}`} sobre={`la cotización ${formatFolio(cot.folio)}`}
          descargar={descargarPDF} descargando={genPDF} />
    </Hoja>
  );
}
