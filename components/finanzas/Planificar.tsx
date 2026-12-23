'use client';

/**
 * Anotar algo que todavía no pasa (un ingreso que viene, una compra que se está pensando, un pago) y ver
 * antes de decidir cómo quedaría el mes: el IVA, lo que se guarda para el SII y lo que queda.
 */

import { useMemo, useState } from 'react';
import { CalendarPlus, Loader2, Trash2 } from 'lucide-react';
import { confirmar } from '@/components/Dialogos';
import NumeroInput from '@/components/NumeroInput';
import { Segmentos } from '@/components/Piezas';
import { Modal } from '@/components/cotizador/ui';
import { conFactura, mesesFinanzas, NOMBRE_TIPO, type Movimiento, type MovimientoNuevo, type TipoMov } from '@/lib/finanzas';
import { finDeMes, mesDe, nombreMes } from '@/lib/meses';
import { pesos } from '@/lib/pesos';
import { finanzasService, type CargaFinanzas } from '@/services/finanzas';
import { useToast } from '@/hooks/useToast';
import s from './finanzas.module.css';

type Que = 'venta' | 'compra' | 'otro';
const OTROS: TipoMov[] = ['otro', 'bono', 'retiro', 'aporte'];

export default function Planificar({ carga, mes, mov, onCerrar, onListo }: { carga: CargaFinanzas; mes: string; mov?: Movimiento; onCerrar: () => void; onListo: () => void }) {
  const { datos, trabajos } = carga;
  const { success, error: toastError } = useToast();
  const [que, setQue] = useState<Que>(mov ? (mov.tipo === 'venta' || mov.tipo === 'compra' ? mov.tipo : 'otro') : 'venta');
  const [otro, setOtro] = useState<TipoMov>(mov && OTROS.includes(mov.tipo) ? mov.tipo : 'otro');
  const [trabajo, setTrabajo] = useState(mov?.cotizacion_id ?? '');
  const [persona, setPersona] = useState(mov?.trabajador_id ?? '');
  const [concepto, setConcepto] = useState(mov?.concepto ?? '');
  const [monto, setMonto] = useState(mov?.monto ?? 0);
  const [conIva, setConIva] = useState(mov?.con_iva ?? true);
  const [fecha, setFecha] = useState(mov?.fecha ?? (mes > mesDe(datos.hoy) ? `${mes}-01` : finDeMes(mesDe(datos.hoy))));
  const [guardando, setGuardando] = useState(false);

  const tipo: TipoMov = que === 'otro' ? otro : que;
  const elegido = trabajos.find(t => t.id === trabajo);
  const nuevo: MovimientoNuevo = useMemo(() => ({
    tipo, estado: 'previsto', periodo: `${mesDe(fecha)}-01`, fecha, monto: Math.round(monto), con_iva: que !== 'otro' && conIva, completo: true,
    concepto: tipo === 'bono' ? null : concepto.trim() || null, trabajador_id: tipo === 'bono' ? persona || null : null,
    cotizacion_id: que === 'venta' ? trabajo || null : null, compra_id: null, nota: mov?.nota ?? null,
  }), [tipo, que, fecha, monto, conIva, concepto, persona, trabajo, mov?.nota]);

  // El mes con y sin esto.
  const { antes, despues } = useMemo(() => {
    const otros = datos.movimientos.filter(m => m.id !== mov?.id), m = mesDe(fecha) < mesDe(datos.hoy) ? mesDe(datos.hoy) : mesDe(fecha);
    const ver = (movimientos: Movimiento[]) => mesesFinanzas({ ...datos, movimientos }, m).at(-1);
    return { antes: ver(otros), despues: ver([...otros, { ...nuevo, id: 'nuevo' }]) };
  }, [datos, mov?.id, fecha, nuevo]);

  const cambiarQue = (q: Que) => { setQue(q); setTrabajo(''); setConcepto(''); setConIva(true); };
  const elegirTrabajo = (id: string) => {
    const t = trabajos.find(x => x.id === id);
    setTrabajo(id);
    if (t) { setConcepto(`${t.nombre} · ${t.folio}`); setMonto(t.atrasado || t.saldo); setConIva(t.ivaRatio > 0); }
  };
  const guardar = async () => {
    setGuardando(true);
    try { await finanzasService.guardar(nuevo, mov?.id); success('Anotado en el plan'); onListo(); }
    catch (e) { toastError((e as { message?: string } | null)?.message || 'No se pudo guardar'); }
    finally { setGuardando(false); }
  };
  const borrar = async () => {
    if (!mov || !(await confirmar({ mensaje: '¿Sacar esto del plan?', aceptar: 'Sacar', peligro: true }))) return;
    try { await finanzasService.eliminar(mov.id); success('Fuera del plan'); onListo(); }
    catch (e) { toastError((e as { message?: string } | null)?.message || 'No se pudo borrar'); }
  };

  const listo = monto > 0 && !!fecha && (tipo === 'bono' ? !!persona : !!concepto.trim());
  const iva = conFactura(monto);
  return (
    <Modal titulo={mov ? 'Cambiar el plan' : 'Planificar'} onCerrar={onCerrar} ancho={540} pie={<>
      {mov && <button className={`btn btn-ghost ${s.izquierda}`} onClick={borrar}><Trash2 size={14} /> Borrar</button>}
      <button className="btn btn-ghost" onClick={onCerrar}>Cancelar</button>
      <button className="btn btn-primary" disabled={!listo || guardando} onClick={guardar}>{guardando ? <Loader2 size={14} className="iv-spin" /> : <CalendarPlus size={14} />} {mov ? 'Guardar' : 'Anotar'}</button>
    </>}>
      <Segmentos etiqueta="Qué se planifica" valor={que} onCambio={cambiarQue} opciones={[{ clave: 'venta', texto: 'Va a entrar' }, { clave: 'compra', texto: 'Quiero comprar' }, { clave: 'otro', texto: 'Otro' }]} />
      <div className={s.campos}>
        {que === 'venta' && trabajos.length > 0 && <label className={s.campo} style={{ gridColumn: '1 / -1' }}><span className="label-muted">¿De qué trabajo?</span>
          <select className="input" value={trabajo} onChange={e => elegirTrabajo(e.target.value)}><option value="">Otro ingreso (sin trabajo aprobado)</option>
            {trabajos.map(t => <option key={t.id} value={t.id}>{t.folio} · {t.nombre} · debe {pesos(t.saldo)}</option>)}</select></label>}
        {que === 'otro' && <label className={s.campo}><span className="label-muted">¿Qué es?</span>
          <select className="input" value={otro} onChange={e => setOtro(e.target.value as TipoMov)}>{OTROS.map(t => <option key={t} value={t}>{NOMBRE_TIPO[t]}</option>)}</select></label>}
        {tipo === 'bono' ? <label className={s.campo}><span className="label-muted">¿Para quién?</span>
            <select className="input" value={persona} onChange={e => setPersona(e.target.value)}><option value="">Elegir</option>{datos.personas.filter(p => p.activa).map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></label>
          : !elegido && <label className={s.campo}><span className="label-muted">{que === 'venta' ? '¿De quién o de qué?' : que === 'compra' ? '¿Qué quieres comprar?' : tipo === 'otro' ? '¿Qué es?' : '¿Qué socio?'}</span>
            <input className="input" value={concepto} maxLength={80} onChange={e => setConcepto(e.target.value)} placeholder={que === 'compra' ? 'Ej.: notebook' : ''} /></label>}
        <label className={s.campo}><span className="label-muted">{que === 'compra' ? '¿Cuándo?' : 'Fecha esperada'}</span>
          <input className="input" type="date" value={fecha} min={datos.hoy} onChange={e => setFecha(e.target.value)} /></label>
        <div className={s.campo}><span className="label-muted">{que === 'otro' ? 'Monto' : 'Monto total, con IVA'}</span>
          <NumeroInput className="input" prefijo="$" decimales={0} ariaLabel="Monto" value={monto} onChange={v => setMonto(Math.max(0, Math.round(v)))} /></div>
      </div>
      {elegido && <div className={s.atajos}>
        {([['Todo el saldo', elegido.saldo], ['La mitad', Math.round(elegido.saldo / 2)], ...(elegido.atrasado > 0 && elegido.atrasado !== elegido.saldo ? [['Lo que ya debía', elegido.atrasado]] : [])] as [string, number][])
          .map(([t, v]) => <button key={t} type="button" className="btn btn-ghost btn-xs" onClick={() => setMonto(v)}>{t}: {pesos(v)}</button>)}</div>}
      {que !== 'otro' && <label className={s.check}><input type="checkbox" checked={conIva} onChange={e => setConIva(e.target.checked)} />
        {que === 'venta' ? 'Lleva IVA' : 'Con factura a nombre de InnVolt'}{conIva && monto > 0 && <span className={s.ayuda}>neto {pesos(iva.neto)} + IVA {pesos(iva.iva)}</span>}</label>}
      {antes && despues && monto > 0 && fecha && <div className={s.quedaria}>
        <span>Con esto, {nombreMes(despues.mes)} terminaría con</span>
        <b style={despues.disponible < 0 ? { color: 'var(--danger)' } : undefined}>{pesos(despues.disponible)}</b>
        <span>Sin esto, con {pesos(antes.disponible)}{despues.anterior !== 0 && <> (contando {pesos(despues.anterior)} del mes anterior)</>}. {antes.sii.total === despues.sii.total ? 'Lo del SII no cambia.' : `Para el SII: de ${pesos(antes.sii.total)} a ${pesos(despues.sii.total)}.`}</span>
        {que === 'venta' && despues.filas.some(f => f.clave === 'nuevo' && f.origen.includes('ya facturado')) && <span>Ya está facturado: cuando llegue no suma IVA de nuevo.</span>}
        {despues.disponible < 0 && antes.disponible >= 0 && <span style={{ color: 'var(--danger)' }}>No alcanza con lo que habrá ese mes.</span>}
      </div>}
    </Modal>
  );
}
