'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Plus, Search, Trash2, Edit3, X, Loader2, Package, Layers, Save,
  FileUp, FileDown, ExternalLink, RefreshCw, Percent,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { catalogoService, recetasService } from '@/services/catalogo';
import NumeroInput from '@/components/NumeroInput';
import { useToast } from '@/hooks/useToast';
import { formatCLP, cleanNumber, costoReceta, parseCategoria } from '@/utils';
import type {
  CatalogoItem, RecetaConComponentes, CategoriaItem,
} from '@/types';
import {
  CATEGORIA_LABELS, CATEGORIAS_ORDEN, CATEGORIA_COLORS, UNIDADES,
} from '@/types';
import { fetchConSesion } from '@/lib/fetchConSesion';
import EditorReceta from '@/components/cotizador/EditorReceta';
import { catalogoCotService, familiasService, recetasCotService } from '@/services/cotizador';
import { precioCatalogo } from '@/lib/cotizador/calculo';
import { gananciaDesdeUtilidad, utilidadDesdeGanancia } from '@/lib/cotizador/utilidad';

/** En pantalla se habla de utilidad (% del precio que queda); por dentro se guarda la ganancia (lo que se suma al costo). */
const util = (g: number | null | undefined) => (g === null || g === undefined ? null : Math.round(utilidadDesdeGanancia(g) * 10) / 10);
const gan = (u: number) => Math.round(gananciaDesdeUtilidad(u) * 100) / 100;
import type { ArticuloCatalogo, Familia } from '@/lib/cotizador/tipos';
import type { RecetaCompleta } from '@/lib/cotizador/recetas';
import PageHeader from '@/components/PageHeader';
import { usePermisos } from '@/hooks/usePermisos';
import { confirmar, pedirTexto } from '@/components/Dialogos';

// ─── Estilos base ─────────────────────────────────────────────────────────────
const field: React.CSSProperties = {
  background: 'var(--input-bg)', border: '1px solid var(--input-border)', color: 'var(--text)',
  fontFamily: 'var(--font-body)', fontSize: 'var(--fs-md)', padding: '0.5rem 0.7rem',
  outline: 'none', width: '100%', borderRadius: 'var(--r-sm)',
};
const fieldLabel: React.CSSProperties = {
  fontSize: 'var(--fs-sm)', color: 'var(--muted)', marginBottom: '0.25rem', display: 'block',
  fontFamily: 'var(--font-display)', fontWeight: 700,
};

// ══════════════════════════════════════════════════════════════════════════════
// MODAL: Ítem de catálogo (con familia de precio, utilidad propia y mano de obra ligada)
// ══════════════════════════════════════════════════════════════════════════════
type ItemEdit = Partial<CatalogoItem> & {
  familia_precio_id?: string | null; ganancia_propia?: number | null; marca?: string | null; modelo?: string | null;
  garantia?: string | null; mano_obra_id?: string | null; mano_obra_por_unidad?: number | null; ultimo_motivo?: string | null;
};

function ItemModal({ item, familias, manosDeObra, conFase4, onClose, onSaved }: {
  item: ItemEdit | null;
  familias: Familia[];
  manosDeObra: CatalogoItem[];
  conFase4: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { success, error } = useToast();
  const [form, setForm] = useState<ItemEdit>({
    descripcion: '', categoria: 'material', unidad: 'un', costo: 0, codigo: '', proveedor: '', link: '', ...item,
  });
  const [saving, setSaving] = useState(false);
  const set = (k: keyof ItemEdit, v: unknown) => setForm(p => ({ ...p, [k]: v }));
  const catalogoDe = form.categoria === 'material' ? 'bodega' : 'servicios';
  const familia = familias.find(f => f.id === form.familia_precio_id) || null;
  const ganancia = form.ganancia_propia ?? familia?.ganancia ?? null;
  const precio = precioCatalogo(cleanNumber(form.costo), ganancia, familia?.redondeo || 1);

  const guardar = async () => {
    if (!form.descripcion?.trim()) { error('La descripción es obligatoria'); return; }
    let motivo: string | null = null;
    if (conFase4 && (item?.ganancia_propia ?? null) !== (form.ganancia_propia ?? null) && item?.id) {
      motivo = (await pedirTexto({ mensaje: '¿Por qué cambias la utilidad propia de este producto?', largo: true }))?.trim() || null;
      if (!motivo) return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        codigo: form.codigo?.trim() || undefined,
        descripcion: form.descripcion.trim(),
        categoria: (form.categoria || 'material') as CategoriaItem,
        unidad: form.unidad || 'un',
        costo: cleanNumber(form.costo),
        proveedor: form.proveedor?.trim() || undefined,
        link: form.link?.trim() || undefined,
      };
      if (conFase4) Object.assign(payload, {
        familia_precio_id: form.familia_precio_id || null, ganancia_propia: form.ganancia_propia ?? null,
        marca: form.marca?.trim() || null, modelo: form.modelo?.trim() || null, garantia: form.garantia?.trim() || null,
        mano_obra_id: form.categoria === 'material' ? form.mano_obra_id || null : null,
        mano_obra_por_unidad: Number(form.mano_obra_por_unidad) || 1,
        ...(motivo ? { ultimo_motivo: motivo } : {}),
      });
      if (item?.id) await catalogoService.update(item.id, payload as Partial<CatalogoItem>);
      else await catalogoService.create(payload as Omit<CatalogoItem, 'id' | 'created_at' | 'updated_at'>);
      success(item?.id ? 'Ítem actualizado' : 'Ítem agregado al catálogo');
      onSaved();
    } catch (e) {
      error('Error al guardar: ' + (e instanceof Error ? e.message : 'Error'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 200 }}>
      <div className="modal-box" style={{ maxWidth: 560, maxHeight: '90vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1.1rem 1.4rem', borderBottom: '1px solid var(--border2)' }}>
          <span className="section-label" style={{ margin: 0, paddingTop: 0 }}><Package size={13} /> {item?.id ? 'Editar ítem' : 'Nuevo ítem'}</span>
          <button aria-label="Cerrar" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)' }}><X size={16} /></button>
        </div>
        <div style={{ padding: '1.25rem 1.4rem', display: 'flex', flexDirection: 'column', gap: '0.85rem', flex: 1, overflowY: 'auto', minHeight: 0 }}>
          <div>
            <span style={fieldLabel}>Descripción *</span>
            <input style={field} value={form.descripcion || ''} onChange={e => set('descripcion', e.target.value)} placeholder="Ej. Cable THHN 2.5mm" autoFocus />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
            <div>
              <span style={fieldLabel}>Categoría</span>
              <select style={field} value={form.categoria} onChange={e => { set('categoria', e.target.value); set('familia_precio_id', null); }}>
                {CATEGORIAS_ORDEN.map(c => <option key={c} value={c}>{CATEGORIA_LABELS[c]}</option>)}
              </select>
            </div>
            <div>
              <span style={fieldLabel}>Unidad</span>
              <select style={field} value={form.unidad} onChange={e => set('unidad', e.target.value)}>
                {UNIDADES.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
            <div>
              <span style={fieldLabel}>Costo unitario</span>
              <NumeroInput prefijo="$" value={Number(form.costo) || 0} onChange={v => set('costo', v)} placeholder="0" style={field} min={0} />
            </div>
            <div>
              <span style={fieldLabel}>Código (opcional)</span>
              <input style={field} value={form.codigo || ''} onChange={e => set('codigo', e.target.value)} placeholder="MAT-001" />
            </div>
          </div>
          {conFase4 && (<>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
              <div>
                <span style={fieldLabel}>Familia de precio</span>
                <select style={field} value={form.familia_precio_id || ''} onChange={e => set('familia_precio_id', e.target.value || null)}>
                  <option value="">Sin familia (sin precio)</option>
                  {familias.filter(f => f.catalogo === catalogoDe && (f.activo || f.id === form.familia_precio_id)).map(f => <option key={f.id} value={f.id}>{f.nombre} · utilidad {util(f.ganancia)} %</option>)}
                </select>
              </div>
              <div>
                <span style={fieldLabel}>Utilidad propia % (opcional)</span>
                <NumeroInput style={field} min={0} max={95} decimales={1} mostrarCero sufijo="%" value={util(form.ganancia_propia)} placeholder={familia ? `La de la familia: ${util(familia.ganancia)} %` : ''}
                  onChange={v => set('ganancia_propia', v === null ? null : gan(Math.min(v, 95)))} onVacio={() => set('ganancia_propia', null)} />
              </div>
            </div>
            <div style={{ background: 'var(--bg3)', borderRadius: 8, padding: '0.55rem 0.75rem', fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
              Precio de venta: <b>{precio === null ? 'sin precio (ponle familia o utilidad)' : formatCLP(precio)}</b>
              {precio !== null && <span style={{ color: 'var(--muted)' }}> · costo {formatCLP(cleanNumber(form.costo))} con {util(ganancia)} % de utilidad, hacia arriba a {familia?.redondeo === 1000 ? 'mil' : familia?.redondeo === 100 ? 'la centena' : familia?.redondeo === 10 ? 'la decena' : 'el peso'}</span>}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.6rem' }}>
              <div><span style={fieldLabel}>Marca</span><input style={field} value={form.marca || ''} onChange={e => set('marca', e.target.value)} /></div>
              <div><span style={fieldLabel}>Modelo</span><input style={field} value={form.modelo || ''} onChange={e => set('modelo', e.target.value)} /></div>
              <div><span style={fieldLabel}>Garantía</span><input style={field} value={form.garantia || ''} onChange={e => set('garantia', e.target.value)} placeholder="12 meses" /></div>
            </div>
            {form.categoria === 'material' && (
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.6rem' }}>
                <div>
                  <span style={fieldLabel}>Si se instala, la mano de obra que necesita</span>
                  <select style={field} value={form.mano_obra_id || ''} onChange={e => set('mano_obra_id', e.target.value || null)}>
                    <option value="">No trae mano de obra</option>
                    {manosDeObra.map(m => <option key={m.id} value={m.id}>{m.descripcion}</option>)}
                  </select>
                </div>
                <div>
                  <span style={fieldLabel}>Por cada unidad</span>
                  <NumeroInput style={field} min={0} decimales={3} value={form.mano_obra_por_unidad ?? 1} disabled={!form.mano_obra_id}
                    onChange={v => set('mano_obra_por_unidad', v || 1)} />
                </div>
              </div>
            )}
          </>)}
          <div>
            <span style={fieldLabel}>Proveedor (opcional)</span>
            <input style={field} value={form.proveedor || ''} onChange={e => set('proveedor', e.target.value)} placeholder="Ej. Sodimac, Dartel…" />
          </div>
          <div>
            <span style={fieldLabel}>Link del producto (opcional)</span>
            <input style={field} value={form.link || ''} onChange={e => set('link', e.target.value)} placeholder="https://…" />
          </div>
        </div>
        <div style={{ flexShrink: 0, display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', padding: '0.9rem 1.4rem', borderTop: '1px solid var(--border2)' }}>
          <button onClick={onClose} className="btn btn-ghost">Cancelar</button>
          <button onClick={guardar} disabled={saving} className="btn btn-primary">
            {saving ? <Loader2 size={13} className="iv-spin" /> : <Save size={13} />} Guardar
          </button>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// Familias de precio: utilidad % (en pantalla; se guarda como ganancia sobre el costo) y redondeo
// ══════════════════════════════════════════════════════════════════════════════
function FamiliasPrecio({ familias, items, editable, onCambio }: { familias: Familia[]; items: CatalogoItem[]; editable: boolean; onCambio: () => void }) {
  const { success, error } = useToast();
  const [nueva, setNueva] = useState<{ catalogo: 'bodega' | 'servicios'; nombre: string; ganancia: string; redondeo: number }>({ catalogo: 'bodega', nombre: '', ganancia: '30', redondeo: 10 });
  const usos = useMemo(() => {
    const m: Record<string, number> = {};
    for (const it of items as (CatalogoItem & { familia_precio_id?: string | null })[]) if (it.familia_precio_id) m[it.familia_precio_id] = (m[it.familia_precio_id] || 0) + 1;
    return m;
  }, [items]);
  const guardar = async (f: Partial<Familia> & { ultimo_motivo?: string | null }, ok: string) => {
    try { await familiasService.guardar(f); success(ok); onCambio(); }
    catch (e) { error(e instanceof Error ? e.message : 'No se pudo guardar'); }
  };
  const cambiarUtilidad = async (f: Familia, v: string) => {
    const u = Number(String(v).replace(',', '.'));
    if (!(u >= 0) || u > 95 || u === util(f.ganancia)) { onCambio(); return; }
    const motivo = (await pedirTexto(`Cambiar la utilidad de «${f.nombre}» de ${util(f.ganancia)} % a ${u} % cambia al instante el precio de sus ${usos[f.id] || 0} productos (las cotizaciones guardadas no cambian). ¿Por qué?`));
    if (!motivo?.trim()) { onCambio(); return; }
    guardar({ id: f.id, ganancia: gan(u), ultimo_motivo: motivo.trim() }, 'Utilidad cambiada');
  };
  const REDONDEOS: [number, string][] = [[1, 'al peso'], [10, 'a la decena'], [100, 'a la centena'], [1000, 'al mil']];
  return (
    <div className="panel-y">
      <p style={{ padding: '0.8rem 1rem 0', margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
        Utilidad = de lo que paga el cliente (neto), qué parte queda para InnVolt (costo $60.000 con 30 % → $85.714). El precio va hacia arriba al redondeo de su familia. Un producto puede tener su propia utilidad.
      </p>
      {(['bodega', 'servicios'] as const).map(cat => (
        <div key={cat} style={{ padding: '0.8rem 1rem' }}>
          <p className="section-label" style={{ margin: '0 0 6px' }}>{cat === 'bodega' ? 'Materiales y equipos' : 'Servicios, mano de obra y operación'}</p>
          {familias.filter(f => f.catalogo === cat).map(f => (
            <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0.35rem 0', borderBottom: '1px solid var(--border-soft)', opacity: f.activo ? 1 : 0.55, flexWrap: 'wrap' }}>
              <span style={{ flex: 1, minWidth: 160, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>{f.nombre} <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>· {usos[f.id] || 0} productos</span></span>
              <input className="input" type="number" min={0} max={95} step="any" defaultValue={util(f.ganancia) ?? 0} disabled={!editable} key={`${f.id}-${f.ganancia}`}
                aria-label={`Utilidad de ${f.nombre}`} title="Utilidad %: de lo que paga el cliente, qué parte queda"
                onBlur={e => cambiarUtilidad(f, e.target.value)} style={{ width: 90, textAlign: 'right' }} /> % utilidad
              <select className="input" style={{ width: 140 }} disabled={!editable} value={f.redondeo} onChange={e => guardar({ id: f.id, redondeo: Number(e.target.value) }, 'Redondeo cambiado')}>
                {REDONDEOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
              {editable && <button className="btn btn-ghost btn-xs" disabled={f.activo && (usos[f.id] || 0) > 0} title={f.activo && usos[f.id] ? 'Solo se quita si nadie la usa' : undefined}
                onClick={async () => { const m = (await pedirTexto(f.activo ? '¿Por qué se quita esta familia?' : '¿Por qué se reactiva?')); if (m?.trim()) guardar({ id: f.id, activo: !f.activo, ultimo_motivo: m.trim() }, f.activo ? 'Familia quitada' : 'Familia reactivada'); }}>
                {f.activo ? 'Quitar' : 'Reactivar'}</button>}
            </div>
          ))}
        </div>
      ))}
      {editable && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '0.8rem 1rem', borderTop: '1px solid var(--border2)', alignItems: 'center' }}>
          <select className="input" style={{ width: 170 }} value={nueva.catalogo} onChange={e => setNueva({ ...nueva, catalogo: e.target.value as 'bodega' | 'servicios' })}>
            <option value="bodega">Materiales y equipos</option><option value="servicios">Servicios</option></select>
          <input className="input" style={{ flex: 1, minWidth: 160 }} value={nueva.nombre} onChange={e => setNueva({ ...nueva, nombre: e.target.value })} placeholder="Nombre: Equipos 25 %" />
          <NumeroInput className="input" envoltura={{ width: 90 }} min={0} mostrarCero value={nueva.ganancia === '' ? null : Number(String(nueva.ganancia).replace(',', '.'))}
            onChange={v => setNueva({ ...nueva, ganancia: String(Math.min(v, 95)) })} onVacio={() => setNueva({ ...nueva, ganancia: '' })} ariaLabel="Utilidad de la familia nueva" /> % utilidad
          <select className="input" style={{ width: 130 }} value={nueva.redondeo} onChange={e => setNueva({ ...nueva, redondeo: Number(e.target.value) })}>
            {REDONDEOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          <button className="btn btn-primary btn-sm" disabled={!nueva.nombre.trim()} onClick={() => { guardar({ catalogo: nueva.catalogo, nombre: nueva.nombre.trim(), ganancia: gan(Number(nueva.ganancia) || 0), redondeo: nueva.redondeo }, 'Familia creada'); setNueva({ ...nueva, nombre: '' }); }}>
            <Plus size={13} /> Agregar familia</button>
        </div>
      )}
    </div>
  );
}

export default function BibliotecaPage() {
  const { success, error: toastError } = useToast();
  const { puede } = usePermisos();
  const puedeEditar = puede('biblioteca.editar');
  const [tab, setTab] = useState<'items' | 'recetas' | 'familias'>('items');

  const [items, setItems] = useState<CatalogoItem[]>([]);
  const [recetas, setRecetas] = useState<RecetaConComponentes[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [familiaSel, setFamiliaSel] = useState<string>('__todas__');

  const [itemModal, setItemModal] = useState<{ open: boolean; item: Partial<CatalogoItem> | null }>({ open: false, item: null });
  const [recetaModal, setRecetaModal] = useState<{ open: boolean; receta: RecetaCompleta | null }>({ open: false, receta: null });
  // Desde el cotizador («Crearlo en la biblioteca»): /biblioteca?nuevo=texto abre «Nuevo ítem» con ese nombre.
  const nuevoPedido = useRef(false);
  useEffect(() => {
    if (nuevoPedido.current || !puedeEditar) return;
    const texto = new URLSearchParams(window.location.search).get('nuevo')?.trim();
    if (!texto) return;
    nuevoPedido.current = true;
    setTab('items');
    setItemModal({ open: true, item: { descripcion: texto.slice(0, 200) } });
    window.history.replaceState(null, '', window.location.pathname);
  }, [puedeEditar]);
  // Fase 4 (cotizador TecApp): precio de venta, familias de precio y recetas con preguntas.
  const [conFase4, setConFase4] = useState(false);
  const [familiasPrecio, setFamiliasPrecio] = useState<Familia[]>([]);
  const [catPrecio, setCatPrecio] = useState<ArticuloCatalogo[]>([]);
  const [recetasCompletas, setRecetasCompletas] = useState<RecetaCompleta[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [its, recs] = await Promise.all([
        catalogoService.getAll(false),
        recetasService.getAllConComponentes(),
      ]);
      setItems(its);
      setRecetas(recs);
      try {
        const [fams, cp, rc] = await Promise.all([familiasService.listar(), catalogoCotService.todos(), recetasCotService.listar(false)]);
        setFamiliasPrecio(fams); setCatPrecio(cp); setRecetasCompletas(rc); setConFase4(true);
      } catch { setConFase4(false); }
    } catch (e) {
      console.error(e);
      toastError('No se pudo cargar la biblioteca');
    } finally {
      setLoading(false);
    }
  }, [toastError]);

  useEffect(() => { load(); }, [load]);

  // ── Sincronización con Google Sheets ──
  const [sincronizando, setSincronizando] = useState(false);
  const [ultimaSync, setUltimaSync] = useState<string | null>(null);

  const sincronizarSheet = useCallback(async (silent = false) => {
    setSincronizando(true);
    try {
      const res = await fetchConSesion('/api/sync-catalogo');
      const data = await res.json();
      if (!res.ok || data.error) throw new Error(data.error || 'No se pudo leer el Google Sheet');
      const { creados, actualizados, borrados } = await catalogoService.syncCatalogo(data.items);
      // Recetas desde el Sheet (si hay pestaña "Recetas"); necesita el catálogo ya sincronizado.
      const rec = await recetasService.syncRecetas(data.recetas || []);
      const ts = new Date().toISOString();
      try { localStorage.setItem('innvolt-sync-catalogo', ts); } catch {}
      setUltimaSync(ts);
      const recTxt = (rec.creados + rec.actualizados) > 0
        ? ` · Recetas: ${rec.creados + rec.actualizados}` + (rec.omitidos ? ` (${rec.omitidos} comp. sin código)` : '')
        : '';
      if (!silent || creados > 0 || actualizados > 0 || borrados > 0 || (rec.creados + rec.actualizados) > 0) {
        success(`Google Sheets: ${creados} nuevos, ${actualizados} actualizados, ${borrados} borrados${recTxt}`);
      }
      await load();
    } catch (e) {
      if (!silent) toastError('Sincronización: ' + (e instanceof Error ? e.message : 'error'));
    } finally {
      setSincronizando(false);
    }
  }, [success, toastError, load]);

  // Auto-sincroniza al abrir la Biblioteca (máx. 1 vez cada 5 min para no recargar de más).
  useEffect(() => {
    let last: string | null = null;
    try { last = localStorage.getItem('innvolt-sync-catalogo'); } catch {}
    setUltimaSync(last);
    const stale = !last || (Date.now() - new Date(last).getTime()) > 5 * 60 * 1000;
    if (stale && puedeEditar) sincronizarSheet(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const eliminarItem = async (id: string, desc: string) => {
    if (!(await confirmar(`¿Eliminar "${desc}" del catálogo?`))) return;
    try { await catalogoService.delete(id); success('Ítem eliminado'); load(); }
    catch (e) { toastError('Error: ' + (e instanceof Error ? e.message : 'Error')); }
  };
  // Las recetas no se borran: se desactivan y se reactivan (con motivo), como en TecApp.
  const alternarReceta = async (id: string, nombre: string, activa: boolean) => {
    const motivo = (await pedirTexto(activa ? `¿Por qué se desactiva «${nombre}»?` : `¿Por qué se reactiva «${nombre}»?`));
    if (!motivo?.trim()) return;
    try { await recetasCotService.activar(id, !activa); success(activa ? 'Receta desactivada' : 'Receta reactivada'); load(); }
    catch (e) { toastError('Error: ' + (e instanceof Error ? e.message : 'Error')); }
  };
  const precioDe = useMemo(() => new Map(catPrecio.map(a => [a.id, a])), [catPrecio]);
  const recetaCompletaDe = (r: RecetaConComponentes): RecetaCompleta =>
    recetasCompletas.find(x => x.id === r.id) || {
      id: r.id, nombre: r.nombre, descripcion: r.descripcion, unidad: r.unidad, activo: r.activo, preguntas: [],
      componentes: r.componentes.map(c => ({ id: c.id, item_id: c.item_id, descripcion: c.descripcion, categoria: c.categoria, unidad: c.unidad, costo: c.costo, cantidad: c.cantidad, orden: c.orden, regla: null })),
    };

  // ── Excel: importar / exportar ──────────────────────────────────────────────
  const fileRef = useRef<HTMLInputElement>(null);
  const [importando, setImportando] = useState(false);

  const leerExcel = (file: File): Promise<Record<string, unknown>[]> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = ev => {
        try {
          const wb = XLSX.read(ev.target?.result, { type: 'binary' });
          resolve(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]));
        } catch (e) { reject(e); }
      };
      reader.onerror = reject;
      reader.readAsBinaryString(file);
    });

  const pick = (r: Record<string, unknown>, ...claves: string[]) => {
    for (const k of claves) if (r[k] !== undefined && r[k] !== null && r[k] !== '') return r[k];
    return undefined;
  };

  const descargarLibro = (rows: Record<string, unknown>[], hoja: string, archivo: string) => {
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, hoja);
    XLSX.writeFile(wb, archivo);
  };

  const exportarItems = () => {
    const rows = (items.length ? items.map(i => ({
      Codigo: i.codigo || '', Descripcion: i.descripcion, Categoria: i.categoria,
      Unidad: i.unidad, Costo: Math.round(i.costo), Proveedor: i.proveedor || '', Link: i.link || '',
    })) : [{ Codigo: 'MAT-001', Descripcion: 'Cable THHN 2.5mm', Categoria: 'material', Unidad: 'm', Costo: 450, Proveedor: 'Sodimac', Link: 'https://www.sodimac.cl/...' }]);
    descargarLibro(rows, 'Catálogo', 'Biblioteca_items.xlsx');
  };

  const exportarRecetas = () => {
    const rows: Record<string, unknown>[] = [];
    for (const r of recetas) {
      if (r.componentes.length === 0) {
        rows.push({ Receta: r.nombre, UnidadReceta: r.unidad, Componente: '', Categoria: '', UnidadComp: '', Costo: '', Cantidad: '' });
      }
      for (const c of r.componentes) {
        rows.push({
          Receta: r.nombre, UnidadReceta: r.unidad,
          Componente: c.descripcion, Categoria: c.categoria,
          UnidadComp: c.unidad, Costo: Math.round(c.costo), Cantidad: c.cantidad,
        });
      }
    }
    if (rows.length === 0) rows.push({ Receta: 'Punto eléctrico', UnidadReceta: 'un', Componente: 'Cable THHN 2.5mm', Categoria: 'material', UnidadComp: 'm', Costo: 450, Cantidad: 8 });
    descargarLibro(rows, 'Recetas', 'Biblioteca_recetas.xlsx');
  };

  const importarItems = async (file: File) => {
    setImportando(true);
    try {
      const raw = await leerExcel(file);
      const filas = raw.map(r => {
        const descripcion = String(pick(r, 'Descripcion', 'Descripción', 'descripcion') ?? '').trim();
        if (!descripcion) return null;
        return {
          descripcion,
          categoria: parseCategoria(pick(r, 'Categoria', 'Categoría', 'categoria')),
          unidad: String(pick(r, 'Unidad', 'unidad') ?? 'un'),
          costo: cleanNumber(pick(r, 'Costo', 'Costo unitario', 'costo')),
          codigo: String(pick(r, 'Codigo', 'Código', 'codigo') ?? '').trim() || undefined,
          proveedor: String(pick(r, 'Proveedor', 'proveedor') ?? '').trim() || undefined,
          link: String(pick(r, 'Link', 'link', 'URL', 'Url') ?? '').trim() || undefined,
          activo: true,
        };
      }).filter((x): x is NonNullable<typeof x> => x !== null);
      if (filas.length === 0) { toastError('No se encontraron ítems válidos (falta columna "Descripcion").'); return; }
      const { creados, actualizados } = await catalogoService.bulkUpsert(filas);
      success(`${creados} creados, ${actualizados} actualizados`);
      load();
    } catch (e) {
      toastError('Error al importar: ' + (e instanceof Error ? e.message : 'Error'));
    } finally { setImportando(false); }
  };

  const importarRecetas = async (file: File) => {
    setImportando(true);
    try {
      const raw = await leerExcel(file);
      // Agrupar filas por receta
      const grupos = new Map<string, { unidad: string; comps: Array<{ descripcion: string; categoria: CategoriaItem; unidad: string; costo: number; cantidad: number }> }>();
      for (const r of raw) {
        const nombre = String(pick(r, 'Receta', 'receta', 'Nombre') ?? '').trim();
        if (!nombre) continue;
        const g = grupos.get(nombre) || { unidad: String(pick(r, 'UnidadReceta', 'Unidad receta') ?? 'un'), comps: [] };
        const cdesc = String(pick(r, 'Componente', 'componente', 'Descripcion') ?? '').trim();
        if (cdesc) {
          g.comps.push({
            descripcion: cdesc,
            categoria: parseCategoria(pick(r, 'Categoria', 'Categoría')),
            unidad: String(pick(r, 'UnidadComp', 'Unidad', 'unidad') ?? 'un'),
            costo: cleanNumber(pick(r, 'Costo', 'costo')),
            cantidad: cleanNumber(pick(r, 'Cantidad', 'cantidad')) || 1,
          });
        }
        grupos.set(nombre, g);
      }
      if (grupos.size === 0) { toastError('No se encontraron recetas válidas (falta columna "Receta").'); return; }

      // Asegurar ítems del catálogo (crear los que falten para poder vincularlos)
      const nuevosCat = new Map<string, { descripcion: string; categoria: CategoriaItem; unidad: string; costo: number; activo: boolean }>();
      const existentesDesc = new Set(items.map(i => i.descripcion.trim().toLowerCase()));
      for (const g of grupos.values()) {
        for (const c of g.comps) {
          const k = c.descripcion.trim().toLowerCase();
          if (!existentesDesc.has(k) && !nuevosCat.has(k) && c.costo > 0) {
            nuevosCat.set(k, { descripcion: c.descripcion, categoria: c.categoria, unidad: c.unidad, costo: c.costo, activo: true });
          }
        }
      }
      if (nuevosCat.size > 0) await catalogoService.bulkUpsert([...nuevosCat.values()]);

      // Mapa descripción → item (catálogo fresco)
      const catalogo = await catalogoService.getAll(false);
      const mapDesc = new Map(catalogo.map(i => [i.descripcion.trim().toLowerCase(), i]));

      // Recetas existentes por nombre (para actualizar en vez de duplicar)
      const recetasExist = await recetasService.getAll(false);
      const mapReceta = new Map(recetasExist.map(r => [r.nombre.trim().toLowerCase(), r]));

      let n = 0;
      for (const [nombre, g] of grupos) {
        const existente = mapReceta.get(nombre.trim().toLowerCase());
        const recetaId = existente
          ? (await recetasService.update(existente.id, { unidad: g.unidad })).id
          : (await recetasService.create({ nombre, unidad: g.unidad, activo: true })).id;
        const componentes = g.comps.map((c, i) => {
          const it = mapDesc.get(c.descripcion.trim().toLowerCase());
          return {
            item_id: it?.id ?? null,
            descripcion: c.descripcion,
            categoria: it?.categoria ?? c.categoria,
            unidad: it?.unidad ?? c.unidad,
            costo: it?.costo ?? c.costo,
            cantidad: c.cantidad,
            orden: i,
          };
        });
        await recetasService.setComponentes(recetaId, componentes);
        n++;
      }
      success(`${n} receta${n === 1 ? '' : 's'} importada${n === 1 ? '' : 's'}`);
      load();
    } catch (e) {
      toastError('Error al importar: ' + (e instanceof Error ? e.message : 'Error'));
    } finally { setImportando(false); }
  };

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) (tab === 'items' ? importarItems : importarRecetas)(file);
    if (fileRef.current) fileRef.current.value = '';
  };

  // Familias (categorías de producto, desde el Sheet) con su conteo.
  const familias = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of items) { const f = i.familia || 'Sin categoría'; m.set(f, (m.get(f) || 0) + 1); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [items]);

  const itemsFiltrados = useMemo(() => {
    const q = search.trim().toLowerCase();
    // Al buscar: busca en TODO (ignora la categoría seleccionada).
    if (q) {
      return items.filter(i =>
        i.descripcion.toLowerCase().includes(q) ||
        (i.codigo || '').toLowerCase().includes(q) ||
        (i.familia || '').toLowerCase().includes(q),
      );
    }
    // Sin búsqueda: filtra por la categoría/familia seleccionada.
    if (familiaSel === '__todas__') return items;
    return items.filter(i => (i.familia || 'Sin categoría') === familiaSel);
  }, [items, search, familiaSel]);

  // Límite de render (hay miles de ítems): se muestran los primeros N.
  const LIMITE_RENDER = 400;
  const itemsMostrados = itemsFiltrados.slice(0, LIMITE_RENDER);

  const recetasFiltradas = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recetas.filter(r => !q || r.nombre.toLowerCase().includes(q));
  }, [recetas, search]);

  const tabBtn = (activo: boolean): React.CSSProperties => ({
    padding: '0.5rem 1rem', background: activo ? 'var(--y-brand)' : 'var(--bg2)',
    color: activo ? 'var(--on-accent)' : 'var(--muted)', border: '1px solid var(--border2)',
    cursor: 'pointer', fontFamily: 'var(--font-display)', fontWeight: 700,
    fontSize: 'var(--fs-sm)',
    borderRadius: 'var(--r-sm)', display: 'inline-flex', alignItems: 'center', gap: '0.4rem',
  });

  const catChip = (activo: boolean): React.CSSProperties => ({
    padding: '0.28rem 0.6rem', background: activo ? 'var(--y-soft)' : 'var(--bg3)',
    color: activo ? 'var(--y)' : 'var(--muted)', border: `1px solid ${activo ? 'var(--y)' : 'var(--border2)'}`,
    cursor: 'pointer', fontSize: 'var(--fs-xs)', fontWeight: 600, whiteSpace: 'nowrap',
    borderRadius: 'var(--r-sm)',
  });

  return (
    <div className="anim-in">
      {itemModal.open && (
        <ItemModal item={itemModal.item} familias={familiasPrecio} manosDeObra={items.filter(i => i.categoria === 'mano_obra')} conFase4={conFase4}
          onClose={() => setItemModal({ open: false, item: null })}
          onSaved={() => { setItemModal({ open: false, item: null }); load(); }} />
      )}
      {recetaModal.open && (
        <EditorReceta receta={recetaModal.receta} catalogo={catPrecio.length ? catPrecio : items.map(i => ({ ...i, precio_venta: null }) as ArticuloCatalogo)}
          onCerrar={() => setRecetaModal({ open: false, receta: null })}
          onGuardada={() => { setRecetaModal({ open: false, receta: null }); load(); }} />
      )}

      {/* Header */}
      <PageHeader
        title="Biblioteca de precios"
        subtitle="Materiales, mano de obra y recetas con sus costos"
        actions={<>
          {ultimaSync && (
            <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)', whiteSpace: 'nowrap' }} title={`Última sincronización: ${new Date(ultimaSync).toLocaleString('es-CL')}`}>
              Sync: {new Date(ultimaSync).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          {puedeEditar && <button onClick={() => sincronizarSheet(false)} disabled={sincronizando} className="btn btn-ghost btn-sm" title="Traer el catálogo actualizado desde Google Sheets" style={{ color: 'var(--y)', borderColor: 'var(--border)' }}>
            {sincronizando ? <Loader2 size={13} className="iv-spin" /> : <RefreshCw size={13} />} Sincronizar
          </button>}
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" onChange={onFile} style={{ display: 'none' }} />
          {puedeEditar && <button onClick={() => fileRef.current?.click()} disabled={importando} className="btn btn-ghost btn-sm" title={`Importar ${tab === 'items' ? 'ítems' : 'recetas'} desde Excel`}>
            {importando ? <Loader2 size={13} className="iv-spin" /> : <FileUp size={13} />} Importar
          </button>}
          <button onClick={() => (tab === 'items' ? exportarItems() : exportarRecetas())} className="btn btn-ghost btn-sm" title={`Exportar ${tab === 'items' ? 'ítems' : 'recetas'} a Excel`}>
            <FileDown size={13} /> Exportar
          </button>
          {puedeEditar && (tab === 'items' ? (
            <button onClick={() => setItemModal({ open: true, item: null })} className="btn btn-primary"><Plus size={14} /> Nuevo ítem</button>
          ) : (
            <button onClick={() => setRecetaModal({ open: true, receta: null })} className="btn btn-primary"><Plus size={14} /> Nueva receta</button>
          ))}
        </>}
      />

      {/* Tabs + búsqueda */}
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <button style={tabBtn(tab === 'items')} onClick={() => setTab('items')}><Package size={13} /> Ítems ({items.length})</button>
        <button style={tabBtn(tab === 'recetas')} onClick={() => setTab('recetas')}><Layers size={13} /> Recetas ({recetas.length})</button>
        {conFase4 && <button style={tabBtn(tab === 'familias')} onClick={() => setTab('familias')}><Percent size={13} /> Familias de precio ({familiasPrecio.length})</button>}
        <div style={{ position: 'relative', flex: 1, minWidth: 200, marginLeft: 'auto' }}>
          <Search size={14} style={{ position: 'absolute', left: '0.7rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)' }} />
          <input className="input" value={search} onChange={e => setSearch(e.target.value)} placeholder={tab === 'items' ? 'Buscar en todo el catálogo…' : 'Buscar receta…'} style={{ paddingLeft: '2.1rem' }} />
        </div>
      </div>

      {/* Chips de categoría (familias del Sheet). Al buscar, se busca en todo. */}
      {tab === 'items' && familias.length > 0 && (
        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '1rem', alignItems: 'center' }}>
          <button style={catChip(familiaSel === '__todas__')} onClick={() => setFamiliaSel('__todas__')}>Todas ({items.length})</button>
          {familias.map(([f, n]) => (
            <button key={f} style={catChip(familiaSel === f)} onClick={() => setFamiliaSel(f)}>{f} ({n})</button>
          ))}
          {search.trim() && <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--y)', marginLeft: '0.3rem' }}>· buscando en todo el catálogo</span>}
        </div>
      )}

      {loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton" style={{ height: 52 }} />)}
        </div>
      ) : tab === 'familias' ? (
        <FamiliasPrecio familias={familiasPrecio} items={catPrecio as unknown as CatalogoItem[]} editable={puedeEditar} onCambio={load} />
      ) : tab === 'items' ? (
        /* ── ÍTEMS ── */
        <div className="panel-y">
          {itemsFiltrados.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--muted)' }}>
              <Package size={36} style={{ margin: '0 auto 1rem', opacity: 0.3 }} />
              <p style={{ fontSize: 'var(--fs-md)' }}>{search ? 'Sin resultados' : 'Catálogo vacío — agrega tu primer ítem'}</p>
            </div>
          ) : (
            <div>
              {itemsMostrados.map(it => (
                <div key={it.id} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.7rem 1rem', borderBottom: '1px solid var(--border-soft)', borderLeft: `3px solid ${CATEGORIA_COLORS[it.categoria]}` }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 'var(--fs-md)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.descripcion}</p>
                    <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {it.familia || CATEGORIA_LABELS[it.categoria]}{it.codigo ? ` · ${it.codigo}` : ''}{it.proveedor ? ` · ${it.proveedor}` : ''}
                    </p>
                  </div>
                  <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--fs-md)', color: 'var(--text)', textAlign: 'right' }}>
                    {formatCLP(it.costo)}<span style={{ color: 'var(--muted)', fontWeight: 400, fontSize: 'var(--fs-xs)' }}>/{it.unidad}</span>
                    {conFase4 && <span style={{ display: 'block', fontSize: 'var(--fs-xs)', fontWeight: 600, color: precioDe.get(it.id)?.precio_venta === null ? 'var(--warning)' : 'var(--success)' }}>
                      {precioDe.get(it.id)?.precio_venta === null || !precioDe.get(it.id) ? 'sin precio' : `venta ${formatCLP(precioDe.get(it.id)!.precio_venta!)}`}
                      {precioDe.get(it.id)?.familia_precio_nombre ? <span style={{ color: 'var(--muted)', fontWeight: 400 }}> · {precioDe.get(it.id)!.familia_precio_nombre}</span> : null}
                    </span>}
                  </span>
                  {it.link ? (
                    <a href={it.link} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-xs" title="Abrir link del producto" onClick={e => e.stopPropagation()}><ExternalLink size={12} /></a>
                  ) : null}
                  <button onClick={() => setItemModal({ open: true, item: { ...it, ...(precioDe.get(it.id) || {}) } as ItemEdit })} className="btn btn-ghost btn-xs" title="Editar"><Edit3 size={12} /></button>
                  {puedeEditar && <button onClick={() => eliminarItem(it.id, it.descripcion)} className="btn btn-danger btn-xs" title="Eliminar"><Trash2 size={12} /></button>}
                </div>
              ))}
              {itemsFiltrados.length > LIMITE_RENDER && (
                <div style={{ textAlign: 'center', padding: '0.8rem', color: 'var(--muted)', fontSize: 'var(--fs-xs)' }}>
                  Mostrando {LIMITE_RENDER} de {itemsFiltrados.length}. Usa el buscador o una categoría para acotar.
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* ── RECETAS ── */
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))', gap: '0.6rem' }}>
          {recetasFiltradas.length === 0 ? (
            <div className="panel-y" style={{ gridColumn: '1/-1', textAlign: 'center', padding: '3rem', color: 'var(--muted)' }}>
              <Layers size={36} style={{ margin: '0 auto 1rem', opacity: 0.3 }} />
              <p style={{ fontSize: 'var(--fs-md)' }}>{search ? 'Sin resultados' : 'Sin recetas — crea tu primer ensamble (ej. "punto eléctrico")'}</p>
            </div>
          ) : recetasFiltradas.map(r => (
            <div key={r.id} className="panel-y" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.5rem' }}>
                <div style={{ minWidth: 0 }}>
                  <p style={{ fontFamily: 'var(--font-display)', fontWeight: 900, fontSize: 'var(--fs-lg)', color: 'var(--text)', lineHeight: 1.1 }}>{r.nombre}</p>
                  <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>{r.componentes.length} componente{r.componentes.length !== 1 ? 's' : ''} · por {r.unidad}
                    {(recetaCompletaDe(r).preguntas.length) ? ` · ${recetaCompletaDe(r).preguntas.length} pregunta${recetaCompletaDe(r).preguntas.length === 1 ? '' : 's'}` : ' · fija'}
                    {r.activo === false ? ' · desactivada' : ''}</p>
                </div>
                <div style={{ display: 'flex', gap: '0.25rem', flexShrink: 0 }}>
                  <button onClick={() => setRecetaModal({ open: true, receta: recetaCompletaDe(r) })} className="btn btn-ghost btn-xs" title="Editar"><Edit3 size={12} /></button>
                  {puedeEditar && conFase4 && <button onClick={() => setRecetaModal({ open: true, receta: { ...recetaCompletaDe(r), id: '', nombre: `${r.nombre} (copia)` } })} className="btn btn-ghost btn-xs" title="Duplicar"><Layers size={12} /></button>}
                  {puedeEditar && conFase4 && <button onClick={() => alternarReceta(r.id, r.nombre, r.activo !== false)} className="btn btn-ghost btn-xs" title={r.activo === false ? 'Reactivar' : 'Desactivar'}>{r.activo === false ? '↺' : <Trash2 size={12} />}</button>}
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3px' }}>
                {r.componentes.slice(0, 5).map((c, i) => (
                  <span key={i} style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)', background: 'var(--bg3)', padding: '0.1rem 0.4rem', borderRadius: 'var(--r-xs)', borderLeft: `2px solid ${CATEGORIA_COLORS[c.categoria]}` }}>
                    {c.descripcion}
                  </span>
                ))}
                {r.componentes.length > 5 && <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>+{r.componentes.length - 5}</span>}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: '0.4rem', borderTop: '1px solid var(--border-soft)' }}>
                <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)', fontFamily: 'var(--font-display)' }}>Costo interno</span>
                <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--fs-md)', color: 'var(--y)' }}>{formatCLP(costoReceta(r))}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
