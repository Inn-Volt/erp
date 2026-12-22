'use client';

/**
 * La ficha de quien trabaja (Mano de obra y costos). Lo primero es cómo trabaja:
 *   · Con contrato: su sueldo real (el mínimo, un líquido o un sueldo base) y su sueldo presupuestado
 *     (el líquido que debería ganar cada mes, con el que se cotiza). La calculadora de remuneraciones
 *     saca lo demás; el detalle (AFP, salud, contrato, jornada) queda a mano por si hay que cambiarlo.
 *   · Boleta de honorarios: lo que recibe líquido por día, por hora o al mes; la retención se suma sola.
 *   · Externo sin boleta de honorarios (factura o pago directo): lo que cobra.
 * Abajo se ve, mientras se escribe, lo que vale su hora y a cuánto se cobra.
 */

import { useMemo, useState } from 'react';
import { Check, Loader2, UserRound } from 'lucide-react';
import NumeroInput from '@/components/NumeroInput';
import { Segmentos } from '@/components/Piezas';
import { Modal } from '@/components/cotizador/ui';
import CalculadoraSueldo from '@/components/remuneraciones/CalculadoraSueldo';
import { useToast } from '@/hooks/useToast';
import { modeloCostos, tarifaConUtilidad, type GastoFijo } from '@/lib/costosEmpresa';
import { costoExterno } from '@/lib/manoObra';
import {
  columnasEquivalentes, costoConLiquido, ENTRADA_VACIA, entradaDesdeFicha, liquidar, normalizarEntrada,
  type EntradaRemuneracion, type ModoSueldo, type ParametrosRemuneraciones,
} from '@/lib/remuneraciones';
import { avisoRut, formatearRut } from '@/lib/rut';
import { manoObraService, type NuevoTrabajador, type Trabajador } from '@/services/manoObra';
import { formatCLP } from '@/utils';
import s from './manoObra.module.css';

type Relacion = 'contrato' | 'honorarios' | 'externo';
type Unidad = 'dia' | 'hora' | 'mes';

const RELACIONES: { clave: Relacion; texto: string }[] = [
  { clave: 'contrato', texto: 'Con contrato' }, { clave: 'honorarios', texto: 'Boleta de honorarios' }, { clave: 'externo', texto: 'Externo' },
];
const UNIDADES: { clave: Unidad; texto: string }[] = [{ clave: 'dia', texto: 'Por día' }, { clave: 'hora', texto: 'Por hora' }, { clave: 'mes', texto: 'Al mes' }];
const MODOS: { clave: ModoSueldo; texto: string }[] = [
  { clave: 'minimo', texto: 'Sueldo mínimo' }, { clave: 'liquido', texto: 'Un líquido' }, { clave: 'base', texto: 'Sueldo base' },
];
const n = (v: unknown) => Number(v) || 0;

/** Lo que tiene la ficha para la calculadora: lo guardado, lo de antes de la fase 32 o, si es nueva, el sueldo mínimo. */
function entradaInicial(f: Trabajador | NuevoTrabajador, p: ParametrosRemuneraciones): EntradaRemuneracion {
  if (f.remuneracion) return normalizarEntrada(f.remuneracion);
  if (f.tipo === 'interno' && n(f.sueldo_liquido) > 0) return entradaDesdeFicha(f, p);
  return { ...ENTRADA_VACIA, modo: 'minimo' };
}

export interface ContextoCostos {
  equipo: Trabajador[]; gastos: GastoFijo[]; horasPorOmision: number; uf: number; retencion: number;
  /** La utilidad de mano de obra con que parte una cotización. */
  utilidad: number;
}

export default function FichaPersona({ ficha, contexto: c, cuentas, p, fase32, fase38, onValoresLegales, onCerrar, onListo }: {
  ficha: Trabajador | NuevoTrabajador; contexto: ContextoCostos; cuentas: { id: string; nombre: string }[];
  p: ParametrosRemuneraciones; fase32: boolean; fase38: boolean;
  onValoresLegales: () => void; onCerrar: () => void; onListo: () => void;
}) {
  const { success, error: toastError } = useToast();
  const id = 'id' in ficha ? ficha.id : null;
  const [d, setD] = useState<NuevoTrabajador>(() => { const { id: _id, ...resto } = ficha as Trabajador; void _id; return resto; });
  const [relacion, setRelacion] = useState<Relacion>(ficha.tipo === 'interno' ? 'contrato' : ficha.honorarios ? 'honorarios' : 'externo');
  const [entrada, setEntrada] = useState(() => entradaInicial(ficha, p));
  const [presupuestado, setPresupuestado] = useState(n(ficha.liquido_presupuestado));
  const [pago, setPago] = useState<{ unidad: Unidad; monto: number }>({ unidad: 'dia', monto: n(ficha.valor_jornada) });
  const [guardando, setGuardando] = useState(false);
  const set = (x: Partial<NuevoTrabajador>) => setD(v => ({ ...v, ...x }));
  const contrato = relacion === 'contrato';
  const deAntes = contrato && !!id && ficha.tipo === 'interno' && !ficha.remuneracion && n(ficha.sueldo_liquido) > 0;

  // Con contrato: la liquidación del sueldo real y lo que costaría con el presupuestado.
  const l = useMemo(() => liquidar(entrada, p), [entrada, p]);
  const costoPresupuestado = useMemo(() => (presupuestado > 0 ? costoConLiquido(presupuestado, entrada, p) : null), [presupuestado, entrada, p]);
  // Lo que se paga por día, dicho por día, por hora o al mes.
  const jornada = Math.round(pago.unidad === 'hora' ? pago.monto * n(d.horas_dia) : pago.unidad === 'mes' ? pago.monto / (n(d.dias_mes) || 1) : pago.monto);
  const costoJornada = costoExterno(jornada, relacion === 'honorarios', c.retencion);

  const fila = (): NuevoTrabajador => (contrato ? {
    ...d, tipo: 'interno', ...columnasEquivalentes(l, d.dias_mes, p), remuneracion: entrada, costo_empresa_mes: l.costo_empresa_mes,
    liquido_presupuestado: presupuestado || null, costo_presupuestado_mes: costoPresupuestado,
  } : { ...d, tipo: 'externo', honorarios: relacion === 'honorarios', valor_jornada: jornada, facturable: false, usuario_id: null });

  // Lo que vale su hora con el resto del equipo tal como está (los gastos fijos se reparten entre todos).
  const yo = contrato && d.facturable ? modeloCostos({
    personas: [...c.equipo.filter(t => t.id !== id), { ...fila(), id: id ?? 'nueva', activo: true }], gastos: c.gastos, horasPorOmision: c.horasPorOmision, uf: c.uf,
  }).porPersona.find(x => x.id === (id ?? 'nueva')) : undefined;

  const guardar = async () => {
    if (!d.nombre.trim()) { toastError('Indica el nombre'); return; }
    if (d.rut && avisoRut(d.rut)) { toastError(avisoRut(d.rut) || 'RUT inválido'); return; }
    if (contrato) {
      if (entrada.modo === 'base' && !entrada.sueldo_base) { toastError('Indica el sueldo base, o elige «Sueldo mínimo»'); return; }
      if (entrada.modo === 'liquido' && !entrada.liquido_objetivo) { toastError('Indica el líquido que recibe'); return; }
    } else if (!jornada) { toastError('Indica cuánto se le paga'); return; }
    if (!(d.dias_mes > 0) || !(d.horas_dia > 0)) { toastError('Indica los días al mes y las horas de la jornada'); return; }
    setGuardando(true);
    try {
      await manoObraService.guardarFicha(id, { ...fila(), rut: d.rut ? formatearRut(d.rut) : null });
      success(id ? 'Ficha actualizada' : 'Agregado al equipo');
      onListo();
    } catch (e) {
      const m = (e as { message?: string }).message || '';
      toastError(/duplicate|usuario_id/.test(m) ? 'Esa cuenta ya está ligada a otra ficha.' : m || 'No se pudo guardar');
    } finally { setGuardando(false); }
  };

  return (
    <Modal titulo={<><UserRound size={15} /> {id ? d.nombre || 'Ficha' : 'Agregar persona'}</>} onCerrar={onCerrar} ancho={860} pie={<>
      <button className="btn btn-ghost" onClick={onCerrar}>Cancelar</button>
      <button className="btn btn-primary" onClick={guardar} disabled={guardando}>{guardando ? <Loader2 size={14} className="iv-spin" /> : <Check size={14} />} Guardar</button>
    </>}>
      <div className={s.campos}>
        <label className={s.campo}><span className="label-muted">Nombre *</span>
          <input className="input" autoFocus={!id} value={d.nombre} onChange={e => set({ nombre: e.target.value })} placeholder="Nombre y apellido" /></label>
        <label className={s.campo}><span className="label-muted">Cargo u oficio</span>
          <input className="input" value={d.oficio || ''} onChange={e => set({ oficio: e.target.value })} placeholder="Técnico electricista" /></label>
      </div>
      <div className={s.campo}><span className="label-muted">¿Cómo trabaja?</span>
        <Segmentos etiqueta="Cómo trabaja" opciones={RELACIONES} valor={relacion} onCambio={setRelacion} /></div>

      {contrato ? <>
        {deAntes && <p className={s.nota}>Esta ficha es de antes de la calculadora. Parte desde su líquido de {formatCLP(n(ficha.sueldo_liquido))}: revisa el detalle del sueldo y guarda.</p>}
        <div className={s.sueldos}>
          <section className={s.sueldo}>
            <h3>Sueldo real</h3>
            <p>Lo que se le paga hoy.</p>
            <Segmentos etiqueta="Sueldo real" opciones={MODOS} valor={entrada.modo}
              onCambio={modo => setEntrada(e => ({ ...e, modo, liquido_objetivo: e.liquido_objetivo || l.liquido, sueldo_base: e.sueldo_base || l.sueldo_base }))} />
            {entrada.modo === 'minimo' ? <p className={s.fijo}>Sueldo base de {formatCLP(p.sueldo_minimo)}</p>
              : entrada.modo === 'liquido'
                ? <NumeroInput className="input" prefijo="$" value={entrada.liquido_objetivo} ariaLabel="Líquido que recibe" onChange={v => setEntrada(e => ({ ...e, liquido_objetivo: v }))} />
                : <NumeroInput className="input" prefijo="$" value={entrada.sueldo_base} ariaLabel="Sueldo base" onChange={v => setEntrada(e => ({ ...e, sueldo_base: v }))} />}
            <dl><div><dt>Recibe</dt><dd>{formatCLP(l.liquido)}</dd></div><div><dt>Cuesta al mes</dt><dd>{formatCLP(l.costo_empresa_mes)}</dd></div></dl>
          </section>
          <section className={s.sueldo}>
            <h3>Sueldo presupuestado</h3>
            <p>Lo que debería ganar cada mes. Con este se cotiza.</p>
            {fase38 ? <>
              <NumeroInput className="input" prefijo="$" value={presupuestado || null} placeholder="Igual al real" ariaLabel="Líquido presupuestado"
                onChange={v => setPresupuestado(v)} onVacio={() => setPresupuestado(0)} />
              <dl><div><dt>Recibiría</dt><dd>{formatCLP(presupuestado || l.liquido)}</dd></div><div><dt>Costaría al mes</dt><dd>{formatCLP(costoPresupuestado ?? l.costo_empresa_mes)}</dd></div></dl>
              {presupuestado > 0 && presupuestado < l.liquido && <p className={s.ojo}>Es menor que el real: se estaría cotizando a pérdida.</p>}
            </> : <p className={s.fijo}>Falta ejecutar supabase_fase38_sueldo_presupuestado.sql en Supabase. Mientras, se cotiza con el sueldo real.</p>}
          </section>
        </div>

        <div className={s.campos}>
          <label className={s.check}><input type="checkbox" checked={!!d.facturable} onChange={e => set({ facturable: e.target.checked })} />
            <span>Sus horas se cobran en los trabajos</span></label>
          {d.facturable && <label className={s.campo}><span className="label-muted" title="No todo el tiempo se cobra: también se cotiza, se compra y se hacen trámites">Horas que cobra al mes</span>
            <NumeroInput className="input" sufijo="h" value={d.horas_facturables_mes ?? null} min={1} max={300} placeholder={String(c.horasPorOmision)}
              onChange={v => set({ horas_facturables_mes: v || null })} onVacio={() => set({ horas_facturables_mes: null })} /></label>}
        </div>

        <div className={s.resultadoHora} aria-live="polite">
          {yo?.horaPresupuestada ? <>
            <div><small>Su hora, sueldo real</small><b>{formatCLP(yo.horaReal || 0)}</b></div>
            <div><small>Su hora, presupuestado</small><b>{formatCLP(yo.horaPresupuestada)}</b></div>
            <div><small>Se cobra con {c.utilidad} % de utilidad</small><b>{formatCLP(tarifaConUtilidad(yo.horaPresupuestada, c.utilidad) || 0)}</b></div>
          </> : <p>No cobra horas: los {formatCLP(costoPresupuestado || l.costo_empresa_mes)} que cuesta al mes se reparten en la hora de los demás.</p>}
        </div>

        <details className={s.detalle}>
          <summary>Detalle del sueldo: AFP, salud, contrato, colación y jornada</summary>
          {!fase32 && <p className={s.nota}>Falta ejecutar supabase_fase32_remuneraciones.sql en Supabase: el costo se guarda, pero no lo que elijas aquí.</p>}
          <CalculadoraSueldo entrada={entrada} onEntrada={setEntrada} p={p} onValoresLegales={onValoresLegales} onJornada={x => set(x)}
            jornada={{ dias_mes: d.dias_mes, horas_dia: d.horas_dia, otros_dia: d.otros_dia, descuenta_vacaciones: !!d.descuenta_vacaciones }} />
        </details>
      </> : <>
        <div className={s.campos}>
          <div className={s.campo}><span className="label-muted">¿Cómo se le paga?</span>
            <Segmentos etiqueta="Cómo se le paga" opciones={UNIDADES} valor={pago.unidad} onCambio={unidad => setPago(x => ({ ...x, unidad }))} /></div>
          <label className={s.campo}><span className="label-muted">{relacion === 'honorarios' ? 'Líquido que recibe' : 'Lo que cobra (neto)'}</span>
            <NumeroInput className="input" prefijo="$" value={pago.monto} onChange={monto => setPago(x => ({ ...x, monto }))} /></label>
          <label className={s.campo}><span className="label-muted">Horas de la jornada</span>
            <NumeroInput className="input" sufijo="h" value={d.horas_dia} min={1} max={24} onChange={v => set({ horas_dia: v })} /></label>
          {pago.unidad === 'mes' && <label className={s.campo}><span className="label-muted">Días que trabaja al mes</span>
            <NumeroInput className="input" value={d.dias_mes} min={1} max={31} onChange={v => set({ dias_mes: v })} /></label>}
        </div>
        <div className={s.resultadoHora} aria-live="polite">
          <div><small>Te cuesta el día</small><b>{formatCLP(costoJornada)}</b></div>
          <div><small>Te cuesta la hora</small><b>{formatCLP(Math.round(costoJornada / (n(d.horas_dia) || 1)))}</b></div>
          <p>{relacion === 'honorarios'
            ? `Recibe ${formatCLP(jornada)} por día y se pagan ${formatCLP(costoJornada - jornada)} de retención (${String(c.retencion).replace('.', ',')} %) al SII.`
            : 'Sin retención: el costo es lo que cobra.'}</p>
        </div>
      </>}

      <details className={s.detalle}>
        <summary>RUT, {contrato ? 'cuenta en el sistema ' : ''}y notas</summary>
        <div className={s.campos}>
          <label className={s.campo}><span className="label-muted">RUT</span>
            <input className="input" value={d.rut || ''} onChange={e => set({ rut: e.target.value })} onBlur={() => d.rut && set({ rut: formatearRut(d.rut) })} placeholder="12.345.678-5" />
            {d.rut && avisoRut(d.rut) && <small className={s.ojo}>{avisoRut(d.rut)}</small>}</label>
          {contrato && <label className={s.campo}><span className="label-muted" title="Con cuenta registra sus propias horas en los trabajos">Cuenta en el sistema</span>
            <select className="input" value={d.usuario_id || ''} onChange={e => set({ usuario_id: e.target.value || null })}>
              <option value="">Sin cuenta</option>
              {cuentas.map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select></label>}
          <label className={s.campo}><span className="label-muted">Nota</span>
            <input className="input" value={d.nota || ''} onChange={e => set({ nota: e.target.value })} placeholder="Especialidad, banco y cuenta…" /></label>
          <label className={s.check}><input type="checkbox" checked={d.activo} onChange={e => set({ activo: e.target.checked })} /> <span>Trabaja con nosotros</span></label>
        </div>
      </details>
    </Modal>
  );
}
