'use client';

/**
 * Informes de servicio (fase 34): los informes para el cliente de cualquier tipo de trabajo, hechos en
 * terreno con fotos, dictado y ayuda de la IA. Se abre también con ?nuevo=1 (buscador e Inicio).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { FileText, Plus } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import { BarraLista, Segmentos, Vacio } from '@/components/Piezas';
import FaltaSQL from '@/components/FaltaSQL';
import ListaInformes from '@/components/informes/servicio/ListaInformes';
import NuevoInforme from '@/components/informes/servicio/NuevoInforme';
import { informesServicio, type InformeResumen } from '@/services/informesServicio';
import { vendedoresService } from '@/services/vendedores';
import { folioServicio } from '@/lib/informeServicio';
import { usePermisos } from '@/hooks/usePermisos';
import { useToast } from '@/hooks/useToast';

const FILTROS = [{ clave: 'todos', texto: 'Todos' }, { clave: 'borrador', texto: 'Borradores' }, { clave: 'terminado', texto: 'Terminados' }] as const;
const sinAcentos = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function InformesPage() {
  const router = useRouter();
  const ruta = usePathname();
  const { puede } = usePermisos();
  const { error: toastError } = useToast();
  const [lista, setLista] = useState<InformeResumen[] | null>(null);
  const [falta, setFalta] = useState(false);
  const [filtro, setFiltro] = useState<(typeof FILTROS)[number]['clave']>('todos');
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
      <PageHeader title="Informes de servicio" subtitle="Saca fotos y dicta en terreno: la IA lo deja redactado para el cliente."
        actions={crea ? <button className="btn btn-primary" onClick={() => setNuevo(true)}><Plus size={14} /> Nuevo informe</button> : null} />
      {falta ? <FaltaSQL archivo="supabase_fase34_informes_servicio.sql" /> : <>
        <section className="panel-y">
          <BarraLista busca={busca} onBusca={setBusca} placeholder="Buscar por cliente, título o folio">
            <Segmentos valor={filtro} onCambio={setFiltro} opciones={FILTROS.map(f => ({ ...f, cuenta: lista?.filter(i => f.clave === 'todos' || i.estado === f.clave).length }))} />
          </BarraLista>
          {lista === null ? <div style={{ padding: '1rem' }}><div className="skeleton" style={{ height: 220 }} /></div>
            : vistos.length > 0 ? <ListaInformes lista={vistos} nombres={nombres} conCliente onBorrado={crea ? cargar : undefined} />
            : <Vacio icono={FileText} titulo={lista.length ? 'Ningún informe coincide' : 'Todavía no hay informes'}
                accion={!lista.length && crea && <button className="btn btn-primary" onClick={() => setNuevo(true)}><Plus size={14} /> Hacer el primero</button>} />}
        </section>
      </>}
      {nuevo && crea && <NuevoInforme onCerrar={() => setNuevo(false)} />}
    </div>
  );
}
