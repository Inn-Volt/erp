'use client';

/**
 * Registrar (o corregir) un pago de la empresa: sueldos, bonos, Previred, F29, gastos fijos, retiros y
 * aportes de los socios. El monto parte en lo que se esperaba; si se paga menos, se elige si el resto queda
 * por pagar. Un gasto fijo con factura se ingresa en Compras (para recuperar su IVA) y aquí queda enlazado.
 */

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Loader2, Trash2 } from 'lucide-react';
import { confirmar } from '@/components/Dialogos';
import NumeroInput from '@/components/NumeroInput';
import { Modal } from '@/components/cotizador/ui';
import { NOMBRE_TIPO, type DatosFinanzas, type MesFinanzas, type Movimiento, type TipoMov } from '@/lib/finanzas';
import { mesDe, nombreMes } from '@/lib/meses';
import { pesos } from '@/lib/pesos';
import { finanzasService } from '@/services/finanzas';
import { useToast } from '@/hooks/useToast';
import s from './finanzas.module.css';

const TIPOS: TipoMov[] = ['sueldo', 'previred', 'impuesto', 'gasto_fijo', 'bono', 'otro', 'retiro', 'aporte', 'renta'];
/** Lo que se puede cerrar sin plata. */
const SIN_PAGO: Partial<Record<TipoMov, string>> = { sueldo: 'No va este mes', previred: 'No va este mes', gasto_fijo: 'No va este mes', impuesto: 'Declarado sin pago' };

export default function RegistrarPago({ datos, meses, mes, mov, inicial, onCerrar, onListo }: {
  datos: DatosFinanzas; meses: MesFinanzas[]; mes: string;
  /** El que se corrige (o el plan que se cumplió). */
  mov?: Movimiento;
  inicial?: { tipo: TipoMov; concepto: string | null; trabajador_id: string | null; monto: number };
  onCerrar: () => void; onListo: () => void;
}) {
  const router = useRouter();
  const { success, error: toastError } = useToast();
  const partida = mov ?? inicial;
  const cumplido = mov?.estado === 'previsto';
  const [tipo, setTipo] = useState<TipoMov>(partida?.tipo ?? 'sueldo');
  const [persona, setPersona] = useState(partida?.trabajador_id ?? '');
  const [concepto, setConcepto] = useState(partida?.concepto ?? '');
  const [periodo, setPeriodo] = useState(cumplido ? mesDe(datos.hoy) : mov ? mesDe(mov.periodo) : mes);
  const [fecha, setFecha] = useState((!cumplido && mov?.fecha) || datos.hoy);
  const [monto, setMonto] = useState(partida?.monto ?? 0);
  const [resto, setResto] = useState(mov ? !mov.completo : false);
  const [nota, setNota] = useState(mov?.nota ?? '');
  /** Gasto fijo: '' = se anota aquí · 'nueva' = tiene factura · el id de una compra ya ingresada. */
  const [compra, setCompra] = useState('');
  const [guardando, setGuardando] = useState(false);

  const conPersona = tipo === 'sueldo' || tipo === 'bono', deSocio = tipo === 'retiro' || tipo === 'aporte';
  const personas = datos.personas.filter(p => p.activa || p.id === persona);
  /** Lo que falta pagar de eso en ese mes. */
  const falta = (t: TipoMov, quien: string, que: string, m: string) => meses.find(x => x.mes === m)?.filas.find(f =>
    f.pagar?.tipo === t && (t !== 'sueldo' || f.pagar.trabajador_id === quien) && (t !== 'gasto_fijo' || f.pagar.concepto === que))?.total;
  const esperado = mov && !cumplido ? undefined : falta(tipo, persona, concepto, periodo);
  const antesDeLosFijos = periodo < datos.ajustes.fijosDesde;
  const yaPagado = !mov && !antesDeLosFijos && esperado === undefined && (tipo === 'previred' || tipo === 'impuesto' || (tipo === 'sueldo' && !!persona) || (tipo === 'gasto_fijo' && !!concepto));

  /** Cambiar qué se paga (o de qué mes) trae lo que falta de eso. */
  const cambiar = (c: { tipo?: TipoMov; persona?: string; concepto?: string; periodo?: string }) => {
    const t = c.tipo ?? tipo, q = c.persona ?? (c.tipo ? '' : persona), k = c.concepto ?? (c.tipo ? '' : concepto), m = c.periodo ?? periodo;
    setTipo(t); setPersona(q); setConcepto(k); setPeriodo(m); setCompra('');
    // Antes de que partan los gastos fijos no se espera ninguno: el que se registre viene con su monto de siempre.
    if (!mov) setMonto(falta(t, q, k, m) ?? (t === 'gasto_fijo' && m < datos.ajustes.fijosDesde ? datos.fijos.find(f => f.nombre === k)?.monto ?? 0 : 0));
  };

  const guardar = async (valor = monto) => {
    if (tipo === 'gasto_fijo' && compra === 'nueva') {
      router.push(`/compras?fijo=${encodeURIComponent(concepto)}&mes=${periodo}&monto=${Math.round(monto)}`);
      return;
    }
    const enlazada = datos.compras.find(c => c.id === compra);
    const parcial = resto && valor > 0 && (esperado === undefined || valor < esperado);
    setGuardando(true);
    try {
      await finanzasService.guardar({
        tipo, estado: 'hecho', periodo: `${periodo}-01`, fecha, monto: Math.round(enlazada?.total ?? valor), con_iva: false,
        completo: !parcial, concepto: conPersona ? null : concepto.trim() || null,
        trabajador_id: conPersona ? persona || null : null, cotizacion_id: null, compra_id: enlazada?.id ?? mov?.compra_id ?? null, nota: nota.trim() || null,
      }, mov?.id);
      success(mov && !cumplido ? 'Pago corregido' : valor === 0 ? 'Listo: ya no queda por pagar' : `${NOMBRE_TIPO[tipo]}: ${pesos(enlazada?.total ?? valor)} registrado`);
      onListo();
    } catch (e) { toastError((e as { message?: string } | null)?.message || 'No se pudo guardar el pago'); }
    finally { setGuardando(false); }
  };
  const borrar = async () => {
    if (!mov || !(await confirmar({ mensaje: '¿Borrar este pago? Lo que corresponda vuelve a quedar por pagar.', aceptar: 'Borrar', peligro: true }))) return;
    try { await finanzasService.eliminar(mov.id); success('Pago borrado'); onListo(); }
    catch (e) { toastError((e as { message?: string } | null)?.message || 'No se pudo borrar'); }
  };

  const listo = (monto > 0 || !!compra || (!!mov && mov.monto === 0)) && (!conPersona || !!persona) && (conPersona || !['otro', 'retiro', 'aporte', 'gasto_fijo'].includes(tipo) || !!concepto.trim());
  const comprasDelMes = datos.compras.filter(c => c.signo > 0 && mesDe(c.fecha) === periodo && !datos.movimientos.some(m => m.compra_id === c.id));
  const cerrarSinPago = !mov && esperado !== undefined && SIN_PAGO[tipo];

  return (
    <Modal titulo={mov && !cumplido ? 'Corregir pago' : 'Registrar pago'} onCerrar={onCerrar} ancho={520} pie={<>
      {mov && !cumplido && <button className={`btn btn-ghost ${s.izquierda}`} onClick={borrar}><Trash2 size={14} /> Borrar</button>}
      {cerrarSinPago && <button className={`btn btn-ghost ${s.izquierda}`} disabled={guardando || (conPersona && !persona)} onClick={() => guardar(0)}>{cerrarSinPago}</button>}
      <button className="btn btn-ghost" onClick={onCerrar}>Cancelar</button>
      <button className="btn btn-primary" disabled={!listo || guardando} onClick={() => guardar()}>
        {guardando ? <Loader2 size={14} className="iv-spin" /> : <CheckCircle2 size={14} />} {compra === 'nueva' ? 'Ingresar la factura' : mov && !cumplido ? 'Guardar' : 'Registrar'}</button>
    </>}>
      <div className={s.campos}>
        <label className={s.campo}><span className="label-muted">¿Qué se pagó?</span>
          <select className="input" value={tipo} onChange={e => cambiar({ tipo: e.target.value as TipoMov })}>{TIPOS.map(t => <option key={t} value={t}>{NOMBRE_TIPO[t]}</option>)}</select></label>
        {conPersona && <label className={s.campo}><span className="label-muted">¿A quién?</span>
          <select className="input" value={persona} onChange={e => cambiar({ persona: e.target.value })}><option value="">Elegir</option>{personas.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>
          {!personas.length && <span className={s.ayuda}>Primero agrega a la persona en Mano de obra y costos.</span>}</label>}
        {tipo === 'gasto_fijo' && <label className={s.campo}><span className="label-muted">¿Cuál?</span>
          <select className="input" value={concepto} onChange={e => cambiar({ concepto: e.target.value })}><option value="">Elegir</option>
            {[...new Set([...datos.fijos.map(f => f.nombre), ...(concepto ? [concepto] : [])])].map(f => <option key={f}>{f}</option>)}</select>
          {!datos.fijos.length && <span className={s.ayuda}>La lista se llena en Mano de obra y costos → Gastos fijos.</span>}</label>}
        {(deSocio || tipo === 'otro') && <label className={s.campo}><span className="label-muted">{deSocio ? '¿Qué socio?' : '¿Qué fue?'}</span>
          <input className="input" list={deSocio ? 'socios' : undefined} value={concepto} maxLength={80} onChange={e => setConcepto(e.target.value)} placeholder={deSocio ? 'Nombre' : 'Ej.: patente municipal'} />
          {deSocio && <datalist id="socios">{personas.map(p => <option key={p.id} value={p.nombre} />)}</datalist>}</label>}
        <label className={s.campo}><span className="label-muted">{tipo === 'renta' ? 'Mes del pago' : 'Mes al que corresponde'}</span>
          <input className="input" type="month" value={periodo} min={datos.ajustes.desde} max={mesDe(datos.hoy)} onChange={e => e.target.value && cambiar({ periodo: e.target.value })} /></label>
        <label className={s.campo}><span className="label-muted">Fecha del pago</span>
          <input className="input" type="date" value={fecha} max={datos.hoy} onChange={e => setFecha(e.target.value)} /></label>
      </div>
      {tipo === 'gasto_fijo' && concepto && !mov && <label className={s.campo}><span className="label-muted">¿Con qué documento?</span>
        <select className="input" value={compra} onChange={e => setCompra(e.target.value)}>
          <option value="">Boleta o sin documento: se anota aquí</option><option value="nueva">Con factura: ingresarla en Compras</option>
          {comprasDelMes.length > 0 && <optgroup label="Ya está en Compras">{comprasDelMes.map(c => <option key={c.id} value={c.id}>{c.nombre} · {pesos(c.total)}</option>)}</optgroup>}
        </select>
        <span className={s.ayuda}>Con factura a nombre de InnVolt se recupera el IVA.</span></label>}
      {mov?.compra_id && <p className={s.nota}>Su factura está en <Link href="/compras">Compras</Link>: el monto se corrige ahí. Si lo borras aquí, solo se separa del gasto fijo.</p>}
      {!compra && !mov?.compra_id && <div className={s.campo}>
        <span className="label-muted">{tipo === 'sueldo' || tipo === 'bono' ? 'Monto líquido' : 'Monto'}</span>
        <NumeroInput className="input" prefijo="$" decimales={0} ariaLabel="Monto" value={monto} onChange={v => setMonto(Math.max(0, Math.round(v)))} />
        {esperado !== undefined && esperado > 0 && <span className={s.ayuda}>Se esperaban {pesos(esperado)}.{tipo === 'sueldo' ? ' Previred va aparte.' : tipo === 'previred' || tipo === 'impuesto' ? ' Pon lo que salió en la planilla.' : ''}</span>}
        {yaPagado && <span className={s.ayuda} style={{ color: 'var(--warning)' }}>En {nombreMes(periodo)} ya no queda nada por pagar de esto: si lo registras, se suma.</span>}
        {tipo === 'renta' && <span className={s.ayuda}>Sale de lo que se reservó el año anterior: solo la diferencia cambia lo que queda este mes.</span>}
      </div>}
      {!compra && esperado !== undefined && monto > 0 && monto < esperado && (
        <label className={s.check}><input type="checkbox" checked={resto} onChange={e => setResto(e.target.checked)} /> Los {pesos(esperado - monto)} que faltan se pagan después</label>
      )}
      <label className={s.campo}><span className="label-muted">Nota (opcional)</span>
        <input className="input" value={nota} maxLength={200} onChange={e => setNota(e.target.value)} /></label>
    </Modal>
  );
}
