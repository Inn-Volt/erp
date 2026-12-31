'use client';

/**
 * Inicio: qué hacer primero. Arriba, una sola lista con lo pendiente en orden de urgencia (cobros
 * atrasados, visitas de hoy, cotizaciones por vencer, solicitudes por cotizar…), cada cosa con su
 * botón. Después las cifras, los trabajos en curso y lo que viene en la semana. Cada persona ve lo que
 * sus permisos permiten y lo que está vacío no se muestra. El orden está en lib/pendientes.ts.
 */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, CheckCheck, ClipboardList, FileText, Inbox, Landmark, ListTodo, Receipt, Wallet, type LucideIcon } from 'lucide-react';
import AvisosCelular from '@/components/AvisosCelular';
import NoCargo from '@/components/NoCargo';
import PageHeader from '@/components/PageHeader';
import { Avance, Bloque, Chip, Cifra, Cifras, Fila, Vacio } from '@/components/Piezas';
import { usePermisos } from '@/hooks/usePermisos';
import { estadoTrabajo } from '@/lib/cotizador/tipos';
import { enlaceTrabajo } from '@/lib/enlaces';
import { pendientes, saludo, type Pendiente, type Tono } from '@/lib/pendientes';
import { cargarInicio, type DatosInicio } from '@/services/inicio';
import { vendedoresService } from '@/services/vendedores';
import { fechaLocal, formatCLP, formatFolio } from '@/utils';
import s from './inicio.module.css';

const ICONO: Record<Pendiente['tipo'], LucideIcon> = {
  cobro: Wallet, visita: CalendarDays, tarea: ListTodo, cotizacion: FileText, solicitud: Inbox, gasto: Receipt, informe: ClipboardList, impuesto: Landmark,
};
const COLOR: Record<Tono, string> = { urgente: 'var(--danger)', hoy: 'var(--warning)', pendiente: 'var(--muted)' };
const PALABRA: Record<Tono, string> = { urgente: 'Urgente', hoy: 'Para hoy', pendiente: 'Pendiente' };
const TOPE = 7;

const enPalabras = (f: string, o: Intl.DateTimeFormatOptions) => new Date(`${f}T12:00:00`).toLocaleDateString('es-CL', o);

export default function InicioPage() {
  const { perfil, puede } = usePermisos();
  const [d, setD] = useState<DatosInicio | null>(null);
  const [fallo, setFallo] = useState(false);
  const [vuelta, setVuelta] = useState(0);
  const [todos, setTodos] = useState(false);
  const hoy = fechaLocal();
  // Quien vende o administra ve lo de todos; el técnico, sus visitas, sus trabajos y sus tareas.
  const comercial = puede('solicitudes.crear') || puede('cotizaciones.crear') || puede('configuracion.gestionar');

  useEffect(() => {
    if (!perfil) return;
    let vigente = true;
    vendedoresService.mapa()
      .then(m => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.nombre.split(' ')[0]])), () => ({}))
      .then(nombres => cargarInicio({ uid: perfil.id, hoy, puede, comercial, nombres }))
      .then(r => { if (vigente) { setD(r); setFallo(r.incompleto); } }, () => { if (vigente) setFallo(true); });
    return () => { vigente = false; };
  }, [perfil, hoy, puede, comercial, vuelta]);

  const lista = useMemo(() => (d ? pendientes(d.pendientes) : []), [d]);
  const urgentes = lista.filter(p => p.tono === 'urgente').length;
  const nombre = perfil?.nombre?.split(' ')[0];
  const fecha = enPalabras(hoy, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="anim-in">
      <PageHeader title={`${saludo(new Date().getHours())}${nombre ? `, ${nombre}` : ''}`}
        subtitle={<><span className={s.fecha}>{fecha}</span>{d && (lista.length
          ? ` · ${lista.length} ${lista.length === 1 ? 'cosa' : 'cosas'} por hacer${urgentes ? `, ${urgentes} ${urgentes === 1 ? 'urgente' : 'urgentes'}` : ''}`
          : fallo ? '' : ' · estás al día')}</>} />
      <AvisosCelular compacto />

      {fallo && <div className="mb-3"><NoCargo titulo={d ? 'Falta información: no se pudo leer todo' : 'No se pudo cargar el inicio'} onReintentar={() => { setFallo(false); setD(null); setVuelta(v => v + 1); }}>
        Puede haber cobros, visitas o tareas que no aparecen aquí. Revisa tu conexión y vuelve a intentarlo.</NoCargo></div>}
      {!d ? !fallo && <div className={s.cargando}><div className="skeleton" style={{ height: 260 }} /><div className="skeleton" style={{ height: 90 }} /><div className="skeleton" style={{ height: 180 }} /></div> : <>
        <div className={s.lista}>
          <Bloque titulo="Qué hacer primero">
            {lista.length === 0
              ? fallo ? <Vacio titulo="No se sabe todavía">No se pudieron leer tus pendientes.</Vacio> : <Vacio icono={CheckCheck} titulo="Estás al día">No hay cobros atrasados, visitas de hoy ni cotizaciones por seguir.</Vacio>
              : (todos ? lista : lista.slice(0, TOPE)).map(p => {
                const Icono = ICONO[p.tipo];
                return (
                  <Link key={p.clave} href={p.href} className={s.pendiente}>
                    <span className={s.icono} style={{ '--tono': COLOR[p.tono] } as React.CSSProperties} title={PALABRA[p.tono]}><Icono size={17} aria-hidden /><span className="sr-only">{PALABRA[p.tono]}: </span></span>
                    <span className={s.texto}><b>{p.titulo}</b><span>{p.detalle}</span></span>
                    {p.monto ? <span className={s.monto}>{formatCLP(p.monto)}</span> : null}
                    <span className={`btn btn-ghost btn-sm ${s.accion}`}>{p.accion}</span>
                  </Link>
                );
              })}
            {lista.length > TOPE && <button type="button" className={s.mas} onClick={() => setTodos(t => !t)}>{todos ? 'Ver solo lo primero' : `Ver las ${lista.length - TOPE} que siguen`}</button>}
          </Bloque>
        </div>

        <Cifras>
          {d.cobranza && <Cifra href="/facturacion" titulo="Por cobrar" valor={formatCLP(d.cobranza.porCobrar)}
            detalle={d.cobranza.aparta > 0 ? `Este mes aparta ${formatCLP(d.cobranza.aparta)} para el SII` : 'De todos los trabajos'} />}
          {d.esperando && <Cifra href="/cotizador/historial?ver=Enviada" titulo="Esperan respuesta" valor={d.esperando.cuantas} detalle={d.esperando.cuantas ? formatCLP(d.esperando.monto) : 'Ninguna cotización enviada'} />}
          {puede('cotizaciones.ver') && d.trabajos && <Cifra href="/trabajos" titulo="Trabajos en curso" valor={d.trabajos.length}
            detalle={(n => (n ? `${n} por iniciar` : 'Todos iniciados'))(d.trabajos.filter(t => t.trabajo_estado !== 'en_ejecucion').length)} />}
          {d.meta && <Cifra href="/dashboard" titulo="Meta del mes" valor={`${String(d.meta.cumplido).replace('.', ',')} %`} detalle={d.meta.falta > 0 ? `Faltan ${formatCLP(d.meta.falta)}` : 'Cumplida'} />}
          {d.fondo && <Cifra href="/gastos" titulo="Mi fondo" valor={formatCLP(d.fondo.disponible)} detalle={d.fondo.debemos > 0 ? `Te debemos ${formatCLP(d.fondo.debemos)}` : 'Para el día a día'} />}
        </Cifras>

        <div className={s.dos}>
          {d.trabajos && d.trabajos.length > 0 && (
            <Bloque titulo="Trabajos en curso" accion={<Link href="/trabajos">Ver todos</Link>}>
              {d.trabajos.slice(0, 6).map(t => {
                const e = estadoTrabajo(t.trabajo_estado);
                return (
                  <Fila key={t.id} href={enlaceTrabajo(t.id)} folio={formatFolio(t.folio)} titulo={t.titulo || 'Trabajo'} detalle={t.cliente || 'Sin cliente'}
                    lado={<><Chip color={e.color}>{e.nombre}</Chip>{t.cobrado !== null && <span className={s.cobrado}><Avance pct={t.cobrado} /><span>{Math.round(t.cobrado)} % cobrado</span></span>}</>} />
                );
              })}
            </Bloque>
          )}
          {d.proximas.length > 0 && (
            <Bloque titulo="Próximos 7 días" accion={puede('agenda.ver') ? <Link href="/agenda">Ver agenda</Link> : null}>
              {d.proximas.slice(0, 6).map(c => (
                <Fila key={c.id} href={`/visita/${c.id}`}
                  icono={<span className={s.dia}><b>{enPalabras(c.fecha, { day: 'numeric' })}</b>{enPalabras(c.fecha, { weekday: 'short' }).replace('.', '')}</span>}
                  titulo={c.titulo} detalle={[c.hora_inicio?.slice(0, 5), c.clientes?.nombre_cliente, c.direccion].filter(Boolean).join(' · ')} />
              ))}
            </Bloque>
          )}
        </div>
      </>}
    </div>
  );
}
