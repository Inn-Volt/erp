'use client';

/**
 * La ficha de un cliente: cuánto se le ha vendido y cuánto debe, todo lo hecho con él en orden de fecha
 * (cotizaciones, trabajos, visitas, informes y solicitudes) y sus datos, con sus sucursales y contactos.
 */

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { FileText, History, Pencil, Plus, Trash2, UserRound } from 'lucide-react';
import Contacto from '@/components/Contacto';
import FormularioCliente from '@/components/clientes/FormularioCliente';
import { confirmar } from '@/components/Dialogos';
import { datosCliente } from '@/components/informes/servicio/ElegirCliente';
import NuevoInforme from '@/components/informes/servicio/NuevoInforme';
import LinksMapa from '@/components/LinksMapa';
import NoCargo from '@/components/NoCargo';
import PageHeader from '@/components/PageHeader';
import { BarraLista, Bloque, Chip, Cifra, Cifras, Datos, Fila, Pestanas, Segmentos, Vacio } from '@/components/Piezas';
import SucursalesCliente from '@/components/SucursalesCliente';
import { useParte } from '@/hooks/useParte';
import { usePermisos } from '@/hooks/usePermisos';
import { useToast } from '@/hooks/useToast';
import { useFase } from '@/lib/fases';
import { avisoRut } from '@/lib/rut';
import { clientesService } from '@/services/clientes';
import { fichaCliente, type FichaCliente, type TipoMovimiento } from '@/services/fichaCliente';
import type { Cliente } from '@/types';
import { formatCLP, formatDate } from '@/utils';
import s from './cliente.module.css';

const VOLVER = { href: '/clientes', label: 'Clientes' };
const TIPOS: { clave: TipoMovimiento; texto: string }[] = [
  { clave: 'cotizacion', texto: 'Cotizaciones y trabajos' }, { clave: 'visita', texto: 'Visitas' }, { clave: 'informe', texto: 'Informes' }, { clave: 'solicitud', texto: 'Solicitudes' },
];
const PAGO = { al_dia: null, atrasado: { texto: 'Paga atrasado', color: 'var(--warning)' }, bloqueado: { texto: 'Bloqueado: no se le cotiza', color: 'var(--danger)' } };
const Cargando = () => <div className="skeleton" style={{ height: 320 }} />;

function Ficha() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { puede } = usePermisos();
  const { success, error: toastError } = useToast();
  const [parte, irA] = useParte(['historial', 'datos'] as const);
  const [c, setC] = useState<Cliente | null | undefined>(undefined);
  const [f, setF] = useState<FichaCliente | null>(null);
  const [fallo, setFallo] = useState(false);
  const [filtro, setFiltro] = useState<TipoMovimiento | 'todo'>('todo');
  const [busca, setBusca] = useState('');
  const [editar, setEditar] = useState(false);
  const [informe, setInforme] = useState(false);
  const conInformes = useFase(34) && puede('informes.crear');

  const cargar = useCallback(() => {
    setFallo(false);
    clientesService.getById(id).then(setC, () => setFallo(true));
    fichaCliente(id).then(setF).catch(e => toastError(e instanceof Error ? e.message : 'No se pudo cargar el historial'));
  }, [id, toastError]);
  useEffect(() => { cargar(); }, [cargar]);

  if (fallo && !c) return <div className="anim-in"><PageHeader title="Cliente" volver={VOLVER} /><NoCargo titulo="No se pudo cargar el cliente" onReintentar={cargar} /></div>;
  if (c === undefined) return <Cargando />;
  if (!c) return (
    <div className="anim-in">
      <PageHeader title="Cliente" volver={VOLVER} />
      <section className="panel-y"><Vacio icono={UserRound} titulo="No encontramos este cliente" accion={<Link className="btn btn-primary" href="/clientes">Ver los clientes</Link>}>Puede que se haya eliminado.</Vacio></section>
    </div>
  );

  const eliminar = async () => {
    if (!(await confirmar(`¿Eliminar a ${c.nombre_cliente}? No se puede deshacer.`))) return;
    try { await clientesService.delete(c.id); success('Cliente eliminado'); router.push('/clientes'); }
    catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo eliminar'); }
  };
  const direccion = [c.direccion, c.comuna, c.ciudad].filter(Boolean).join(', ');
  const pago = PAGO[c.estado_pago || 'al_dia'];
  const q = busca.trim().toLowerCase();
  const lista = (f?.movimientos || []).filter(m => (filtro === 'todo' || m.tipo === filtro) && (!q || `${m.folio} ${m.titulo} ${m.estado}`.toLowerCase().includes(q)));
  const cuantos = (t: TipoMovimiento) => (f?.movimientos || []).filter(m => m.tipo === t).length;

  return (
    <div className="anim-in">
      {editar && <FormularioCliente cliente={c} onCerrar={() => setEditar(false)} onListo={x => { setC(x); setEditar(false); }} />}
      {informe && <NuevoInforme base={datosCliente(c)} onCerrar={() => setInforme(false)} />}
      <PageHeader volver={VOLVER} title={c.nombre_cliente}
        subtitle={<span className={s.sub}>{[c.empresa, c.rut, c.contacto_nombre].filter(Boolean).map(x => <span key={x}>{x}</span>)}
          {pago && <Chip color={pago.color} title={c.nota_pago || undefined}>{pago.texto}</Chip>}
          {c.sin_anticipo && <Chip color="var(--success)" title="Sus trabajos pueden partir sin anticipo">De confianza</Chip>}</span>}
        actions={<>
          <Contacto telefono={c.telefono} email={c.email} />
          {conInformes && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setInforme(true)}><FileText size={14} /> Informe</button>}
          {puede('cotizaciones.crear') && <Link className="btn btn-primary btn-sm" href={`/cotizador?cliente=${c.id}`}><Plus size={14} /> Cotizar</Link>}
        </>} />

      <Pestanas etiqueta="Partes del cliente" valor={parte} onCambio={irA} opciones={[{ clave: 'historial', texto: 'Historial' }, { clave: 'datos', texto: 'Datos y contactos' }]} />

      {parte === 'historial' && (!f ? <Cargando /> : <>
        {puede('cotizaciones.ver') && (
          <Cifras>
            <Cifra titulo="Vendido" valor={formatCLP(f.vendido)} detalle="Todo lo aprobado" />
            {puede('facturacion.ver') && <Cifra titulo="Por cobrar" valor={formatCLP(f.porCobrar)} detalle={f.porCobrar ? 'De sus trabajos' : 'No debe nada'} />}
            <Cifra titulo="Esperan respuesta" valor={f.esperando.cuantas} detalle={f.esperando.cuantas ? formatCLP(f.esperando.monto) : 'Ninguna cotización enviada'} />
            <Cifra titulo="Trabajos en curso" valor={f.enCurso} />
          </Cifras>
        )}
        <section className="panel-y">
          {f.movimientos.length === 0
            ? <Vacio icono={History} titulo="Todavía no hay nada con este cliente" accion={puede('cotizaciones.crear') && <Link className="btn btn-primary" href={`/cotizador?cliente=${c.id}`}>Hacer la primera cotización</Link>}>Aquí quedan sus cotizaciones, trabajos, visitas, informes y solicitudes.</Vacio>
            : <>
              <BarraLista busca={busca} onBusca={setBusca} placeholder="Buscar en el historial…">
                <Segmentos valor={filtro} onCambio={setFiltro} opciones={[{ clave: 'todo' as const, texto: 'Todo', cuenta: f.movimientos.length }, ...TIPOS.map(t => ({ ...t, cuenta: cuantos(t.clave) })).filter(t => t.cuenta)]} />
              </BarraLista>
              {lista.length === 0 ? <Vacio titulo="Nada coincide">Prueba con otro filtro o borra la búsqueda.</Vacio>
                : lista.map(m => <Fila key={m.clave} href={m.href} folio={m.folio} titulo={m.titulo} detalle={`${m.detalle} · ${formatDate(m.fecha)}`}
                    lado={<>{m.monto !== undefined && <b>{formatCLP(m.monto)}</b>}<Chip color={m.color}>{m.estado}</Chip></>} />)}
            </>}
        </section>
      </>)}

      {parte === 'datos' && <>
        <div className={s.dos}>
          <Bloque titulo="Datos" relleno accion={puede('clientes.crear') && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditar(true)}><Pencil size={13} /> Editar</button>}>
            <Datos filas={[
              ['Empresa', c.empresa], ['RUT', c.rut && <>{c.rut}{avisoRut(c.rut) && <span className={s.aviso}>{avisoRut(c.rut)} Corrígelo antes de facturar.</span>}</>],
              ['Teléfono', c.telefono], ['Correo', c.email], ['Dirección', direccion], ['Giro', c.giro], ['Factura a', c.correo_dte], ['Llegó por', c.origen], ['Nota de pago', c.nota_pago], ['Notas', c.notas],
              ['Creado', c.created_at && formatDate(c.created_at)],
            ]} />
            {direccion && <div className={s.mapa}><LinksMapa direccion={direccion} /></div>}
          </Bloque>
          <Bloque titulo="Sucursales y contactos" relleno><SucursalesCliente clienteId={c.id} editable={puede('clientes.crear')} /></Bloque>
        </div>
        {puede('clientes.anular') && <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} onClick={eliminar}><Trash2 size={13} /> Eliminar cliente</button>}
      </>}
    </div>
  );
}

export default function ClientePage() {
  return <Suspense fallback={<Cargando />}><Ficha /></Suspense>;
}
