'use client';

/**
 * Cotizaciones → Propuesta de visita técnica: un documento único, sin N° ni cliente, que se escribe una
 * vez y se manda cuando alguien pide la visita. En el teléfono se comparte el PDF con su mensaje; en el
 * computador se abre WhatsApp con el mensaje escrito y el PDF queda descargado para adjuntarlo.
 * Lo que se cambie sin guardar vale solo para lo que se mande en ese momento.
 */

import { useCallback, useEffect, useState } from 'react';
import { Copy, Eye, FileDown, Loader2, MessageCircle, Plus, RotateCcw, Save, Share2, Trash2 } from 'lucide-react';
import NumeroInput from '@/components/NumeroInput';
import PageHeader from '@/components/PageHeader';
import { Bloque, Vacio } from '@/components/Piezas';
import { sePuedeCompartir, useEntregarPDF } from '@/hooks/useEntregarPDF';
import { usePermisos } from '@/hooks/usePermisos';
import { useAvisoSinGuardar } from '@/hooks/useSinGuardar';
import { useToast } from '@/hooks/useToast';
import { abrirVentana } from '@/lib/abrirVentana';
import { nuevoId } from '@/lib/cotizador/calculo';
import { TRABAJOS_RECOMENDADOS } from '@/lib/hh/recomendados';
import { pesos } from '@/lib/pesos';
import { DIAS_VALIDEZ_MAX, faltaEnPropuesta, limpiarPropuesta, montosVisita, type PropuestaVisita, type ValorVisita } from '@/lib/propuestaVisita';
import { propuestaVisitaService, type DatosPropuesta } from '@/services/propuestaVisita';
import { fechaLocal, nombreArchivo } from '@/utils';

const MERCADO = TRABAJOS_RECOMENDADOS.find(t => t.nombre === 'Visita técnica / diagnóstico')?.mercado;
/** En un teléfono el PDF se comparte directo a WhatsApp; en el computador hay que adjuntarlo. */
const esTelefono = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches && sePuedeCompartir();

type Texto = 'titulo' | 'introduccion' | 'lugar' | 'duracion' | 'horario' | 'entrega' | 'incluye' | 'condiciones' | 'mensaje';

export default function PropuestaVisitaPage() {
  const { puede } = usePermisos();
  const { success, info, error: toastError } = useToast();
  const [datos, setDatos] = useState<DatosPropuesta | null>(null);
  const [p, setP] = useState<PropuestaVisita | null>(null);
  const [fallo, setFallo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const editable = puede('cotizaciones.aprobar');
  const sucio = !!p && p !== datos?.propuesta;
  useAvisoSinGuardar(sucio, 'la propuesta de visita');

  const cargar = useCallback(async () => {
    setFallo(false);
    try { const d = await propuestaVisitaService.leer(); setDatos(d); setP(d.propuesta); }
    catch (e) { setFallo(true); toastError(e instanceof Error ? e.message : 'No se pudo cargar la propuesta'); }
  }, [toastError]);
  useEffect(() => { cargar(); }, [cargar]);

  const { ocupado, entregar } = useEntregarPDF(p, async () => {
    const propuesta = limpiarPropuesta(p!);
    const [{ pdf }, { default: PropuestaVisitaPDF }] = await Promise.all([import('@react-pdf/renderer'), import('@/components/pdf/PropuestaVisitaPDF')]);
    const blob = await pdf(<PropuestaVisitaPDF propuesta={propuesta} empresa={datos!.empresa} diseno={datos!.diseno} fecha={fechaLocal()} />).toBlob();
    return new File([blob], `Propuesta_visita_tecnica_${nombreArchivo(datos!.empresa.nombre)}.pdf`, { type: 'application/pdf' });
  });

  if (!p || !datos) {
    return (
      <div className="anim-in">
        <PageHeader title="Propuesta de visita técnica" volver={{ href: '/cotizador/historial', label: 'Cotizaciones' }} />
        {fallo ? <section className="panel-y"><Vacio titulo="No se pudo cargar" accion={<button className="btn btn-ghost" onClick={cargar}><RotateCcw size={14} /> Reintentar</button>} /></section>
          : <div className="skeleton" style={{ height: 300 }} />}
      </div>
    );
  }

  const cambiar = (x: Partial<PropuestaVisita>) => setP({ ...p, ...x });
  const cambiarValor = (id: string, x: Partial<ValorVisita>) => cambiar({ valores: p.valores.map(v => (v.id === id ? { ...v, ...x } : v)) });
  const falta = faltaEnPropuesta(p);

  /** Lo que se manda tiene que estar completo; `hacer` solo corre si lo está. */
  const siEstaLista = (hacer: () => void) => () => { if (falta) toastError(falta); else hacer(); };
  const enviarPorWhatsApp = () => {
    // Primero la ventana: después de armar el PDF, el navegador podría bloquearla.
    abrirVentana(`https://wa.me/?text=${encodeURIComponent(p.mensaje.trim())}`);
    info('Elige el chat en WhatsApp y adjunta el PDF: quedó en tus descargas.');
    entregar('descargar');
  };
  const copiarMensaje = async () => {
    try { await navigator.clipboard.writeText(p.mensaje.trim()); success('Mensaje copiado'); }
    catch { toastError('No se pudo copiar: selecciona el texto y cópialo.'); }
  };
  const guardar = async () => {
    if (falta) { toastError(falta); return; }
    setGuardando(true);
    try {
      const propuesta = await propuestaVisitaService.guardar(p);
      setDatos({ ...datos, propuesta }); setP(propuesta);
      success('Propuesta guardada');
    } catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo guardar'); }
    finally { setGuardando(false); }
  };

  const campo = (k: Texto, rotulo: string, x: { filas?: number; ayuda?: string } = {}) => (
    <label className="block">
      <span className="label-muted">{rotulo}</span>
      {x.filas ? <textarea className="input" rows={x.filas} disabled={!editable} value={p[k]} onChange={e => cambiar({ [k]: e.target.value })} />
        : <input className="input" disabled={!editable} value={p[k]} onChange={e => cambiar({ [k]: e.target.value })} />}
      {x.ayuda && <span className="text-xs text-content-muted">{x.ayuda}</span>}
    </label>
  );
  const telefono = esTelefono();

  return (
    <div className="anim-in">
      <PageHeader title="Propuesta de visita técnica" volver={{ href: '/cotizador/historial', label: 'Cotizaciones' }}
        subtitle="Un solo documento, sin número ni cliente, para mandarlo cuando te pidan una visita."
        actions={<>
          {!telefono && <button type="button" className="btn btn-ghost" disabled={!!ocupado} onClick={siEstaLista(() => entregar('ver'))}>
            {ocupado === 'ver' ? <Loader2 size={14} className="iv-spin" /> : <Eye size={14} />} Ver cómo queda</button>}
          <button type="button" className="btn btn-ghost" disabled={!!ocupado} onClick={siEstaLista(() => entregar('descargar'))}>
            {ocupado === 'descargar' ? <Loader2 size={14} className="iv-spin" /> : <FileDown size={14} />} Descargar PDF</button>
          {telefono
            ? <button type="button" className="btn btn-primary" disabled={!!ocupado} onClick={siEstaLista(() => entregar('compartir', p.mensaje.trim()))}>
                {ocupado === 'compartir' ? <Loader2 size={14} className="iv-spin" /> : <Share2 size={14} />} Compartir</button>
            : <button type="button" className="btn btn-primary" disabled={!!ocupado} onClick={siEstaLista(enviarPorWhatsApp)}><MessageCircle size={14} /> Enviar por WhatsApp</button>}
        </>} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="grid min-w-0 gap-4">
          <Bloque relleno titulo="Cuánto vale" accion={editable && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => cambiar({ valores: [...p.valores, { id: nuevoId(), nombre: '', detalle: '', neto: null }] })}><Plus size={13} /> Otro valor</button>
          )}>
            <div className="grid gap-4">
              {p.valores.map((v, i) => (
                <div key={v.id} className="grid gap-2 border-line pb-4 [&:not(:last-child)]:border-b">
                  <div className="flex items-end gap-2">
                    <label className="block min-w-0 flex-1"><span className="label-muted">Servicio</span>
                      <input className="input" disabled={!editable} value={v.nombre} placeholder="Visita de urgencia" onChange={e => cambiarValor(v.id, { nombre: e.target.value })} /></label>
                    {editable && p.valores.length > 1 && (
                      <button type="button" className="btn btn-ghost" aria-label={`Quitar ${v.nombre || `el valor ${i + 1}`}`} onClick={() => cambiar({ valores: p.valores.filter(x => x.id !== v.id) })}><Trash2 size={14} /></button>
                    )}
                  </div>
                  <label className="block"><span className="label-muted">Detalle</span>
                    <input className="input" disabled={!editable} value={v.detalle} onChange={e => cambiarValor(v.id, { detalle: e.target.value })} /></label>
                  <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
                    <label className="block w-44"><span className="label-muted">Valor neto</span>
                      <NumeroInput className="input" prefijo="$" mostrarCero disabled={!editable} value={v.neto} placeholder="Sin IVA"
                        onChange={n => cambiarValor(v.id, { neto: Math.max(0, Math.round(n)) })} onVacio={() => cambiarValor(v.id, { neto: null })} /></label>
                    <span className="pb-2 text-sm text-content-muted">
                      {v.neto === null ? 'Escribe cuánto cobras (0 = sin costo).' : v.neto === 0 ? 'Sale como «Sin costo».' : <>El cliente paga <b className="text-content">{pesos(montosVisita(v.neto).total)}</b> con IVA</>}
                    </span>
                  </div>
                </div>
              ))}
              {MERCADO && p.valores.some(v => v.neto === null) && (
                <p className="m-0 text-xs text-content-muted">Referencia de la calculadora HH: en el mercado, una visita de evaluación vale entre {pesos(MERCADO.min)} y {pesos(MERCADO.max)}.</p>
              )}
              <label className="flex items-center gap-2 text-sm text-content">
                <input type="checkbox" className="h-4 w-4" style={{ accentColor: 'var(--y-brand)' }} disabled={!editable} checked={p.se_descuenta}
                  onChange={e => cambiar({ se_descuenta: e.target.checked })} />
                Si contrata el trabajo, se le descuenta la visita</label>
              <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
                <label className="block w-44"><span className="label-muted">Días de validez</span>
                  <NumeroInput className="input" mostrarCero disabled={!editable} value={p.dias_validez} max={DIAS_VALIDEZ_MAX} onChange={n => cambiar({ dias_validez: n })} /></label>
                <span className="pb-2 text-sm text-content-muted">Desde el día en que la mandas (0 = sin fecha).</span>
              </div>
            </div>
          </Bloque>

          <Bloque relleno titulo="Cómo es la visita">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">{campo('titulo', 'Título')}</div>
              <div className="sm:col-span-2">{campo('lugar', 'Dónde')}</div>
              {campo('duracion', 'Duración')}
              {campo('horario', 'Horario')}
              <div className="sm:col-span-2">{campo('entrega', 'Qué recibe el cliente')}</div>
            </div>
          </Bloque>
        </div>

        <div className="grid min-w-0 gap-4">
          <Bloque relleno titulo="Textos">
            <div className="grid gap-3">
              {campo('introduccion', 'Introducción', { filas: 4 })}
              {campo('incluye', 'Qué incluye', { filas: 6, ayuda: 'Una cosa por línea.' })}
              {campo('condiciones', 'Condiciones', { filas: 5, ayuda: 'Una condición por línea.' })}
            </div>
          </Bloque>

          <Bloque relleno titulo="Mensaje que la acompaña" accion={<button type="button" className="btn btn-ghost btn-sm" onClick={copiarMensaje}><Copy size={13} /> Copiar</button>}>
            {campo('mensaje', 'Lo que se escribe en WhatsApp o en el correo', { filas: 5 })}
          </Bloque>
        </div>
      </div>

      {editable && sucio && (
        <div className="barra-flotante">
          <button type="button" className="btn btn-ghost bg-surface" onClick={() => setP(datos.propuesta)} disabled={guardando}>Descartar</button>
          <button type="button" className="btn btn-primary" onClick={guardar} disabled={guardando}>
            {guardando ? <Loader2 size={14} className="iv-spin" /> : <Save size={14} />} Guardar cambios</button>
        </div>
      )}
    </div>
  );
}
