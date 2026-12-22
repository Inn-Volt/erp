'use client';

/**
 * Trabajos (fase 7): cada cotización aprobada es un trabajo. Aquí se ven todos, con lo cobrado y, para
 * quien ve costos, lo presupuestado (el anteproyecto; sin él, lo cotizado) contra lo gastado. Al abrir
 * uno se llega a su ficha: ahí se inicia, se termina, se cobra y están sus costos y documentos.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ClipboardCheck } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import FaltaSQL from '@/components/FaltaSQL';
import { Avance, BarraLista, Cifra, Cifras, Segmentos, Vacio } from '@/components/Piezas';
import { ChipEstado, ChipTrabajo } from '@/components/trabajos/ChipEstado';
import { estadoControl, margenPct } from '@/lib/controlProyecto';
import { costoReal, faltaFase7, presupuestoDe, trabajosService, type Trabajo } from '@/services/trabajos';
import { ESTADOS_TRABAJO, type EstadoTrabajo } from '@/lib/cotizador/tipos';
import { usePermisos } from '@/hooks/usePermisos';
import { useToast } from '@/hooks/useToast';
import { formatCLP, formatDate, formatFolio } from '@/utils';
import { useFase } from '@/lib/fases';
import { cierresService } from '@/services/cierres';
import { costosEmpresaService } from '@/services/costosEmpresa';
import { enlaceTrabajo } from '@/lib/enlaces';
import s from './trabajos.module.css';

const pct = (v: number | null) => (v === null ? '—' : `${v.toFixed(1).replace('.', ',')} %`);
const estadoDe = (t: Trabajo) => estadoControl(presupuestoDe(t), costoReal(t.resultado));
/** Un trabajo activo que ya gastó el 90 % de lo presupuestado (o más, o sin presupuesto). */
const enAlerta = (t: Trabajo) => t.trabajo_estado !== 'terminado' && estadoDe(t) !== 'ok';

export default function TrabajosPage() {
  const { puede } = usePermisos();
  const { error: toastError } = useToast();
  const [lista, setLista] = useState<Trabajo[]>([]);
  const [cargando, setCargando] = useState(true);
  const [falta, setFalta] = useState(false);
  const [filtro, setFiltro] = useState<'activos' | EstadoTrabajo | 'todos' | 'alertas'>('activos');
  const [busca, setBusca] = useState('');
  const verCostos = puede('cotizaciones.ver_costos'), verDeuda = puede('facturacion.ver');
  // Fase 29: a cuánto quedó la hora en los trabajos cerrados; en rojo si no pagó ni los sueldos de hoy.
  const fase29 = useFase(29);
  const [horaPropia, setHoraPropia] = useState<Map<string, number>>(new Map());
  const [equilibrio, setEquilibrio] = useState<number | null>(null);
  useEffect(() => {
    if (!fase29 || !verCostos) return;
    cierresService.valoresHora().then(setHoraPropia);
    costosEmpresaService.modelo().then(m => setEquilibrio(m?.tarifaReal ?? m?.tarifaEquilibrio ?? null));
  }, [fase29, verCostos]);

  const cargar = useCallback(async () => {
    try { setLista(await trabajosService.listar()); }
    catch (e) { if (faltaFase7(e)) setFalta(true); else toastError('No se pudieron cargar los trabajos: ' + (e instanceof Error ? e.message : '')); }
    finally { setCargando(false); }
  }, [toastError]);
  useEffect(() => { cargar(); }, [cargar]);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return lista
      .filter(t => filtro === 'todos' ? true : filtro === 'activos' ? t.trabajo_estado !== 'terminado'
        : filtro === 'alertas' ? enAlerta(t) : (t.trabajo_estado || 'por_iniciar') === filtro)
      .filter(t => !q || `${formatFolio(t.folio)} ${t.titulo || ''} ${t.clientes?.nombre_cliente || ''}`.toLowerCase().includes(q));
  }, [lista, filtro, busca]);

  const cuenta = (e: EstadoTrabajo) => lista.filter(t => (t.trabajo_estado || 'por_iniciar') === e).length;
  // Los trabajos activos: lo proyectado es lo mayor entre lo presupuestado y lo ya gastado.
  const activos = lista.filter(t => t.trabajo_estado !== 'terminado');
  const suma = (l: Trabajo[], f: (t: Trabajo) => number) => l.reduce((x, t) => x + f(t), 0);
  const presupuestoAct = suma(activos, presupuestoDe), realAct = suma(activos, t => costoReal(t.resultado));
  const ventaAct = suma(activos, t => Number(t.resultado?.venta_neta || 0));
  const proyectadoAct = suma(activos, t => Math.max(presupuestoDe(t), costoReal(t.resultado)));
  const alertas = lista.filter(enAlerta).length;
  const porCobrar = suma(lista, t => Math.max(0, Number(t.total_clp ?? t.total ?? 0) - Number(t.resultado?.cobrado || 0)));
  // El margen de todos se calcula solo con los trabajos que ya tienen costos cargados
  // (sin costos, el margen saldría 100 % y engaña).
  const conCostos = lista.filter(t => costoReal(t.resultado) > 0);
  const margenReal = margenPct(suma(conCostos, t => Number(t.resultado?.venta_neta || 0)), suma(conCostos, t => costoReal(t.resultado)));

  if (falta) return <div className="anim-in"><PageHeader title="Trabajos" /><FaltaSQL archivo="supabase_fase7_flujo.sql" /></div>;

  return (
    <div className="anim-in">
      <PageHeader title="Trabajos" subtitle="Cada cotización aprobada es un trabajo: síguelo hasta terminarlo y cobrarlo." />

      {(verDeuda || verCostos) && <Cifras>
        {verDeuda && <Cifra titulo="Por cobrar" valor={formatCLP(porCobrar)} detalle="De todos los trabajos" href="/facturacion" />}
        {verCostos && <>
          <Cifra titulo="Gastado en los activos" valor={formatCLP(realAct)} color={presupuestoAct > 0 && realAct > presupuestoAct ? 'var(--danger)' : undefined}
            detalle={presupuestoAct > 0 ? `${pct((realAct / presupuestoAct) * 100)} de ${formatCLP(presupuestoAct)} presupuestado` : 'Sin presupuesto'} />
          <Cifra titulo="Margen proyectado" valor={pct(margenPct(ventaAct, proyectadoAct))} color={ventaAct < proyectadoAct ? 'var(--danger)' : undefined}
            detalle={`${formatCLP(ventaAct - proyectadoAct)} de los activos`} title="Venta neta menos lo mayor entre lo presupuestado y lo ya gastado de cada trabajo" />
          <Cifra titulo="Margen real" valor={pct(margenReal)} detalle={`${conCostos.length} ${conCostos.length === 1 ? 'trabajo' : 'trabajos'} con costos`} title="Solo los trabajos con gastos, compras o mano de obra cargados" />
        </>}
      </Cifras>}

      <div className="panel-y">
        <BarraLista busca={busca} onBusca={setBusca} placeholder="Buscar por N°, título o cliente…">
          <Segmentos valor={filtro} onCambio={setFiltro} opciones={[
            { clave: 'activos', texto: 'Activos', cuenta: activos.length },
            ...ESTADOS_TRABAJO.map(e => ({ clave: e.clave, texto: e.clave === 'terminado' ? 'Terminados' : e.nombre, cuenta: cuenta(e.clave) })),
            ...(verCostos && alertas ? [{ clave: 'alertas' as const, texto: 'Con alertas', cuenta: alertas }] : []),
            { clave: 'todos', texto: 'Todos', cuenta: lista.length },
          ]} />
        </BarraLista>

        {cargando ? <div style={{ padding: '1.5rem' }}><div className="skeleton" style={{ height: 160 }} /></div>
          : filtrados.length === 0 ? (lista.length
            ? <Vacio icono={ClipboardCheck} titulo="No hay trabajos en esta vista">Prueba con otro filtro o borra la búsqueda.</Vacio>
            : <Vacio icono={ClipboardCheck} titulo="Aún no hay trabajos" accion={<Link className="btn btn-primary" href="/cotizador/historial">Ver las cotizaciones</Link>}>Cuando un cliente aprueba una cotización, aparece aquí como trabajo.</Vacio>)
          : filtrados.map(t => {
            const r = t.resultado, total = Number(t.total_clp ?? t.total ?? 0), cobrado = Number(r?.cobrado || 0);
            const venta = Number(r?.venta_neta || 0), plan = presupuestoDe(t), real = costoReal(r), alerta = estadoDe(t), hora = horaPropia.get(t.id);
            return (
              <Link key={t.id} href={enlaceTrabajo(t.id)} className={s.trabajo}>
                <span className={s.quien}>
                  <span className={s.folio}>{formatFolio(t.folio)}<ChipTrabajo estado={t.trabajo_estado} />{verCostos && alerta !== 'ok' && t.trabajo_estado !== 'terminado' && <ChipEstado estado={alerta} />}</span>
                  <b>{t.titulo || 'Trabajo'}</b>
                  <span>{t.clientes?.nombre_cliente || 'Sin cliente'} · {t.trabajo_termino ? `terminó ${formatDate(t.trabajo_termino)}` : t.trabajo_inicio ? `inició ${formatDate(t.trabajo_inicio)}` : t.aceptada_at ? `aprobado ${formatDate(t.aceptada_at)}` : ''}</span>
                </span>
                <span className={s.medida}><b>{formatCLP(total)}</b>{verDeuda && <><Avance pct={total > 0 ? (cobrado / total) * 100 : 0} />
                  <span>{total > 0 && cobrado >= total ? 'Todo cobrado' : `Cobrado ${formatCLP(cobrado)}`}</span></>}</span>
                {verCostos && (
                  <span className={s.medida} title={`Costo real = gastos ${formatCLP(Number(r?.gastos || 0))} + compras ${formatCLP(Number(r?.compras || 0))} + mano de obra ${formatCLP(Number(r?.mano_obra || 0) + Number(r?.costo_horas || 0))}`}>
                    <b>{real > 0 ? `Margen ${pct(margenPct(venta, real))}` : 'Sin costos cargados'}</b>
                    <Avance pct={plan > 0 ? (real / plan) * 100 : 0} color={alerta === 'ok' ? 'var(--info)' : alerta === 'alerta' ? 'var(--warning)' : 'var(--danger)'} />
                    <span>{plan > 0 ? `Gastado ${formatCLP(real)} de ${formatCLP(plan)}` : `Gastado ${formatCLP(real)}`}
                      {hora !== undefined && <span style={{ color: equilibrio && hora < equilibrio ? 'var(--danger)' : undefined }} title="Del cierre: margen de contribución real ÷ horas propias"> · hora propia {formatCLP(hora)}</span>}</span>
                  </span>
                )}
              </Link>
            );
          })}
      </div>
    </div>
  );
}
