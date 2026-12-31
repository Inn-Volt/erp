'use client';

/**
 * Sueldos y costos: todo lo que hace falta para saber lo que vale la hora y lo mínimo que hay que
 * facturar, en una sola pantalla. Las personas se guardan en su ficha; lo demás, con «Guardar».
 * Los sueldos solo los ve quien paga o configura: los demás ven los gastos y la cuenta sin sueldos.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Calculator, Check, Landmark, Loader2, Plus } from 'lucide-react';
import FaltaSQL from '@/components/FaltaSQL';
import NoCargo from '@/components/NoCargo';
import { Modal } from '@/components/cotizador/ui';
import CalculadoraSueldo, { type JornadaCalculo } from '@/components/remuneraciones/CalculadoraSueldo';
import ValoresLegales from '@/components/remuneraciones/ValoresLegales';
import { usePermisos } from '@/hooks/usePermisos';
import { useAvisoSinGuardar } from '@/hooks/useSinGuardar';
import { useToast } from '@/hooks/useToast';
import { useValoresDia } from '@/hooks/useValoresDia';
import { modeloCostos, nivelCosto } from '@/lib/costosEmpresa';
import { totalGastosFijos } from '@/lib/cotizador/utilidad';
import { faseAplicada, useFase } from '@/lib/fases';
import { RETENCION_HONORARIOS } from '@/lib/manoObra';
import { ENTRADA_VACIA, PARAMETROS_VIGENTES, type EntradaRemuneracion, type ParametrosRemuneraciones } from '@/lib/remuneraciones';
import { costosEmpresaService, type MinimoMes, type ModeloBD, type ParametrosCostos } from '@/services/costosEmpresa';
import { fichaVacia, manoObraService, type NuevoTrabajador, type Trabajador } from '@/services/manoObra';
import { remuneracionesService } from '@/services/remuneraciones';
import { vendedoresService } from '@/services/vendedores';
import FichaPersona from './FichaPersona';
import GastosEmpresa from './GastosEmpresa';
import PersonasCosto from './PersonasCosto';
import ResumenCostos from './ResumenCostos';
import s from './manoObra.module.css';

/** Alguien nuevo parte con contrato y cobrando sus horas. */
const NUEVA: NuevoTrabajador = { ...fichaVacia('interno'), facturable: true };

/** La calculadora sin ficha: para probar un sueldo (y, si sirve, crear la ficha con él). */
function CalculadoraSuelta({ p, onValoresLegales, onCrearFicha, onCerrar }: {
  p: ParametrosRemuneraciones; onValoresLegales: () => void; onCrearFicha: (e: EntradaRemuneracion, j: JornadaCalculo) => void; onCerrar: () => void;
}) {
  const [entrada, setEntrada] = useState<EntradaRemuneracion>({ ...ENTRADA_VACIA, modo: 'minimo' });
  const [jornada, setJornada] = useState<JornadaCalculo>({ dias_mes: NUEVA.dias_mes, horas_dia: NUEVA.horas_dia, otros_dia: 0, descuenta_vacaciones: false });
  return (
    <Modal titulo={<><Calculator size={15} /> Calculadora de sueldo</>} onCerrar={onCerrar} ancho={1040} pie={<>
      <button className="btn btn-ghost" onClick={onCerrar}>Cerrar</button>
      <button className="btn btn-primary" onClick={() => onCrearFicha(entrada, jornada)}><Plus size={14} /> Crear ficha con este sueldo</button>
    </>}>
      <CalculadoraSueldo entrada={entrada} onEntrada={setEntrada} p={p} jornada={jornada} onJornada={x => setJornada(v => ({ ...v, ...x }))} onValoresLegales={onValoresLegales} />
    </Modal>
  );
}

export default function CostosEmpresa() {
  const { puedeAlguno } = usePermisos();
  const { success, error: toastError } = useToast();
  const veSueldos = puedeAlguno(['gastos.aprobar', 'configuracion.gestionar']);
  const fase32 = useFase(32), fase38 = useFase(38);
  const [falta, setFalta] = useState<string | null>(null);
  const [equipo, setEquipo] = useState<Trabajador[]>([]);
  const [guardado, setGuardado] = useState<{ par: ParametrosCostos; retencion: number } | null>(null);
  const [par, setPar] = useState<ParametrosCostos | null>(null);
  const [retencion, setRetencion] = useState(RETENCION_HONORARIOS);
  const [bd, setBd] = useState<ModeloBD | null>(null);
  const [minimo, setMinimo] = useState<MinimoMes | null>(null);
  const [legales, setLegales] = useState<{ p: ParametrosRemuneraciones; actualizados: boolean }>({ p: PARAMETROS_VIGENTES, actualizados: false });
  const [cuentas, setCuentas] = useState<{ id: string; nombre: string }[]>([]);
  const [ficha, setFicha] = useState<Trabajador | NuevoTrabajador | null>(null);
  const [abierto, setAbierto] = useState<'calculadora' | 'legales' | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);

  const cargarEquipo = useCallback(async () => {
    try { if (veSueldos) setEquipo(await manoObraService.equipo()); }
    catch (e) { toastError((e as { message?: string }).message || 'No se pudo cargar el equipo'); }
    const [m, min] = await Promise.all([costosEmpresaService.modelo(true), costosEmpresaService.minimoFacturar()]);
    setBd(m); setMinimo(min);
  }, [toastError, veSueldos]);

  // Si algo no se pudo leer, no se muestra la pantalla: guardar encima borraría los costos de verdad.
  const cargar = useCallback(async () => {
    setFallo(null);
    try {
      if (!(await faseAplicada(20))) { setFalta('supabase_fase20_control_proyecto.sql'); return; }
      if (!(await faseAplicada(26))) { setFalta('supabase_fase26_costos_empresa.sql'); return; }
      const [costos, ret, leg, eq] = await Promise.all([costosEmpresaService.parametros(true), veSueldos ? manoObraService.retencion() : null,
        veSueldos ? remuneracionesService.parametros() : null, veSueldos ? manoObraService.equipo() : null]);
      if (leg) setLegales(leg);
      if (eq) setEquipo(eq);
      const [mod, min] = await Promise.all([costosEmpresaService.modelo(true), costosEmpresaService.minimoFacturar()]);
      setBd(mod); setMinimo(min);
      setPar(costos); setRetencion(ret ?? RETENCION_HONORARIOS); setGuardado({ par: costos, retencion: ret ?? RETENCION_HONORARIOS });
    } catch (e) { setFallo((e as { message?: string }).message || ''); }
  }, [veSueldos]);
  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => {
    if (!veSueldos) return;
    vendedoresService.mapa().then(m => setCuentas(Object.entries(m).filter(([, v]) => v.activo !== false).map(([id, v]) => ({ id, nombre: v.nombre }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre))))
      .catch(() => toastError('No se pudieron cargar las cuentas del sistema para ligarlas a una ficha.'));
  }, [toastError, veSueldos]);

  const uf = useValoresDia()?.uf ?? PARAMETROS_VIGENTES.uf;
  const m = useMemo(() => modeloCostos({ personas: equipo, gastos: par?.gastos || [], horasPorOmision: par?.horasFacturables, uf }), [equipo, par, uf]);
  const sucio = !!par && !!guardado && (JSON.stringify(par) !== JSON.stringify(guardado.par) || retencion !== guardado.retencion);
  useAvisoSinGuardar(sucio, 'los costos de la empresa');

  if (falta) return <FaltaSQL archivo={falta} />;
  if (fallo !== null) return <NoCargo titulo="No se pudieron cargar los costos" onReintentar={cargar}>{/permiso/.test(fallo) ? fallo : undefined}</NoCargo>;
  if (!par) return <div className="skeleton" style={{ height: 320 }} />;

  const guardar = async () => {
    setGuardando(true);
    try {
      await costosEmpresaService.guardar(par);
      if (veSueldos && retencion !== guardado?.retencion) await manoObraService.guardarRetencion(retencion);
      setGuardado({ par, retencion });
      success('Costos guardados: las cotizaciones nuevas ya los usan');
      cargarEquipo();
    } catch (e) { toastError((e as { message?: string }).message || 'No se pudo guardar'); }
    finally { setGuardando(false); }
  };
  const guardarLegales = async (p: ParametrosRemuneraciones) => {
    if (!fase32) { toastError('Para guardar los valores legales falta ejecutar supabase_fase32_remuneraciones.sql en Supabase.'); return; }
    try {
      await remuneracionesService.guardarParametros(p);
      const n = await remuneracionesService.recalcularFichas(equipo, p);
      setLegales({ p, actualizados: false });
      setAbierto(null);
      success(n ? `Valores guardados: se recalculó el costo de ${n === 1 ? 'una persona' : `${n} personas`}` : 'Valores guardados');
      costosEmpresaService.olvidar();
      cargarEquipo();
    } catch (e) { toastError((e as { message?: string }).message || 'No se pudieron guardar los valores legales'); }
  };

  // Sin ver los sueldos: la suma que da la base con los gastos fijos que se están escribiendo.
  const fijos = totalGastosFijos(par.gastos, uf);
  const nivel = (costo: number | null | undefined) => (costo === null || costo === undefined ? null : nivelCosto(costo, fijos, bd?.horasFacturables || 0));
  const real = veSueldos ? (fase38 ? m.real : null) : nivel(bd?.costoEquipoReal);
  const presupuestado = veSueldos ? m.presupuestado : nivel(bd?.costoEquipo ?? 0)!;
  const utilidad = par.utilidades.mano_obra;

  return (
    <div className={s.pagina}>
      {ficha && <FichaPersona ficha={ficha} cuentas={cuentas} p={legales.p} fase32={fase32} fase38={fase38} onValoresLegales={() => setAbierto('legales')}
        contexto={{ equipo, gastos: par.gastos, horasPorOmision: par.horasFacturables, uf, retencion, utilidad }}
        onCerrar={() => setFicha(null)} onListo={() => { setFicha(null); costosEmpresaService.olvidar(); cargarEquipo(); }} />}
      {abierto === 'calculadora' && <CalculadoraSuelta p={legales.p} onValoresLegales={() => setAbierto('legales')} onCerrar={() => setAbierto(null)}
        onCrearFicha={(remuneracion, j) => { setAbierto(null); setFicha({ ...NUEVA, ...j, remuneracion }); }} />}
      {abierto === 'legales' && <ValoresLegales inicial={legales.p} onCerrar={() => setAbierto(null)} onGuardar={guardarLegales} />}

      <div className={s.columna}>
        {veSueldos && !fase38 && <FaltaSQL archivo="supabase_fase38_sueldo_presupuestado.sql" />}
        {legales.actualizados && <div className={s.aviso}>
          <span>La app trae valores legales de {PARAMETROS_VIGENTES.vigencia}, más nuevos que los guardados: revísalos y guarda para recalcular los sueldos.</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setAbierto('legales')}>Revisar</button></div>}
        {veSueldos && m.avisos.map(a => <div key={a} className={s.aviso}><AlertTriangle size={15} aria-hidden /> <span>{a}</span></div>)}
        {veSueldos && <>
          <PersonasCosto equipo={equipo} modelo={m} retencion={retencion} onAbrir={setFicha} onNueva={() => setFicha(NUEVA)} />
          <div className={s.sugeridos}>
            <button className="btn btn-ghost btn-sm" onClick={() => setAbierto('calculadora')}><Calculator size={14} /> Probar un sueldo</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setAbierto('legales')} title="UF, UTM, sueldo mínimo, AFP, tabla del impuesto…"><Landmark size={14} /> Valores legales</button>
          </div>
        </>}
        <GastosEmpresa par={par} onPar={x => setPar(v => (v ? { ...v, ...x } : v))} uf={uf} conUF={fase32} retencion={veSueldos ? retencion : null} onRetencion={setRetencion} />
        {sucio && <div className={s.guardar}><span>Hay cambios sin guardar</span>
          <button className="btn btn-ghost btn-sm" disabled={guardando} onClick={() => { setPar(guardado!.par); setRetencion(guardado!.retencion); }}>Descartar</button>
          <button className="btn btn-primary btn-sm" disabled={guardando} onClick={guardar}>{guardando ? <Loader2 size={13} className="iv-spin" /> : <Check size={13} />} Guardar</button></div>}
      </div>
      <aside className={s.lado}>
        <ResumenCostos real={real} presupuestado={presupuestado} gastosFijos={fijos} horas={veSueldos ? m.horas : bd?.horasFacturables || 0} utilidad={utilidad}
          parte={minimo?.parte ?? null} cotizaciones={minimo?.cotizaciones || 0} conSueldos={veSueldos} />
      </aside>
    </div>
  );
}
