'use client';

/** Clientes: con lo que deben y sus trabajos en curso. Al abrir uno se llega a su ficha. */

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Users } from 'lucide-react';
import FormularioCliente from '@/components/clientes/FormularioCliente';
import PageHeader from '@/components/PageHeader';
import { BarraLista, Chip, Fila, Segmentos, Vacio } from '@/components/Piezas';
import { usePermisos } from '@/hooks/usePermisos';
import { useToast } from '@/hooks/useToast';
import { enlaceCliente } from '@/lib/enlaces';
import { clientesService } from '@/services/clientes';
import { trabajosService } from '@/services/trabajos';
import type { Cliente } from '@/types';
import { formatCLP } from '@/utils';

type Cuenta = { debe: number; enCurso: number };
const NADA: Cuenta = { debe: 0, enCurso: 0 };

export default function ClientesPage() {
  const router = useRouter();
  const { error: toastError } = useToast();
  const { puede } = usePermisos();
  const [clientes, setClientes] = useState<Cliente[] | null>(null);
  const [cuentas, setCuentas] = useState<Map<string, Cuenta>>(new Map());
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<'todos' | 'curso' | 'deben'>('todos');
  const [nuevo, setNuevo] = useState(false);
  const crea = puede('clientes.crear'), verTrabajos = puede('cotizaciones.ver'), verDeuda = puede('facturacion.ver');

  useEffect(() => {
    clientesService.getAll().then(setClientes, () => { setClientes([]); toastError('No se pudieron cargar los clientes'); });
  }, [toastError]);
  // Lo que debe cada uno y sus trabajos en curso.
  useEffect(() => {
    if (!verTrabajos) return;
    trabajosService.listar().then(ts => {
      const m = new Map<string, Cuenta>();
      for (const t of ts) if (t.cliente_id) {
        const c = m.get(t.cliente_id) || NADA;
        m.set(t.cliente_id, { debe: c.debe + Math.max(0, Number(t.total_clp ?? t.total ?? 0) - Number(t.resultado?.cobrado || 0)), enCurso: c.enCurso + (t.trabajo_estado === 'terminado' ? 0 : 1) });
      }
      setCuentas(m);
    }).catch(() => {});
  }, [verTrabajos]);
  // Desde «Crear» y el buscador: ?nuevo=1 abre el formulario.
  useEffect(() => {
    if (!crea || new URLSearchParams(window.location.search).get('nuevo') !== '1') return;
    window.history.replaceState(null, '', '/clientes');
    setNuevo(true);
  }, [crea]);

  const con = (k: keyof Cuenta) => clientes?.filter(c => (cuentas.get(c.id) || NADA)[k] > 0).length;
  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (clientes || []).filter(c => {
      const x = cuentas.get(c.id) || NADA;
      return (filtro === 'todos' || (filtro === 'curso' ? x.enCurso : x.debe) > 0)
        && (!q || `${c.nombre_cliente} ${c.empresa || ''} ${c.rut || ''} ${c.contacto_nombre || ''} ${c.telefono || ''} ${c.email || ''}`.toLowerCase().includes(q));
    });
  }, [clientes, cuentas, busca, filtro]);
  const botonNuevo = crea && <button type="button" className="btn btn-primary" onClick={() => setNuevo(true)}><Plus size={14} /> Nuevo cliente</button>;

  return (
    <div className="anim-in">
      {nuevo && <FormularioCliente cliente={null} onCerrar={() => setNuevo(false)} onListo={c => router.push(enlaceCliente(c.id))} />}
      <PageHeader title="Clientes" subtitle="La ficha de cada uno: lo cotizado, sus trabajos y cómo ubicarlo." actions={botonNuevo} />
      <section className="panel-y">
        <BarraLista busca={busca} onBusca={setBusca} placeholder="Buscar por nombre, empresa, RUT, teléfono o correo…">
          {verTrabajos && <Segmentos valor={filtro} onCambio={setFiltro} opciones={[
            { clave: 'todos', texto: 'Todos', cuenta: clientes?.length },
            { clave: 'curso', texto: 'Con trabajos en curso', cuenta: con('enCurso') },
            ...(verDeuda ? [{ clave: 'deben' as const, texto: 'Deben', cuenta: con('debe') }] : []),
          ]} />}
        </BarraLista>
        {!clientes ? <div style={{ padding: '1rem' }}><div className="skeleton" style={{ height: 220 }} /></div>
          : clientes.length === 0 ? <Vacio icono={Users} titulo="Todavía no hay clientes" accion={botonNuevo}>Crea el primero para cotizarle.</Vacio>
          : lista.length === 0 ? <Vacio icono={Users} titulo="Ningún cliente coincide">Prueba con otro filtro o borra la búsqueda.</Vacio>
          : lista.map(c => {
            const x = cuentas.get(c.id) || NADA;
            return <Fila key={c.id} href={enlaceCliente(c.id)} titulo={c.nombre_cliente}
              detalle={[c.empresa, c.rut, c.contacto_nombre, c.telefono].filter(Boolean).join(' · ') || 'Sin datos de contacto'}
              lado={<>
                {verDeuda && x.debe > 0 && <span>Debe <b>{formatCLP(x.debe)}</b></span>}
                {c.estado_pago === 'bloqueado' ? <Chip color="var(--danger)">Bloqueado</Chip> : c.estado_pago === 'atrasado' ? <Chip color="var(--warning)">Paga atrasado</Chip>
                  : x.enCurso > 0 && <Chip color="var(--info)">{x.enCurso === 1 ? '1 trabajo en curso' : `${x.enCurso} trabajos en curso`}</Chip>}
              </>} />;
          })}
      </section>
    </div>
  );
}
