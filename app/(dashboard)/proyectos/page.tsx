'use client';

/**
 * Trabajos → Proyectos (TecApp): agrupan las cotizaciones y las OT de un mismo trabajo
 * grande, con lo vendido, lo gastado y el avance (OT terminadas sobre el total).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FolderKanban, Plus } from 'lucide-react';
import { BarraLista, Chip, Fila, Segmentos, Vacio } from '@/components/Piezas';
import PageHeader from '@/components/PageHeader';
import FaltaSQL from '@/components/FaltaSQL';
import NuevoProyecto from '@/components/proyectos/NuevoProyecto';
import { ESTADOS_PROYECTO, faltaFase5, folioProyecto, proyectosService, type Proyecto, type ResumenProyecto } from '@/services/fase5';
import { usePermisos } from '@/hooks/usePermisos';
import { useToast } from '@/hooks/useToast';
import { formatCLP, formatDate } from '@/utils';

type Filtro = 'activos' | 'todos' | Proyecto['estado'];
const pasa = (p: Proyecto, f: Filtro) => f === 'todos' || (f === 'activos' ? ['planificado', 'en_curso', 'en_pausa'].includes(p.estado) : p.estado === f);

export default function ProyectosPage() {
  const router = useRouter();
  const { puede } = usePermisos();
  const { error: toastError } = useToast();
  const [lista, setLista] = useState<Proyecto[]>([]);
  const [res, setRes] = useState<Record<string, ResumenProyecto>>({});
  const [cargando, setCargando] = useState(true);
  const [falta, setFalta] = useState(false);
  const [nuevo, setNuevo] = useState(false);
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('activos');

  const cargar = useCallback(async () => {
    try { const [p, r] = await Promise.all([proyectosService.listar(), proyectosService.resumenes()]); setLista(p); setRes(r); }
    catch (e) { if (faltaFase5(e)) setFalta(true); else toastError(e instanceof Error ? e.message : 'No se pudo cargar'); }
    finally { setCargando(false); }
  }, [toastError]);
  useEffect(() => { cargar(); }, [cargar]);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return lista.filter(p => pasa(p, filtro))
      .filter(p => !q || `${folioProyecto(p.folio)} ${p.nombre} ${p.clientes?.nombre_cliente || ''}`.toLowerCase().includes(q));
  }, [lista, filtro, busca]);

  const vistas = ([{ clave: 'activos', texto: 'Activos' }, ...ESTADOS_PROYECTO.map(e => ({ clave: e.clave, texto: e.nombre })), { clave: 'todos', texto: 'Todos' }] as { clave: Filtro; texto: string }[])
    .map(v => ({ ...v, cuenta: lista.filter(p => pasa(p, v.clave)).length })).filter(v => v.cuenta || ['activos', 'todos', filtro].includes(v.clave));
  const botonNuevo = puede('proyectos.gestionar') && <button className="btn btn-primary" onClick={() => setNuevo(true)}><Plus size={14} /> Nuevo proyecto</button>;

  if (falta) return <div className="anim-in"><PageHeader title="Proyectos" /><FaltaSQL /></div>;

  return (
    <div className="anim-in">
      {nuevo && <NuevoProyecto onCerrar={() => setNuevo(false)} onListo={id => router.push(`/proyectos/${id}`)} />}
      <PageHeader title="Proyectos" subtitle="Trabajos grandes con varias cotizaciones y órdenes de trabajo."
        actions={botonNuevo} />
      <section className="panel-y">
        <BarraLista busca={busca} onBusca={setBusca} placeholder="Buscar proyecto o cliente…"><Segmentos valor={filtro} onCambio={setFiltro} opciones={vistas} /></BarraLista>
        {cargando ? <div style={{ padding: '1.5rem' }}><div className="skeleton" style={{ height: 120 }} /></div>
          : filtrados.length === 0 ? <Vacio icono={FolderKanban} titulo={lista.length ? 'Ningún proyecto en esta vista' : 'Todavía no hay proyectos'} accion={!lista.length && botonNuevo}>
              {!lista.length && 'Sirven para juntar varias cotizaciones y trabajos de un mismo encargo grande.'}</Vacio>
          : filtrados.map(p => {
            const r = res[p.id], e = ESTADOS_PROYECTO.find(x => x.clave === p.estado)!;
            return <Fila key={p.id} href={`/proyectos/${p.id}`} folio={folioProyecto(p.folio)} titulo={p.nombre}
              detalle={[p.clientes?.nombre_cliente || 'Sin cliente', r?.ots ? `${r.ots_terminadas} de ${r.ots} OT terminadas` : '', p.fecha_fin ? `término ${formatDate(p.fecha_fin)}` : ''].filter(Boolean).join(' · ')}
              lado={<><b>{formatCLP(Number(r?.venta || 0))}</b><Chip color={e.color}>{e.nombre}</Chip></>} />;
          })}
      </section>
    </div>
  );
}
