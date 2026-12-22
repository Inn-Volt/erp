'use client';

/**
 * Calculadora de sueldo chilena (fase 32): desde el sueldo base, el sueldo mínimo o el líquido que
 * se quiere pagar, la liquidación completa (gratificación, AFP, salud, cesantía, impuesto único,
 * no imponibles) y lo que cuesta a la empresa al mes, al día y por hora. Las cuentas están en
 * lib/remuneraciones.ts; aquí solo se ingresan y se muestran. La usan la ficha del interno y la
 * calculadora suelta de Mano de obra.
 */

import { useMemo } from 'react';
import NumeroInput from '@/components/NumeroInput';
import {
  diasEfectivos, liquidar, pesos2, type Contrato, type EntradaRemuneracion, type Gratificacion, type ParametrosRemuneraciones,
} from '@/lib/remuneraciones';
import { formatCLP } from '@/utils';
import s from './CalculadoraSueldo.module.css';

export interface JornadaCalculo { dias_mes: number; horas_dia: number; otros_dia: number; descuenta_vacaciones: boolean }

const pct = (v: number) => `${v.toLocaleString('es-CL', { maximumFractionDigits: 2 })} %`;
const num = (v: number) => v.toLocaleString('es-CL', { maximumFractionDigits: 2 });
/** Jornada ordinaria máxima desde el 26 de abril de 2026 (Ley 21.561: 42 h; 40 h desde abril de 2028). */
const HORAS_SEMANA_MAX = 42;

const CONTRATOS: { v: Contrato; t: string }[] = [
  { v: 'indefinido', t: 'Indefinido' }, { v: 'plazo_fijo', t: 'Plazo fijo u obra' }, { v: 'indefinido_11', t: 'Indefinido, 11 años o más' },
];

function Fila({ t, v, titulo, clase }: { t: React.ReactNode; v: React.ReactNode; titulo?: string; clase?: string }) {
  return <div className={`${s.fila} ${clase || ''}`} title={titulo}><span>{t}</span><span>{v}</span></div>;
}

export default function CalculadoraSueldo({ entrada: e, onEntrada, p, jornada: j, onJornada, onValoresLegales }: {
  entrada: EntradaRemuneracion; onEntrada: (e: EntradaRemuneracion) => void;
  p: ParametrosRemuneraciones;
  jornada: JornadaCalculo; onJornada: (j: Partial<JornadaCalculo>) => void;
  /** Abre «Valores legales» (si quien mira puede cambiarlos). */
  onValoresLegales?: () => void;
}) {
  const set = (x: Partial<EntradaRemuneracion>) => onEntrada({ ...e, ...x });
  const l = useMemo(() => liquidar(e, p), [e, p]);
  const dias = diasEfectivos(j.dias_mes, j.descuenta_vacaciones);
  const dia = Math.round(l.costo_empresa_mes / dias + (Number(j.otros_dia) || 0));
  const hora = Math.round(dia / (Number(j.horas_dia) || 1));
  const horasSemana = (Number(j.horas_dia) || 0) * 5;
  const mutual = e.mutual_pct ?? p.mutual_pct;

  return (
    <div className={s.caja}>
      <div className={s.grilla}>
        <div className={s.entradas}>
          {/* Sueldo */}
          <div className={s.grupo}>
            <p className={s.titulo}>Sueldo</p>
            <div className={s.modos} role="group" aria-label="Desde dónde se calcula">
              <button type="button" className={`btn btn-sm ${e.modo !== 'liquido' ? s.modoActivo : s.modo}`} aria-pressed={e.modo !== 'liquido'}
                onClick={() => set({ modo: e.modo === 'minimo' ? 'minimo' : 'base' })}>Desde el sueldo base</button>
              <button type="button" className={`btn btn-sm ${e.modo === 'liquido' ? s.modoActivo : s.modo}`} aria-pressed={e.modo === 'liquido'}
                onClick={() => set({ modo: 'liquido', liquido_objetivo: e.liquido_objetivo || l.liquido })}>Desde el líquido</button>
              <label className={s.check} style={{ marginLeft: 6 }}>
                <input type="checkbox" checked={e.modo === 'minimo'}
                  onChange={ev => set(ev.target.checked ? { modo: 'minimo' } : { modo: 'base', sueldo_base: p.sueldo_minimo })} />
                Sueldo mínimo ({formatCLP(p.sueldo_minimo)})
              </label>
            </div>
            {e.modo === 'liquido' ? (
              <div className={s.ancho}><label className={`label-muted ${s.lbl}`} title="Lo que recibe al mes antes de colación, movilización y otros descuentos: la calculadora busca el sueldo base que lo da">Líquido que quieres que reciba</label>
                <NumeroInput className="input" prefijo="$" value={e.liquido_objetivo} onChange={v => set({ liquido_objetivo: v ?? 0 })} onVacio={() => set({ liquido_objetivo: 0 })} ariaLabel="Líquido que quieres que reciba" />
                <p className={s.nota} style={{ marginTop: 4 }}>Sin colación ni movilización. Da un sueldo base de <b>{formatCLP(l.sueldo_base)}</b>.</p></div>
            ) : (
              <div><label className={`label-muted ${s.lbl}`}>Sueldo base</label>
                <NumeroInput className="input" prefijo="$" value={e.modo === 'minimo' ? p.sueldo_minimo : e.sueldo_base} disabled={e.modo === 'minimo'}
                  onChange={v => set({ sueldo_base: v ?? 0 })} onVacio={() => set({ sueldo_base: 0 })} ariaLabel="Sueldo base" /></div>
            )}
            <div><label className={`label-muted ${s.lbl}`} title={`Art. 50 del Código del Trabajo: 25 % de lo imponible del mes, con tope de ${formatCLP(l.tope_gratificacion)} al mes (4,75 sueldos mínimos al año)`}>Gratificación</label>
              <select aria-label="Gratificación" className="input" value={e.gratificacion} onChange={ev => set({ gratificacion: ev.target.value as Gratificacion })}>
                <option value="legal">Legal 25 %</option>
                <option value="fija">Monto fijo</option>
                <option value="ninguna">Sin gratificación</option>
              </select></div>
            {e.gratificacion === 'fija' && (
              <div><label className={`label-muted ${s.lbl}`}>Gratificación al mes</label>
                <NumeroInput className="input" prefijo="$" value={e.gratificacion_monto} onChange={v => set({ gratificacion_monto: v ?? 0 })} onVacio={() => set({ gratificacion_monto: 0 })} ariaLabel="Gratificación al mes" /></div>
            )}
            <div><label className={`label-muted ${s.lbl}`} title="Bonos, comisiones u horas extra fijas del mes: pagan imposiciones">Bonos imponibles</label>
              <NumeroInput className="input" prefijo="$" value={e.bonos_imponibles} onChange={v => set({ bonos_imponibles: v ?? 0 })} onVacio={() => set({ bonos_imponibles: 0 })} ariaLabel="Bonos imponibles" /></div>
          </div>

          {/* Previsión */}
          <div className={s.grupo}>
            <p className={s.titulo}>Previsión y salud</p>
            <div><label className={`label-muted ${s.lbl}`} title="10 % para su cuenta + la comisión de la AFP">AFP</label>
              <select aria-label="AFP" className="input" value={e.afp} onChange={ev => set({ afp: ev.target.value })}>
                {p.afps.map(a => <option key={a.nombre} value={a.nombre}>{a.nombre} · {pct(a.tasa)}</option>)}
                {!p.afps.some(a => a.nombre === e.afp) && <option value={e.afp}>{e.afp}</option>}
              </select></div>
            <div><label className={`label-muted ${s.lbl}`}>Salud</label>
              <select aria-label="Salud" className="input" value={e.salud} onChange={ev => set({ salud: ev.target.value as 'fonasa' | 'isapre' })}>
                <option value="fonasa">Fonasa · {pct(p.fonasa_pct)}</option>
                <option value="isapre">Isapre</option>
              </select></div>
            {e.salud === 'isapre' && (
              <div><label className={`label-muted ${s.lbl}`} title="El valor del plan pactado. Se paga como mínimo el 7 %; lo que pasa del 7 % es el adicional">Plan Isapre (UF)</label>
                <NumeroInput className="input" sufijo="UF" decimales={3} value={e.plan_isapre_uf} onChange={v => set({ plan_isapre_uf: v ?? 0 })} onVacio={() => set({ plan_isapre_uf: 0 })} ariaLabel="Plan Isapre en UF" /></div>
            )}
            <div><label className={`label-muted ${s.lbl}`} title="Define el seguro de cesantía: indefinido 0,6 % trabajador + 2,4 % empleador; plazo fijo 3 % solo empleador; 11 años o más 0,8 % solo empleador">Contrato</label>
              <select aria-label="Contrato" className="input" value={e.contrato} onChange={ev => set({ contrato: ev.target.value as Contrato })}>
                {CONTRATOS.map(c => <option key={c.v} value={c.v}>{c.t}</option>)}
              </select></div>
          </div>

          {/* No imponibles */}
          <div className={s.grupo}>
            <p className={s.titulo}>No imponibles y otros descuentos</p>
            <div><label className={`label-muted ${s.lbl}`} title="No paga imposiciones ni impuesto">Colación al mes</label>
              <NumeroInput className="input" prefijo="$" value={e.colacion} onChange={v => set({ colacion: v ?? 0 })} onVacio={() => set({ colacion: 0 })} ariaLabel="Colación al mes" /></div>
            <div><label className={`label-muted ${s.lbl}`} title="No paga imposiciones ni impuesto">Movilización al mes</label>
              <NumeroInput className="input" prefijo="$" value={e.movilizacion} onChange={v => set({ movilizacion: v ?? 0 })} onVacio={() => set({ movilizacion: 0 })} ariaLabel="Movilización al mes" /></div>
            <div><label className={`label-muted ${s.lbl}`} title="Asignación familiar: la paga el Estado (se descuenta de las cotizaciones), así que no es costo de la empresa">Cargas familiares</label>
              <NumeroInput className="input" decimales={0} value={e.cargas} onChange={v => set({ cargas: v ?? 0 })} onVacio={() => set({ cargas: 0 })} max={20} ariaLabel="Cargas familiares" /></div>
            <div><label className={`label-muted ${s.lbl}`} title="Anticipos, préstamos, APV, cuotas sindicales: bajan lo que se deposita, no el costo">Otros descuentos</label>
              <NumeroInput className="input" prefijo="$" value={e.otros_descuentos} onChange={v => set({ otros_descuentos: v ?? 0 })} onVacio={() => set({ otros_descuentos: 0 })} ariaLabel="Otros descuentos" /></div>
          </div>

          {/* Costo */}
          <div className={s.grupo}>
            <p className={s.titulo}>Jornada y costo para la empresa</p>
            <div><label className={`label-muted ${s.lbl}`}>Días trabajados al mes</label>
              <NumeroInput className="input" value={j.dias_mes} onChange={v => onJornada({ dias_mes: v ?? 0 })} min={1} max={31} ariaLabel="Días trabajados al mes" /></div>
            <div><label className={`label-muted ${s.lbl}`}>Horas de la jornada</label>
              <NumeroInput className="input" sufijo="h" value={j.horas_dia} onChange={v => onJornada({ horas_dia: v ?? 0 })} min={1} max={24} ariaLabel="Horas de la jornada" /></div>
            <div><label className={`label-muted ${s.lbl}`} title={`Ley 16.744: ${pct(p.mutual_pct)} básica + la cotización adicional de la actividad (te la dice tu mutual)`}>Mutual de seguridad</label>
              <NumeroInput className="input" sufijo="%" mostrarCero value={mutual} onChange={v => set({ mutual_pct: v ?? 0 })} max={10} ariaLabel="Mutual de seguridad" /></div>
            <div><label className={`label-muted ${s.lbl}`} title="Por cada día trabajado: EPP, herramientas, colaciones en terreno…">Otros por día</label>
              <NumeroInput className="input" prefijo="$" value={j.otros_dia} onChange={v => onJornada({ otros_dia: v ?? 0 })} onVacio={() => onJornada({ otros_dia: 0 })} ariaLabel="Otros por día" /></div>
            <label className={`${s.check} ${s.ancho}`}>
              <input type="checkbox" checked={j.descuenta_vacaciones} onChange={ev => onJornada({ descuenta_vacaciones: ev.target.checked })} />
              Descontar vacaciones: el costo se reparte en los días que de verdad trabaja (15 días hábiles al año, 1,25 al mes)
            </label>
            <label className={`${s.check} ${s.ancho}`}>
              <input type="checkbox" checked={e.provision_indemnizacion} onChange={ev => set({ provision_indemnizacion: ev.target.checked })} />
              Provisionar la indemnización por años de servicio (un sueldo por año, con tope de 90 UF)
            </label>
          </div>
        </div>

        {/* Liquidación */}
        <div className={s.recibo} aria-live="polite">
          <p className={s.seccion}>Haberes</p>
          <Fila t="Sueldo base" v={formatCLP(l.sueldo_base)} />
          {l.gratificacion > 0 && <Fila t={e.gratificacion === 'legal' ? (l.gratificacion === l.tope_gratificacion ? 'Gratificación legal (tope)' : 'Gratificación legal 25 %') : 'Gratificación'} v={formatCLP(l.gratificacion)} />}
          {l.bonos > 0 && <Fila t="Bonos imponibles" v={formatCLP(l.bonos)} />}
          <Fila t="Total imponible" v={formatCLP(l.imponible)} clase={s.subtotal} />
          {l.colacion > 0 && <Fila t="Colación" v={formatCLP(l.colacion)} />}
          {l.movilizacion > 0 && <Fila t="Movilización" v={formatCLP(l.movilizacion)} />}
          {l.asignacion_familiar > 0 && <Fila t={`Asignación familiar (${e.cargas})`} v={formatCLP(l.asignacion_familiar)} titulo="La paga el Estado: no es costo de la empresa" />}

          <p className={s.seccion}>Descuentos</p>
          <Fila t={`AFP ${l.afp_nombre} ${pct(l.afp_tasa)}`} v={formatCLP(l.afp)} />
          <Fila t={e.salud === 'isapre' ? `Isapre (${num(e.plan_isapre_uf)} UF)` : `Fonasa ${pct(p.fonasa_pct)}`} v={formatCLP(l.salud)}
            titulo={l.salud_adicional > 0 ? `7 % legal ${formatCLP(l.salud_legal)} + adicional ${formatCLP(l.salud_adicional)}` : undefined} />
          <Fila t={`Seguro de cesantía ${pct(l.cesantia_pct)}`} v={formatCLP(l.cesantia)} />
          <Fila t="Impuesto único" v={l.impuesto ? formatCLP(l.impuesto) : '$0 (exento)'}
            titulo={`Sobre ${formatCLP(l.base_tributable)}: lo imponible menos AFP, salud (7 %) y cesantía. Exento hasta 13,5 UTM (${formatCLP(Math.round(13.5 * p.utm))})`} />
          {l.otros_descuentos > 0 && <Fila t="Otros descuentos" v={formatCLP(l.otros_descuentos)} />}
          <Fila t="Total descuentos" v={formatCLP(l.descuentos_legales + l.otros_descuentos)} clase={s.subtotal} />

          <div className={s.destacado}><span>Líquido a pago</span><b>{formatCLP(l.liquido_a_pago)}</b></div>
          {l.no_imponible > 0 && <p className={s.nota}>Sin colación ni movilización: {formatCLP(l.liquido)}</p>}

          <p className={s.seccion}>Costo para la empresa</p>
          <Fila t="Imponible + colación y movilización" v={formatCLP(l.imponible + l.colacion + l.movilizacion)} />
          <Fila t={`Cotización del empleador ${pct(p.cotizacion_empleador_pct)}`} v={formatCLP(l.cotizacion_empleador)}
            titulo="Reforma de pensiones (Ley 21.735): incluye el seguro de invalidez y sobrevivencia (SIS)" />
          <Fila t={`Seguro de cesantía ${pct(l.cesantia_empleador_pct)}`} v={formatCLP(l.cesantia_empleador)} />
          <Fila t={`Mutual ${pct(l.mutual_pct)}`} v={formatCLP(l.mutual)} />
          {l.provision_indemnizacion > 0 && <Fila t="Indemnización (provisión)" v={formatCLP(l.provision_indemnizacion)} />}
          <div className={s.destacado}><span>Costo al mes</span><b>{formatCLP(l.costo_empresa_mes)}</b></div>
          <div className={s.costoDia}>
            <div><small>Un día ({num(dias)} días)</small><b>{formatCLP(dia)}</b></div>
            <div><small>Una hora ({num(Number(j.horas_dia) || 0)} h)</small><b>{formatCLP(hora)}</b></div>
          </div>

          {l.bajo_minimo && <p className={s.aviso}>El sueldo base es menor que el sueldo mínimo ({formatCLP(p.sueldo_minimo)}): solo se puede con jornada parcial.</p>}
          {l.sobre_tope && <p className={s.aviso}>Pasa del tope imponible de {num(p.tope_imponible_uf)} UF ({formatCLP(l.tope_imponible)}): AFP, salud y aportes se calculan hasta ahí.</p>}
          {horasSemana > HORAS_SEMANA_MAX && <p className={s.aviso}>{num(j.horas_dia)} h al día son {num(horasSemana)} h a la semana con 5 días: desde abril de 2026 la jornada máxima es de {HORAS_SEMANA_MAX} h semanales.</p>}
          <p className={s.pie}>
            Valores de {p.vigencia}: UF {pesos2(p.uf)} · UTM {formatCLP(p.utm)} · sueldo mínimo {formatCLP(p.sueldo_minimo)}.
            {onValoresLegales && <> <button type="button" className="btn btn-ghost btn-xs" onClick={onValoresLegales}>Cambiar</button></>}
          </p>
        </div>
      </div>
    </div>
  );
}
