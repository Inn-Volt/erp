'use client';

/**
 * Rendir un gasto: monto, fecha, tipo, detalle, la boleta (foto o archivo) y a qué corresponde
 * (obligatorio): un trabajo (cotización aprobada) o un proyecto — así suma al costo real y
 * se compara con lo cotizado — o, con la fase 44, un informe de servicio o una tarea. No se
 * aprueba: queda «rendido».
 *   · Sin la fase 19: si la persona tiene un anticipo vigente, se rinde contra él.
 *   · Con la fase 19 (fondos): «¿Con qué pagaste?» sale del fondo lo que alcance y el resto se le
 *     debe; la boleta es obligatoria salvo que no le dieran nada; quien paga puede usar la tarjeta
 *     de la empresa. Con `gasto`, corrige uno ya rendido (lo observado vuelve a «rendido»).
 *   · Con la fase 20: «Partida (opcional)» del trabajo, para el control de presupuesto por partida, y
 *     «Leer con IA» la foto de la boleta (prellena monto, fecha y detalle; lo leído queda en amarillo).
 *   · Con la fase 45, si le dieron factura, la base crea la compra: el IVA queda anotado y el trabajo
 *     suma el neto, sin ingresarla otra vez en Compras.
 *   · Con `inicial` (fase 22) se abre ya llenado: desde «Registrar compra (IA)» (monto, detalle de lo
 *     comprado y la foto) o desde «Agregar gasto» del análisis (partida y categoría).
 */

import { useEffect, useState } from 'react';
import { Loader2, Plus, Receipt, X } from 'lucide-react';
import NumeroInput from '@/components/NumeroInput';
import FotoOArchivo from '@/components/FotoOArchivo';
import OpcionesDestino from '@/components/gastos/OpcionesDestino';
import DatosFactura from '@/components/gastos/DatosFactura';
import { Segmentos } from '@/components/Piezas';
import { archivosOT, CATEGORIAS_GASTO, gastosService, type CategoriaGasto, type Gasto } from '@/services/operacion';
import type { Anticipo } from '@/services/fase5';
import { fondosService } from '@/services/fondos';
import { opcionesDePago, repartoPrevisto } from '@/lib/fondos';
import { useFase } from '@/lib/fases';
import { columnasDestino, destinoDe, opcionDe, type DestinoGasto } from '@/lib/destinoGasto';
import { avisoReceptor, conMontos, facturaLeida, facturaVacia, faltaEnFactura, otrosDe, paraGuardar, type FacturaGasto, type Respaldo } from '@/lib/facturaGasto';
import { partidaValida } from '@/lib/controlProyecto';
import { INNVOLT_INFO } from '@/types';
import SelectorPartida, { usePartidasDe } from '@/components/trabajos/SelectorPartida';
import LeerDocumentoIA from '@/components/LeerDocumentoIA';
import LineasDocumento, { nuevaLineaDocumento } from '@/components/LineasDocumento';
import { anteproyectoService, type LineaDocumentoEdit } from '@/services/anteproyecto';
import type { LecturaDocumento } from '@/lib/leerDocumento';
import { usePermisos } from '@/hooks/usePermisos';
import { useToast } from '@/hooks/useToast';
import { fechaLocal, formatCLP } from '@/utils';

/** Lo que trae un gasto nuevo que se abre ya llenado. */
export interface InicialGasto {
  monto?: number; fecha?: string; descripcion?: string; categoria?: CategoriaGasto; partida_id?: string | null;
  lineas?: LineaDocumentoEdit[]; boleta?: File | null;
  /** Lo que se compró venía con factura (fase 45). */
  factura?: FacturaGasto;
}

export default function NuevoGasto({ destinos, destinoInicial, anticipos, gasto, inicial, onClose, onListo }: {
  destinos: DestinoGasto[]; destinoInicial: string; anticipos: Anticipo[];
  /** Corregir un gasto ya rendido (o observado). */
  gasto?: Gasto | null;
  /** Un gasto nuevo ya llenado (fase 22). */
  inicial?: InicialGasto;
  onClose: () => void; onListo: () => void;
}) {
  const { success, error: toastError } = useToast();
  const { puede } = usePermisos();
  const fondos = useFase(19);
  const vigentes = anticipos.filter(a => a.estado === 'entregado');
  const [f, setF] = useState({
    fecha: gasto?.fecha || inicial?.fecha || fechaLocal(), monto: gasto ? Number(gasto.monto) : inicial?.monto || 0,
    categoria: (gasto?.categoria || inicial?.categoria || 'combustible') as CategoriaGasto,
    descripcion: gasto?.descripcion || inicial?.descripcion || '', destino: gasto ? destinoDe(gasto) : destinoInicial, anticipo_id: vigentes[0]?.id || '',
    pagado_con: (gasto?.pagado_con === 'empresa' ? 'empresa' : 'fondo') as 'fondo' | 'empresa',
    partida_id: gasto?.partida_id || inicial?.partida_id || '',
  });
  // Fase 20: la partida del trabajo elegido (opcional).
  const fase20 = useFase(20);
  const fase44 = useFase(44);
  // Fase 45: qué le dieron. Con factura, el neto y el IVA siguen al monto.
  const fase45 = useFase(45);
  const [respaldo, setRespaldo] = useState<Respaldo>(gasto?.factura || inicial?.factura ? 'factura' : gasto?.sin_boleta ? 'nada' : 'boleta');
  const [factura, setFactura] = useState<FacturaGasto>(() => gasto?.factura || inicial?.factura || facturaVacia());
  const [otros, setOtros] = useState(() => { const x = gasto?.factura || inicial?.factura; return x ? otrosDe(x, gasto ? Number(gasto.monto) : inicial?.monto || 0) : 0; });
  const conFactura = fase45 && respaldo === 'factura';
  const cambiarMonto = (monto: number) => { setF(x => ({ ...x, monto })); setFactura(x => conMontos(x, monto, otros)); };
  const cambiarOtros = (v: number) => { setOtros(v); setFactura(x => conMontos(x, f.monto, v)); };
  const partidas = usePartidasDe(f.destino.startsWith('cot:') ? f.destino.slice(4) : null, fase20);
  // El detalle de lo comprado (por partida y material del presupuesto).
  const [lineas, setLineas] = useState<LineaDocumentoEdit[]>(() => inicial?.lineas || []);
  useEffect(() => {
    if (!gasto?.id) return;
    anteproyectoService.lineasDe({ gastoId: gasto.id }).then(ls => setLineas(ls.map(l => nuevaLineaDocumento({
      descripcion: l.descripcion, cantidad: l.cantidad, unidad: l.unidad || '', monto: Number(l.monto), partida_id: l.partida_id, presupuesto_linea_id: l.presupuesto_linea_id, tipo: l.tipo,
    })))).catch(() => toastError('No se pudo leer el detalle del gasto'));
  }, [gasto?.id, toastError]);
  // «Leer con IA» la boleta: lo que leyó queda en amarillo para revisar.
  const [deIA, setDeIA] = useState<Set<string>>(new Set());
  const [avisosIA, setAvisosIA] = useState<string[]>([]);
  const ia = (k: string): React.CSSProperties | undefined => (deIA.has(k) ? { background: 'var(--y-soft)' } : undefined);
  const aplicarIA = ({ doc, avisos, receptor_rut }: LecturaDocumento) => {
    const detalle = [doc.proveedor_nombre, doc.descripcion].filter(Boolean).join(' · ').slice(0, 120);
    setF(x => ({ ...x, ...(doc.total ? { monto: doc.total } : {}), ...(doc.fecha ? { fecha: doc.fecha } : {}), ...(detalle ? { descripcion: detalle } : {}) }));
    setDeIA(new Set([doc.total ? 'monto' : '', doc.fecha ? 'fecha' : '', detalle ? 'descripcion' : ''].filter(Boolean)));
    const esFactura = fase45 && /^factura/.test(doc.tipo_doc) && doc.total > 0;
    if (esFactura) {
      const leida = facturaLeida(doc);
      setRespaldo('factura'); setFactura(leida); setOtros(otrosDe(leida, doc.total));
    } else if (respaldo === 'factura' && doc.total) setFactura(x => conMontos(x, doc.total, otros));
    setAvisosIA([
      ...(esFactura ? avisos : avisos.filter(a => !/RUT/.test(a))),
      esFactura ? avisoReceptor(receptor_rut, INNVOLT_INFO) : null,
      respaldo === 'factura' && !esFactura && doc.tipo_doc === 'boleta' ? 'Esto parece una boleta, no una factura: revisa qué te dieron.' : null,
    ].filter((a): a is string => !!a));
    if (doc.lineas.length) {
      setLineas(doc.lineas.map(l => nuevaLineaDocumento({ descripcion: l.descripcion, cantidad: l.cantidad, unidad: l.unidad, monto: l.monto, tipo: f.categoria === 'materiales' ? 'material' : 'operacion' })));
    }
    if (!doc.total && !doc.fecha && !detalle) toastError('La IA no encontró datos en la boleta: complétala a mano.');
  };
  const [boleta, setBoleta] = useState<File | null>(() => inicial?.boleta || null);
  const [guardando, setGuardando] = useState(false);
  // Lo disponible en el fondo (al corregir, cuenta también lo que este gasto ya tomaba).
  const [disponible, setDisponible] = useState<number | null>(null);
  useEffect(() => {
    if (!fondos) return;
    fondosService.situacion().then(c => setDisponible(c.disponible + (gasto ? Number(gasto.monto_fondo) || 0 : 0))).catch(() => setDisponible(null));
  }, [fondos, gasto]);
  const lbl = { display: 'block', marginBottom: 6 } as const;
  const fijo = !!destinoInicial && destinos.some(o => o.valor === destinoInicial);
  // Al corregir, el destino puede ya no estar entre los que se ofrecen (una tarea terminada, por ejemplo).
  const actual = gasto && !destinos.some(o => o.valor === destinoDe(gasto)) ? opcionDe(gasto) : null;
  const puedeTarjeta = puede('gastos.aprobar');
  const reparto = repartoPrevisto(f.monto, disponible ?? 0);
  const opciones = opcionesDePago(f.monto, disponible ?? 0, puedeTarjeta);
  const tieneBoleta = !!boleta || !!gasto?.boleta_path;

  const guardar = async () => {
    if (!(f.monto > 0)) { toastError('Ingresa el monto'); return; }
    if (!f.destino) { toastError('Elige a qué corresponde el gasto'); return; }
    if (fondos && !tieneBoleta && respaldo !== 'nada') { toastError(conFactura ? 'Agrega la factura, con foto o archivo' : 'Agrega la boleta, con foto o archivo (o elige «Nada»)'); return; }
    const falta = conFactura ? faltaEnFactura(factura) : null;
    if (falta) { toastError(falta); return; }
    if (fase20 && partidas.length && !partidaValida(f.partida_id, partidas)) { toastError('Esa partida ya no está en el trabajo: elige otra.'); return; }
    const deTrabajo = f.destino.startsWith('cot:');
    setGuardando(true);
    try {
      const boleta_path = boleta && respaldo !== 'nada' ? await archivosOT.subir('gastos', boleta) : gasto?.boleta_path ?? null;
      const datos = {
        fecha: f.fecha, monto: f.monto, categoria: f.categoria, descripcion: f.descripcion.trim() || null, boleta_path,
        ...columnasDestino(f.destino, fase44),
        ...(fondos ? { pagado_con: f.pagado_con, sin_boleta: respaldo === 'nada' && !boleta_path } : f.anticipo_id && !gasto ? { anticipo_id: f.anticipo_id } : {}),
        ...(fase20 ? { partida_id: deTrabajo && f.partida_id ? f.partida_id : null } : {}),
        ...(fase45 ? { factura: conFactura ? paraGuardar(factura) : null } : {}),
      } as Partial<Gasto>;
      let gastoId = gasto?.id || '';
      if (gasto) {
        await gastosService.actualizar(gasto.id, datos);
        if (boleta && gasto.boleta_path && boleta_path !== gasto.boleta_path) archivosOT.eliminar(gasto.boleta_path);
        success(gasto.estado === 'observado' ? 'Gasto corregido: vuelve a «rendido»' : 'Gasto actualizado');
      } else {
        gastoId = await gastosService.crear(datos);
        success(fondos && f.pagado_con !== 'empresa' && reparto.propio > 0 ? `Gasto rendido: te debemos ${formatCLP(reparto.propio)}` : 'Gasto rendido');
      }
      if (gastoId) await anteproyectoService.guardarLineas({ gasto_id: gastoId }, deTrabajo ? lineas : []);
      onListo();
    } catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo rendir'); }
    finally { setGuardando(false); }
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 260 }}>
      <div role="dialog" aria-modal="true" aria-label={gasto ? 'Corregir el gasto' : 'Rendir un gasto'} className="modal-box" style={{ maxWidth: 480, display: 'flex', flexDirection: 'column', maxHeight: '92vh' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem 1.25rem', borderBottom: '1px solid var(--border2)' }}>
          <p className="section-label" style={{ margin: 0 }}><Receipt size={16} /> {gasto ? (gasto.estado === 'observado' ? 'Corregir el gasto observado' : 'Corregir el gasto') : 'Rendir un gasto'}</p>
          <button onClick={onClose} aria-label="Cerrar" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)' }}><X size={17} /></button>
        </div>
        <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto' }}>
          {gasto?.estado === 'observado' && gasto.motivo_rechazo && (
            <p style={{ margin: 0, padding: '0.5rem 0.7rem', borderRadius: 8, background: 'rgba(220,38,38,.08)', color: 'var(--danger)', fontSize: 'var(--fs-md)' }}>
              Observado: {gasto.motivo_rechazo}</p>
          )}
          <div><label className="label-muted" style={lbl}>¿A qué corresponde? *</label>
            <select aria-label="¿A qué corresponde?" className="input" value={f.destino} disabled={fijo} onChange={e => {
              setF({ ...f, destino: e.target.value, partida_id: '' });
              setLineas(ls => ls.map(l => ({ ...l, partida_id: undefined, presupuesto_linea_id: undefined })));
            }}>
              <option value="">Elegir…</option>
              <OpcionesDestino destinos={actual ? [actual, ...destinos] : destinos} />
            </select>
            {destinos.length === 0 && <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>Aún no hay trabajos aprobados ni proyectos.</p>}
            {f.destino.startsWith('inf:') && <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>Si el informe es de un trabajo, el gasto suma también a su costo.</p>}</div>
          <div><p className="label-muted" style={{ ...lbl, marginTop: 0 }}>¿Qué te dieron?{fondos ? ' *' : ''}</p>
            <Segmentos etiqueta="Qué te dieron" valor={respaldo === 'factura' && !fase45 ? 'boleta' : respaldo} onCambio={r => { setRespaldo(r); if (r === 'factura') setFactura(x => (otrosDe(x, f.monto) === otros ? x : conMontos(x, f.monto, otros))); }}
              opciones={[{ clave: 'boleta' as Respaldo, texto: 'Boleta' }, ...(fase45 ? [{ clave: 'factura' as Respaldo, texto: 'Factura' }] : []), ...(fondos ? [{ clave: 'nada' as Respaldo, texto: 'Nada' }] : [])]} />
            {respaldo !== 'nada' && <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
              <FotoOArchivo resaltar={fondos && !tieneBoleta} onElegir={setBoleta} />
              {tieneBoleta && <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {boleta ? boleta.name : `Ya tiene su ${conFactura ? 'factura' : 'boleta'}: elige otra para cambiarla`}</span>}
              <LeerDocumentoIA archivo={boleta} onLeido={aplicarIA} />
            </div>}</div>
          {deIA.size > 0 && (
            <p style={{ margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--text)', background: 'var(--y-soft)', borderRadius: 8, padding: '0.45rem 0.7rem' }}>
              La IA prellenó lo marcado en amarillo: revísalo antes de rendir.
              {avisosIA.map(a => <span key={a} style={{ display: 'block', color: 'var(--danger)', marginTop: 2 }}>{a}</span>)}
            </p>
          )}
          {fase20 && <SelectorPartida partidas={partidas} value={f.partida_id} onChange={v => setF({ ...f, partida_id: v })} />}
          {f.destino.startsWith('cot:') && f.monto > 0 && (
            <LineasDocumento cotId={f.destino.slice(4)} partidas={partidas} partidaPorOmision={f.partida_id || null} lineas={lineas} onChange={setLineas}
              costo={conFactura ? f.monto - factura.iva : f.monto} total={f.monto} />
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div><label className="label-muted" style={lbl}>{conFactura ? 'Total con IVA *' : 'Monto *'}</label><NumeroInput ariaLabel="Monto" className="input" prefijo="$" style={ia('monto')} value={f.monto} onChange={cambiarMonto} /></div>
            <div><label className="label-muted" style={lbl}>Fecha</label><input aria-label="Fecha" className="input" type="date" style={ia('fecha')} value={f.fecha} onChange={e => setF({ ...f, fecha: e.target.value })} /></div>
          </div>
          {conFactura && <DatosFactura factura={factura} otros={otros} combustible={f.categoria === 'combustible'} deIA={deIA.size > 0}
            onCambio={x => setFactura(y => ({ ...y, ...x }))} onOtros={cambiarOtros} />}
          <div><label className="label-muted" style={lbl}>Tipo</label>
            <select aria-label="Tipo" className="input" value={f.categoria} onChange={e => setF({ ...f, categoria: e.target.value as CategoriaGasto })}>
              {CATEGORIAS_GASTO.map(c => <option key={c.clave} value={c.clave}>{c.nombre}</option>)}</select></div>
          <div><label className="label-muted" style={lbl}>Detalle</label><input aria-label="Detalle" className="input" style={ia('descripcion')} value={f.descripcion} onChange={e => setF({ ...f, descripcion: e.target.value })} placeholder="Bencina camioneta, peaje Ruta 68…" /></div>

          {fondos ? (
            <div>
              <label className="label-muted" style={lbl}>¿Con qué pagaste?</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {opciones.map(o => (
                  <label key={o.valor} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 'var(--fs-md)', color: 'var(--text)', cursor: 'pointer' }}>
                    <input type="radio" name="pagado_con" checked={f.pagado_con === o.valor} onChange={() => setF({ ...f, pagado_con: o.valor })} style={{ accentColor: 'var(--y-brand)' }} /> {o.texto}
                  </label>
                ))}
              </div>
              {f.monto > 0 && f.pagado_con === 'fondo' && disponible !== null && (
                <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-sm)', color: 'var(--text)', background: 'var(--bg3)', borderRadius: 8, padding: '0.45rem 0.7rem' }}>
                  {reparto.como === 'fondo' ? <>Sale <b>{formatCLP(reparto.delFondo)}</b> de tu fondo (te quedan {formatCLP((disponible ?? 0) - reparto.delFondo)}).</>
                    : reparto.como === 'mixto' ? <>Sale <b>{formatCLP(reparto.delFondo)}</b> de tu fondo y te devolvemos <b>{formatCLP(reparto.propio)}</b> que pusiste.</>
                    : <>No tienes fondo: te devolvemos <b>{formatCLP(reparto.propio)}</b>.</>}
                </p>
              )}
              {f.pagado_con === 'empresa' && <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>No sale de ningún fondo ni se le debe a nadie: suma al costo del trabajo.</p>}
            </div>
          ) : vigentes.length > 0 && !gasto && (
            <div><label className="label-muted" style={lbl}>Rendir contra el anticipo</label>
              <select aria-label="Rendir contra el anticipo" className="input" value={f.anticipo_id} onChange={e => setF({ ...f, anticipo_id: e.target.value })}>
                <option value="">No (lo pagué yo: me lo reembolsan)</option>
                {vigentes.map(a => <option key={a.id} value={a.id}>AN-{String(a.folio).padStart(4, '0')} · saldo {formatCLP(a.saldo ?? a.monto)}{a.motivo ? ` · ${a.motivo}` : ''}</option>)}
              </select></div>
          )}

        </div>
        <div style={{ padding: '0.9rem 1.25rem', borderTop: '1px solid var(--border2)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" onClick={guardar} disabled={guardando}>{guardando ? <Loader2 size={14} className="iv-spin" /> : <Plus size={14} />} {gasto ? 'Guardar' : 'Rendir'}</button>
        </div>
      </div>
    </div>
  );
}
