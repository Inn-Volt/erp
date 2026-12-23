'use client';

/**
 * Finanzas → Mes (fase 41): cuánto entra, cuánto sale, cuánto hay que guardar para el SII y cuánto queda;
 * a dónde va cada peso; cada movimiento con su neto, IVA y estado; y las cuentas de los impuestos y del
 * resultado. Lo que falta pagar se registra desde su fila; lo que viene de otra pantalla lleva a ella.
 */

import { Fragment, useState } from 'react';
import Link from 'next/link';
import { Info, SlidersHorizontal } from 'lucide-react';
import { Bloque, Chip, Cifra, Cifras } from '@/components/Piezas';
import type { FilaMes, GrupoFila, MesFinanzas, Movimiento } from '@/lib/finanzas';
import { diaYMes, mesDe, moverMes, nombreMes } from '@/lib/meses';
import { pesos } from '@/lib/pesos';
import type { CargaFinanzas } from '@/services/finanzas';
import s from './finanzas.module.css';

/** Lo que se puede hacer desde una fila (lo abre la página). */
export type Accion =
  | { que: 'pagar'; pago: NonNullable<FilaMes['pagar']> } | { que: 'corregir' | 'cumplir'; mov: Movimiento } | { que: 'ajustes' };

const GRUPOS: { clave: GrupoFila; titulo: string; vacio?: string }[] = [
  { clave: 'entra', titulo: 'Entra', vacio: 'Todavía no hay abonos este mes. Los que registres en Cobranza aparecen aquí solos.' },
  { clave: 'gastos', titulo: 'Compras y gastos', vacio: 'Sin compras ni gastos este mes.' },
  { clave: 'sueldos', titulo: 'Sueldos y Previred' },
  { clave: 'socios', titulo: 'Socios' },
  { clave: 'sii', titulo: 'SII' },
  { clave: 'renta', titulo: 'Impuesto anual' },
];
const VISIBLES = 8;

function estadoDe(f: FilaMes, hoy: string): { texto: string; color: string } {
  if (f.estado === 'listo') return f.total === 0 && f.mov ? { texto: 'No va', color: 'var(--muted)' } : { texto: f.grupo === 'entra' || f.mov?.tipo === 'aporte' ? 'Recibido' : 'Pagado', color: 'var(--success)' };
  if (f.estado === 'previsto') return { texto: f.grupo === 'entra' ? 'Por llegar' : 'Planificado', color: 'var(--info)' };
  if (f.vence && f.vence < hoy) return { texto: 'Atrasado', color: 'var(--danger)' };
  return { texto: f.vence && mesDe(f.vence) !== mesDe(hoy) ? `Vence ${diaYMes(f.vence, true)}` : 'Por pagar', color: 'var(--warning)' };
}

const mesCorto = (mes: string) => nombreMes(mes).split(' ')[0];

function Cuenta({ filas, total }: { filas: [string, number][]; total: [string, number] }) {
  return (
    <dl className={s.cuenta}>
      {filas.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{pesos(v)}</dd></div>)}
      <div data-total><dt>{total[0]}</dt><dd>{pesos(total[1])}</dd></div>
    </dl>
  );
}

function Reparto({ m }: { m: MesFinanzas }) {
  const partes = [
    { clave: 'sueldos', nombre: 'Sueldos y Previred', monto: m.sueldos.total }, { clave: 'gastos', nombre: 'Compras y gastos', monto: m.gastos.total },
    { clave: 'sii', nombre: 'SII del mes', monto: m.sii.total }, { clave: 'anual', nombre: 'Impuesto anual', monto: m.reserva },
    { clave: 'retiros', nombre: 'Retiros de socios', monto: m.retiros }, { clave: 'queda', nombre: 'Queda', monto: m.queda },
  ].filter(p => p.monto > 0);
  const total = partes.reduce((t, p) => t + p.monto, 0);
  if (!total) return null;
  const pct = (v: number) => Math.round((v / total) * 100);
  const usa = Math.min(Math.max(m.anterior, 0), Math.max(-m.queda, 0));
  return (
    <Bloque titulo={m.queda >= 0 ? 'A dónde va cada peso que entra' : 'En qué se va la plata'} relleno>
      <div className={s.reparto}>
        <div className={s.barra} role="img" aria-label={partes.map(p => `${p.nombre}: ${pesos(p.monto)}, ${pct(p.monto)} %`).join('; ')}>
          {partes.map(p => (
            <span key={p.clave} className={s.parte} title={`${p.nombre}: ${pesos(p.monto)} (${pct(p.monto)} %)`}
              style={{ flex: `${p.monto} 1 0`, background: `var(--${p.clave})`, color: `var(--tinta-${p.clave}, var(--tinta))`, ...(pct(p.monto) < 9 ? { padding: 0 } : {}) }}>{pct(p.monto) >= 9 && `${pct(p.monto)} %`}</span>
          ))}
        </div>
        <ul className={s.leyenda}>{partes.map(p => <li key={p.clave}><span><i style={{ background: `var(--${p.clave})` }} aria-hidden />{p.nombre}</span><b>{pesos(p.monto)}</b></li>)}</ul>
      </div>
      {m.queda < 0 && <p className={s.nota} style={{ marginTop: 10 }}>Lo que entra este mes no alcanza: {usa > 0 && <><b>{pesos(usa)}</b> salen de lo que venía de {mesCorto(moverMes(m.mes, -1))}</>}
        {usa > 0 && -m.queda > usa && ' y '}{-m.queda > usa && <>faltan <b style={{ color: 'var(--danger)' }}>{pesos(-m.queda - usa)}</b></>}.</p>}
    </Bloque>
  );
}

function Movimientos({ m, hoy, puedeAbonar, puedeComprar, onAccion }: { m: MesFinanzas; hoy: string; puedeAbonar: boolean; puedeComprar: boolean; onAccion: (a: Accion) => void }) {
  const [abiertos, setAbiertos] = useState<GrupoFila[]>([]);
  const boton = (f: FilaMes) => {
    if (f.pagar) return m.mes <= mesDe(hoy) && <button type="button" className="btn btn-ghost btn-xs" onClick={() => onAccion({ que: 'pagar', pago: f.pagar! })}>{f.total > 0 ? 'Pagar' : 'Declarado'}</button>;
    if (f.estado !== 'previsto' || !f.mov) return null;
    const { mov } = f;
    if (mov.tipo === 'compra') return puedeComprar && <Link className="btn btn-ghost btn-xs" href={`/compras?plan=${mov.id}`}>La compré</Link>;
    if (mov.tipo === 'venta' && !puedeAbonar) return null;
    return <button type="button" className="btn btn-ghost btn-xs" onClick={() => onAccion({ que: 'cumplir', mov })}>{mov.tipo === 'venta' || mov.tipo === 'aporte' ? 'Llegó' : 'Pagado'}</button>;
  };
  return (
    <Bloque titulo={`Movimientos de ${nombreMes(m.mes)}`}>
      <div className={s.movs}>
        <div className={s.cabeza} aria-hidden><span>Movimiento</span><span>Neto</span><span>IVA</span><span>Total</span><span>Estado</span><span /></div>
        {GRUPOS.map(({ clave, titulo, vacio }) => {
          const filas = m.filas.filter(f => f.grupo === clave);
          if (!filas.length && !vacio) return null;
          const todas = abiertos.includes(clave) || filas.length <= VISIBLES;
          const total = clave === 'socios' ? m.aportes - m.retiros : filas.reduce((t, f) => t + f.total, 0);
          return (
            <Fragment key={clave}>
              <h3 className={s.grupo}>{titulo}<span>{pesos(total)}</span></h3>
              {!filas.length && <p className={s.vacioGrupo}>{vacio}</p>}
              <ul>
                {(todas ? filas : filas.slice(0, VISIBLES)).map(f => {
                  const e = estadoDe(f, hoy);
                  return (
                    <li key={f.clave}><div className={s.mov}>
                      <span className={s.texto}>
                        {f.mov ? <button type="button" className={s.nombre} onClick={() => onAccion({ que: 'corregir', mov: f.mov! })} title="Corregir o borrar">{f.nombre}</button>
                          : f.href ? <Link className={s.nombre} href={f.href}>{f.nombre}</Link> : <span className={s.nombre}>{f.nombre}</span>}
                        <span className={s.origen}>{f.origen}</span>
                        {f.iva !== 0 && <span className={s.desglose}>neto {pesos(f.neto)} · IVA {pesos(f.iva)}</span>}
                      </span>
                      <span className={`${s.num} ${s.neto}`}>{f.iva ? pesos(f.neto) : '—'}</span>
                      <span className={`${s.num} ${s.iva}`}>{f.iva ? pesos(f.iva) : '—'}</span>
                      <span className={`${s.num} ${s.total}`}>{pesos(f.total)}</span>
                      <span><Chip color={e.color}>{e.texto}</Chip></span>
                      <span className={s.accion}>{boton(f)}</span>
                    </div></li>
                  );
                })}
              </ul>
              {!todas && <button type="button" className={s.mas} onClick={() => setAbiertos(a => [...a, clave])}>Ver los {filas.length - VISIBLES} que faltan</button>}
            </Fragment>
          );
        })}
      </div>
    </Bloque>
  );
}

export default function Mes({ m, carga, puede, onAccion }: { m: MesFinanzas; carga: CargaFinanzas; puede: (c: string) => boolean; onAccion: (a: Accion) => void }) {
  const { datos, sinAcceso } = carga;
  const { sii } = m, mes = mesCorto(m.mes), siguiente = mesCorto(moverMes(m.mes, 1)), anterior = mesCorto(moverMes(m.mes, -1));
  const conAnterior = m.anterior !== 0;
  // Lo que se pagó de más o de menos que lo reservado para el impuesto anual.
  const diferenciaRenta = m.queda - (m.entra.total + m.aportes - m.sale - sii.total - m.reserva);
  const porPagar = m.filas.filter(f => f.estado === 'pendiente' && f.grupo !== 'sii').reduce((t, f) => t + f.total, 0);
  // Fase 42: qué no está en estos números, para que nadie lo eche de menos.
  const { dia, desde, fijosDesde, fuera } = datos.ajustes;
  const parte = [
    m.mes === desde && dia.slice(8) !== '01' && <>Se cuenta desde el <b>{diaYMes(dia)}</b>.</>,
    m.mes < fijosDesde && <>Los sueldos y los gastos fijos parten en <b>{nombreMes(fijosDesde).toLowerCase().replace(' ', ' de ')}</b>: antes, solo lo que registres.</>,
    fuera.length > 0 && <>{fuera.length === 1 ? 'Un trabajo queda' : `${fuera.length} trabajos quedan`} fuera de estas cuentas.</>,
  ].filter(Boolean);
  const avisos: React.ReactNode[] = [
    parte.length > 0 && <>{parte.map((p, i) => <Fragment key={i}>{i > 0 && ' '}{p}</Fragment>)} <button type="button" className={s.enlace} onClick={() => onAccion({ que: 'ajustes' })}>Cambiar</button></>,
    sinAcceso.length > 0 && <>Tu rol no puede ver {sinAcceso.join(' ni ')}: no están en estos números.</>,
    !datos.personas.some(p => p.activa && p.liquido > 0) && <>No hay sueldos anotados. Agrégalos en <Link href="/equipo">Mano de obra y costos</Link> y salen aquí cada mes, con su Previred.</>,
    sii.sinFactura > 0 && <>Hay <b>{pesos(sii.sinFactura)}</b> cobrados sin factura: su IVA ya está contado este mes. <Link href="/facturacion?vista=por_facturar">Facturar</Link></>,
    sii.porCobrar.total > 0 && <>Tienes <b>{pesos(sii.porCobrar.total)}</b> ya facturados que todavía no te pagan. Su IVA (<b>{pesos(sii.porCobrar.iva)}</b>) se declara igual en el mes de la factura.</>,
    m.repetidos.cuantos > 0 && <>{m.repetidos.cuantos === 1 ? 'Un gasto rendido' : `${m.repetidos.cuantos} gastos rendidos`} por <b>{pesos(m.repetidos.total)}</b> ya {m.repetidos.cuantos === 1 ? 'está' : 'están'} en Compras: se cuenta una sola vez.</>,
  ].filter(Boolean);
  return <>
    <Cifras>
      {conAnterior && <Cifra titulo={`Viene de ${anterior}`} valor={pesos(m.anterior)} color={m.anterior < 0 ? 'var(--danger)' : undefined} detalle={m.anterior < 0 ? 'Lo que faltó por cubrir' : 'Lo que quedó disponible'} />}
      <Cifra titulo="Entra" valor={pesos(m.entra.total + m.aportes)} detalle={m.aportes > 0 ? `${pesos(m.aportes)} son aportes de socios` : m.entra.iva > 0 ? `${pesos(m.entra.neto)} + IVA` : 'Sin IVA'} />
      <Cifra titulo="Sale" valor={pesos(m.sale)} detalle={porPagar > 0 ? `faltan ${pesos(porPagar)} por pagar` : 'Compras, gastos y sueldos'} />
      <Cifra titulo="Guardar para el SII" valor={pesos(sii.total)} color={sii.pagado ? undefined : 'var(--warning)'} detalle={sii.pagado ? 'Ya está pagado' : `vence el ${diaYMes(sii.vence)}`} />
      <Cifra titulo="Queda para InnVolt" valor={pesos(m.disponible)} color={m.disponible < 0 ? 'var(--danger)' : 'var(--success)'} detalle={conAnterior ? `Solo este mes: ${pesos(m.queda)}` : `Pasa a ${siguiente}`} />
    </Cifras>
    {avisos.length > 0 && <ul className={s.avisos}>{avisos.map((a, i) => <li key={i}><Info size={13} aria-hidden /><span>{a}</span></li>)}</ul>}
    <Reparto m={m} />
    <div className={s.columnas}>
      <Movimientos m={m} hoy={datos.hoy} puedeAbonar={puede('facturacion.gestionar')} puedeComprar={puede('compras.gestionar')} onAccion={onAccion} />
      <div className={s.lado}>
        <Bloque titulo={`Lo que pasa a ${siguiente}`}>
          <Cuenta filas={[
            ...(conAnterior ? [[`Viene de ${anterior}`, m.anterior] as [string, number]] : []),
            ['Entra', m.entra.total + m.aportes], ['Sale', -m.sale], ['Para el SII', -sii.total],
            ...(m.reserva !== 0 ? [[m.reserva > 0 ? 'Reservado para el impuesto anual' : 'Se libera del impuesto anual', -m.reserva] as [string, number]] : []),
            ...(diferenciaRenta !== 0 ? [['Diferencia con el impuesto anual reservado', diferenciaRenta] as [string, number]] : []),
          ]} total={['Queda disponible', m.disponible]} />
          <p className={s.pie}>{m.disponible < 0 ? `Lo que falta también pasa: ${siguiente} parte con esa deuda.` : `Con todo pagado, ${siguiente} parte con esto.`}</p>
        </Bloque>
        <Bloque titulo={`Impuestos de ${mes}`} accion={<button type="button" className="btn btn-ghost btn-xs" onClick={() => onAccion({ que: 'ajustes' })}><SlidersHorizontal size={12} /> Tasas</button>}>
          <Cuenta filas={[
            ['IVA de tus ventas', sii.debito], ['IVA de tus compras', -sii.credito],
            ...(sii.remanenteAnterior > 0 ? [['IVA a favor del mes anterior', -sii.remanenteAnterior] as [string, number]] : []),
            [`PPM (${String(datos.ajustes.ppmPct).replace('.', ',')} % de las ventas)`, sii.ppm],
            ...(sii.retenciones > 0 ? [['Retenciones', sii.retenciones] as [string, number]] : []),
            ...(sii.remanente > 0 ? [['Pasa a favor del mes siguiente', sii.remanente] as [string, number]] : []),
          ]} total={['A pagar al SII', sii.ivaAPagar + sii.ppm + sii.retenciones]} />
          <p className={s.pie}>F29 estimado, vence el {diaYMes(sii.vence)}. Lo confirma tu contador.{!datos.porDocumentos && <> El IVA se calcula con lo que te pagan: si facturas antes de cobrar, activa la facturación en <Link href="/configuracion/empresa">Configuración → Empresa</Link>.</>}</p>
        </Bloque>
        <Bloque titulo="Resultado, sin IVA">
          <Cuenta filas={[
            ['Ventas', m.entra.neto], ['Compras y gastos', -m.gastos.neto], ['Sueldos y Previred', -m.sueldos.total],
            ...(sii.retenciones > 0 ? [['Retenciones', -sii.retenciones] as [string, number]] : []),
          ]} total={[m.resultado < 0 ? 'Pérdida del mes' : 'Ganancia del mes', m.resultado]} />
          <p className={s.pie}>{m.reserva === 0 ? 'Este mes no hay que guardar para el impuesto anual.' : m.reserva < 0 ? `Baja lo reservado para el impuesto anual en ${pesos(-m.reserva)}.`
            : `De aquí se guardan ${pesos(m.reserva)} para el impuesto anual (${String(datos.ajustes.tasaRentaPct).replace('.', ',')} %, se paga en abril).`}</p>
        </Bloque>
      </div>
    </div>
  </>;
}
