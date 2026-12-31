'use client';

import { BarraLista, Chip, Fila, Segmentos, Vacio } from '@/components/Piezas';
import { encendido } from '@/lib/modulos';
import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Inbox, Plus, Search, X, Loader2, Sparkles, Wand2, CalendarPlus,
  FileText, ExternalLink, Edit3, Trash2, ClipboardList, HelpCircle, UserPlus, Phone, Mail, MapPin, MessageCircle, FileSignature,
} from 'lucide-react';
import { enlaceVisita, propuestaVisitaService, type EnvioVisita } from '@/services/propuestaVisita';
import { solicitudesService } from '@/services/solicitudes';
import { clientesService } from '@/services/clientes';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { formatDate, formatFolio } from '@/utils';
import InformesServicioDe from '@/components/informes/servicio/InformesServicioDe';
import { folioServicio } from '@/lib/informeServicio';
import type { InformeResumen } from '@/services/informesServicio';
import { CATEGORIA_LABELS, CATEGORIA_COLORS } from '@/types';
import type { Cliente } from '@/types';
import type { Solicitud, EstadoSolicitud, PrioridadSolicitud, TipoServicio, AnalisisIA } from '@/types/solicitud';
import {
  TIPO_SERVICIO_OPCIONES, TIPO_SERVICIO_LABEL, PRIORIDAD_COLOR,
  ESTADO_SOLICITUD_META, ESTADOS_SOLICITUD, ORIGENES,
} from '@/types/solicitud';
import { useFase } from '@/lib/fases';
import { avisoRut, formatearRut } from '@/lib/rut';
import { fetchConSesion } from '@/lib/fetchConSesion';
import PageHeader from '@/components/PageHeader';
import { usePermisos } from '@/hooks/usePermisos';
import { supabase } from '@/lib/supabase';
import { estadoOT } from '@/services/operacion';
import { confirmar } from '@/components/Dialogos';

const PRIORIDADES: PrioridadSolicitud[] = ['Baja', 'Media', 'Alta', 'Urgente'];

function folioSol(s: Solicitud): string {
  const year = new Date(s.created_at).getFullYear();
  return `SOL-${year}-${String(s.folio).padStart(4, '0')}`;
}

// ─── Modal crear / editar ─────────────────────────────────────────────────────
function SolicitudModal({ solicitud, clientes, createdBy, onClose, onSaved }: {
  solicitud: Solicitud | null;
  clientes: Cliente[];
  createdBy: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { success, error: toastError } = useToast();
  const [clienteId, setClienteId] = useState(solicitud?.cliente_id || '');
  const [clienteSearch, setClienteSearch] = useState(() => {
    const c = clientes.find(x => x.id === solicitud?.cliente_id);
    return c ? c.nombre_cliente : '';
  });
  const [showClienteDrop, setShowClienteDrop] = useState(false);
  const [contacto, setContacto] = useState(solicitud?.contacto || '');
  const [descripcion, setDescripcion] = useState(solicitud?.descripcion || '');
  const [tipos, setTipos] = useState<TipoServicio[]>(solicitud?.tipos_servicio || []);
  const [prioridad, setPrioridad] = useState<PrioridadSolicitud>(solicitud?.prioridad || 'Media');
  const [fechaReq, setFechaReq] = useState(solicitud?.fecha_requerida || '');
  const [infoAdic, setInfoAdic] = useState(solicitud?.info_adicional || '');
  const [obs, setObs] = useState(solicitud?.observaciones || '');
  const [saving, setSaving] = useState(false);
  // Fase 15: cómo llegó y cómo ubicar al contacto. Sin la fase, solo sirven para crear al cliente.
  const fase15 = useFase(15);
  const [origen, setOrigen] = useState(solicitud?.origen || '');
  const [telefono, setTelefono] = useState(solicitud?.contacto_telefono || '');
  const [email, setEmail] = useState(solicitud?.contacto_email || '');
  const [direccion, setDireccion] = useState(solicitud?.direccion || '');
  // Cliente nuevo: se crea junto con la solicitud (así el nombre escrito nunca se pierde).
  const [nuevo, setNuevo] = useState<{ nombre: string; empresa: string; rut: string } | null>(null);

  const toggleTipo = (t: TipoServicio) =>
    setTipos(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t]);

  // Selección desde el buscador: fija cliente y autocompleta lo que esté vacío.
  const elegirCliente = (c: Cliente) => {
    setClienteId(c.id);
    setClienteSearch(c.nombre_cliente);
    setShowClienteDrop(false);
    setNuevo(null);
    if (!contacto && c.contacto_nombre) setContacto(c.contacto_nombre);
    if (!telefono && c.telefono) setTelefono(c.telefono);
    if (!email && c.email) setEmail(c.email);
    if (!direccion && c.direccion) setDireccion(c.direccion);
  };
  const crearNuevo = () => {
    setNuevo({ nombre: clienteSearch.trim(), empresa: '', rut: '' });
    setShowClienteDrop(false);
  };

  const clientesFiltrados = (() => {
    const q = clienteSearch.trim().toLowerCase();
    const base = q
      ? clientes.filter(c =>
          c.nombre_cliente.toLowerCase().includes(q) ||
          (c.empresa || '').toLowerCase().includes(q) ||
          (c.rut || '').toLowerCase().includes(q))
      : clientes;
    return base.slice(0, 8);
  })();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (descripcion.trim().length < 10) { toastError('Describe el requerimiento con más detalle'); return; }
    // Un nombre escrito que no es cliente: se ofrece crearlo en vez de perderlo.
    if (clienteSearch.trim() && !clienteId && !nuevo) {
      crearNuevo();
      toastError(`«${clienteSearch.trim()}» no está en tus clientes: revisa sus datos abajo para crearlo, o elige uno de la lista.`);
      return;
    }
    if (nuevo && !nuevo.nombre.trim()) { toastError('Escribe el nombre del cliente nuevo.'); return; }
    setSaving(true);
    try {
      let idCliente = clienteId;
      if (nuevo) {
        const creado = await clientesService.create({
          nombre_cliente: nuevo.nombre.trim(), empresa: nuevo.empresa.trim() || undefined, rut: formatearRut(nuevo.rut.trim()) || '',
          telefono: telefono.trim() || undefined, email: email.trim() || undefined, direccion: direccion.trim() || undefined,
          contacto_nombre: contacto.trim() || undefined, estado: 'activo',
          ...(fase15 && origen ? { origen } : {}),
        } as Omit<Cliente, 'id' | 'created_at' | 'updated_at'>);
        idCliente = creado.id;
        // El contacto queda en la ficha del cliente (para la cotización y la visita).
        if (contacto.trim()) {
          await supabase.from('cliente_contactos').insert({ cliente_id: creado.id, nombre: contacto.trim(), telefono: telefono.trim() || null,
            email: email.trim() || null, principal: true }).then(() => undefined, () => undefined);
        }
        success(`Cliente «${creado.nombre_cliente}» creado`);
      }
      const base = {
        cliente_id: idCliente || null,
        contacto: contacto.trim() || null,
        descripcion: descripcion.trim(),
        tipos_servicio: tipos,
        prioridad,
        fecha_requerida: fechaReq || null,
        info_adicional: infoAdic.trim() || null,
        observaciones: obs.trim() || null,
        ...(fase15 ? { origen: origen || null, contacto_telefono: telefono.trim() || null, contacto_email: email.trim() || null, direccion: direccion.trim() || null } : {}),
      };
      if (solicitud) {
        await solicitudesService.update(solicitud.id, base);
        success('Solicitud actualizada');
      } else {
        await solicitudesService.create({ ...base, estado: 'NUEVA', created_by: createdBy });
        success('Solicitud creada');
      }
      onSaved();
      onClose();
    } catch (err) {
      toastError('Error: ' + (err instanceof Error ? err.message : 'desconocido'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div role="dialog" aria-modal="true" aria-label={solicitud ? 'Editar solicitud' : 'Nueva solicitud'} className="modal-box" style={{ maxWidth: 560, maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border2)' }}>
          <p className="section-label" style={{ margin: 0 }}><Inbox size={13} /> {solicitud ? 'Editar solicitud' : 'Nueva solicitud'}</p>
          <button aria-label="Cerrar" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)' }}><X size={16} /></button>
        </div>
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
          <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem', overflowY: 'auto' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div style={{ position: 'relative' }}>
              <label className="label-muted" style={{ display: 'block', marginBottom: '0.4rem' }}>Cliente</label>
              <div style={{ position: 'relative' }}>
                <Search size={13} style={{ position: 'absolute', left: '0.6rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)', pointerEvents: 'none' }} />
                <input
                  className="input"
                  value={clienteSearch}
                  onChange={e => { setClienteSearch(e.target.value); setShowClienteDrop(true); setClienteId(''); if (nuevo) setNuevo({ ...nuevo, nombre: e.target.value }); }}
                  onFocus={() => setShowClienteDrop(true)}
                  onBlur={() => setTimeout(() => setShowClienteDrop(false), 150)}
                  placeholder="Nombre, empresa o RUT…"
                  style={{ paddingLeft: '1.9rem', paddingRight: clienteId ? '1.9rem' : undefined }}
                  autoComplete="off"
                />
                {clienteId && (
                  <button type="button" onClick={() => { setClienteId(''); setClienteSearch(''); }} title="Quitar cliente"
                    style={{ position: 'absolute', right: '0.5rem', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)' }}>
                    <X size={13} />
                  </button>
                )}
              </div>
              {showClienteDrop && (clientesFiltrados.length > 0 || (clienteSearch.trim() && !clienteId)) && (
                <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 20, marginTop: 2, background: 'var(--bg2)', border: '1px solid var(--border2)', borderRadius: 'var(--r)', boxShadow: '0 8px 24px rgba(0,0,0,0.35)', maxHeight: 240, overflowY: 'auto' }}>
                  {clientesFiltrados.map(c => (
                    <button key={c.id} type="button" onMouseDown={() => elegirCliente(c)}
                      style={{ display: 'block', width: '100%', textAlign: 'left', padding: '0.5rem 0.7rem', background: c.id === clienteId ? 'var(--y-soft)' : 'transparent', border: 'none', cursor: 'pointer' }}>
                      <span style={{ fontSize: 'var(--fs-md)', color: 'var(--text)', fontWeight: 500 }}>{c.nombre_cliente}</span>
                      {(c.empresa || c.rut) && <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)', marginLeft: 6 }}>{[c.empresa, c.rut].filter(Boolean).join(' · ')}</span>}
                    </button>
                  ))}
                  {clienteSearch.trim() && !clienteId && !clientes.some(c => c.nombre_cliente.trim().toLowerCase() === clienteSearch.trim().toLowerCase()) && (
                    <button type="button" onMouseDown={crearNuevo}
                      style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', textAlign: 'left', padding: '0.55rem 0.7rem', background: 'transparent', border: 'none', borderTop: '1px solid var(--border2)', cursor: 'pointer', color: 'var(--y)', fontSize: 'var(--fs-md)', fontWeight: 600 }}>
                      <UserPlus size={14} /> Crear «{clienteSearch.trim()}» como cliente nuevo
                    </button>
                  )}
                </div>
              )}
            </div>
            <div>
              <label className="label-muted" style={{ display: 'block', marginBottom: '0.4rem' }}>Contacto</label>
              <input aria-label="Contacto" className="input" value={contacto} onChange={e => setContacto(e.target.value)} placeholder="Nombre de contacto" />
            </div>
          </div>

          {nuevo && (
            <div style={{ border: '1px solid var(--y-brand)', borderRadius: 10, padding: '0.8rem', display: 'grid', gap: '0.6rem', background: 'var(--y-soft)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--fs-md)', fontWeight: 700, color: 'var(--text)' }}><UserPlus size={14} /> Cliente nuevo (se crea al guardar)</span>
                <button type="button" className="btn btn-ghost btn-xs" onClick={() => setNuevo(null)}>No crear</button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.6rem' }}>
                <input className="input" value={nuevo.nombre} onChange={e => setNuevo({ ...nuevo, nombre: e.target.value })} placeholder="Nombre *" aria-label="Nombre del cliente nuevo" />
                <input className="input" value={nuevo.empresa} onChange={e => setNuevo({ ...nuevo, empresa: e.target.value })} placeholder="Empresa (razón social)" aria-label="Empresa" />
                <div>
                  <input className="input" value={nuevo.rut} onChange={e => setNuevo({ ...nuevo, rut: e.target.value })} onBlur={() => nuevo.rut && setNuevo({ ...nuevo, rut: formatearRut(nuevo.rut) })}
                    placeholder="RUT (opcional)" aria-label="RUT" />
                  {avisoRut(nuevo.rut) && <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--danger)' }}>{avisoRut(nuevo.rut)}</span>}
                </div>
              </div>
              <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>Teléfono, correo y dirección se toman de los campos de abajo.</span>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '1rem' }}>
            <div>
              <label className="label-muted" style={{ display: 'block', marginBottom: '0.4rem' }}>Teléfono / WhatsApp</label>
              <input aria-label="Teléfono / WhatsApp" className="input" type="tel" value={telefono} onChange={e => setTelefono(e.target.value)} placeholder="+56 9 …" />
            </div>
            <div>
              <label className="label-muted" style={{ display: 'block', marginBottom: '0.4rem' }}>Correo</label>
              <input aria-label="Correo" className="input" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="contacto@empresa.cl" />
            </div>
            {fase15 && (
              <div>
                <label className="label-muted" style={{ display: 'block', marginBottom: '0.4rem' }}>¿Cómo llegó?</label>
                <select aria-label="¿Cómo llegó?" className="input" value={origen} onChange={e => setOrigen(e.target.value)}>
                  <option value="">Sin indicar</option>
                  {ORIGENES.map(o => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
            )}
          </div>
          <div>
            <label className="label-muted" style={{ display: 'block', marginBottom: '0.4rem' }}>Dirección del trabajo</label>
            <input aria-label="Dirección del trabajo" className="input" value={direccion} onChange={e => setDireccion(e.target.value)} placeholder="Calle, número, comuna" />
          </div>

          <div>
            <label className="label-muted" style={{ display: 'block', marginBottom: '0.4rem' }}>Descripción del requerimiento *</label>
            <textarea aria-label="Descripción del requerimiento" className="input" value={descripcion} onChange={e => setDescripcion(e.target.value)} rows={4} required
              placeholder="Ej: Cliente necesita instalar control de acceso para una entrada vehicular y dos puertas peatonales." style={{ resize: 'vertical' }} />
          </div>

          <div>
            <label className="label-muted" style={{ display: 'block', marginBottom: '0.4rem' }}>Tipos de servicio</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
              {TIPO_SERVICIO_OPCIONES.map(t => {
                const on = tipos.includes(t.key);
                return (
                  <button key={t.key} type="button" onClick={() => toggleTipo(t.key)}
                    style={{ cursor: 'pointer', fontSize: 'var(--fs-xs)', padding: '0.3rem 0.6rem', borderRadius: 999,
                      border: `1px solid ${on ? 'var(--y-brand)' : 'var(--border2)'}`,
                      background: on ? 'var(--y-soft)' : 'transparent', color: on ? 'var(--y)' : 'var(--muted)', fontWeight: on ? 600 : 400 }}>
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label className="label-muted" style={{ display: 'block', marginBottom: '0.4rem' }}>Prioridad</label>
              <select aria-label="Prioridad" className="input" value={prioridad} onChange={e => setPrioridad(e.target.value as PrioridadSolicitud)}>
                {PRIORIDADES.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <label className="label-muted" style={{ display: 'block', marginBottom: '0.4rem' }}>Fecha requerida</label>
              <input aria-label="Fecha requerida" className="input" type="date" value={fechaReq} onChange={e => setFechaReq(e.target.value)} />
            </div>
          </div>

          <div>
            <label className="label-muted" style={{ display: 'block', marginBottom: '0.4rem' }}>Información adicional</label>
            <textarea aria-label="Información adicional" className="input" value={infoAdic} onChange={e => setInfoAdic(e.target.value)} rows={2}
              placeholder="Datos técnicos conocidos, condiciones del sitio, etc." style={{ resize: 'vertical' }} />
          </div>
          <div>
            <label className="label-muted" style={{ display: 'block', marginBottom: '0.4rem' }}>Observaciones</label>
            <textarea aria-label="Observaciones" className="input" value={obs} onChange={e => setObs(e.target.value)} rows={2} placeholder="Notas internas" style={{ resize: 'vertical' }} />
          </div>

          </div>{/* fin cuerpo scrollable */}
          <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid var(--border2)', display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
            <button type="button" onClick={onClose} className="btn btn-ghost">Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? <Loader2 size={13} className="iv-spin" /> : <Plus size={13} />}
              {solicitud ? 'Guardar cambios' : 'Crear solicitud'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Panel de detalle ─────────────────────────────────────────────────────────
function DetalleSolicitud({ sol, onClose, onChange, onEdit, onDelete }: {
  sol: Solicitud;
  onClose: () => void;
  onChange: (s: Solicitud) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const router = useRouter();
  const { success, error: toastError } = useToast();
  const { puede } = usePermisos();
  const [analizando, setAnalizando] = useState(false);
  const [infoExtra, setInfoExtra] = useState('');

  const analizar = async (reanalisis: boolean) => {
    setAnalizando(true);
    try {
      // Si el usuario agregó info nueva, se persiste y se combina con la original.
      let infoAdicional = sol.info_adicional || '';
      if (reanalisis && infoExtra.trim()) {
        infoAdicional = [infoAdicional, infoExtra.trim()].filter(Boolean).join('\n');
        await solicitudesService.update(sol.id, { info_adicional: infoAdicional });
        await solicitudesService.addHistorial(sol.id, 'Información adicional agregada.', sol.historial);
      }
      const res = await fetchConSesion('/api/solicitudes-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          descripcion: sol.descripcion,
          info_adicional: infoAdicional,
          tipos_servicio: sol.tipos_servicio.map(t => TIPO_SERVICIO_LABEL[t]),
        }),
      });
      const data = await res.json();
      if (!res.ok) { toastError(data?.error || 'No se pudo analizar.'); return; }
      const analisis = data.analisis as AnalisisIA;
      const actualizada = await solicitudesService.guardarAnalisis(sol.id, analisis, sol.historial, reanalisis);
      onChange({ ...actualizada, info_adicional: infoAdicional });
      setInfoExtra('');
      success(reanalisis ? 'Solicitud reanalizada' : 'Análisis completado');
    } catch {
      toastError('Error de conexión al analizar.');
    } finally {
      setAnalizando(false);
    }
  };

  const cambiarEstado = async (estado: EstadoSolicitud) => {
    try {
      const upd = await solicitudesService.updateEstado(sol.id, estado, sol.historial);
      onChange(upd);
    } catch (e) { toastError('Error: ' + (e instanceof Error ? e.message : '')); }
  };

  // La visita técnica es una OT (reemplaza al levantamiento): si ya la tiene, se muestra.
  const [otsSol, setOtsSol] = useState<{ id: string; folio: number; estado: string }[]>([]);
  useEffect(() => {
    supabase.from('ordenes_trabajo').select('id, folio, estado').eq('solicitud_id', sol.id).order('folio')
      .then(({ data }) => setOtsSol((data || []) as { id: string; folio: number; estado: string }[]));
  }, [sol.id]);

  // La propuesta de visita técnica por la que llegó: la firmó, o solo dejó sus datos.
  const [propuesta, setPropuesta] = useState<EnvioVisita | null>(null);
  useEffect(() => {
    if (sol.origen === 'Propuesta de visita') propuestaVisitaService.deSolicitud(sol.id).then(setPropuesta);
  }, [sol.id, sol.origen]);

  // Sus visitas de la agenda: desde ahí se hace el informe, con los datos del cliente puestos.
  const [visitas, setVisitas] = useState<{ id: string; fecha: string; estado: string }[]>([]);
  useEffect(() => {
    supabase.from('agendamientos').select('id, fecha, estado').eq('solicitud_id', sol.id).neq('estado', 'Cancelada').order('fecha')
      .then(({ data }) => setVisitas((data || []) as { id: string; fecha: string; estado: string }[]));
  }, [sol.id]);

  // Sus informes de servicio (fase 46). Con uno terminado, la cotización parte de lo que se encontró.
  const conInforme = useFase(46);
  const [informes, setInformes] = useState<InformeResumen[]>([]);
  const terminado = conInforme ? informes.find(i => i.estado === 'terminado') : undefined;

  const generarBorrador = () => {
    // Reutiliza el cotizador existente; el enganche vincula la cotización.
    router.push(terminado ? `/cotizador?informe=${terminado.id}` : `/cotizador?solicitud=${sol.id}`);
  };

  const a = sol.analisis_ia;
  const quien = [sol.clientes?.empresa, sol.clientes?.nombre_cliente].filter(Boolean).join(' · ') || 'Sin cliente';

  return (
    <div className="sol-detail" onClick={onClose}>
      <div className="sol-detail-panel" onClick={e => e.stopPropagation()}>
        <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid var(--border2)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <p className="section-label" style={{ margin: 0 }}><Inbox size={12} /> {folioSol(sol)}</p>
          <button aria-label="Cerrar" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)' }}><X size={14} /></button>
        </div>

        <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Cabecera */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <EstadoBadge estado={sol.estado} />
            <Chip color={PRIORIDAD_COLOR[sol.prioridad]}>{sol.prioridad}</Chip>
          </div>

          <div>
            <p className="label-muted" style={{ fontSize: 'var(--fs-xs)', marginBottom: '0.15rem' }}>Cliente</p>
            <p style={{ fontSize: 'var(--fs-md)', color: 'var(--text)', fontWeight: 600 }}>{sol.clientes && puede('clientes.ver') ? <Link href={`/clientes/${sol.clientes.id}`} style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: 3 }}>{quien}</Link> : quien}
              {sol.contacto && sol.contacto !== sol.clientes?.nombre_cliente ? ` · ${sol.contacto}` : ''}</p>
            {(sol.contacto_telefono || sol.contacto_email || sol.direccion || sol.origen) && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem 0.8rem', marginTop: 6, fontSize: 'var(--fs-sm)' }}>
                {sol.contacto_telefono && <>
                  <a href={`tel:${sol.contacto_telefono.replace(/\s/g, '')}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text)' }}><Phone size={12} /> {sol.contacto_telefono}</a>
                  <a href={`https://wa.me/${sol.contacto_telefono.replace(/\D/g, '')}`} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--success)' }}><MessageCircle size={12} /> WhatsApp</a>
                </>}
                {sol.contacto_email && <a href={`mailto:${sol.contacto_email}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text)' }}><Mail size={12} /> {sol.contacto_email}</a>}
                {sol.direccion && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--muted)' }}><MapPin size={12} /> {sol.direccion}</span>}
                {sol.origen && <span style={{ color: 'var(--muted)' }}>Llegó por: <b style={{ color: 'var(--text)' }}>{sol.origen}</b></span>}
                {propuesta && <a href={`${enlaceVisita(propuesta.token)}?interno=1`} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--y)' }}><FileSignature size={12} /> {propuesta.estado === 'Aceptada' ? 'Ver la propuesta firmada' : 'Ver su propuesta (sin firmar)'}</a>}
              </div>
            )}
          </div>

          <div>
            <p className="label-muted" style={{ fontSize: 'var(--fs-xs)', marginBottom: '0.15rem' }}>Requerimiento</p>
            <p style={{ fontSize: 'var(--fs-md)', color: 'var(--text)', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{sol.descripcion}</p>
            {[sol.info_adicional, sol.observaciones].filter(Boolean).map((x, i) => (
              <p key={i} style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)', lineHeight: 1.5, whiteSpace: 'pre-wrap', margin: '6px 0 0' }}>{x}</p>
            ))}
          </div>

          {sol.tipos_servicio.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
              {sol.tipos_servicio.map(t => (
                <span key={t} style={{ fontSize: 'var(--fs-xs)', padding: '0.2rem 0.5rem', borderRadius: 999, background: 'var(--bg3)', border: '1px solid var(--border2)', color: 'var(--muted)' }}>{TIPO_SERVICIO_LABEL[t]}</span>
              ))}
            </div>
          )}

          {sol.fecha_requerida && (
            <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>Fecha requerida: <b style={{ color: 'var(--text)' }}>{formatDate(sol.fecha_requerida)}</b></p>
          )}

          <div className="iv-divider" />

          {/* ── ANÁLISIS IA ── */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.6rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--fs-sm)', color: 'var(--y)' }}>
                <Sparkles size={13} /> Análisis IA
              </span>
{puede('ia.usar') &&               <button onClick={() => analizar(false)} disabled={analizando} className="btn btn-primary btn-sm">
                {analizando ? <Loader2 size={12} className="iv-spin" /> : <Wand2 size={12} />}
                {a ? 'Analizar de nuevo' : 'Analizar con IA'}
              </button>}
            </div>

            {!a && !analizando && (
              <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--dim)' }}>Aún no analizada. La IA identifica necesidades técnicas, ítems sugeridos e información faltante — sin inventar precios.</p>
            )}

            {a && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                {a.resumen && <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)', fontStyle: 'italic', borderLeft: '2px solid var(--y-brand)', paddingLeft: '0.6rem' }}>{a.resumen}</p>}

                {a.necesidades.length > 0 && (
                  <div>
                    <p className="label-muted" style={{ fontSize: 'var(--fs-xs)', marginBottom: '0.35rem' }}>Necesidades técnicas</p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      {a.necesidades.map((n, i) => (
                        <div key={i} style={{ fontSize: 'var(--fs-sm)', color: 'var(--text)' }}>
                          <b>{n.titulo}</b>{n.tipo_servicio ? <span style={{ color: 'var(--faint)', fontSize: 'var(--fs-xs)' }}> · {n.tipo_servicio}</span> : null}
                          {n.detalle && <span style={{ color: 'var(--muted)' }}> — {n.detalle}</span>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {a.items_sugeridos.length > 0 && (
                  <div>
                    <p className="label-muted" style={{ fontSize: 'var(--fs-xs)', marginBottom: '0.35rem' }}>Ítems sugeridos (sin precio)</p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      {a.items_sugeridos.map((it, i) => (
                        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: 'var(--fs-xs)' }}>
                          <span style={{ fontSize: 'var(--fs-xs)', fontWeight: 700, color: CATEGORIA_COLORS[it.categoria], border: `1px solid ${CATEGORIA_COLORS[it.categoria]}44`, padding: '0.05rem 0.3rem', borderRadius: 4, whiteSpace: 'nowrap' }}>{CATEGORIA_LABELS[it.categoria]}</span>
                          <span style={{ flex: 1, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={it.descripcion}>{it.descripcion}</span>
                          <span style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>{it.cantidad_sugerida} {it.unidad}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {a.informacion_faltante.length > 0 && (
                  <div style={{ background: 'rgba(255,198,0,0.06)', border: '1px solid var(--border)', borderRadius: 8, padding: '0.6rem 0.75rem' }}>
                    <p style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: 'var(--fs-sm)', fontWeight: 700, color: 'var(--y)', marginBottom: '0.4rem' }}>
                      <HelpCircle size={12} /> Información faltante
                    </p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      {a.informacion_faltante.map((f, i) => (
                        <div key={i} style={{ fontSize: 'var(--fs-sm)' }}>
                          <span style={{ color: 'var(--text)' }}>• {f.pregunta}</span>
                          {f.por_que && <span style={{ color: 'var(--faint)', fontSize: 'var(--fs-xs)' }}> ({f.por_que})</span>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Agregar info y reanalizar */}
                <div>
                  <p className="label-muted" style={{ fontSize: 'var(--fs-xs)', marginBottom: '0.3rem' }}>Agregar información y reanalizar</p>
                  <textarea aria-label="Información para volver a analizar" className="input" value={infoExtra} onChange={e => setInfoExtra(e.target.value)} rows={2}
                    placeholder="Ej: son 2 puertas peatonales, cableado aprox. 30 m, hay canalización EMT existente…" style={{ resize: 'vertical' }} />
                  <button onClick={() => analizar(true)} disabled={analizando || !infoExtra.trim()} className="btn btn-ghost btn-sm" style={{ marginTop: '0.4rem' }}>
                    {analizando ? <Loader2 size={12} className="iv-spin" /> : <Sparkles size={12} />} Reanalizar con IA
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="iv-divider" />

          {/* Estado */}
          <div>
            <p className="label-muted" style={{ fontSize: 'var(--fs-xs)', marginBottom: '0.3rem' }}>Estado</p>
            <select className="input" value={sol.estado} onChange={e => cambiarEstado(e.target.value as EstadoSolicitud)}>
              {ESTADOS_SOLICITUD.map(s => <option key={s} value={s}>{ESTADO_SOLICITUD_META[s].label}</option>)}
            </select>
          </div>

          {/* Historial */}
          {sol.historial?.length > 0 && (
            <div>
              <p className="label-muted" style={{ fontSize: 'var(--fs-xs)', marginBottom: '0.35rem' }}>Historial</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                {sol.historial.slice().reverse().map((h, i) => (
                  <div key={i} style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>
                    <span style={{ color: 'var(--faint)' }}>{formatDate(h.fecha)}</span> — {h.texto}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Acciones */}
        <div style={{ padding: '1rem 1.25rem', borderTop: '1px solid var(--border2)', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <button onClick={generarBorrador} className="btn btn-primary btn-sm" style={{ width: '100%', justifyContent: 'center' }}>
            <FileText size={13} /> {terminado ? `Cotizar con el informe ${folioServicio(terminado.folio)}` : 'Generar borrador de cotización'}
          </button>
          {conInforme && <InformesServicioDe compacto de={{ solicitud_id: sol.id }} onCargados={setInformes} base={{
            cliente_id: sol.cliente_id, cliente_nombre: sol.clientes?.nombre_cliente || sol.contacto || '', cliente_rut: sol.clientes?.rut || null,
            direccion: sol.direccion || sol.clientes?.direccion || null, contacto: sol.contacto || sol.clientes?.contacto_nombre || null,
            servicios: sol.tipos_servicio, motivo: sol.descripcion.trim() || null,
            // Si ya tiene una visita agendada, el informe es de esa visita.
            ...(visitas.length ? { agendamiento_id: visitas[visitas.length - 1].id } : {}),
          }} />}
          {otsSol.map(o => (
            <button key={o.id} onClick={() => router.push(`/ordenes/${o.id}`)} className="btn btn-ghost btn-sm" style={{ width: '100%', justifyContent: 'center' }}>
              <ExternalLink size={13} /> Ver OT-{String(o.folio).padStart(4, '0')} ({estadoOT(o.estado).nombre.toLowerCase()})
            </button>
          ))}
          {encendido('ot') && puede('ot.crear') && (
            <button onClick={() => router.push(`/ordenes?solicitud=${sol.id}`)} className="btn btn-ghost btn-sm" style={{ width: '100%', justifyContent: 'center' }}
              title="El técnico recibe el aviso en el celular, hace el informe con fotos y desde la OT se cotiza">
              <CalendarPlus size={13} /> Crear OT de visita técnica
            </button>
          )}
          {visitas.map(v => (
            <button key={v.id} onClick={() => router.push(`/visita/${v.id}`)} className="btn btn-ghost btn-sm" style={{ width: '100%', justifyContent: 'center' }}>
              <FileText size={13} /> Visita e informe del {formatDate(v.fecha)} ({v.estado.toLowerCase()})
            </button>
          ))}
          <button onClick={() => router.push(`/agenda?solicitud=${sol.id}${sol.cliente_id ? `&cliente=${sol.cliente_id}` : ''}${sol.contacto ? `&contacto=${encodeURIComponent(sol.contacto)}` : ''}${sol.contacto_telefono ? `&telefono=${encodeURIComponent(sol.contacto_telefono)}` : ''}${sol.direccion ? `&direccion=${encodeURIComponent(sol.direccion)}` : ''}`)} className="btn btn-ghost btn-sm" style={{ width: '100%', justifyContent: 'center' }}>
            <CalendarPlus size={13} /> {visitas.length ? 'Agendar otra visita' : 'Agendar visita'}
          </button>
          {sol.cotizacion_id && (
            <button onClick={() => router.push(`/cotizador?edit=${sol.cotizacion_id}`)} className="btn btn-ghost btn-sm" style={{ width: '100%', justifyContent: 'center' }}>
              <ExternalLink size={13} /> Ver cotización{sol.cotizaciones?.folio ? ` #${String(sol.cotizaciones.folio).padStart(4, '0')}` : ''}
            </button>
          )}
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            <button onClick={onEdit} className="btn btn-ghost btn-sm" style={{ flex: 1, justifyContent: 'center' }}><Edit3 size={13} /> Editar</button>
{puede('solicitudes.anular') &&             <button onClick={onDelete} className="btn btn-danger btn-sm" style={{ flex: 1, justifyContent: 'center' }}><Trash2 size={13} /> Eliminar</button>}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Página ───────────────────────────────────────────────────────────────────
const CERRADAS: EstadoSolicitud[] = ['CERRADA', 'CANCELADA', 'NO_VIABLE'];
const VISTAS = [
  { clave: 'abiertas', texto: 'Por atender', pasa: (e: EstadoSolicitud) => e !== 'COTIZACION_GENERADA' && !CERRADAS.includes(e) },
  { clave: 'cotizadas', texto: 'Cotizadas', pasa: (e: EstadoSolicitud) => e === 'COTIZACION_GENERADA' },
  { clave: 'cerradas', texto: 'Cerradas', pasa: (e: EstadoSolicitud) => CERRADAS.includes(e) },
  { clave: 'todas', texto: 'Todas', pasa: () => true },
] as const;

export default function SolicitudesPage() {
  const { puede: puedeSol } = usePermisos();
  const { user, userName } = useAuth(true);
  const { success, error: toastError } = useToast();
  const [solicitudes, setSolicitudes] = useState<Solicitud[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [vista, setVista] = useState<(typeof VISTAS)[number]['clave']>('abiertas');
  const [modal, setModal] = useState<{ open: boolean; sol: Solicitud | null }>({ open: false, sol: null });
  const [detalle, setDetalle] = useState<Solicitud | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, c] = await Promise.all([solicitudesService.getAll(), clientesService.getAll()]);
      setSolicitudes(s);
      setClientes(c);
    } catch (e) {
      toastError('No se pudieron cargar las solicitudes: ' + (e instanceof Error ? e.message : ''));
    } finally {
      setLoading(false);
    }
  }, [toastError]);

  useEffect(() => { load(); }, [load]);

  // Enlaces directos (buscador y accesos rápidos): ?nueva=1 abre el formulario; ?ver=<id>, la solicitud.
  const [pedido, setPedido] = useState<{ nueva: boolean; ver: string | null } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('nueva') || q.get('ver')) { setPedido({ nueva: q.get('nueva') === '1', ver: q.get('ver') }); window.history.replaceState(null, '', '/solicitudes'); }
  }, []);
  useEffect(() => {
    if (!pedido || loading) return;
    if (pedido.nueva && puedeSol('solicitudes.crear')) setModal({ open: true, sol: null });
    if (pedido.ver) { const s = solicitudes.find(x => x.id === pedido.ver); if (s) setDetalle(s); }
    setPedido(null);
  }, [pedido, loading, solicitudes, puedeSol]);

  const handleDelete = async (s: Solicitud) => {
    if (!(await confirmar(`¿Eliminar la solicitud ${folioSol(s)}? No se puede deshacer.`))) return;
    try {
      await solicitudesService.delete(s.id);
      success('Solicitud eliminada');
      if (detalle?.id === s.id) setDetalle(null);
      load();
    } catch (e) { toastError('Error: ' + (e instanceof Error ? e.message : '')); }
  };

  // Refleja en la lista los cambios hechos desde el detalle.
  const onDetalleChange = (s: Solicitud) => {
    setDetalle(s);
    setSolicitudes(prev => prev.map(x => x.id === s.id ? { ...x, ...s } : x));
  };

  const filtered = solicitudes.filter(s => {
    if (!VISTAS.find(v => v.clave === vista)!.pasa(s.estado)) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return s.descripcion.toLowerCase().includes(q)
      || (s.clientes?.nombre_cliente || '').toLowerCase().includes(q)
      || String(s.folio).includes(q);
  });

  return (
    <div className="anim-in">
      {modal.open && (
        <SolicitudModal
          solicitud={modal.sol}
          clientes={clientes}
          createdBy={user?.email || userName}
          onClose={() => setModal({ open: false, sol: null })}
          onSaved={load}
        />
      )}
      <style>{`
        .sol-layout { display: grid; grid-template-columns: 1fr; gap: 2px; align-items: start; }
        @media (min-width: 900px) { .sol-layout.split { grid-template-columns: 1fr 420px; } }
        .sol-detail-panel { background: var(--bg2); border: 1px solid var(--border2); border-radius: var(--r); overflow: hidden; }
        @media (max-width: 899px) {
          .sol-detail { position: fixed; inset: 0; z-index: 80; background: rgba(0,0,0,0.6); display: flex; justify-content: flex-end; }
          .sol-detail-panel { width: min(480px,100vw); height: 100%; overflow-y: auto; border: none; border-left: 1px solid var(--border2); border-radius: 0; animation: slideInRight 0.2s ease both; }
        }
        @media (min-width: 900px) {
          .sol-detail-panel { position: sticky; top: 8px; max-height: calc(100svh - 90px); overflow-y: auto; }
        }
      `}</style>

      <PageHeader
        title="Solicitudes"
        subtitle="Requerimientos de clientes por cotizar"
        actions={<>
          {puedeSol('solicitudes.crear') && <button onClick={() => setModal({ open: true, sol: null })} className="btn btn-primary"><Plus size={14} /> Nueva solicitud</button>}
        </>}
      />

      <div className={`sol-layout${detalle ? ' split' : ''}`}>
      <div className="panel-y">
        <BarraLista busca={search} onBusca={setSearch} placeholder="Buscar por cliente, requerimiento o folio…">
          <Segmentos valor={vista} onCambio={setVista} opciones={VISTAS.map(v => ({ clave: v.clave, texto: v.texto, cuenta: solicitudes.filter(s => v.pasa(s.estado)).length }))} />
        </BarraLista>

        {loading ? (
          <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: 2 }}>
            {Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton" style={{ height: 58 }} />)}
          </div>
        ) : filtered.length === 0 ? (
          <Vacio icono={ClipboardList} titulo={search ? 'Ninguna solicitud coincide' : vista === 'abiertas' ? 'No hay solicitudes por atender' : 'Nada en esta vista'}
            accion={!search && puedeSol('solicitudes.crear') && <button onClick={() => setModal({ open: true, sol: null })} className="btn btn-ghost"><Plus size={13} /> Anotar una solicitud</button>} />
        ) : filtered.map(s => (
          <Fila key={s.id} onClick={() => setDetalle(s)} folio={folioSol(s)} titulo={s.descripcion}
            detalle={<>{s.clientes?.nombre_cliente || 'Sin cliente'} · {formatDate(s.created_at)}{s.cotizacion_id && s.cotizaciones?.folio ? ` · ${formatFolio(s.cotizaciones.folio)}` : ''}</>}
            lado={<><EstadoBadge estado={s.estado} />
              {(s.prioridad === 'Urgente' || s.prioridad === 'Alta') && <small style={{ color: 'var(--danger)', fontSize: 'var(--fs-xs)' }}>Prioridad {s.prioridad.toLowerCase()}</small>}</>} />
        ))}
        <div style={{ padding: '0.75rem 1rem', borderTop: '1px solid var(--border2)', color: 'var(--muted)', fontSize: 'var(--fs-xs)' }}>
          {filtered.length} solicitud{filtered.length !== 1 ? 'es' : ''}
        </div>
      </div>

      {detalle && (
        <DetalleSolicitud
          sol={detalle}
          onClose={() => setDetalle(null)}
          onChange={onDetalleChange}
          onEdit={() => { setModal({ open: true, sol: detalle }); setDetalle(null); }}
          onDelete={() => handleDelete(detalle)}
        />
      )}
      </div>
    </div>
  );
}

function EstadoBadge({ estado }: { estado: EstadoSolicitud }) {
  const m = ESTADO_SOLICITUD_META[estado];
  return <Chip color={m.color}>{m.label}</Chip>;
}
