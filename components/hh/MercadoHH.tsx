'use client';

/**
 * Mercado vs InnVolt (fase 35, hh.configurar): mis tarifas y horas de hoy, las recomendadas (se pueden
 * editar), el piso según costos y el mercado. Nada cambia hasta confirmar «Aplicar seleccionados», que
 * lo guarda todo o nada. El borrador queda en este navegador. En ancho, una tabla; en el celular, las
 * mismas filas como tarjetas.
 */

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Download, Loader2, RotateCcw } from 'lucide-react';
import NumeroInput from '@/components/NumeroInput';
import { confirmar } from '@/components/Dialogos';
import { useToast } from '@/hooks/useToast';
import { descargarExcel } from '@/lib/excel';
import { enUF, formatoHoras, formatoMonedaHH, tarifaHoyCLP, type Indicadores } from '@/lib/hh/calculo';
import { hoyEnChile } from '@/lib/hh/indicadores';
import type { ValoresTrabajo } from '@/lib/hh/mercado';
import {
  BORRADOR_VACIO, FILA_HORAS, armarPropuesta, cuantosMarcados, datosParaAplicar, errorPropuesta, hojasPropuesta, trasAplicar,
  type Borrador, type FilaCargo, type FilaTrabajo, type Propuesta,
} from '@/lib/hh/propuesta';
import { hhService, mensajeHH } from '@/services/hh';
import { formatCLP } from '@/utils';
import { AlertasTarifa, Campo, ChipMercado, ChipMultiplicador, ChipRentabilidad, Hoja, fechaCL, pctCL, type PropsPestana } from './comun';
import s from './hh.module.css';
import m from './MercadoHH.module.css';

const CLAVE = 'innvolt.hh.mercado.v1';
const SQL = 'supabase_fase35_tarifas_mercado.sql';
const NO_BAJES = 'No bajes el precio: reduce horas o alcance, o no tomes el trabajo.';

function leerBorrador(): Borrador {
  try { return { ...BORRADOR_VACIO, ...JSON.parse(localStorage.getItem(CLAVE) || '{}') }; } catch { return BORRADOR_VACIO; }
}

type Filtro = 'cambios' | 'piso' | 'sobre' | 'sinRef';
const FILTROS: [Filtro, string][] = [['cambios', 'Con cambios'], ['piso', 'Bajo el piso'], ['sobre', 'Sobre mercado'], ['sinRef', 'Sin referencia']];
const pasa = (f: FilaCargo | FilaTrabajo, filtro: Filtro) => {
  const e = 'estado' in f ? f.estado : f.despues;
  return filtro === 'cambios' ? f.cambia : filtro === 'piso' ? e.rentabilidad === 'pierde' || e.rentabilidad === 'bajo'
    : filtro === 'sobre' ? e.mercado === 'sobre' : e.mercado === null;
};

export default function MercadoHH({ cat, valores, onCambio }: PropsPestana) {
  const { success, error: toastError } = useToast();
  const [b, setB] = useState<Borrador>(leerBorrador);
  const [filtro, setFiltro] = useState<Filtro | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  useEffect(() => { try { localStorage.setItem(CLAVE, JSON.stringify(b)); } catch { /* sin almacenamiento: queda en memoria */ } }, [b]);

  const x = useMemo(() => armarPropuesta(cat, b, valores, hoyEnChile()), [cat, b, valores]);
  const filas = [...x.cargos, ...x.trabajos];
  const cambios = [...(x.horas.cambia ? [FILA_HORAS] : []), ...filas.filter(f => f.cambia).map(f => f.clave)];
  const marcados = cuantosMarcados(x);
  const error = errorPropuesta(x);
  const cargos = x.cargos.filter(f => !filtro || pasa(f, filtro));
  const trabajos = x.trabajos.filter(f => !filtro || pasa(f, filtro));
  const categorias = [...new Set(trabajos.map(f => f.categoria))];

  const marcar = (clave: string, si: boolean) => setB(v => ({ ...v, sinMarcar: si ? v.sinMarcar.filter(c => c !== clave) : [...v.sinMarcar, clave] }));
  const editarTrabajo = (f: FilaTrabajo, cambio: Partial<ValoresTrabajo>) => setB(v => ({ ...v, trabajos: { ...v.trabajos, [f.clave]: { ...f.nuevo, ...cambio } } }));
  const restaurar = async () => {
    if (await confirmar('¿Volver a los valores recomendados? Se pierde lo que editaste aquí; tus tarifas guardadas no cambian.')) setB(BORRADOR_VACIO);
  };
  const exportar = async () => {
    try { await descargarExcel(hojasPropuesta(x, valores), `tarifas-mercado-vs-innvolt-${hoyEnChile()}.xlsx`); }
    catch (e) { toastError(mensajeHH(e, 'No se pudo crear el Excel.')); }
  };
  const aplicar = async () => {
    try {
      await hhService.aplicarTarifas(datosParaAplicar(x));
      setB(v => trasAplicar(v, x));
      setConfirmando(false);
      success('Tarifas aplicadas. Los cálculos y las cotizaciones guardados no cambian.');
      await onCambio();
    } catch (e) { toastError(mensajeHH(e, 'No se pudo aplicar: no cambió nada.')); }
  };

  return (
    <div className={s.tarjetas}>
      <div className={`panel ${s.tarjeta}`}>
        <p className={s.ayuda}>
          Edita lo que quieras y aplica solo lo marcado: hasta entonces no cambia nada. Valores netos, sin IVA ni materiales.
          El <b>piso</b> cubre el sueldo, los costos y tu utilidad mínima ({pctCL(cat.parametros.utilidad_minima)}); bajo el <b>equilibrio</b> pierdes plata.
          El mercado es solo una referencia: no siempre incluye lo mismo.
        </p>
        <div className={m.horas}>
          <Casilla f={{ clave: FILA_HORAS, ...x.horas }} nombre="horas facturables" onMarcar={marcar} />
          <Campo etiqueta="Horas facturables al mes" ayuda={`Hoy: ${formatoHoras(x.horas.hoy)}. Son las que de verdad cobras: con menos horas, cada una tiene que valer más y suben todos los pisos.`}>
            <NumeroInput className="input" envoltura={{ width: 140 }} value={x.horas.nueva} min={0} max={744} decimales={1} sufijo="h"
              onChange={v => setB(y => ({ ...y, horas: v }))} ariaLabel="Horas facturables al mes" />
          </Campo>
        </div>
        {!cat.conTarifasMercado && (
          <p className={s.aviso}>Para aplicar, falta ejecutar el archivo {SQL} en Supabase → SQL Editor. Mientras tanto puedes revisar y editar.</p>
        )}
        {x.faltan.length > 0 && <p className={s.aviso}>No están en tu catálogo activo, así que se saltan: {x.faltan.join(' · ')}.</p>}
      </div>

      <div className={`panel ${s.barraHerramientas} ${m.barra}`}>
        <div className={`${s.chips} ${s.chipsEnvueltas}`} role="group" aria-label="Filtros">
          {FILTROS.map(([v, texto]) => (
            <button key={v} type="button" className={s.chip} aria-pressed={filtro === v} onClick={() => setFiltro(filtro === v ? null : v)}>
              {texto} ({filas.filter(f => pasa(f, v)).length})
            </button>
          ))}
        </div>
        <div className={m.acciones}>
          <button className="btn btn-ghost btn-sm" disabled={!cambios.length} onClick={() => setB(v => ({ ...v, sinMarcar: marcados ? cambios : [] }))}>
            {marcados ? 'Desmarcar todo' : 'Marcar todo'}
          </button>
          <button className="btn btn-ghost btn-sm" onClick={restaurar}><RotateCcw size={13} /> Restaurar recomendados</button>
          <button className="btn btn-ghost btn-sm" onClick={exportar}><Download size={13} /> Exportar a Excel</button>
          <button className="btn btn-primary btn-sm" disabled={!marcados || !!error || !cat.conTarifasMercado} onClick={() => setConfirmando(true)}>
            <Check size={13} /> Aplicar seleccionados ({marcados})
          </button>
        </div>
        {error && <p className={s.ayuda} style={{ flexBasis: '100%', color: 'var(--danger)' }}>{error}</p>}
      </div>

      {cargos.length > 0 && (
        <section className={`panel-y ${m.tabla}`} aria-label="Cargos">
          <p className={`section-label ${m.titulo}`}>Cargos · tarifa por hora</p>
          <div className={`${m.cabeza} ${m.cargo}`} aria-hidden><span /><span>Cargo</span><span>Hoy</span><span>Nueva</span><span>Piso</span><span>Mercado</span><span>Estado</span></div>
          {cargos.map(f => <FilaDeCargo key={f.clave} f={f} ind={valores} onMarcar={marcar} hoy={tarifaHoyCLP(f.cargo.tarifa_base, f.cargo.moneda_base, valores, cat.parametros)}
            onTarifa={v => setB(y => ({ ...y, cargos: { ...y.cargos, [f.clave]: v } }))} />)}
        </section>
      )}

      {x.propias.length > 0 && !filtro && (
        <section className={`panel ${s.tarjeta}`}>
          <p className="section-label" style={{ margin: 0 }}>Personas con tarifa propia</p>
          <p className={s.ayuda}>Mandan sobre la tarifa del cargo y esta pantalla no las cambia: se editan en Equipo.</p>
          {x.propias.map(p => (
            <div key={p.clave} className={s.subtarjeta}>
              <span className={s.tarjetaTitulo}><b>{p.persona}</b><small>{p.cargo}</small></span>
              <AlertasTarifa e={p.estado} />
              <span className={s.precio}><b>{formatCLP(p.estado.clp)}/h</b><small>{formatoMonedaHH(p.estado.tarifaBase, p.estado.moneda)}</small></span>
            </div>
          ))}
        </section>
      )}

      {categorias.map(c => (
        <section key={c} className={`panel-y ${m.tabla}`} aria-label={c}>
          <p className={`section-label ${m.titulo}`}>{c}</p>
          <div className={`${m.cabeza} ${m.trabajo}`} aria-hidden>
            <span /><span>Trabajo</span><span>Horas</span><span>Ayudante</span><span>Precio</span><span>Piso</span><span>Utilidad</span><span>Mercado (mín. y máx.)</span><span>Estado</span>
          </div>
          {trabajos.filter(f => f.categoria === c).map(f => <FilaDeTrabajo key={f.clave} f={f} onMarcar={marcar} onEditar={v => editarTrabajo(f, v)} />)}
        </section>
      ))}
      {!cargos.length && !trabajos.length && <div className={`panel ${s.vacio}`}>Nada con ese filtro.</div>}

      {confirmando && <Confirmar x={x} ind={valores} onCerrar={() => setConfirmando(false)} onAplicar={aplicar} />}
    </div>
  );
}

function Casilla({ f, nombre, onMarcar }: { f: { clave: string; cambia: boolean; marcada: boolean }; nombre: string; onMarcar: (clave: string, si: boolean) => void }) {
  return (
    <label className={m.casilla} title={f.cambia ? undefined : 'Sin cambios'}>
      <input type="checkbox" checked={f.marcada} disabled={!f.cambia} onChange={e => onMarcar(f.clave, e.target.checked)} aria-label={`Aplicar ${nombre}`} />
    </label>
  );
}

/** Un dato de la fila: en la tabla va solo; en la tarjeta del celular, con su nombre arriba. */
function Dato({ nombre, children, nota }: { nombre: string; children: React.ReactNode; nota?: React.ReactNode }) {
  return <div className={m.dato}><span className={m.nombre}>{nombre}</span>{children}{nota && <small>{nota}</small>}</div>;
}

function FilaDeCargo({ f, ind, hoy, onMarcar, onTarifa }: {
  f: FilaCargo; ind: Indicadores; hoy: number; onMarcar: (clave: string, si: boolean) => void; onTarifa: (v: number) => void;
}) {
  const c = f.cargo, e = f.estado;
  const valor = c.moneda_base === 'UF' ? ind.uf : ind.usd;
  const rango = c.mercado_min === null && c.mercado_max === null ? 'Sin referencia'
    : [c.mercado_min, c.mercado_max].filter(v => v !== null).map(v => formatCLP(Math.round(v * valor))).join(' – ');
  // En software se compara el trabajo, no la hora (se cobra con multiplicador).
  const mercadoBajoPiso = c.moneda_base === 'UF' && e.piso !== null && c.mercado_max !== null && c.mercado_max * valor < e.piso;
  return (
    <div className={`${m.fila} ${m.cargo}`}>
      <Casilla f={f} nombre={c.nombre} onMarcar={onMarcar} />
      <div className={m.quien}><b>{c.nombre}</b></div>
      <Dato nombre="Hoy" nota={formatoMonedaHH(c.tarifa_base, c.moneda_base)}>{formatCLP(hoy)}</Dato>
      <Dato nombre="Nueva" nota={`${formatCLP(e.clp)}/h`}>
        <NumeroInput className="input input-sm" value={f.nueva} min={0} decimales={c.moneda_base === 'UF' ? 4 : 2} sufijo={c.moneda_base} onChange={onTarifa} ariaLabel={`Tarifa nueva de ${c.nombre}`} />
      </Dato>
      <Dato nombre="Piso" nota={e.equilibrio !== null && `Equilibrio ${formatCLP(Math.round(e.equilibrio))}`}>{e.piso === null ? 'Sin sueldo de mercado' : formatCLP(e.piso)}</Dato>
      <Dato nombre="Mercado">{rango}</Dato>
      <div className={m.estado}>
        {e.multiplicadorMinimo ? <ChipMultiplicador m={e.multiplicadorMinimo} /> : e.rentabilidad && <ChipRentabilidad r={e.rentabilidad} />}
        <ChipMercado m={e.mercado} />
        {mercadoBajoPiso && <small>{NO_BAJES}</small>}
      </div>
    </div>
  );
}

function FilaDeTrabajo({ f, onMarcar, onEditar }: { f: FilaTrabajo; onMarcar: (clave: string, si: boolean) => void; onEditar: (v: Partial<ValoresTrabajo>) => void }) {
  const e = f.despues;
  const antes = (v: number | undefined) => (v === undefined ? 'Nuevo' : `Hoy ${formatoHoras(v)}`);
  return (
    <div className={`${m.fila} ${m.trabajo}`}>
      <Casilla f={f} nombre={f.nombre} onMarcar={onMarcar} />
      <div className={m.quien}>
        <b>{f.nombre}</b>
        <small>{f.trabajo ? '' : 'Se crea al aplicar · '}por {f.unidad} · {f.cargo.nombre}</small>
      </div>
      <Dato nombre="Horas" nota={antes(f.hoy?.hh)}>
        <NumeroInput className="input input-sm" value={f.nuevo.hh} min={0} sufijo="h" onChange={v => onEditar({ hh: v })} ariaLabel={`Horas de ${f.nombre}`} />
      </Dato>
      <Dato nombre="Ayudante" nota={antes(f.hoy?.hhApoyo)}>
        <NumeroInput className="input input-sm" value={f.nuevo.hhApoyo} min={0} mostrarCero sufijo="h" disabled={!f.apoyo} onChange={v => onEditar({ hhApoyo: v })} ariaLabel={`Horas del ayudante en ${f.nombre}`} />
      </Dato>
      <Dato nombre="Precio" nota={f.antes ? `Hoy ${formatCLP(f.antes.precio)}` : 'Nuevo'}><b>{formatCLP(e.precio)}</b></Dato>
      <Dato nombre="Piso" nota={e.equilibrio !== null && `Equilibrio ${formatCLP(e.equilibrio)}`}>{e.piso === null ? '—' : formatCLP(e.piso)}</Dato>
      <Dato nombre="Utilidad">{e.utilidad === null ? '—' : pctCL(e.utilidad)}</Dato>
      <div className={`${m.dato} ${m.mercado}`}>
        <span className={m.nombre}>Mercado (mín. y máx.)</span>
        <div className={m.rango}>
          <NumeroInput className="input input-sm" value={f.nuevo.mercadoMin} min={0} decimales={0} prefijo="$" placeholder="mín." onChange={v => onEditar({ mercadoMin: v || null })} onVacio={() => onEditar({ mercadoMin: null })} ariaLabel={`Mínimo de mercado de ${f.nombre}`} />
          <NumeroInput className="input input-sm" value={f.nuevo.mercadoMax} min={0} decimales={0} prefijo="$" placeholder="máx." onChange={v => onEditar({ mercadoMax: v || null })} onVacio={() => onEditar({ mercadoMax: null })} ariaLabel={`Máximo de mercado de ${f.nombre}`} />
        </div>
        {f.fuente && <small>{f.fuente}{f.fecha ? ` (consultado el ${fechaCL(f.fecha)})` : ''}</small>}
      </div>
      <div className={m.estado}>
        {e.rentabilidad && <ChipRentabilidad r={e.rentabilidad} />}
        <ChipMercado m={e.mercado} />
        {e.mercadoBajoPiso && <small>{NO_BAJES}</small>}
      </div>
    </div>
  );
}

/** El resumen «antes → después» de lo marcado. Si algo queda bajo el equilibrio, pide confirmarlo aparte. */
function Confirmar({ x, ind, onCerrar, onAplicar }: { x: Propuesta; ind: Indicadores; onCerrar: () => void; onAplicar: () => Promise<void> }) {
  const [acepta, setAcepta] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const horas = (v: ValoresTrabajo) => `${formatoHoras(v.hh)}${v.hhApoyo ? ` + ${formatoHoras(v.hhApoyo)}` : ''} h`;
  const cargos = x.cargos.filter(f => f.marcada), trabajos = x.trabajos.filter(f => f.marcada);
  return (
    <Hoja titulo="Antes de aplicar" onCerrar={onCerrar} ancho={680} pie={<>
      <span style={{ flex: 1 }} />
      <button className="btn btn-ghost" onClick={onCerrar}>Cancelar</button>
      <button className="btn btn-primary" disabled={ocupado || (x.pierden.length > 0 && !acepta)} onClick={async () => { setOcupado(true); await onAplicar(); setOcupado(false); }}>
        {ocupado ? <Loader2 size={15} className="iv-spin" /> : <Check size={15} />} Aplicar
      </button>
    </>}>
      <p className={s.ayuda}>Los cálculos y las cotizaciones guardados no cambian: esto vale para lo que hagas desde ahora.</p>
      {x.pierden.length > 0 && (
        <label className={m.perdida}>
          <input type="checkbox" checked={acepta} onChange={e => setAcepta(e.target.checked)} />
          <span><b>Quedan bajo el equilibrio y pierdes plata:</b> {x.pierden.join(' · ')}. Entiendo y quiero aplicar igual.</span>
        </label>
      )}
      <div className={m.resumen}>
        {x.horas.marcada && <Cambio nombre="Horas facturables al mes" antes={formatoHoras(x.horas.hoy)} despues={formatoHoras(x.horas.nueva)} />}
        {cargos.map(f => <Cambio key={f.clave} nombre={f.cargo.nombre} antes={formatoMonedaHH(f.cargo.tarifa_base, f.cargo.moneda_base)}
          despues={formatoMonedaHH(f.nueva, f.cargo.moneda_base)} nota={`${formatCLP(f.estado.clp)}/h · ${formatoMonedaHH(enUF(f.estado.clp, ind.uf), 'UF')}`} />)}
        {trabajos.map(f => <Cambio key={f.clave} nombre={f.nombre} antes={f.antes ? formatCLP(f.antes.precio) : 'No existe'} despues={formatCLP(f.despues.precio)}
          nota={f.hoy && horas(f.hoy) !== horas(f.nuevo) ? `${horas(f.hoy)} → ${horas(f.nuevo)}` : f.antes?.precio === f.despues.precio ? 'Solo cambia el rango de mercado' : horas(f.nuevo)} />)}
      </div>
    </Hoja>
  );
}

function Cambio({ nombre, antes, despues, nota }: { nombre: string; antes: string; despues: string; nota?: string }) {
  return (
    <div>
      <span>{nombre}{nota && <small>{nota}</small>}</span>
      <span className={m.cifras}>{antes} <ArrowRight size={12} aria-label="pasa a" /> <b>{despues}</b></span>
    </div>
  );
}
