'use client';

/**
 * La visita, para el técnico encargado (fase 10): se llega desde Inicio o desde el aviso.
 * Muestra la información SIN editar (cliente, contacto, dirección con mapa, hora, qué pidió,
 * notas de coordinación) y deja crear los informes de la visita —con sus fotos— y marcarla
 * como realizada. Editar la cita se hace en la Agenda.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Calendar, CheckCircle2, Clock, Loader2, Mail, MapPin, Pencil, Phone, User } from 'lucide-react';
import NoCargo from '@/components/NoCargo';
import PageHeader from '@/components/PageHeader';
import { Chip } from '@/components/Piezas';
import LinksMapa from '@/components/LinksMapa';
import InformesDeVisita from '@/components/informes/InformesDeVisita';
import InformesServicioDe from '@/components/informes/servicio/InformesServicioDe';
import { supabase } from '@/lib/supabase';
import { useFase } from '@/lib/fases';
import { informesVisitaService } from '@/services/informes';
import type { InformeResumen } from '@/services/informesServicio';
import { usePermisos } from '@/hooks/usePermisos';
import { useToast } from '@/hooks/useToast';
import type { Cliente } from '@/types';
import { ESTADO_AGENDA_META, RESPONSABLE_LABEL, type Agendamiento } from '@/types/agenda';
import { TIPO_SERVICIO_OPCIONES } from '@/types/solicitud';
import { formatDate } from '@/utils';
import { confirmar } from '@/components/Dialogos';

type Visita = Agendamiento & {
  clientes?: Cliente | null;
  solicitudes?: { id: string; folio: number; descripcion: string | null } | null;
  tecnico?: { nombre: string | null; email: string | null } | null;
};

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

export default function VisitaPage() {
  const { id } = useParams<{ id: string }>();
  const { perfil, puede } = usePermisos();
  const { success, error: toastError } = useToast();
  const [v, setV] = useState<Visita | null>(null);
  const [cargando, setCargando] = useState(true);
  const [fallo, setFallo] = useState(false);
  const [cerrando, setCerrando] = useState(false);
  // Fase 15: cerrar sin un informe completado pide el motivo (queda en las notas de la visita).
  const fase15 = useFase(15);
  const [pideMotivo, setPideMotivo] = useState(false);
  const [motivo, setMotivo] = useState('');
  // Fase 34: un informe de servicio terminado también deja la visita con su informe.
  const [conInformeServicio, setConInformeServicio] = useState(false);
  const alCargarInformes = useCallback((l: InformeResumen[]) => setConInformeServicio(l.some(i => i.estado === 'terminado')), []);

  const cargar = useCallback(async () => {
    const conTecnico = await supabase.from('agendamientos')
      .select('*, clientes(*), solicitudes:solicitud_id(id, folio, descripcion), tecnico:tecnico_id(nombre, email)').eq('id', id).maybeSingle();
    // Sin la fase 10 no existe tecnico_id: se pide sin él.
    const r = conTecnico.error
      ? await supabase.from('agendamientos').select('*, clientes(*), solicitudes:solicitud_id(id, folio, descripcion)').eq('id', id).maybeSingle()
      : conTecnico;
    // «No encontrada» solo si la base respondió: un corte de internet se avisa y se reintenta.
    const cortado = !!r.error && r.error.code !== '22P02';
    setFallo(cortado);
    if (!cortado) setV((r.data as Visita) || null);
    setCargando(false);
  }, [id]);
  useEffect(() => { cargar(); }, [cargar]);

  if (cargando) return <div className="anim-in"><div className="skeleton" style={{ height: 220, borderRadius: 12 }} /></div>;
  if (!v && fallo) return <div className="anim-in"><PageHeader title="Visita" volver={{ href: '/inicio', label: 'Inicio' }} /><NoCargo titulo="No se pudo cargar la visita" onReintentar={() => { setCargando(true); cargar(); }} /></div>;
  if (!v) {
    return (
      <div className="anim-in">
        <PageHeader title="Visita no encontrada" subtitle="No existe o no tienes acceso a ella." />
        <Link href="/inicio" className="btn btn-ghost"><ArrowLeft size={14} /> Volver a Inicio</Link>
      </div>
    );
  }

  const soyTecnico = !!perfil && v.tecnico_id === perfil.id;
  const gestiona = puede('agenda.gestionar');
  const puedeTrabajar = soyTecnico || gestiona;
  const cli = v.clientes;
  const fecha = new Date(`${v.fecha}T00:00:00`);
  const hora = [v.hora_inicio?.slice(0, 5), v.hora_fin?.slice(0, 5)].filter(Boolean).join(' a ');
  const direccion = v.direccion || cli?.direccion || '';
  const tel = cli?.telefono?.replace(/[^\d+]/g, '');
  const telSitio = v.telefono_sitio?.replace(/[^\d+]/g, '');
  const cerrada = v.estado === 'Realizada' || v.estado === 'Cancelada';

  const marcarRealizada = async () => {
    setCerrando(true);
    try {
      const informes = fase15 ? await informesVisitaService.deVisita(v.id).catch(() => null) : null;
      const sinInforme = !!informes && !conInformeServicio && !informes.some(i => i.estado === 'completado');
      if (sinInforme && !motivo.trim()) {
        setPideMotivo(true);
        toastError('Falta un informe completado: complétalo o escribe por qué se cierra sin él.');
        return;
      }
      if (!sinInforme && !(await confirmar('¿Marcar la visita como realizada? Se avisa para cotizar.'))) return;
      const { error } = sinInforme
        ? await supabase.rpc('visita_cerrar', { p_agenda: v.id, p_motivo: motivo.trim() })
        : await supabase.rpc('visita_realizada', { p_agenda: v.id });
      if (error) throw new Error(/visita_realizada|schema cache/i.test(error.message) ? 'Falta ejecutar supabase_fase10_visita_tecnico.sql en Supabase.' : error.message);
      success('Visita realizada'); setPideMotivo(false); cargar();
    } catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo cerrar la visita'); }
    finally { setCerrando(false); }
  };

  const fila: React.CSSProperties = { display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 'var(--fs-md)', color: 'var(--text)' };
  const icono: React.CSSProperties = { flexShrink: 0, marginTop: 2, color: 'var(--y)' };
  const sub: React.CSSProperties = { display: 'block', fontSize: 'var(--fs-sm)', color: 'var(--muted)' };

  return (
    <div className="anim-in" style={{ maxWidth: 860 }}>
      <PageHeader volver={gestiona ? { href: '/agenda', label: 'Agenda' } : { href: '/inicio', label: 'Inicio' }} eyebrow={`Visita VT-${String(v.folio).padStart(4, '0')}`} title={v.titulo}
        subtitle={cli?.nombre_cliente || 'Sin cliente'}
        actions={gestiona ? <Link href={`/agenda?cita=${v.id}`} className="btn btn-ghost btn-sm"><Pencil size={13} /> Editar en la agenda</Link> : null} />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 12 }}>
        <div className="panel-y" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Chip color={ESTADO_AGENDA_META[v.estado].color}>{v.estado}</Chip>
            {v.tecnico?.nombre || v.tecnico?.email
              ? <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>Encargado: {v.tecnico.nombre || v.tecnico.email}{soyTecnico ? ' (tú)' : ''}</span>
              : <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>{RESPONSABLE_LABEL[v.responsable]}</span>}
          </div>
          <div style={fila}><Calendar size={16} style={icono} />
            <span>{DIAS[fecha.getDay()]} {formatDate(v.fecha)}{hora ? <span style={sub}><Clock size={11} /> {hora}</span> : null}</span></div>
          {direccion && (
            <div style={fila}><MapPin size={16} style={icono} />
              <span style={{ flex: 1 }}>{direccion}<span style={{ display: 'block', marginTop: 6 }}><LinksMapa direccion={direccion} /></span></span></div>
          )}
          {(v.contacto_sitio || telSitio) && (
            <div style={fila}><Phone size={16} style={icono} />
              <span style={{ flex: 1 }}>{v.contacto_sitio || 'Contacto en el lugar'}
                <span style={sub}>Recibe en el lugar{v.telefono_sitio ? ` · ${v.telefono_sitio}` : ''}</span>
                {telSitio && <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                  <a href={`tel:${telSitio}`} className="btn btn-ghost btn-sm"><Phone size={13} /> Llamar</a>
                  <a href={`https://wa.me/${telSitio.replace(/^\+/, '')}`} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">WhatsApp</a>
                </span>}
              </span></div>
          )}
          {cli && (
            <div style={fila}><User size={16} style={icono} />
              <span style={{ flex: 1 }}>{cli.contacto_nombre || cli.nombre_cliente}
                {cli.empresa && <span style={sub}>{cli.empresa}</span>}
                <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                  {tel && <a href={`tel:${tel}`} className="btn btn-ghost btn-sm"><Phone size={13} /> {cli.telefono}</a>}
                  {tel && <a href={`https://wa.me/${tel.replace(/^\+/, '')}`} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">WhatsApp</a>}
                  {cli.email && <a href={`mailto:${cli.email}`} className="btn btn-ghost btn-sm"><Mail size={13} /> Correo</a>}
                </span>
              </span></div>
          )}
          {v.tipos_servicio?.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {v.tipos_servicio.map(t => <span key={t} style={{ fontSize: 'var(--fs-xs)', padding: '0.2rem 0.6rem', borderRadius: 99, border: '1px solid var(--border2)', color: 'var(--muted)' }}>{TIPO_SERVICIO_OPCIONES.find(x => x.key === t)?.label || t}</span>)}
            </div>
          )}
        </div>

        <div className="panel-y" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {v.solicitudes?.descripcion && (
            <div><span className="label-muted">Qué pidió el cliente (SOL-{String(v.solicitudes.folio).padStart(4, '0')})</span>
              <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-md)', color: 'var(--text)', whiteSpace: 'pre-wrap' }}>{v.solicitudes.descripcion}</p></div>
          )}
          <div><span className="label-muted">Notas de coordinación</span>
            <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-md)', color: v.notas ? 'var(--text)' : 'var(--muted)', whiteSpace: 'pre-wrap' }}>{v.notas || 'Sin notas.'}</p></div>
          {cli?.notas && <div><span className="label-muted">Sobre el cliente</span>
            <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-md)', color: 'var(--text)', whiteSpace: 'pre-wrap' }}>{cli.notas}</p></div>}
        </div>
      </div>

      <div className="panel-y" style={{ padding: '1rem', marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <p className="section-label" style={{ margin: 0 }}>Informes de la visita</p>
        <InformesServicioDe de={{ agendamiento_id: v.id }} onCargados={alCargarInformes} base={{
          cliente_id: v.cliente_id, cliente_nombre: cli?.nombre_cliente || '', cliente_rut: cli?.rut || null, direccion: direccion || null,
          contacto: v.contacto_sitio || cli?.contacto_nombre || null, servicios: v.tipos_servicio || [], motivo: v.solicitudes?.descripcion?.trim() || v.notas?.trim() || null,
          fecha: v.fecha, hora_inicio: v.hora_inicio, ...(v.tecnico_id ? { tecnico_id: v.tecnico_id } : {}),
        }} />
        <p style={{ margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>O llena una planilla (levantamiento, checklist…) por pasos, para cotizar con esos datos.</p>
        <InformesDeVisita agendaId={v.id} editable={puedeTrabajar} tiposServicio={v.tipos_servicio}
          datos={() => ({ fecha: v.fecha, titulo: v.titulo, responsable: v.tecnico?.nombre || v.tecnico?.email || RESPONSABLE_LABEL[v.responsable],
            hora: v.hora_inicio?.slice(0, 5) || null, contacto: v.contacto_sitio || cli?.contacto_nombre || null, telefono: v.telefono_sitio || cli?.telefono,
            motivo: v.solicitudes?.descripcion?.trim() || v.notas?.trim() || null,
            cliente: { nombre: cli?.nombre_cliente || 'Sin cliente', rut: cli?.rut, direccion } })} />
      </div>

      {puedeTrabajar && !cerrada && pideMotivo && (
        <div className="panel-y" style={{ padding: '1rem', marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6, background: 'var(--y-soft)' }}>
          <label className="label-muted" style={{ color: 'var(--text)' }}>No hay un informe completado. ¿Por qué se cierra sin él?</label>
          <textarea aria-label="No hay un informe completado. ¿Por qué se cierra sin él?" className="input" rows={2} autoFocus value={motivo} onChange={e => setMotivo(e.target.value)}
            placeholder="Ej.: el cliente no estaba; solo se tomaron medidas; se hará el levantamiento en otra visita…" style={{ resize: 'vertical' }} />
        </div>
      )}
      {puedeTrabajar && !cerrada && (
        <button className="btn btn-primary" style={{ marginTop: 12, width: '100%', justifyContent: 'center', height: 46 }} onClick={marcarRealizada} disabled={cerrando || (pideMotivo && !motivo.trim())}>
          {cerrando ? <Loader2 size={15} className="iv-spin" /> : <CheckCircle2 size={15} />} {pideMotivo ? 'Cerrar sin informe' : 'Marcar visita realizada'}</button>
      )}
    </div>
  );
}
