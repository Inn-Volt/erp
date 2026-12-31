'use client';

/**
 * Finanzas → Libros (fase 15). Lo que pide el contador cada mes: el libro de ventas, el libro de compras y
 * el IVA (débito − crédito). Quien no ve la pestaña «Mes» tiene aquí el F29 estimado (IVA + PPM +
 * retenciones de honorarios), con la facturación activa.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Info } from 'lucide-react';
import { Bloque, Cifra, Cifras } from '@/components/Piezas';
import NoCargo from '@/components/NoCargo';
import FaltaSQL from '@/components/FaltaSQL';
import TablaAdaptable from '@/components/TablaAdaptable';
import { finDeMes, nombreMes } from '@/lib/meses';
import { pesos } from '@/lib/pesos';
import { faltaFase15, tipoDoc } from '@/services/compras';
import { cargarLibros, compraConCredito, signoCompra, totalesLibros, type Libros as DatosLibros } from '@/services/libros';
import { useToast } from '@/hooks/useToast';
import { formatDate } from '@/utils';
import s from './finanzas.module.css';

const COLUMNAS = ['Neto', 'Exento', 'IVA', 'Total'];
const oRaya = (v: number) => (v ? pesos(v) : '—');

export default function Libros({ mes, verCompras, conF29 }: { mes: string; verCompras: boolean; conF29: boolean }) {
  const { error: toastError } = useToast();
  const [l, setL] = useState<DatosLibros | null>(null);
  const [falta, setFalta] = useState(false);
  const [fallo, setFallo] = useState(false);
  const [vuelta, setVuelta] = useState(0);
  useEffect(() => {
    let vivo = true;
    setL(null); setFallo(false);
    cargarLibros({ desde: `${mes}-01`, hasta: finDeMes(mes), verCompras }).then(x => { if (vivo) setL(x); }).catch(e => {
      if (!vivo) return;
      if (faltaFase15(e)) setFalta(true); else { setFallo(true); toastError(`No se pudo cargar el mes: ${(e as { message?: string } | null)?.message || ''}`); }
    });
    return () => { vivo = false; };
  }, [mes, verCompras, toastError, vuelta]);

  if (falta) return <FaltaSQL archivo="supabase_fase15_revision.sql" />;
  if (fallo) return <NoCargo titulo="No se pudieron cargar los libros" onReintentar={() => setVuelta(v => v + 1)} />;
  if (!l) return <div className="skeleton" style={{ height: 320 }} />;
  const { ventas, compras, sinCredito, iva, f29 } = totalesLibros(l);
  const cuantos = (n: number, x: string) => `${n} ${x}${n === 1 ? '' : 's'}`;
  return <>
    <Cifras>
      <Cifra titulo="Ventas netas" valor={pesos(ventas.neto + ventas.exento)} detalle={cuantos(l.ventas.length, l.porDocumentos ? 'documento' : 'factura')} />
      <Cifra titulo="IVA débito" valor={pesos(iva.debito)} detalle="De las ventas" />
      <Cifra titulo="IVA crédito" valor={pesos(iva.credito)} color="var(--success)" detalle={l.sinCompras ? 'sin acceso a compras' : cuantos(l.compras.filter(compraConCredito).length, 'documento')} />
      {iva.remanente > 0
        ? <Cifra titulo="IVA a favor" valor={pesos(iva.remanente)} color="var(--success)" detalle="pasa al mes siguiente" />
        : <Cifra titulo="IVA del mes" valor={pesos(iva.aPagar)} color="var(--warning)" detalle="solo lo de estos libros" />}
    </Cifras>

    {conF29 && l.ajustes.facturacionActiva && (
      <div className="panel-y" style={{ padding: '0.9rem 1rem', marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
        <p className="section-label" style={{ margin: 0 }}>F29 estimado del mes (referencial: lo confirma el contador)</p>
        <span>IVA a pagar <b>{pesos(f29.ivaAPagar)}</b>{f29.remanente > 0 ? ` (a favor ${pesos(f29.remanente)})` : ''}
          {' '}+ PPM <b>{pesos(f29.ppm)}</b> ({String(l.ajustes.ppmPct).replace('.', ',')} % de las ventas netas)
          {' '}+ retenciones de honorarios <b>{l.retenciones === null ? 'sin acceso' : pesos(f29.retenciones)}</b></span>
        <span style={{ fontSize: 'var(--fs-lg)' }}>Total estimado: <b>{pesos(f29.total)}</b></span>
      </div>
    )}
    <ul className={s.avisos}><li><Info size={13} aria-hidden />
      <span>{l.porDocumentos
        ? <>Ventas = las facturas, boletas y notas de crédito (restan) con fecha en el mes: <Link href="/facturacion?vista=documentos">Cobranza → Documentos</Link>.</>
        : 'Ventas = cobros marcados «Facturado» con fecha de factura en el mes (el neto y el IVA salen en la proporción de su cotización).'}
        {' '}Compras = lo ingresado en <Link href="/compras">Compras a proveedores</Link>. Es una referencia para el contador, no reemplaza la declaración en el SII.</span></li></ul>

    <Bloque titulo="Libro de ventas">
      <TablaAdaptable corte="medio">
        <table className={s.libro}>
          <thead><tr><th className={s.izq}>Fecha</th><th className={s.izq}>N°</th><th className={s.izq}>Cliente</th>{COLUMNAS.map(c => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>
            {l.ventas.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', color: 'var(--muted)', padding: '1.5rem', whiteSpace: 'normal' }}>No hay {l.porDocumentos ? 'documentos' : 'facturas'} con fecha en {nombreMes(mes)}.</td></tr>}
            {l.ventas.map(x => (
              <tr key={x.id}>
                <td className={s.izq}>{formatDate(x.fecha)}</td><td className={s.izq}>{x.documento}</td>
                <td className={s.izq}>{x.cliente}{x.rut ? <span style={{ color: 'var(--muted)' }}> · {x.rut}</span> : null}{x.detalle ? <small>{x.detalle}</small> : null}</td>
                <td>{pesos(x.neto)}</td><td>{oRaya(x.exento)}</td><td>{pesos(x.iva)}</td><td><b>{pesos(x.total)}</b></td>
              </tr>
            ))}
            {l.ventas.length > 0 && <tr className={s.total}><td colSpan={3} className={s.izq}>Total</td><td>{pesos(ventas.neto)}</td><td>{pesos(ventas.exento)}</td><td>{pesos(ventas.iva)}</td><td>{pesos(ventas.total)}</td></tr>}
          </tbody>
        </table>
      </TablaAdaptable>
    </Bloque>

    <div style={{ height: 12 }} />
    <Bloque titulo="Libro de compras">
      {l.sinCompras ? <p className={s.vacioGrupo}>No tienes permiso para ver las compras (pídelo en Usuarios: «Ver compras, libros e IVA del mes»).</p> : (
        <TablaAdaptable corte="medio">
          <table className={s.libro}>
            <thead><tr><th className={s.izq}>Fecha</th><th className={s.izq}>Documento</th><th className={s.izq}>Proveedor</th>{COLUMNAS.map(c => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>
              {l.compras.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', color: 'var(--muted)', padding: '1.5rem', whiteSpace: 'normal' }}>No hay compras en {nombreMes(mes)}. <Link href="/compras">Ingresar compras</Link></td></tr>}
              {l.compras.map(c => {
                const k = signoCompra(c);
                return (
                  <tr key={c.id} style={{ opacity: compraConCredito(c) ? 1 : 0.7 }}>
                    <td className={s.izq}>{formatDate(c.fecha)}</td><td className={s.izq}>{tipoDoc(c.tipo_doc).nombre}{c.folio ? ` ${c.folio}` : ''}</td>
                    <td className={s.izq}>{c.proveedor_nombre}{c.proveedor_rut ? <span style={{ color: 'var(--muted)' }}> · {c.proveedor_rut}</span> : null}</td>
                    <td>{oRaya(k * Number(c.neto))}</td><td>{oRaya(k * Number(c.exento))}</td><td>{oRaya(k * Number(c.iva))}</td><td><b>{pesos(k * Number(c.total))}</b></td>
                  </tr>
                );
              })}
              {l.compras.length > 0 && <tr className={s.total}><td colSpan={3} className={s.izq}>Total con IVA crédito{sinCredito ? <span style={{ fontWeight: 400, color: 'var(--muted)' }}> (más {pesos(sinCredito)} en boletas y otros, sin crédito)</span> : null}</td>
                <td>{pesos(compras.neto)}</td><td>{pesos(compras.exento)}</td><td>{pesos(compras.iva)}</td><td>{pesos(compras.total)}</td></tr>}
            </tbody>
          </table>
        </TablaAdaptable>
      )}
      {l.gastos > 0 && <p className={s.vacioGrupo}>Además, el equipo rindió {pesos(l.gastos)} en gastos este mes (<Link href="/gastos">ver rendiciones</Link>). Si alguno tiene factura, ingrésala también en Compras para recuperar el IVA.</p>}
    </Bloque>
  </>;
}
