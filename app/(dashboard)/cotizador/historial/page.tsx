'use client';

/**
 * Ventas → Cotizaciones: las que esperan al cliente, por seguir (enviadas sin movimiento hace 3 días
 * o más) y vencidas; filtros por estado y búsqueda.
 * Una cotización no se borra: se anula desde su ficha.
 */

import { filaClicable } from '@/lib/a11y';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BellRing, Copy, FileText, Plus } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import { BarraLista, Cifra, Cifras, Segmentos, Vacio } from '@/components/Piezas';
import SeguirCotizacion from '@/components/cotizador/SeguirCotizacion';
import { EstadoPill } from '@/components/cotizador/ui';
import { supabase } from '@/lib/supabase';
import { leerTodo } from '@/lib/leerTodo';
import { aDoc, cotizadorService } from '@/services/cotizador';
import { diasSinMovimiento } from '@/services/cotizaciones';
import { vendedoresService } from '@/services/vendedores';
import { folioOT } from '@/services/operacion';
import { usePermisos } from '@/hooks/usePermisos';
import { useToast } from '@/hooks/useToast';
import type { CotizacionDoc, EstadoCot } from '@/lib/cotizador/tipos';
import { formatMonto } from '@/lib/cotizador/calculo';
import { DIAS_SEGUIMIENTO, type Vendedor } from '@/types';
import { fechaLocal, formatDate } from '@/utils';
import TablaAdaptable from '@/components/TablaAdaptable';

type Filtro = 'abiertas' | 'todas' | 'vencidas' | 'seguir' | EstadoCot;
const VISTAS: { clave: Filtro; texto: string }[] = [
  { clave: 'abiertas', texto: 'Abiertas' }, { clave: 'Borrador', texto: 'Borradores' }, { clave: 'Enviada', texto: 'Enviadas' }, { clave: 'Aprobada', texto: 'Aprobadas' },
  { clave: 'Rechazada', texto: 'Rechazadas' }, { clave: 'Anulada', texto: 'Anuladas' }, { clave: 'todas', texto: 'Todas' },
];
const folioDe = (n: number) => `IV-${String(n || 0).padStart(4, '0')}`;
const montoClp = (c: CotizacionDoc) => Number(c.total_clp ?? c.total ?? 0);
// Solo lo que muestra la lista: sin las líneas, los textos ni la firma del cliente (una imagen de
// hasta 250 KB por cotización aceptada), que se traen al abrir cada una.
const CLIENTE_LISTA = 'clientes(id, nombre_cliente, contacto_nombre, empresa, rut, telefono, email)';
const COLUMNAS_LISTA = 'id, folio, estado, titulo, total, total_clp, moneda, revision, created_at, enviada_at, vista_at, aceptada_at, token_publico, '
  + `valida_hasta, seguimiento_at, seguimientos, vendedor_id, fecha_emision, motivo_perdida, cliente_id, ${CLIENTE_LISTA}`;
const COLUMNAS_TODO = `*, ${CLIENTE_LISTA}`;

export default function HistorialCotizacionesPage() {
  const router = useRouter();
  const { puede } = usePermisos();
  const { error: toastError } = useToast();
  const [cots, setCots] = useState<CotizacionDoc[]>([]);
  const [equipo, setEquipo] = useState<Record<string, Vendedor>>({});
  const [otDe, setOtDe] = useState<Record<string, { id: string; folio: number }>>({});
  const [cargando, setCargando] = useState(true);
  const [filtro, setFiltro] = useState<Filtro>('abiertas');
  const [busca, setBusca] = useState('');
  const [quien, setQuien] = useState('');
  const [seguir, setSeguir] = useState<CotizacionDoc | null>(null);
  const hoy = fechaLocal();

  const cargar = useCallback(async () => {
    try {
      // El equipo y las OT, a la vez que la lista (cada viaje a la base cuenta).
      vendedoresService.mapa().then(setEquipo);
      supabase.from('ordenes_trabajo').select('id, folio, cotizacion_id').not('cotizacion_id', 'is', null)
        .then(({ data }) => setOtDe(Object.fromEntries((data || []).map(x => [x.cotizacion_id as string, { id: x.id as string, folio: x.folio as number }]))));
      const leer = (columnas: string) => leerTodo<Record<string, unknown>>((a, b) => supabase.from('cotizaciones').select(columnas).order('folio', { ascending: false }).range(a, b));
      let r = await leer(COLUMNAS_LISTA);
      // Una base a la que le falte alguna columna: como antes, con todo.
      if (r.error) r = await leer(COLUMNAS_TODO);
      if (r.error) throw new Error(r.error.message);
      setCots(r.data.map(f => aDoc(f)));
    } catch (e) { toastError('No se pudo cargar: ' + (e instanceof Error ? e.message : '')); }
    finally { setCargando(false); }
  }, [toastError]);
  useEffect(() => { cargar(); }, [cargar]);
  // Desde Inicio y Resultados se llega con la vista elegida (?ver=).
  useEffect(() => {
    const ver = new URLSearchParams(window.location.search).get('ver') as Filtro | null;
    if (ver && [...VISTAS.map(v => v.clave), 'seguir', 'vencidas'].includes(ver)) setFiltro(ver);
  }, []);

  const dias = (c: CotizacionDoc) => diasSinMovimiento({ seguimiento_at: c.seguimiento_at ?? null, enviada_at: c.enviada_at ?? null, created_at: c.created_at });
  const vencida = (c: CotizacionDoc) => c.estado === 'Enviada' && !!c.valida_hasta && c.valida_hasta < hoy;
  const porSeguir = (c: CotizacionDoc) => c.estado === 'Enviada' && dias(c) >= DIAS_SEGUIMIENTO;

  const esDe = (c: CotizacionDoc, f: Filtro) => f === 'todas' || (f === 'abiertas' ? ['Borrador', 'Enviada'].includes(c.estado)
    : f === 'vencidas' ? vencida(c) : f === 'seguir' ? porSeguir(c) : c.estado === f);

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return cots.filter(c => esDe(c, filtro))
      .filter(c => !quien || c.vendedor_id === quien)
      .filter(c => !q || `${folioDe(c.folio)} ${c.folio} ${c.titulo} ${c.clientes?.nombre_cliente || ''} ${c.clientes?.empresa || ''} ${c.clientes?.rut || ''}`.toLowerCase().includes(q));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cots, filtro, busca, quien]);

  const mesActual = hoy.slice(0, 7);
  const aprobadasMes = cots.filter(c => c.estado === 'Aprobada' && (c.aceptada_at || '').slice(0, 7) === mesActual);
  const decididas = cots.filter(c => ['Aprobada', 'Rechazada'].includes(c.estado));
  const enviadas = cots.filter(c => c.estado === 'Enviada');
  const monto = (l: CotizacionDoc[]) => formatMonto(l.reduce((s, c) => s + montoClp(c), 0), 'CLP');
  const tarjetas: { f: Filtro; t: string; n: number; detalle: string; color?: string }[] = [
    { f: 'Enviada', t: 'Esperando al cliente', n: enviadas.length, detalle: monto(enviadas) },
    { f: 'seguir', t: 'Por seguir', n: cots.filter(porSeguir).length, detalle: `Sin respuesta hace ${DIAS_SEGUIMIENTO} días o más`, color: 'var(--orange)' },
    { f: 'vencidas', t: 'Vencidas', n: cots.filter(vencida).length, detalle: 'Pasó su plazo de validez', color: 'var(--warning)' },
    { f: 'Aprobada', t: 'Aprobadas este mes', n: aprobadasMes.length, detalle: monto(aprobadasMes) },
  ];

  const clonar = async (c: CotizacionDoc) => {
    try { const id = await cotizadorService.clonar(c.id); router.push(`/cotizador?edit=${id}`); }
    catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo clonar'); }
  };

  return (
    <div className="anim-in">
      {seguir && <SeguirCotizacion cot={seguir} dias={dias(seguir)} vendedor={seguir.vendedor_id ? equipo[seguir.vendedor_id] : null} onCerrar={() => setSeguir(null)} onListo={() => { setSeguir(null); cargar(); }} />}
      <PageHeader title="Cotizaciones"
        subtitle={`${cots.length} en total · tasa de cierre ${decididas.length ? Math.round((cots.filter(c => c.estado === 'Aprobada').length / decididas.length) * 100) : 0} %`}
        actions={<>
          <Link href="/cotizador/propuesta-visita" className="btn btn-ghost" title="El documento sin número ni cliente para quien pide una visita">Propuesta de visita</Link>
          {puede('cotizaciones.crear') && <Link href="/cotizador?rapida=1" className="btn btn-ghost" title="Equipo, materiales y operación en pocos pasos">Nueva rápida</Link>}
          {puede('cotizaciones.crear') && <Link href="/cotizador" className="btn btn-primary"><Plus size={14} /> Nueva cotización</Link>}
        </>} />

      <Cifras>
        {tarjetas.map(t => (
          <Cifra key={t.t} titulo={t.t} valor={t.n} color={t.n ? t.color : undefined} detalle={t.detalle} activa={filtro === t.f} onClick={() => setFiltro(filtro === t.f ? 'abiertas' : t.f)} />
        ))}
      </Cifras>

      <section className="panel-y">
        <BarraLista busca={busca} onBusca={setBusca} placeholder="Buscar N°, título, cliente o RUT…">
          <Segmentos valor={filtro} onCambio={setFiltro} opciones={VISTAS.map(v => ({ ...v, cuenta: cots.filter(c => esDe(c, v.clave)).length })).filter(v => v.cuenta || ['abiertas', 'todas', filtro].includes(v.clave))} />
          <select aria-label="Filtrar por responsable" className="input" style={{ maxWidth: 190 }} value={quien} onChange={e => setQuien(e.target.value)}>
            <option value="">Todos los que cotizan</option>
            {Object.values(equipo).map(v => <option key={v.id} value={v.id}>{v.nombre}</option>)}
          </select>
        </BarraLista>
        {cargando ? <div style={{ padding: '1.5rem' }}><div className="skeleton" style={{ height: 160 }} /></div>
          : lista.length === 0 ? <Vacio icono={FileText} titulo={cots.length ? 'Ninguna cotización en esta vista' : 'Todavía no hay cotizaciones'}
              accion={!cots.length && puede('cotizaciones.crear') && <Link href="/cotizador" className="btn btn-primary"><Plus size={14} /> Hacer la primera</Link>} />
          : (
            <TablaAdaptable corte="medio">
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 760 }}>
                <thead><tr>
                  {['N°', 'Cotización', 'Estado', 'Total', 'Fecha', 'Cotiza', ''].map(h => (
                    <th key={h} style={{ padding: '0.6rem 0.9rem', textAlign: h === 'Total' ? 'right' : 'left', fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>{h}</th>
                  ))}
                </tr></thead>
                <tbody>
                  {lista.map(c => (
                    <tr key={c.id} {...filaClicable} role="link" onClick={() => router.push(`/cotizador?edit=${c.id}`)} style={{ cursor: 'pointer', borderTop: '1px solid var(--border2)' }}>
                      <td style={{ padding: '0.65rem 0.9rem', fontWeight: 700, color: 'var(--y)', whiteSpace: 'nowrap' }}>{folioDe(c.folio)}{c.revision > 0 && <span style={{ display: 'block', fontSize: 'var(--fs-xs)', color: 'var(--muted)', fontWeight: 400 }}>Rev. {c.revision}</span>}</td>
                      <td style={{ padding: '0.65rem 0.9rem', maxWidth: 380 }}>
                        <span style={{ display: 'block', fontWeight: 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.titulo}</span>
                        <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>{c.clientes?.nombre_cliente || 'Sin cliente'}{c.clientes?.empresa ? ` · ${c.clientes.empresa}` : ''}</span>
                        {otDe[c.id] && <Link href={`/ordenes/${otDe[c.id].id}`} onClick={e => e.stopPropagation()} style={{ marginLeft: 6, fontSize: 'var(--fs-xs)' }}>{folioOT(otDe[c.id].folio)}</Link>}
                      </td>
                      <td style={{ padding: '0.65rem 0.9rem' }}>
                        <EstadoPill estado={c.estado} vencida={vencida(c)} />
                        {c.estado === 'Enviada' && c.vista_at && <span style={{ display: 'block', fontSize: 'var(--fs-xs)', color: 'var(--info)' }}>La abrió el {formatDate(c.vista_at)}</span>}
                        {porSeguir(c) && <span style={{ display: 'block', fontSize: 'var(--fs-xs)', color: 'var(--orange)' }}>Sin respuesta hace {dias(c)} días</span>}
                        {c.estado === 'Rechazada' && c.motivo_perdida && <span style={{ display: 'block', fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>{c.motivo_perdida}</span>}
                      </td>
                      <td style={{ padding: '0.65rem 0.9rem', textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{formatMonto(c.total, c.moneda)}</td>
                      <td style={{ padding: '0.65rem 0.9rem', fontSize: 'var(--fs-sm)', color: 'var(--muted)', whiteSpace: 'nowrap' }}>{formatDate(c.fecha_emision || c.created_at)}</td>
                      <td style={{ padding: '0.65rem 0.9rem', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>{c.vendedor_id ? equipo[c.vendedor_id]?.nombre?.split(' ')[0] || '—' : '—'}</td>
                      <td style={{ padding: '0.65rem 0.9rem' }} onClick={e => e.stopPropagation()}>
                        <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                          {porSeguir(c) && puede('cotizaciones.crear') && <button className="btn btn-ghost btn-xs" title="Hacer seguimiento" onClick={() => setSeguir(c)} style={{ color: 'var(--orange)' }}><BellRing size={12} /></button>}
                          {puede('cotizaciones.crear') && <button className="btn btn-ghost btn-xs" title="Clonar" onClick={() => clonar(c)}><Copy size={12} /></button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TablaAdaptable>
          )}
        <div style={{ padding: '0.75rem 1rem', borderTop: '1px solid var(--border2)', color: 'var(--muted)', fontSize: 'var(--fs-sm)' }}>
          {lista.length} cotizaciones · {monto(lista)}
        </div>
      </section>
    </div>
  );
}
