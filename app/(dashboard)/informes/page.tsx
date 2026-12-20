'use client';

/**
 * Informes de servicio (fase 34): los informes para el cliente de cualquier tipo de trabajo, hechos en
 * terreno con fotos, dictado y ayuda de la IA. Se abre también con ?nuevo=1 (buscador e Inicio).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Plus, Search } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import FaltaSQL from '@/components/FaltaSQL';
import ListaInformes from '@/components/informes/servicio/ListaInformes';
import NuevoInforme from '@/components/informes/servicio/NuevoInforme';
import { informesServicio, type InformeResumen } from '@/services/informesServicio';
import { vendedoresService } from '@/services/vendedores';
import { folioServicio } from '@/lib/informeServicio';
import { usePermisos } from '@/hooks/usePermisos';
import { useToast } from '@/hooks/useToast';

const FILTROS = [['todos', 'Todos'], ['borrador', 'Borradores'], ['terminado', 'Terminados']] as const;
const sinAcentos = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function InformesPage() {
  const router = useRouter();
  const ruta = usePathname();
  const { puede } = usePermisos();
  const { error: toastError } = useToast();
  const [lista, setLista] = useState<InformeResumen[] | null>(null);
  const [falta, setFalta] = useState(false);
  const [filtro, setFiltro] = useState<(typeof FILTROS)[number][0]>('todos');
  const [busca, setBusca] = useState('');
  const [nuevo, setNuevo] = useState(false);
  const [nombres, setNombres] = useState<Record<string, string>>({});

  const cargar = useCallback(async () => {
    try { setLista(await informesServicio.listar()); }
    catch (e) {
      const m = (e as { message?: string })?.message || '';
      setLista([]);
      if (/informes_servicio|schema cache/i.test(m)) setFalta(true); else toastError(m);
    }
  }, [toastError]);
  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => { vendedoresService.mapa().then(m => setNombres(Object.fromEntries(Object.values(m).map(v => [v.id, v.nombre])))); }, []);
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('nuevo')) return;
    setNuevo(true);
    router.replace(ruta);
  }, [router, ruta]);

  const vistos = useMemo(() => {
    const q = sinAcentos(busca.trim());
    return (lista || []).filter(i => (filtro === 'todos' || i.estado === filtro)
      && (!q || sinAcentos([folioServicio(i.folio), i.titulo, i.cliente_nombre, i.direccion, i.tecnico_id && nombres[i.tecnico_id]].filter(Boolean).join(' ')).includes(q)));
  }, [lista, filtro, busca, nombres]);
  const crea = puede('informes.crear') && !falta;

  return (
    <div className="anim-in">
      <PageHeader eyebrow="Seguimiento" title="Informes de servicio" subtitle="Saca fotos y dicta en terreno: la IA lo deja redactado para el cliente."
        actions={crea ? <button className="btn btn-primary h-11" onClick={() => setNuevo(true)}><Plus size={16} /> Nuevo informe</button> : null} />
      {falta ? <FaltaSQL archivo="supabase_fase34_informes_servicio.sql" /> : <>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-content-muted" />
            <input className="input h-11" style={{ paddingLeft: '2.3rem' }} aria-label="Buscar informes" placeholder="Buscar por cliente, título o folio" value={busca} onChange={e => setBusca(e.target.value)} />
          </div>
          <div className="flex gap-1.5">
            {FILTROS.map(([k, t]) => (
              <button key={k} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)}
                className={`h-11 rounded-full border px-3.5 text-[0.86rem] ${filtro === k ? 'border-[var(--y-brand)] bg-[var(--y-soft)] font-semibold text-content' : 'border-line bg-surface text-content-muted'}`}>{t}</button>
            ))}
          </div>
        </div>
        {lista === null ? <div className="skeleton" style={{ height: 220, borderRadius: 12 }} />
          : vistos.length > 0 ? <div className="panel"><ListaInformes lista={vistos} nombres={nombres} conCliente onBorrado={crea ? cargar : undefined} /></div>
          : (
            <div className="panel flex flex-col items-center gap-2 px-5 py-12 text-center">
              <p className="m-0 font-semibold text-content">{lista.length ? 'Ningún informe calza con la búsqueda' : 'Todavía no hay informes'}</p>
              {!lista.length && crea && <button className="btn btn-primary mt-2 h-12" onClick={() => setNuevo(true)}><Plus size={16} /> Hacer el primero</button>}
            </div>
          )}
      </>}
      {nuevo && crea && <NuevoInforme onCerrar={() => setNuevo(false)} />}
    </div>
  );
}
