'use client';

/**
 * La ficha de un trabajo (una cotización aprobada): todo lo suyo en un lugar, por partes.
 *   · Resumen: las cifras, en qué va (de la aprobación al cierre), los datos para ir y llamar, y los materiales.
 *   · Costos: quien ve costos tiene el análisis de proyecto (presupuesto vs real, compras, mano de obra,
 *     operación y flujo de caja); los demás, sus horas y los gastos rendidos, sin ver costos.
 *   · Cobranza: la cuenta del trabajo, con sus abonos.
 *   · Documentos: la cotización, las actas de entrega y los informes para el cliente.
 */

import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Check, ClipboardCheck, FileText, Loader2, Play, Plus, Receipt, RotateCcw, Trash2 } from 'lucide-react';
import CuentaTrabajo from '@/components/cobranza/CuentaTrabajo';
import Contacto from '@/components/Contacto';
import NuevoGasto, { type InicialGasto } from '@/components/gastos/NuevoGasto';
import InformesServicioDe from '@/components/informes/servicio/InformesServicioDe';
import LinksMapa from '@/components/LinksMapa';
import PageHeader from '@/components/PageHeader';
import { Bloque, Chip, Cifra, Cifras, Datos, Fila, Pestanas, Vacio } from '@/components/Piezas';
import ActaEntrega from '@/components/trabajos/ActaEntrega';
import { ChipTrabajo } from '@/components/trabajos/ChipEstado';
import MaterialesTrabajo from '@/components/trabajos/MaterialesTrabajo';
import MisHoras from '@/components/trabajos/MisHoras';
import { useMoverTrabajo } from '@/components/trabajos/MoverTrabajo';
import PasosTrabajo, { type Paso } from '@/components/trabajos/PasosTrabajo';
import { confirmar } from '@/components/Dialogos';
import { useParte } from '@/hooks/useParte';
import { usePermisos } from '@/hooks/usePermisos';
import { useToast } from '@/hooks/useToast';
import { margenPct } from '@/lib/controlProyecto';
import type { HitoCobro } from '@/lib/cotizador/tipos';
import { enlaceCliente } from '@/lib/enlaces';
import { useFase } from '@/lib/fases';
import { cierresService } from '@/services/cierres';
import { anticiposService, type Anticipo } from '@/services/fase5';
import { entregasService, folioActa, informeDesde, plantillasInformeServicio, type EntregaTrabajo } from '@/services/informes';
import { CATEGORIAS_GASTO, type Gasto } from '@/services/operacion';
import { costoReal, presupuestoDe, trabajosService, type FichaTrabajo as Ficha } from '@/services/trabajos';
import { formatCLP, formatDate, formatFolio } from '@/utils';
import s from './FichaTrabajo.module.css';

const AnalisisProyecto = dynamic(() => import('@/components/trabajos/AnalisisProyecto'), {
  ssr: false, loading: () => <div className="skeleton" style={{ height: 240 }} />,
});

const pct = (v: number) => `${v.toFixed(1).replace('.', ',')} %`;

export default function FichaTrabajo({ t, plan, responsable, onCambio }: {
  t: Ficha; plan: HitoCobro[]; responsable: string | null; onCambio: () => void;
}) {
  const { perfil, puede, puedeAlguno } = usePermisos();
  const { error: toastError } = useToast();
  const verCostos = puede('cotizaciones.ver_costos'), mueve = puede('cotizaciones.crear');
  const verCuenta = useFase(25) && (puede('facturacion.ver') || puede('facturacion.gestionar') || verCostos);
  const conInformes = useFase(34) && puedeAlguno(['informes.ver', 'informes.crear']);
  const conCierre = useFase(29) && verCostos;

  const [parte, irA] = useParte(verCuenta ? ['resumen', 'costos', 'cobranza', 'documentos'] as const : ['resumen', 'costos', 'documentos'] as const);
  const [gastos, setGastos] = useState<Gasto[]>([]);
  const [actas, setActas] = useState<EntregaTrabajo[]>([]);
  const [actaAbierta, setActaAbierta] = useState<EntregaTrabajo | null>(null);
  const [cerrado, setCerrado] = useState(false);
  const [rindiendo, setRindiendo] = useState<{ inicial?: InicialGasto; anticipos: Anticipo[] } | null>(null);
  // Cambia cada vez que se registra algo (el análisis vuelve a leer).
  const [version, setVersion] = useState(0);

  const cargar = useCallback(() => {
    if (!verCostos) trabajosService.gastos({ cotizacionId: t.id }).then(setGastos);
    entregasService.deCotizacion(t.id).then(setActas);
    if (conCierre) cierresService.de(t.id).then(c => setCerrado(!!c));
  }, [t.id, verCostos, conCierre]);
  useEffect(() => { cargar(); }, [cargar]);
  const refrescar = () => { setVersion(v => v + 1); cargar(); onCambio(); };
  const { mover, modal, ocupado } = useMoverTrabajo(refrescar);

  const folio = formatFolio(t.folio), titulo = t.titulo || 'Trabajo';
  const estado = t.trabajo_estado || 'por_iniciar';
  const cliente = { id: t.clientes?.id, nombre: t.clientes?.nombre_cliente || 'Sin cliente', rut: t.clientes?.rut, direccion: t.direccion };
  const rendir = async (inicial?: InicialGasto) => setRindiendo({ inicial, anticipos: perfil ? await anticiposService.listar(perfil.id).catch(() => []) : [] });
  const nuevaActa = async () => {
    try {
      const plantillas = await plantillasInformeServicio.listar({ tipo: 'entrega' }).catch(() => []);
      setActaAbierta(await entregasService.crear(t.id, informeDesde(plantillas.length === 1 ? plantillas[0] : null)));
    } catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo crear el acta'); }
  };

  const eliminarActa = async (a: EntregaTrabajo) => {
    if (!(await confirmar(`¿Eliminar el borrador ${folioActa(a.folio)}? No se puede deshacer.`))) return;
    try { await entregasService.eliminar(a.id); cargar(); }
    catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo eliminar el acta'); }
  };

  // Las cifras del resumen. El margen se proyecta con lo mayor entre lo presupuestado y lo ya gastado.
  const r = t.resultado;
  const total = Number(t.total_clp ?? t.total ?? 0), cobrado = Number(r?.cobrado || 0), falta = Math.max(0, total - cobrado);
  const venta = Number(r?.venta_neta || 0), real = costoReal(r), presupuesto = presupuestoDe(t);
  const proyectado = Math.max(real, presupuesto), margen = margenPct(venta, proyectado);

  const firmada = actas.find(a => a.estado === 'firmado');
  const enCurso = actas.find(a => a.estado !== 'firmado');
  const pasos: Paso[] = [
    { nombre: 'Aprobado por el cliente', hecho: true, detalle: t.aceptada_at ? formatDate(t.aceptada_at) : undefined },
    { nombre: 'Iniciado', hecho: estado !== 'por_iniciar', detalle: t.trabajo_inicio ? [formatDate(t.trabajo_inicio), t.inicio_sin_anticipo && `sin el anticipo pagado: ${t.inicio_sin_anticipo}`].filter(Boolean).join(' · ') : 'Con el anticipo pagado' },
    { nombre: 'Terminado', hecho: estado === 'terminado', detalle: t.trabajo_termino ? formatDate(t.trabajo_termino) : 'Al marcarlo o al firmar el acta' },
    { nombre: 'Recibido por el cliente', hecho: !!firmada, detalle: firmada ? `Acta ${folioActa(firmada.folio)} firmada el ${formatDate(firmada.firmado_at)}` : 'Acta de entrega con su firma',
      accion: mueve && estado !== 'por_iniciar' ? { texto: enCurso ? 'Continuar el acta' : 'Hacer el acta', hacer: () => (enCurso ? setActaAbierta(enCurso) : nuevaActa()) } : null },
    ...(verCuenta ? [{ nombre: 'Cobrado', hecho: total > 0 && falta === 0, detalle: falta ? `Falta ${formatCLP(falta)} de ${formatCLP(total)}` : formatCLP(total), accion: { texto: 'Ver la cuenta', hacer: () => irA('cobranza') } }] : []),
    ...(conCierre ? [{ nombre: 'Cerrado', hecho: cerrado, detalle: 'Lo cotizado contra lo real, y lo aprendido', accion: estado === 'terminado' ? { texto: 'Hacer el cierre', hacer: () => irA('costos') } : null }] : []),
  ];

  return (
    <div className="anim-in">
      {modal}
      {actaAbierta && <ActaEntrega cot={{ id: t.id, folio: t.folio, titulo, cliente }} acta={actaAbierta} responsable={responsable}
        onCerrar={() => setActaAbierta(null)} onCambio={refrescar} />}
      {rindiendo && <NuevoGasto destinos={[{ valor: `cot:${t.id}`, etiqueta: `${folio} · ${titulo}`, grupo: 'Trabajos' }]}
        destinoInicial={`cot:${t.id}`} anticipos={rindiendo.anticipos} inicial={rindiendo.inicial}
        onClose={() => setRindiendo(null)} onListo={() => { setRindiendo(null); refrescar(); }} />}

      <PageHeader volver={{ href: '/trabajos', label: 'Trabajos' }} eyebrow={folio} title={titulo}
        subtitle={<span className={s.sub}><ChipTrabajo estado={estado} />{t.clientes ? <Link className="toque" href={enlaceCliente(t.clientes.id)}>{cliente.nombre}</Link> : 'Sin cliente'}{responsable && <span>Responsable: {responsable}</span>}</span>}
        actions={<>
          {ocupado && <Loader2 size={15} className="iv-spin" />}
          {puede('gastos.crear') && <button className="btn btn-ghost" onClick={() => rendir()}><Receipt size={14} /> Rendir gasto</button>}
          {mueve && estado === 'por_iniciar' && <button className="btn btn-primary" disabled={!!ocupado} onClick={() => mover(t, 'en_ejecucion')}><Play size={14} /> Iniciar trabajo</button>}
          {mueve && estado === 'en_ejecucion' && <button className="btn btn-primary" disabled={!!ocupado} onClick={() => mover({ ...t, plan }, 'terminado')}><Check size={14} /> Marcar terminado</button>}
          {mueve && estado === 'terminado' && <button className="btn btn-ghost" disabled={!!ocupado} onClick={() => mover(t, 'en_ejecucion')}><RotateCcw size={14} /> Volver a ejecución</button>}
        </>} />

      <Pestanas etiqueta="Partes del trabajo" valor={parte} onCambio={irA} opciones={[
        { clave: 'resumen', texto: 'Resumen' },
        { clave: 'costos', texto: verCostos ? 'Costos' : 'Gastos y horas' },
        ...(verCuenta ? [{ clave: 'cobranza' as const, texto: 'Cobranza' }] : []),
        { clave: 'documentos', texto: 'Documentos' },
      ]} />

      {parte === 'resumen' && <>
        <Cifras>
          <Cifra titulo="Vendido" valor={formatCLP(total)} detalle={venta && venta < total ? `${formatCLP(venta)} neto` : undefined} />
          {verCuenta && <Cifra titulo="Cobrado" valor={total > 0 ? `${Math.round((cobrado / total) * 100)} %` : '—'} detalle={falta ? `Falta ${formatCLP(falta)}` : 'Todo pagado'} onClick={() => irA('cobranza')} />}
          {verCostos && <Cifra titulo="Gastado" valor={formatCLP(real)} color={presupuesto > 0 && real > presupuesto ? 'var(--danger)' : undefined}
            detalle={presupuesto > 0 ? `${pct((real / presupuesto) * 100)} de ${formatCLP(presupuesto)}` : 'Sin presupuesto'} onClick={() => irA('costos')} />}
          {verCostos && margen !== null && <Cifra titulo="Margen proyectado" valor={pct(margen)} color={margen < 0 ? 'var(--danger)' : undefined}
            detalle={`${formatCLP(venta - proyectado)} sobre la venta neta`} onClick={() => irA('costos')} title="Venta neta menos lo mayor entre lo presupuestado y lo ya gastado" />}
        </Cifras>
        <div className={s.dos}>
          <Bloque titulo="Avance"><PasosTrabajo pasos={pasos} /></Bloque>
          <Bloque titulo="Para ir y para llamar" relleno>
            <Datos filas={[
              ['Cliente', `${cliente.nombre}${cliente.rut ? ` · ${cliente.rut}` : ''}`],
              ['Contacto', t.clientes?.contacto_nombre],
              ['Dirección', t.direccion || 'Sin dirección'],
              ['Proyecto', t.proyecto_id && <Link href={`/proyectos/${t.proyecto_id}`}>Ver el proyecto</Link>],
            ]} />
            <div className={s.botones}><Contacto telefono={t.clientes?.telefono} email={t.clientes?.email} /><LinksMapa direccion={t.direccion} /></div>
          </Bloque>
        </div>
        <MaterialesTrabajo cotId={t.id} editable={mueve || puede('gastos.crear') || puede('agenda.gestionar')} />
      </>}

      {parte === 'costos' && (verCostos ? (
        <section className="panel-y" style={{ padding: '1rem' }}>
          <AnalisisProyecto cotId={t.id} folio={t.folio} plan={plan} resultado={r || null} version={version}
            editaPresupuesto={mueve || puede('gastos.aprobar')} editaFlujo={mueve} registraOtros={mueve || puede('gastos.aprobar')}
            puedeComprar={puede('compras.gestionar')} onRendirGasto={puede('gastos.crear') ? rendir : undefined} onCambio={refrescar} />
        </section>
      ) : (
        <div className={s.dos}>
          <Bloque titulo={`Gastos rendidos · ${formatCLP(gastos.filter(g => g.estado !== 'rechazado').reduce((x, g) => x + Number(g.monto || 0), 0))}`}
            accion={puede('compras.ver') && <Link href={`/compras?trabajo=${t.id}`}>Facturas del trabajo</Link>}>
            {gastos.length === 0
              ? <Vacio icono={Receipt} titulo="Sin gastos todavía">Rinde aquí lo que se compra o se paga para este trabajo.</Vacio>
              : gastos.map(g => <Fila key={g.id} titulo={g.descripcion || CATEGORIAS_GASTO.find(c => c.clave === g.categoria)?.nombre}
                  detalle={`${CATEGORIAS_GASTO.find(c => c.clave === g.categoria)?.nombre || ''} · ${formatDate(g.fecha)}`} lado={formatCLP(Number(g.monto))} />)}
          </Bloque>
          <MisHoras cotId={t.id} />
        </div>
      ))}

      {parte === 'cobranza' && (
        <Bloque titulo="Cuenta del trabajo" relleno><CuentaTrabajo cotId={t.id} puedeAnotar={puede('facturacion.gestionar')} onCambio={refrescar} /></Bloque>
      )}

      {parte === 'documentos' && <div className={s.pila}>
        <Bloque titulo="Cotización">
          <Fila href={`/cotizador?edit=${t.id}`} icono={<FileText size={17} aria-hidden />} folio={folio} titulo={titulo} detalle="Las partidas, el PDF y su historial" lado={formatCLP(total)} />
        </Bloque>
        <Bloque titulo="Actas de entrega" accion={mueve && estado !== 'por_iniciar' && <button className="btn btn-ghost btn-sm" onClick={nuevaActa}><Plus size={13} /> Nueva acta</button>}>
          {actas.length === 0
            ? <Vacio icono={ClipboardCheck} titulo="Todavía no hay actas">{estado === 'por_iniciar' ? 'Al iniciar el trabajo podrás hacer el acta.' : 'Al terminar, haz el acta con la firma del cliente: el trabajo queda terminado al firmarla.'}</Vacio>
            : actas.map(a => <Fila key={a.id} onClick={() => setActaAbierta(a)} folio={folioActa(a.folio)} titulo={a.trabajos?.slice(0, 80) || a.plantilla_nombre || 'Acta de entrega'}
                detalle={a.recibido_por ? `Recibió ${a.recibido_por}` : 'Sin firmar'}
                lado={<Chip color={a.estado === 'firmado' ? 'var(--success)' : 'var(--warning)'}>{a.estado === 'firmado' ? `Firmada ${formatDate(a.firmado_at)}` : 'Borrador'}</Chip>}
                acciones={mueve && a.estado !== 'firmado' && <button className="btn btn-ghost btn-sm" onClick={() => eliminarActa(a)} aria-label={`Eliminar ${folioActa(a.folio)}`}><Trash2 size={13} /></button>} />)}
        </Bloque>
        {conInformes && (
          <Bloque titulo="Informes para el cliente" relleno>
            <InformesServicioDe de={{ cotizacion_id: t.id }} base={{
              titulo, cliente_id: cliente.id || null, cliente_nombre: t.clientes?.nombre_cliente || '', cliente_rut: cliente.rut || null, direccion: cliente.direccion || null,
            }} />
          </Bloque>
        )}
      </div>}
    </div>
  );
}
