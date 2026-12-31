'use client';

/**
 * Cotizaciones → Propuesta de visita técnica: un documento único, sin N° ni cliente, que se escribe una
 * vez y se manda cuando alguien pide la visita. Cada envío lleva su enlace, donde el cliente la lee, la
 * acepta y la firma. Sin la fase 39 no hay enlace: se manda el PDF (en el teléfono se comparte; en el
 * computador se descarga para adjuntarlo).
 * Lo que se cambie sin guardar vale solo para lo que se mande en ese momento.
 */

import { useCallback, useEffect, useState } from 'react';
import { Copy, Eye, FileDown, Loader2, MessageCircle, Plus, RotateCcw, Save, Share2, Trash2 } from 'lucide-react';
import NumeroInput from '@/components/NumeroInput';
import PageHeader from '@/components/PageHeader';
import EnviosVisita from '@/components/cotizador/EnviosVisita';
import { confirmar, pedirTexto } from '@/components/Dialogos';
import { Bloque, Segmentos, Vacio } from '@/components/Piezas';
import { sePuedeCompartir, useEntregarPDF } from '@/hooks/useEntregarPDF';
import { usePermisos } from '@/hooks/usePermisos';
import { useAvisoSinGuardar } from '@/hooks/useSinGuardar';
import { useToast } from '@/hooks/useToast';
import { indicadoresDelDia } from '@/hooks/useValoresDia';
import { abrirVentana } from '@/lib/abrirVentana';
import { formatMonto, nuevoId, qm } from '@/lib/cotizador/calculo';
import type { Moneda } from '@/lib/cotizador/tipos';
import { useFase } from '@/lib/fases';
import { TRABAJOS_RECOMENDADOS } from '@/lib/hh/recomendados';
import { pesos } from '@/lib/pesos';
import {
  cambiarMoneda, DIAS_VALIDEZ_MAX, equivalenteVisita, esPropuestaBase, faltaEnPropuesta, limpiarPropuesta, PROPUESTA_BASE, totalVisita, type PropuestaVisita, type UfDelDia, type ValorVisita,
} from '@/lib/propuestaVisita';
import { propuestaVisitaService, type DatosPropuesta, type EnvioVisita } from '@/services/propuestaVisita';
import { fechaLocal, nombreArchivo } from '@/utils';

const MERCADO = TRABAJOS_RECOMENDADOS.find(t => t.nombre === 'Visita técnica / diagnóstico')?.mercado;
/** En un teléfono el PDF se comparte directo a WhatsApp; en el computador hay que adjuntarlo. */
const esTelefono = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches && sePuedeCompartir();

type Texto = 'titulo' | 'introduccion' | 'lugar' | 'duracion' | 'horario' | 'entrega' | 'forma_pago' | 'incluye' | 'no_incluye' | 'condiciones' | 'mensaje';

export default function PropuestaVisitaPage() {
  const { puede, perfil } = usePermisos();
  const { success, info, warning, error: toastError } = useToast();
  const [datos, setDatos] = useState<DatosPropuesta | null>(null);
  const [p, setP] = useState<PropuestaVisita | null>(null);
  const [fallo, setFallo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [uf, setUf] = useState<UfDelDia | null>(null);
  const [envios, setEnvios] = useState<EnvioVisita[] | null>(null);
  const editable = puede('cotizaciones.aprobar');
  /** La base ya guarda los envíos: se manda el enlace para aceptarla y firmarla. */
  const enLinea = useFase(39) && puede('cotizaciones.crear');
  const conRegistro = useFase(40);
  const conNombre = useFase(46);
  const sucio = !!p && p !== datos?.propuesta;
  useAvisoSinGuardar(sucio, 'la propuesta de visita');

  const cargar = useCallback(async () => {
    setFallo(false);
    try { const d = await propuestaVisitaService.leer(); setDatos(d); setP(d.propuesta); }
    catch (e) { setFallo(true); toastError(e instanceof Error ? e.message : 'No se pudo cargar la propuesta'); }
  }, [toastError]);
  useEffect(() => { cargar(); }, [cargar]);
  // Como en el cotizador: solo sirve la UF de hoy.
  useEffect(() => { indicadoresDelDia().then(i => { if (i && i.uf.valor > 0 && !i.uf.anterior) setUf({ valor: qm(i.uf.valor, 'UF'), fecha: i.uf.fecha }); }); }, []);
  const cargarEnvios = useCallback(async () => {
    try { setEnvios(await propuestaVisitaService.envios()); }
    catch { setEnvios([]); toastError('No se pudieron cargar las propuestas enviadas'); }
  }, [toastError]);
  useEffect(() => { if (enLinea) cargarEnvios(); }, [enLinea, cargarEnvios]);

  const { ocupado, entregar } = useEntregarPDF(p, async () => {
    const propuesta = limpiarPropuesta(p!);
    const [{ pdf }, { default: PropuestaVisitaPDF }] = await Promise.all([import('@react-pdf/renderer'), import('@/components/pdf/PropuestaVisitaPDF')]);
    const blob = await pdf(<PropuestaVisitaPDF {...datos!} propuesta={propuesta} vendedor={perfil?.nombre ? { ...perfil, nombre: perfil.nombre } : null} uf={uf} fecha={fechaLocal()} />).toBlob();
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
  const abrirWhatsApp = (texto: string) => abrirVentana(`https://wa.me/?text=${encodeURIComponent(texto)}`);
  const enviarPDFPorWhatsApp = () => {
    // Primero la ventana: después de armar el PDF, el navegador podría bloquearla.
    abrirWhatsApp(p.mensaje.trim());
    info('Elige el chat en WhatsApp y adjunta el PDF: quedó en tus descargas.');
    entregar('descargar');
  };
  /** Pregunta para quién es, crea el envío y entrega el mensaje con su enlace. */
  const conEnlace = (hacer: (texto: string) => void | Promise<void>) => async () => {
    const referencia = conNombre ? await pedirTexto({
      titulo: '¿Para quién es?', mensaje: 'Ponle un nombre para reconocerla en «Enviadas». Solo lo ves tú: cuando el cliente deje sus datos, se cambia por el suyo.',
      placeholder: 'Ej.: Edificio Los Robles, señora Ana', obligatorio: true, maximo: 120, aceptar: 'Crear enlace',
    }) : '';
    if (referencia === null) return;
    setEnviando(true);
    try {
      const enlace = await propuestaVisitaService.enviar(p, datos, uf, referencia);
      await hacer(`${p.mensaje.trim()}\n\n${conRegistro ? 'Revísala, déjanos tus datos y fírmala aquí. En el mismo enlace verás en qué va tu visita:' : 'Puedes revisarla, aceptarla y firmarla en línea aquí:'}\n${enlace}`);
    } catch (e) { toastError((e as { message?: string })?.message || 'No se pudo crear el enlace'); }
    finally { setEnviando(false); cargarEnvios(); }
  };
  const copiar = async (texto: string) => {
    try { await navigator.clipboard.writeText(texto); success('Mensaje copiado'); }
    catch { toastError(enLinea ? 'No se pudo copiar el mensaje. El enlace quedó en «Enviadas».' : 'No se pudo copiar: selecciona el texto y cópialo.'); }
  };
  const restaurar = async () => {
    if (sucio && !(await confirmar({ mensaje: '¿Restaurar la propuesta predeterminada? Se pierde lo que cambiaste sin guardar.', aceptar: 'Restaurar' }))) return;
    setP(PROPUESTA_BASE);
    info(`Se cargó la visita predeterminada: ${totalVisita(PROPUESTA_BASE.valores[0], PROPUESTA_BASE.moneda)} con IVA incluido. Guarda los cambios para dejarla.`);
  };
  const elegirMoneda = (m: Moneda) => {
    if (m === p.moneda) return;
    if (!uf && p.valores.some(v => v.neto)) warning(`No se pudo obtener la UF de hoy: escribe el valor en ${m === 'UF' ? 'UF' : 'pesos'}.`);
    setP(cambiarMoneda(p, m, uf?.valor ?? null));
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
          {editable && !esPropuestaBase(p) && <button type="button" className="btn btn-ghost" title="Volver a la visita predeterminada" onClick={restaurar}><RotateCcw size={14} /> Restaurar</button>}
          {!telefono && <button type="button" className="btn btn-ghost" disabled={!!ocupado} onClick={siEstaLista(() => entregar('ver'))}>
            {ocupado === 'ver' ? <Loader2 size={14} className="iv-spin" /> : <Eye size={14} />} Ver cómo queda</button>}
          {!(telefono && enLinea) && <button type="button" className="btn btn-ghost" disabled={!!ocupado} onClick={siEstaLista(() => entregar('descargar'))}>
            {ocupado === 'descargar' ? <Loader2 size={14} className="iv-spin" /> : <FileDown size={14} />} Descargar PDF</button>}
          {telefono && <button type="button" className={`btn ${enLinea ? 'btn-ghost' : 'btn-primary'}`} disabled={!!ocupado} onClick={siEstaLista(() => entregar('compartir', p.mensaje.trim()))}>
            {ocupado === 'compartir' ? <Loader2 size={14} className="iv-spin" /> : <Share2 size={14} />} Compartir PDF</button>}
          {(enLinea || !telefono) && <button type="button" className="btn btn-primary" disabled={!!ocupado || enviando} onClick={siEstaLista(enLinea ? conEnlace(abrirWhatsApp) : enviarPDFPorWhatsApp)}>
            {enviando ? <Loader2 size={14} className="iv-spin" /> : <MessageCircle size={14} />} Enviar por WhatsApp</button>}
        </>} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="grid min-w-0 gap-4">
          <Bloque relleno titulo="Cuánto vale" accion={editable && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => cambiar({ valores: [...p.valores, { id: nuevoId(), nombre: '', detalle: '', neto: null }] })}><Plus size={13} /> Otro valor</button>
          )}>
            <div className="grid gap-4">
              {editable && <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <Segmentos etiqueta="Moneda" valor={p.moneda} onCambio={elegirMoneda} opciones={[{ clave: 'UF', texto: 'UF' }, { clave: 'CLP', texto: 'Pesos' }]} />
                <span className="text-sm text-content-muted">{uf ? `UF de hoy: ${formatMonto(uf.valor, 'CLP')}. Al cambiar, el valor se convierte.` : 'La UF de hoy no está disponible.'}</span>
              </div>}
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
                      <NumeroInput className="input" prefijo={p.moneda === 'UF' ? 'UF' : '$'} mostrarCero disabled={!editable} value={v.neto} placeholder="Sin IVA"
                        onChange={n => cambiarValor(v.id, { neto: Math.max(0, qm(n, p.moneda)) })} onVacio={() => cambiarValor(v.id, { neto: null })} /></label>
                    <span className="pb-2 text-sm text-content-muted">
                      {v.neto === null ? 'Escribe cuánto cobras (0 = sin costo).' : v.neto === 0 ? 'Sale como «Sin costo».' : <>El cliente paga <b className="text-content">{totalVisita(v, p.moneda)}</b> con IVA{uf && equivalenteVisita(v, p.moneda, uf) && <>. {equivalenteVisita(v, p.moneda, uf)}</>}</>}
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
              {campo('forma_pago', 'Forma de pago')}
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
              {campo('no_incluye', 'Qué no incluye', { filas: 3, ayuda: 'Una cosa por línea.' })}
              {campo('condiciones', 'Condiciones', { filas: 4, ayuda: 'Una condición por línea.' })}
              <label className="flex items-start gap-2 text-sm text-content">
                <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" style={{ accentColor: 'var(--y-brand)' }} disabled={!editable} checked={p.con_aclaraciones}
                  onChange={e => cambiar({ con_aclaraciones: e.target.checked })} />
                <span>Agregar «Importante» y las aclaraciones y garantías de tus cotizaciones <span className="text-content-muted">(una hoja más; se editan en Ajustes de cotización)</span></span></label>
            </div>
          </Bloque>

          <Bloque relleno titulo="Mensaje que la acompaña" accion={<button type="button" className="btn btn-ghost btn-sm" disabled={enviando} onClick={enLinea ? siEstaLista(conEnlace(copiar)) : () => copiar(p.mensaje.trim())}><Copy size={13} /> {enLinea ? 'Copiar con enlace' : 'Copiar'}</button>}>
            {campo('mensaje', 'Lo que se escribe en WhatsApp o en el correo', { filas: 5, ayuda: enLinea ? `Al final se agrega solo el enlace para ${conRegistro ? 'registrarse' : 'aceptarla'} y firmarla.` : undefined })}
          </Bloque>
        </div>
      </div>
      {enLinea && <div className="mt-4"><EnviosVisita envios={envios} onCambio={cargarEnvios} /></div>}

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
