'use client';

/**
 * Finanzas → Compras a proveedores (fase 15). Cada factura, boleta o nota de crédito de lo que
 * se compra, con su neto e IVA (libro de compras), a qué trabajo o proyecto va (costo real) y si
 * ya se pagó. Desde un trabajo se llega con ?trabajo=<id>; desde Finanzas (fase 41), con ?plan=<id> (la
 * compra que se había planificado) o ?fijo=<nombre>&mes=2026-12 (la factura de un gasto fijo).
 * Con la fase 20: la partida del trabajo (opcional) y el tipo de costo (material por omisión), y
 * «Leer con IA» la foto o el PDF del documento (prellena; lo leído queda en amarillo para revisar).
 */

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { BarraLista, Chip, Cifra, Cifras, Segmentos, Vacio } from '@/components/Piezas';
import { cobranzaService } from '@/services/cobranza';
import { finanzasService } from '@/services/finanzas';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Check, Download, FileText, Loader2, Paperclip, Pencil, Plus, ShoppingCart, Trash2, X } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import FaltaSQL from '@/components/FaltaSQL';
import NumeroInput from '@/components/NumeroInput';
import {
  CATEGORIAS_COMPRA, TIPOS_DOC, comprasService, desdeNeto, desdeTotal, esDeGasto, faltaFase15, mensajeCompra, tipoDoc,
  type Compra, type NuevaCompra, type TipoDoc,
} from '@/services/compras';
import { trabajosService } from '@/services/trabajos';
import { folioProyecto, proyectosService } from '@/services/fase5';
import { avisoRut, formatearRut } from '@/lib/rut';
import { descargarExcel } from '@/lib/excel';
import { finDeMes, mesDe, nombreMes } from '@/lib/meses';
import { useFase } from '@/lib/fases';
import { etiquetaPartida, nombreTipo, partidaValida, TIPOS_COSTO, type TipoCosto } from '@/lib/controlProyecto';
import { controlProyectoService } from '@/services/controlProyecto';
import SelectorPartida, { usePartidasDe } from '@/components/trabajos/SelectorPartida';
import LeerDocumentoIA from '@/components/LeerDocumentoIA';
import LineasDocumento, { nuevaLineaDocumento } from '@/components/LineasDocumento';
import { anteproyectoService, type LineaDocumentoEdit } from '@/services/anteproyecto';
import type { LecturaDocumento } from '@/lib/leerDocumento';
import { abrirVentana } from '@/lib/abrirVentana';
import { usePermisos } from '@/hooks/usePermisos';
import { useToast } from '@/hooks/useToast';
import { fechaLocal, formatCLP, formatDate } from '@/utils';
import { confirmar } from '@/components/Dialogos';

interface Destino { valor: string; etiqueta: string; grupo: 'Trabajos' | 'Proyectos' }
const lbl = { display: 'block', marginBottom: 5 } as const;

function FormCompra({ compra, inicial, destinos, proveedores, destinoInicial, onClose, onListo }: {
  compra: Compra | null; /** Lo que ya se sabe de una compra nueva. */ inicial?: Partial<NuevaCompra>; destinos: Destino[]; proveedores: { nombre: string; rut: string | null }[]; destinoInicial: string;
  onClose: () => void; onListo: (id: string) => void;
}) {
  const { success, error: toastError } = useToast();
  const [d, setD] = useState<NuevaCompra>(() => compra ? { ...compra } : {
    fecha: fechaLocal(), tipo_doc: 'factura', folio: '', proveedor_rut: '', proveedor_nombre: '', neto: 0, exento: 0, iva: 0, total: 0,
    categoria: 'Materiales eléctricos', descripcion: '', cotizacion_id: null, proyecto_id: null, pagada: false, fecha_pago: null, vencimiento: null, archivo_path: null, ...inicial,
  });
  const [destino, setDestino] = useState(() => compra?.cotizacion_id ? `cot:${compra.cotizacion_id}` : compra?.proyecto_id ? `proy:${compra.proyecto_id}` : destinoInicial);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [guardando, setGuardando] = useState(false);
  const set = (p: Partial<NuevaCompra>) => setD(x => ({ ...x, ...p }));
  const conIva = tipoDoc(d.tipo_doc).conIva;
  // Fase 28: con la facturación activa, una compra con boleta pierde el IVA crédito.
  const [facturando, setFacturando] = useState(false);
  useEffect(() => { cobranzaService.facturacionActiva().then(setFacturando); }, []);
  // Fase 20: partida del trabajo (opcional) y tipo de costo.
  const fase20 = useFase(20);
  const partidas = usePartidasDe(destino.startsWith('cot:') ? destino.slice(4) : null, fase20);
  // El detalle de lo comprado (por partida y material del presupuesto).
  const [lineas, setLineas] = useState<LineaDocumentoEdit[]>([]);
  useEffect(() => {
    if (!compra?.id) return;
    anteproyectoService.lineasDe({ compraId: compra.id }).then(ls => setLineas(ls.map(l => nuevaLineaDocumento({
      descripcion: l.descripcion, cantidad: l.cantidad, unidad: l.unidad || '', monto: Number(l.monto), partida_id: l.partida_id, presupuesto_linea_id: l.presupuesto_linea_id, tipo: l.tipo,
    })))).catch(() => toastError('No se pudo leer el detalle de la compra'));
  }, [compra?.id, toastError]);
  // «Leer con IA»: lo que leyó queda en amarillo hasta guardar.
  const [deIA, setDeIA] = useState<Set<string>>(new Set());
  const [avisosIA, setAvisosIA] = useState<string[]>([]);
  const ia = (k: string): React.CSSProperties | undefined => (deIA.has(k) ? { background: 'var(--y-soft)' } : undefined);
  const aplicarIA = ({ doc, leidos, avisos }: LecturaDocumento) => {
    const tipo = leidos.includes('tipo_doc') ? doc.tipo_doc : d.tipo_doc;
    const montos = tipoDoc(tipo).conIva ? { neto: doc.neto, iva: doc.iva, exento: doc.exento, total: doc.total }
      : { neto: 0, iva: 0, exento: tipo === 'factura_exenta' ? doc.exento || doc.total : 0, total: doc.total };
    set({
      tipo_doc: tipo,
      ...(doc.folio ? { folio: doc.folio } : {}), ...(doc.fecha ? { fecha: doc.fecha } : {}),
      ...(doc.proveedor_nombre ? { proveedor_nombre: doc.proveedor_nombre } : {}), ...(doc.proveedor_rut ? { proveedor_rut: doc.proveedor_rut } : {}),
      ...(doc.total ? montos : {}), ...(doc.descripcion ? { descripcion: doc.descripcion } : {}),
    });
    setDeIA(new Set(leidos));
    setAvisosIA(avisos);
    if (doc.lineas.length) {
      setLineas(doc.lineas.map(l => nuevaLineaDocumento({ descripcion: l.descripcion, cantidad: l.cantidad, unidad: l.unidad, monto: l.monto, tipo: d.tipo_costo || 'material' })));
    }
    if (!leidos.length) toastError('La IA no encontró datos en el documento: complétalo a mano.');
  };

  const elegirProveedor = (nombre: string) => {
    const p = proveedores.find(x => x.nombre.toLowerCase() === nombre.trim().toLowerCase());
    set({ proveedor_nombre: nombre, ...(p?.rut && !d.proveedor_rut ? { proveedor_rut: p.rut } : {}) });
  };
  const cambiarTipo = (t: TipoDoc) => {
    // Al pasar a un documento sin IVA, el total queda y el neto/IVA se limpian (y al revés).
    if (tipoDoc(t).conIva) set({ tipo_doc: t, ...desdeTotal(d.total, d.exento) });
    else set({ tipo_doc: t, neto: 0, iva: 0, exento: t === 'factura_exenta' ? d.total : 0, total: d.total });
  };

  const guardar = async () => {
    if (!d.proveedor_nombre.trim()) { toastError('Indica el proveedor'); return; }
    if (!(d.total > 0)) { toastError('Indica el monto'); return; }
    if (d.proveedor_rut && avisoRut(d.proveedor_rut)) { toastError(avisoRut(d.proveedor_rut) || 'RUT inválido'); return; }
    if (fase20 && partidas.length && !partidaValida(d.partida_id, partidas)) { toastError('Esa partida ya no está en el trabajo: elige otra.'); return; }
    setGuardando(true);
    try {
      const archivo_path = archivo ? await comprasService.subirArchivo(archivo) : d.archivo_path;
      const id = await comprasService.guardar(compra?.id || null, {
        ...d, archivo_path, folio: d.folio?.trim() || null, proveedor_nombre: d.proveedor_nombre.trim(),
        proveedor_rut: d.proveedor_rut ? formatearRut(d.proveedor_rut) : null, descripcion: d.descripcion?.trim() || null,
        cotizacion_id: destino.startsWith('cot:') ? destino.slice(4) : null, proyecto_id: destino.startsWith('proy:') ? destino.slice(5) : null,
        fecha_pago: d.pagada ? d.fecha_pago || d.fecha : null, vencimiento: d.vencimiento || null,
        ...(fase20 ? { partida_id: destino.startsWith('cot:') && d.partida_id ? d.partida_id : null, tipo_costo: d.tipo_costo || 'material' } : {}),
      });
      await anteproyectoService.guardarLineas({ compra_id: id }, destino.startsWith('cot:') ? lineas : []);
      success(compra ? 'Compra actualizada' : 'Compra ingresada');
      onListo(id);
    } catch (e) { toastError(mensajeCompra(e)); }
    finally { setGuardando(false); }
  };

  return (
    <div className="modal-overlay">
      <div role="dialog" aria-modal="true" aria-label={compra ? 'Editar compra' : 'Nueva compra'} className="modal-box" style={{ maxWidth: 620, maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', padding: '1rem 1.25rem', borderBottom: '1px solid var(--border2)' }}>
          <p className="section-label" style={{ margin: 0, flex: 1 }}><ShoppingCart size={15} /> {compra ? 'Editar compra' : 'Nueva compra'}</p>
          <button onClick={onClose} aria-label="Cerrar" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)' }}><X size={17} /></button>
        </div>
        <div style={{ padding: '1.1rem 1.25rem', overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))', gap: 12 }}>
          <div><label className="label-muted" style={lbl}>Documento</label>
            <select aria-label="Documento" className="input" style={ia('tipo_doc')} value={d.tipo_doc} onChange={e => cambiarTipo(e.target.value as TipoDoc)}>
              {TIPOS_DOC.map(t => <option key={t.clave} value={t.clave}>{t.nombre}</option>)}
            </select>
            {facturando && d.tipo_doc === 'boleta' && <span style={{ display: 'block', marginTop: 4, fontSize: 'var(--fs-xs)', color: 'var(--y)' }}>Pide factura a nombre de InnVolt: con boleta pierdes el 19 % de IVA crédito.</span>}</div>
          <div><label className="label-muted" style={lbl}>N° (folio)</label>
            <input aria-label="N° (folio)" className="input" style={ia('folio')} value={d.folio || ''} onChange={e => set({ folio: e.target.value })} placeholder="12345" /></div>
          <div><label className="label-muted" style={lbl}>Fecha del documento</label>
            <input aria-label="Fecha del documento" className="input" style={ia('fecha')} type="date" value={d.fecha} onChange={e => set({ fecha: e.target.value })} /></div>
          <div style={{ gridColumn: 'span 2' }}><label className="label-muted" style={lbl}>Proveedor *</label>
            <input aria-label="Proveedor" className="input" style={ia('proveedor_nombre')} list="proveedores" value={d.proveedor_nombre} onChange={e => elegirProveedor(e.target.value)} placeholder="Electro Sur Ltda." />
            <datalist id="proveedores">{proveedores.map(p => <option key={p.nombre} value={p.nombre} />)}</datalist></div>
          <div><label className="label-muted" style={lbl}>RUT proveedor</label>
            <input aria-label="RUT proveedor" className="input" style={ia('proveedor_rut')} value={d.proveedor_rut || ''} onChange={e => set({ proveedor_rut: e.target.value })}
              onBlur={() => d.proveedor_rut && set({ proveedor_rut: formatearRut(d.proveedor_rut) })} placeholder="76.123.456-7" />
            {d.proveedor_rut && avisoRut(d.proveedor_rut) && <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--danger)' }}>{avisoRut(d.proveedor_rut)}</span>}</div>

          {conIva ? <>
            <div><label className="label-muted" style={lbl}>Neto</label>
              <NumeroInput ariaLabel="Neto" className="input" style={ia('neto')} prefijo="$" value={d.neto} onChange={v => set(desdeNeto(v, d.exento))} /></div>
            <div><label className="label-muted" style={lbl}>IVA 19 %</label>
              <NumeroInput ariaLabel="IVA 19 %" className="input" style={ia('iva')} prefijo="$" value={d.iva} onChange={v => set({ iva: v, total: d.neto + d.exento + v })} /></div>
            <div><label className="label-muted" style={lbl}>Exento</label>
              <NumeroInput ariaLabel="Exento" className="input" style={ia('exento')} prefijo="$" value={d.exento} onChange={v => set(desdeNeto(d.neto, v))} /></div>
            <div><label className="label-muted" style={lbl}>Total</label>
              <NumeroInput ariaLabel="Total" className="input" style={ia('total')} prefijo="$" value={d.total} onChange={v => set(desdeTotal(v, d.exento))} title="Si escribes el total, el neto y el IVA se calculan solos" /></div>
          </> : (
            <div><label className="label-muted" style={lbl}>Total</label>
              <NumeroInput ariaLabel="Total" className="input" style={ia('total')} prefijo="$" value={d.total} onChange={v => set({ total: v, neto: 0, iva: 0, exento: d.tipo_doc === 'factura_exenta' ? v : 0 })} /></div>
          )}
          <p style={{ gridColumn: '1 / -1', margin: '-4px 0 0', fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>
            {conIva ? 'Escribe el neto o el total: lo demás se calcula. Con factura, el costo del trabajo es el neto (el IVA se recupera).'
              : 'Sin IVA recuperable: el costo del trabajo es el total.'}</p>

          <div style={{ gridColumn: '1 / -1' }}><label className="label-muted" style={lbl}>¿Para qué es? (centro de costo)</label>
            <select aria-label="¿Para qué es? (centro de costo)" className="input" value={destino} onChange={e => { setDestino(e.target.value); set({ partida_id: null }); setLineas(ls => ls.map(l => ({ ...l, partida_id: undefined, presupuesto_linea_id: undefined }))); }}>
              <option value="">Gasto general de la empresa</option>
              {(['Trabajos', 'Proyectos'] as const).map(g => destinos.some(x => x.grupo === g) && (
                <optgroup key={g} label={g}>{destinos.filter(x => x.grupo === g).map(x => <option key={x.valor} value={x.valor}>{x.etiqueta}</option>)}</optgroup>
              ))}
            </select></div>
          {fase20 && partidas.length > 0 && (
            <div style={{ gridColumn: 'span 2' }}><SelectorPartida partidas={partidas} value={d.partida_id} onChange={v => set({ partida_id: v || null })} /></div>
          )}
          {fase20 && (
            <div><label className="label-muted" style={lbl}>Tipo de costo</label>
              <select aria-label="Tipo de costo" className="input" value={d.tipo_costo || 'material'} onChange={e => set({ tipo_costo: e.target.value as TipoCosto })}>
                {TIPOS_COSTO.map(t => <option key={t.clave} value={t.clave}>{t.nombre}</option>)}
              </select></div>
          )}
          {destino.startsWith('cot:') && (
            <div style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column' }}>
              <LineasDocumento cotId={destino.slice(4)} partidas={partidas} partidaPorOmision={d.partida_id || null} lineas={lineas} onChange={setLineas}
                costo={conIva || d.tipo_doc === 'factura_exenta' ? d.neto + d.exento : d.total} total={d.total} />
            </div>
          )}
          <div><label className="label-muted" style={lbl}>Categoría</label>
            <input aria-label="Categoría" className="input" list="categorias-compra" value={d.categoria || ''} onChange={e => set({ categoria: e.target.value })} />
            <datalist id="categorias-compra">{CATEGORIAS_COMPRA.map(c => <option key={c} value={c} />)}</datalist></div>
          <div style={{ gridColumn: 'span 2' }}><label className="label-muted" style={lbl}>Detalle</label>
            <input aria-label="Detalle" className="input" style={ia('descripcion')} value={d.descripcion || ''} onChange={e => set({ descripcion: e.target.value })} placeholder="Cable 6 mm², automáticos, canaleta…" /></div>
          <div><label className="label-muted" style={lbl}>Vence (pago al proveedor)</label>
            <input aria-label="Vence (pago al proveedor)" className="input" type="date" value={d.vencimiento || ''} onChange={e => set({ vencimiento: e.target.value })} /></div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 'var(--fs-md)', color: 'var(--text)', cursor: 'pointer', alignSelf: 'end', paddingBottom: '0.5rem' }}>
            <input type="checkbox" checked={d.pagada} onChange={e => set({ pagada: e.target.checked, fecha_pago: e.target.checked ? d.fecha_pago || fechaLocal() : null })}
              style={{ accentColor: 'var(--y-brand)', width: 16, height: 16 }} /> Ya está pagada</label>
          {d.pagada && <div><label className="label-muted" style={lbl}>Fecha de pago</label>
            <input aria-label="Fecha de pago" className="input" type="date" value={d.fecha_pago || ''} onChange={e => set({ fecha_pago: e.target.value })} /></div>}
          <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer' }}><Paperclip size={13} /> {archivo ? archivo.name : d.archivo_path ? 'Cambiar respaldo' : 'Adjuntar foto o PDF'}
              <input type="file" accept="image/*,application/pdf" hidden onChange={e => setArchivo(e.target.files?.[0] || null)} /></label>
            {d.archivo_path && !archivo && <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { const u = await comprasService.urlArchivo(d.archivo_path!); if (u) abrirVentana(u); }}>
              <FileText size={13} /> Ver respaldo</button>}
            <LeerDocumentoIA archivo={archivo} onLeido={aplicarIA} />
          </div>
          {deIA.size > 0 && (
            <div style={{ gridColumn: '1 / -1', fontSize: 'var(--fs-sm)', color: 'var(--text)', background: 'var(--y-soft)', borderRadius: 8, padding: '0.45rem 0.7rem' }}>
              La IA prellenó lo marcado en amarillo: revísalo antes de guardar.
              {avisosIA.map(a => <span key={a} style={{ display: 'block', color: 'var(--danger)', marginTop: 2 }}>{a}</span>)}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '0.9rem 1.25rem', borderTop: '1px solid var(--border2)' }}>
          <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" onClick={guardar} disabled={guardando}>{guardando ? <Loader2 size={14} className="iv-spin" /> : <Check size={14} />} Guardar</button>
        </div>
      </div>
    </div>
  );
}

function ComprasContent() {
  const { puede } = usePermisos();
  const { success, error: toastError } = useToast();
  const params = useSearchParams(), router = useRouter();
  const trabajoParam = params.get('trabajo');
  const gestiona = puede('compras.gestionar');
  const [mes, setMes] = useState(() => (trabajoParam ? '' : mesDe(fechaLocal())));
  const [vista, setVista] = useState<'mes' | 'por_pagar'>('mes');
  const [destinoF, setDestinoF] = useState(trabajoParam ? `cot:${trabajoParam}` : '');
  const [busca, setBusca] = useState('');
  const [lista, setLista] = useState<Compra[]>([]);
  const [porPagar, setPorPagar] = useState<Compra[]>([]);
  const [destinos, setDestinos] = useState<Destino[]>([]);
  const [proveedores, setProveedores] = useState<{ nombre: string; rut: string | null }[]>([]);
  const [cargando, setCargando] = useState(true);
  const [falta, setFalta] = useState(false);
  // ?nueva=1 (accesos rápidos) abre el formulario.
  const [form, setForm] = useState<{ compra: Compra | null; inicial?: Partial<NuevaCompra>; alGuardar?: (id: string) => Promise<void> } | null>(() => (params.get('nueva') === '1' ? { compra: null } : null));

  // Desde Finanzas: la compra planificada (al ingresarla, el plan se borra) o la factura de un gasto fijo (queda enlazada a su mes).
  const plan = params.get('plan'), fijo = params.get('fijo'), mesFijo = params.get('mes'), montoFijo = Number(params.get('monto')) || 0;
  useEffect(() => {
    if (!gestiona) return;
    if (plan) {
      finanzasService.movimiento(plan).then(m => {
        if (!m) return;
        const montos = m.con_iva ? { tipo_doc: 'factura' as const, ...desdeTotal(m.monto, 0) } : { tipo_doc: 'boleta' as const, total: m.monto };
        setForm({ compra: null, inicial: { ...montos, descripcion: m.concepto, categoria: 'Otro', pagada: true, fecha_pago: fechaLocal() }, alGuardar: () => finanzasService.eliminar(m.id) });
      }).catch(() => toastError('No se pudo leer lo planificado'));
    } else if (fijo && mesFijo) {
      setForm({ compra: null, inicial: { ...desdeTotal(montoFijo, 0), descripcion: fijo, categoria: 'Servicios básicos', pagada: true, fecha_pago: fechaLocal() }, alGuardar: async id => {
        const c = await comprasService.una(id);
        await finanzasService.guardar({ tipo: 'gasto_fijo', estado: 'hecho', periodo: `${mesFijo}-01`, fecha: c.fecha_pago, monto: Number(c.total), con_iva: false, completo: true,
          concepto: fijo, trabajador_id: null, cotizacion_id: null, compra_id: id, nota: null });
      } });
    }
  }, [plan, fijo, mesFijo, montoFijo, gestiona, toastError]);
  const alListo = async (id: string) => {
    const seguir = form?.alGuardar;
    setForm(null);
    if (seguir) {
      try { await seguir(id); router.push(`/finanzas${mesFijo ? `?mes=${mesFijo}` : ''}`); return; }
      catch (e) { toastError(`La compra quedó ingresada, pero no se pudo actualizar Finanzas: ${(e as { message?: string } | null)?.message || ''}`); }
    }
    cargar();
  };

  const cargar = useCallback(async () => {
    try {
      const [l, p] = await Promise.all([
        comprasService.listar(mes ? { desde: `${mes}-01`, hasta: finDeMes(mes) } : {}),
        comprasService.porPagar(),
      ]);
      setLista(l); setPorPagar(p);
    } catch (e) { if (faltaFase15(e)) setFalta(true); else toastError('No se pudieron cargar las compras: ' + (e instanceof Error ? e.message : '')); }
    finally { setCargando(false); }
  }, [mes, toastError]);
  useEffect(() => { cargar(); }, [cargar]);

  useEffect(() => {
    Promise.all([trabajosService.listar().catch(() => []), proyectosService.listar().catch(() => [])]).then(([t, p]) => setDestinos([
      ...t.map(x => ({ valor: `cot:${x.id}`, etiqueta: `IV-${String(x.folio).padStart(4, '0')} · ${x.titulo || 'Cotización'}${x.clientes?.nombre_cliente ? ` · ${x.clientes.nombre_cliente}` : ''}`, grupo: 'Trabajos' as const })),
      ...p.map(x => ({ valor: `proy:${x.id}`, etiqueta: `${folioProyecto(x.folio)} · ${x.nombre}`, grupo: 'Proyectos' as const })),
    ]));
    // Proveedores ya usados, para autocompletar nombre y RUT.
    comprasService.listar().then(cs => {
      const m = new Map<string, { nombre: string; rut: string | null }>();
      for (const c of cs) if (!m.has(c.proveedor_nombre.toLowerCase())) m.set(c.proveedor_nombre.toLowerCase(), { nombre: c.proveedor_nombre, rut: c.proveedor_rut });
      setProveedores([...m.values()].sort((a, b) => a.nombre.localeCompare(b.nombre)));
    }).catch(() => {});
  }, []);

  const etiquetaDestino = (c: Compra) => c.cotizacion_id ? destinos.find(d => d.valor === `cot:${c.cotizacion_id}`)?.etiqueta || 'Trabajo'
    : c.proyecto_id ? destinos.find(d => d.valor === `proy:${c.proyecto_id}`)?.etiqueta || 'Proyecto' : 'General';

  const base = vista === 'por_pagar' ? porPagar : lista;
  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return base
      .filter(c => !destinoF || (destinoF === 'general' ? !c.cotizacion_id && !c.proyecto_id : destinoF === `cot:${c.cotizacion_id}` || destinoF === `proy:${c.proyecto_id}`))
      .filter(c => !q || `${c.proveedor_nombre} ${c.proveedor_rut || ''} ${c.folio || ''} ${c.descripcion || ''} ${c.categoria || ''}`.toLowerCase().includes(q));
  }, [base, destinoF, busca]);

  const signo = (c: Compra) => (c.tipo_doc === 'nota_credito' ? -1 : 1);
  const netoMes = lista.reduce((s, c) => s + signo(c) * (Number(c.neto) + Number(c.exento) + (tipoDoc(c.tipo_doc).conIva ? 0 : Number(c.total))), 0);
  const ivaMes = lista.reduce((s, c) => s + signo(c) * Number(c.iva), 0);
  const deudaTotal = porPagar.reduce((s, c) => s + Number(c.total), 0);
  const vencidas = porPagar.filter(c => c.vencimiento && c.vencimiento < fechaLocal());

  const togglePagada = async (c: Compra) => {
    try { await comprasService.marcarPagada(c.id, !c.pagada, fechaLocal()); success(c.pagada ? 'Marcada por pagar' : 'Marcada pagada'); cargar(); }
    catch (e) { toastError(mensajeCompra(e)); }
  };
  const eliminar = async (c: Compra) => {
    if (!(await confirmar(`¿Eliminar ${tipoDoc(c.tipo_doc).nombre.toLowerCase()} ${c.folio || ''} de ${c.proveedor_nombre}? No se puede deshacer.`))) return;
    try { await comprasService.eliminar(c); success('Compra eliminada'); cargar(); }
    catch (e) { toastError(mensajeCompra(e)); }
  };
  const exportar = async () => {
    // Las partidas de cada trabajo (fase 20), para la columna «Partida».
    const cots = [...new Set(filtradas.map(c => c.cotizacion_id).filter((x): x is string => !!x && filtradas.some(k => k.cotizacion_id === x && k.partida_id)))];
    const partidas = new Map((await Promise.all(cots.map(async id => [id, await controlProyectoService.partidasDe(id)] as const))));
    const partidaDe = (c: Compra) => (c.partida_id ? etiquetaPartida(partidas.get(c.cotizacion_id || '')?.find(p => p.id === c.partida_id)) : '');
    await descargarExcel([{
      nombre: mes ? `Compras ${mes}` : 'Compras',
      filas: filtradas.map(c => ({
        Fecha: c.fecha, Documento: tipoDoc(c.tipo_doc).nombre, 'N°': c.folio || '', 'RUT proveedor': c.proveedor_rut || '', Proveedor: c.proveedor_nombre,
        Neto: signo(c) * Number(c.neto), Exento: signo(c) * Number(c.exento), IVA: signo(c) * Number(c.iva), Total: signo(c) * Number(c.total),
        Categoría: c.categoria || '', Detalle: c.descripcion || '', 'Centro de costo': etiquetaDestino(c),
        ...('tipo_costo' in c ? { Partida: partidaDe(c), 'Tipo de costo': nombreTipo(c.tipo_costo || 'material') } : {}),
        Pagada: c.pagada ? 'Sí' : 'No', 'Fecha pago': c.fecha_pago || '',
      })),
    }], `Compras_${mes || 'todas'}.xlsx`);
  };

  if (falta) return <div className="anim-in"><PageHeader title="Compras a proveedores" /><FaltaSQL archivo="supabase_fase15_revision.sql" /></div>;

  return (
    <div className="anim-in">
      {form && <FormCompra compra={form.compra} inicial={form.inicial} destinos={destinos} proveedores={proveedores} destinoInicial={destinoF.startsWith('cot:') || destinoF.startsWith('proy:') ? destinoF : ''}
        onClose={() => setForm(null)} onListo={alListo} />}
      <PageHeader title="Compras a proveedores"
        subtitle="Facturas y boletas de lo que se compra: IVA crédito, costo real de cada trabajo y lo que falta pagar."
        actions={<>
          <button className="btn btn-ghost" onClick={exportar} disabled={!filtradas.length}><Download size={14} /> Excel</button>
          {gestiona && <button className="btn btn-primary" onClick={() => setForm({ compra: null })}><Plus size={14} /> Nueva compra</button>}
        </>} />

      <Cifras>
        <Cifra titulo={`Costo ${mes ? `de ${nombreMes(mes)}` : 'total'} (neto)`} valor={formatCLP(netoMes)} />
        <Cifra titulo={mes ? 'IVA crédito del mes' : 'IVA crédito'} valor={formatCLP(ivaMes)} title="IVA de las facturas de compra: se descuenta del IVA de las ventas" detalle="Se descuenta del IVA de las ventas" />
        <Cifra titulo="Por pagar a proveedores" valor={formatCLP(deudaTotal)} activa={vista === 'por_pagar'} onClick={() => setVista(v => (v === 'por_pagar' ? 'mes' : 'por_pagar'))}
          detalle={vencidas.length ? <span style={{ color: 'var(--danger)' }}>{vencidas.length} vencida{vencidas.length === 1 ? '' : 's'}</span> : porPagar.length === 1 ? '1 compra' : `${porPagar.length} compras`} />
      </Cifras>

      <div className="panel-y">
        <BarraLista busca={busca} onBusca={setBusca} placeholder="Proveedor, RUT, N° o detalle…">
          <Segmentos valor={vista} onCambio={setVista} opciones={[{ clave: 'mes', texto: 'Por mes' }, { clave: 'por_pagar', texto: 'Por pagar', cuenta: porPagar.length }]} />
          {vista === 'mes' && (
            <span style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
              <input className="input" type="month" value={mes} onChange={e => setMes(e.target.value)} style={{ width: 205 }} aria-label="Mes" />
              {mes && <button className="btn btn-ghost btn-sm" onClick={() => setMes('')}>Todos los meses</button>}
            </span>
          )}
          <select className="input" value={destinoF} onChange={e => setDestinoF(e.target.value)} style={{ maxWidth: 260 }} aria-label="Centro de costo">
            <option value="">Todos los centros de costo</option>
            <option value="general">Gasto general</option>
            {destinos.map(d => <option key={d.valor} value={d.valor}>{d.etiqueta}</option>)}
          </select>
        </BarraLista>

        {cargando ? <div style={{ padding: '1.5rem' }}><div className="skeleton" style={{ height: 140 }} /></div>
          : filtradas.length === 0 ? <Vacio icono={ShoppingCart} titulo={vista === 'por_pagar' ? 'No hay compras por pagar' : 'No hay compras en esta vista'}
              accion={gestiona && vista === 'mes' && <button className="btn btn-ghost" onClick={() => setForm({ compra: null })}><Plus size={13} /> Ingresar una compra</button>} />
          : filtradas.map(c => {
            const t = tipoDoc(c.tipo_doc);
            const vencida = !c.pagada && c.vencimiento && c.vencimiento < fechaLocal();
            return (
              <div key={c.id} style={{ display: 'flex', gap: 12, padding: '0.8rem 1rem', borderTop: '1px solid var(--border2)', alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ flex: '1 1 260px', minWidth: 0 }}>
                  <span style={{ display: 'block', fontWeight: 600, color: 'var(--text)', fontSize: 'var(--fs-md)' }}>{c.proveedor_nombre}
                    <span style={{ fontWeight: 400, color: 'var(--muted)' }}> · {t.corto}{c.folio ? ` ${c.folio}` : ''}</span></span>
                  <span style={{ display: 'block', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                    {formatDate(c.fecha)} · {etiquetaDestino(c)}{c.categoria ? ` · ${c.categoria}` : ''}{c.descripcion ? ` · ${c.descripcion}` : ''}</span>
                </span>
                <span style={{ textAlign: 'right', minWidth: 130 }}>
                  <span style={{ display: 'block', fontWeight: 700, color: c.tipo_doc === 'nota_credito' ? 'var(--success)' : 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>
                    {c.tipo_doc === 'nota_credito' ? '−' : ''}{formatCLP(Number(c.total))}</span>
                  {t.conIva && <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>neto {formatCLP(Number(c.neto) + Number(c.exento))} · IVA {formatCLP(Number(c.iva))}</span>}
                </span>
                <span style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  {c.tipo_doc !== 'nota_credito' && (
                    <button type="button" className="chip-boton" disabled={!gestiona || esDeGasto(c)} onClick={() => togglePagada(c)} title={gestiona && !esDeGasto(c) ? 'Cambiar' : undefined}><Chip color={c.pagada ? 'var(--success)' : vencida ? 'var(--danger)' : 'var(--warning)'}>
                      {c.pagada ? `Pagada${c.fecha_pago ? ` ${formatDate(c.fecha_pago)}` : ''}` : vencida ? `Vencida ${formatDate(c.vencimiento)}` : c.vencimiento ? `Vence ${formatDate(c.vencimiento)}` : 'Por pagar'}</Chip></button>
                  )}
                  {c.archivo_path && <button className="btn btn-ghost btn-xs" aria-label="Ver respaldo" title="Ver respaldo"
                    onClick={async () => { const u = await comprasService.urlArchivo(c.archivo_path!); if (u) abrirVentana(u); }}><FileText size={13} /></button>}
                  {esDeGasto(c) && <Link className="btn btn-ghost btn-xs" href="/gastos" title="La rindió alguien del equipo: se corrige desde Gastos">Rendida</Link>}
                  {gestiona && !esDeGasto(c) && <button className="btn btn-ghost btn-xs" aria-label="Editar" onClick={() => setForm({ compra: c })}><Pencil size={13} /></button>}
                  {gestiona && !esDeGasto(c) && <button className="btn btn-ghost btn-xs" aria-label="Eliminar" onClick={() => eliminar(c)}><Trash2 size={13} /></button>}
                </span>
              </div>
            );
          })}
        <div style={{ padding: '0.75rem 1rem', borderTop: '1px solid var(--border2)', color: 'var(--muted)', fontSize: 'var(--fs-sm)' }}>{filtradas.length} documento{filtradas.length === 1 ? '' : 's'}</div>
      </div>
    </div>
  );
}

export default function ComprasPage() {
  return <Suspense fallback={<div className="skeleton" style={{ height: 200 }} />}><ComprasContent /></Suspense>;
}
