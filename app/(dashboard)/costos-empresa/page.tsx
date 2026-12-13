'use client';

/**
 * Finanzas → Costos de la empresa (fase 26): lo que cuesta mantener InnVolt cada mes y lo mínimo
 * que tiene que valer una hora propia para no perder. Lee las personas facturables de Equipo y
 * costos (se marcan aquí mismo o en su ficha), los gastos fijos de Utilidad y dos parámetros
 * (horas facturables por omisión y operación por día en terreno). Muestra la meta del mes y la
 * tarifa de equilibrio con su cuenta paso a paso. La utilidad no se configura aquí: se decide en
 * cada cotización; abajo solo se ve a cuánto queda la hora con una utilidad dada.
 * Mismos permisos que Mano de obra (los sueldos solo los ve quien los ve hoy).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Check, Loader2 } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import FaltaSQL from '@/components/FaltaSQL';
import NumeroInput from '@/components/NumeroInput';
import { useFase } from '@/lib/fases';
import { costoMensual, esFacturable, modeloCostos, tarifaConUtilidad } from '@/lib/costosEmpresa';
import { montoGastoCLP } from '@/lib/cotizador/utilidad';
import { PARAMETROS_VIGENTES } from '@/lib/remuneraciones';
import { useValoresDia } from '@/hooks/useValoresDia';
import { manoObraService, type Trabajador } from '@/services/manoObra';
import { costosEmpresaService, type ParametrosCostos } from '@/services/costosEmpresa';
import { useToast } from '@/hooks/useToast';
import { formatCLP } from '@/utils';
import s from './costos.module.css';

const HORAS_DIA_COTIZAR = 8;

/** Una persona interna: si sus horas se cobran y cuántas al mes (se guarda al apretar «Guardar»). */
function FilaPersona({ t, horasOmision, costoHora, horasModelo, guardando, onGuardar }: {
  t: Trabajador; horasOmision: number; costoHora: number | null; horasModelo: number | null; guardando: boolean;
  onGuardar: (patch: Partial<Trabajador>) => void;
}) {
  const [horas, setHoras] = useState<number | null>(t.horas_facturables_mes ?? null);
  const fact = esFacturable(t);
  const cambio = (horas ?? null) !== (t.horas_facturables_mes ?? null);
  return (
    <div className={s.fila}>
      <span className={s.nombre}>{t.nombre}<small>{t.oficio || 'Interno'} · cuesta {formatCLP(costoMensual(t))} al mes</small></span>
      <label className={s.check}>
        <input type="checkbox" checked={fact} disabled={guardando} onChange={e => onGuardar({ facturable: e.target.checked })} />
        Sus horas se cobran</label>
      {fact && <>
        <NumeroInput className={`input input-sm ${s.horas}`} sufijo="h" min={1} max={300} value={horas} placeholder={`${horasOmision} h`}
          ariaLabel={`Horas facturables al mes de ${t.nombre}`} onChange={v => setHoras(v || null)} onVacio={() => setHoras(null)} />
        {cambio && <button className="btn btn-ghost btn-xs" disabled={guardando} onClick={() => onGuardar({ horas_facturables_mes: horas })}><Check size={12} /> Guardar</button>}
      </>}
      <span className={s.cifra}>{costoHora !== null ? <>{formatCLP(costoHora)}/h<small>{horasModelo} h al mes</small></> : <small>no cuenta</small>}</span>
      {guardando && <Loader2 size={14} className="iv-spin" />}
    </div>
  );
}

export default function CostosEmpresaPage() {
  const fase26 = useFase(26);
  const { success, error: toastError } = useToast();
  const [equipo, setEquipo] = useState<Trabajador[] | null>(null);
  const [par, setPar] = useState<ParametrosCostos | null>(null);
  const [horas, setHoras] = useState(0);
  const [operacion, setOperacion] = useState(0);
  const [utilidad, setUtilidad] = useState(20);
  const [guardando, setGuardando] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const [e, p] = await Promise.all([manoObraService.equipo(), costosEmpresaService.parametros()]);
      setEquipo(e); setPar(p); setHoras(p.horasFacturables); setOperacion(p.operacionDia);
    } catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo cargar'); setEquipo([]); }
  }, [toastError]);
  useEffect(() => { cargar(); }, [cargar]);

  const internos = useMemo(() => (equipo || []).filter(t => t.tipo === 'interno' && t.activo), [equipo]);
  // Fase 32: los gastos fijos en UF se pasan a pesos con la UF del día (o la de referencia).
  const ufDia = useValoresDia();
  const uf = ufDia?.uf ?? PARAMETROS_VIGENTES.uf;
  const m = useMemo(() => modeloCostos({ personas: internos, gastos: par?.gastos || [], horasPorOmision: par?.horasFacturables, uf }), [internos, par, uf]);

  if (!fase26) return <div className="anim-in"><PageHeader eyebrow="Finanzas" title="Costos de la empresa" /><FaltaSQL archivo="supabase_fase26_costos_empresa.sql" /></div>;
  if (!equipo || !par) return <div className={`skeleton ${s.cargando}`} />;

  const guardarPersona = async (t: Trabajador, patch: Partial<Trabajador>) => {
    setGuardando(t.id);
    try {
      const { id, ...resto } = { ...t, ...patch };
      await manoObraService.guardarFicha(id, resto);
      setEquipo(x => (x || []).map(y => (y.id === t.id ? { ...y, ...patch } : y)));
      costosEmpresaService.modelo(true);
    } catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo guardar'); }
    finally { setGuardando(null); }
  };
  const guardarParametros = async () => {
    setGuardando('parametros');
    try {
      await costosEmpresaService.guardarParametros(horas, operacion);
      setPar(x => (x ? { ...x, horasFacturables: horas, operacionDia: operacion } : x));
      success('Parámetros guardados');
    } catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo guardar'); }
    finally { setGuardando(null); }
  };

  const conUtilidad = tarifaConUtilidad(m.tarifaEquilibrio, utilidad);
  const gastos = par.gastos.filter(g => g.monto > 0);
  const cambiaronParametros = horas !== par.horasFacturables || operacion !== par.operacionDia;

  return (
    <div className={`anim-in ${s.pagina}`}>
      <PageHeader eyebrow="Finanzas" title="Costos de la empresa"
        subtitle="Lo que cuesta mantener InnVolt cada mes y lo mínimo que tiene que valer una hora propia para no perder." />

      <div className={s.explica}>
        <p><b>¿Qué significa?</b> Las horas de quienes cobran su trabajo (los socios y el personal interno facturable) tienen que pagar sus sueldos y los gastos fijos.</p>
        <p>La <b>meta del mes</b> es eso: lo que hay que generar cada mes antes de ganar algo. La <b>tarifa de equilibrio</b> es la meta repartida en las horas que de verdad se cobran.</p>
        <p>Cotizar una hora propia bajo el equilibrio es perder plata. La utilidad (lo que se gana encima) se decide en cada cotización, por partida o por ítem.</p>
      </div>

      {m.avisos.map(a => <div key={a} className={s.aviso}><AlertTriangle size={15} aria-hidden /> <span>{a}</span></div>)}

      <div className={s.kpis}>
        <div className="kpi-card"><p className="label-muted">Meta del mes</p><p className="kpi-value">{formatCLP(m.metaMes)}</p>
          <span className={s.kpiSub}>equipo {formatCLP(m.costoEquipo)} + fijos {formatCLP(m.gastosFijos)}</span></div>
        <div className="kpi-card"><p className="label-muted">Tarifa de equilibrio</p>
          <p className="kpi-value">{m.tarifaEquilibrio ? `${formatCLP(m.tarifaEquilibrio)}/h` : '—'}</p>
          <span className={s.kpiSub}>{m.tarifaEquilibrio ? `${formatCLP(m.tarifaEquilibrio * HORAS_DIA_COTIZAR)} por día de ${HORAS_DIA_COTIZAR} h` : 'marca quién es facturable'}</span></div>
        <div className="kpi-card"><p className="label-muted">Horas facturables del mes</p><p className="kpi-value">{m.horasFacturables} h</p>
          <span className={s.kpiSub}>{m.porPersona.length} {m.porPersona.length === 1 ? 'persona' : 'personas'} facturables</span></div>
      </div>

      <section className={`panel-y ${s.bloque}`}>
        <div className={s.bloqueCabeza}><h2>Personas facturables</h2><Link className="btn btn-ghost btn-sm" href="/equipo">Mano de obra</Link></div>
        {internos.length === 0 ? <p className={s.vacio}>Todavía no hay personal interno: agrégalo en Mano de obra con su sueldo (la calculadora saca la liquidación y el costo).</p>
          : internos.map(t => {
            const pp = m.porPersona.find(p => p.id === t.id);
            return <FilaPersona key={t.id} t={t} horasOmision={par.horasFacturables} costoHora={pp ? pp.costoHoraFacturable : null}
              horasModelo={pp ? pp.horasFacturables : null} guardando={guardando === t.id} onGuardar={patch => guardarPersona(t, patch)} />;
          })}
      </section>

      <section className={`panel-y ${s.bloque}`}>
        <div className={s.bloqueCabeza}><h2>Gastos fijos del mes</h2><Link className="btn btn-ghost btn-sm" href="/cotizador/utilidad">Editar en Utilidad</Link></div>
        {gastos.length === 0 ? <p className={s.vacio}>No hay gastos fijos: anótalos en Utilidad (contador, patente, celulares, software, herramientas…). Sin los sueldos de quienes cobran horas.</p>
          : <>
            {gastos.map(g => <div key={g.nombre} className={s.fila}>
              <span className={s.nombre}>{g.nombre}{g.moneda === 'UF' && <small style={{ color: 'var(--muted)' }}> · {g.monto.toLocaleString('es-CL', { maximumFractionDigits: 2 })} UF</small>}</span>
              <span className={s.cifra}>{formatCLP(montoGastoCLP(g, uf))}</span></div>)}
            <div className={s.total}><span>Total</span><span>{formatCLP(m.gastosFijos)}</span></div>
          </>}
      </section>

      <section className={`panel-y ${s.bloque}`}>
        <div className={s.bloqueCabeza}><h2>Parámetros</h2>
          {cambiaronParametros && <button className="btn btn-primary btn-sm" disabled={guardando === 'parametros'} onClick={guardarParametros}>
            {guardando === 'parametros' ? <Loader2 size={13} className="iv-spin" /> : <Check size={13} />} Guardar</button>}</div>
        <div className={s.parametros}>
          <label className={s.campo}><span className="label-muted">Horas facturables al mes por persona</span>
            <NumeroInput className="input" sufijo="h" min={1} max={300} value={horas} onChange={v => setHoras(v || 0)} />
            <span className={s.ayuda}>Las que de verdad se cobran a tiempo completo (no 180: se cotiza, se compra, se hacen trámites). Cada persona puede tener las suyas.</span></label>
          <label className={s.campo}><span className="label-muted">Operación por día en terreno</span>
            <NumeroInput className="input" prefijo="$" min={0} value={operacion} onChange={v => setOperacion(v || 0)} />
            <span className={s.ayuda}>Colaciones, bencina y estacionamiento de un día de trabajo: lo propone la cotización rápida.</span></label>
        </div>
      </section>

      <section className={`panel-y ${s.bloque}`}>
        <div className={s.bloqueCabeza}><h2>La cuenta, paso a paso</h2></div>
        <ol className={s.cuenta}>
          {m.porPersona.map(p => <li key={p.id}>{p.nombre}: cuesta <b>{formatCLP(p.costoMensual)}</b> al mes (bruto con aportes, colación y movilización) y cobra {p.horasFacturables} h.</li>)}
          <li>Equipo facturable <b>{formatCLP(m.costoEquipo)}</b> + gastos fijos <b>{formatCLP(m.gastosFijos)}</b> = meta del mes <b>{formatCLP(m.metaMes)}</b>.</li>
          <li>Meta del mes ÷ {m.horasFacturables} h facturables = tarifa de equilibrio <b>{m.tarifaEquilibrio ? `${formatCLP(m.tarifaEquilibrio)}/h` : '—'}</b>.</li>
        </ol>
      </section>

      <section className={`panel-y ${s.bloque}`}>
        <div className={s.bloqueCabeza}><h2>¿A cuánto queda la hora con utilidad?</h2></div>
        <div className={s.parametros}>
          <label className={s.campo}><span className="label-muted">Utilidad (de lo que paga el cliente)</span>
            <NumeroInput className="input" sufijo="%" min={0} max={90} mostrarCero value={utilidad} onChange={v => setUtilidad(v || 0)} />
            <span className={s.ayuda}>Solo para ver: no se guarda. La utilidad de verdad se pone en cada cotización, por partida o por ítem.</span></label>
          <div className="kpi-card"><p className="label-muted">Hora propia con {utilidad} % de utilidad</p>
            <p className="kpi-value">{conUtilidad ? `${formatCLP(conUtilidad)}/h` : '—'}</p>
            <span className={s.kpiSub}>{conUtilidad ? `${formatCLP(conUtilidad * HORAS_DIA_COTIZAR)} por día de ${HORAS_DIA_COTIZAR} h · equilibrio ÷ (1 − ${utilidad} %)` : ''}</span></div>
        </div>
      </section>
    </div>
  );
}
