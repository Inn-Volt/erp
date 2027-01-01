'use client';

/** La ficha de un trabajo: carga el trabajo y muestra components/trabajos/FichaTrabajo. */

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FileText } from 'lucide-react';
import NoCargo from '@/components/NoCargo';
import PageHeader from '@/components/PageHeader';
import { Vacio } from '@/components/Piezas';
import FichaTrabajo from '@/components/trabajos/FichaTrabajo';
import { useToast } from '@/hooks/useToast';
import type { HitoCobro } from '@/lib/cotizador/tipos';
import { cobranzaService, planDeTrabajo } from '@/services/cobranza';
import { trabajosService, type FichaTrabajo as Ficha } from '@/services/trabajos';
import { vendedoresService } from '@/services/vendedores';

const Cargando = () => <div className="skeleton" style={{ height: 320 }} />;

export default function TrabajoPage() {
  const { id } = useParams<{ id: string }>();
  const { error: toastError } = useToast();
  const [d, setD] = useState<{ t: Ficha | null; plan: HitoCobro[]; responsable: string | null } | null>(null);

  const [fallo, setFallo] = useState(false);
  const cargar = useCallback(async () => {
    setFallo(false);
    try {
      const [t, aj, equipo] = await Promise.all([trabajosService.ficha(id), cobranzaService.ajustes(), vendedoresService.mapa().catch(() => ({}))]);
      const persona = t?.vendedor_id ? (equipo as Record<string, { nombre: string }>)[t.vendedor_id] : null;
      setD({ t, plan: t ? planDeTrabajo(t, aj.plan) : [], responsable: persona?.nombre || null });
    } catch (e) { setFallo(true); toastError(e instanceof Error ? e.message : 'No se pudo cargar el trabajo'); }
  }, [id, toastError]);
  useEffect(() => { cargar(); }, [cargar]);

  if (!d && fallo) return <div className="anim-in"><PageHeader title="Trabajo" volver={{ href: '/trabajos', label: 'Trabajos' }} /><NoCargo titulo="No se pudo cargar el trabajo" onReintentar={cargar} /></div>;
  if (!d) return <Cargando />;
  if (!d.t || d.t.estado !== 'Aprobada') return (
    <div className="anim-in">
      <PageHeader title="Trabajo" volver={{ href: '/trabajos', label: 'Trabajos' }} />
      <section className="panel-y">
        {d.t
          ? <Vacio icono={FileText} titulo="Todavía es una cotización" accion={<Link className="btn btn-primary" href={`/cotizador?edit=${d.t.id}`}>Abrir la cotización</Link>}>Cuando el cliente la apruebe, su ficha de trabajo aparece aquí.</Vacio>
          : <Vacio icono={FileText} titulo="No encontramos este trabajo" accion={<Link className="btn btn-primary" href="/trabajos">Ver los trabajos</Link>}>Puede que se haya anulado o que no tengas permiso para verlo.</Vacio>}
      </section>
    </div>
  );
  return <Suspense fallback={<Cargando />}><FichaTrabajo t={d.t} plan={d.plan} responsable={d.responsable} onCambio={cargar} /></Suspense>;
}
