'use client';

/**
 * Finanzas → Cobranza → «Por facturar» (fase 36): lo cobrado que todavía no tiene factura ni boleta,
 * trabajo por trabajo, para facturarlo en el mes en que llegó. Arriba lo cobrado y lo facturado del
 * mes y lo que falta; desde el día 25 avisa que el mes se acaba, y lo de meses anteriores sale como
 * atrasado. También lo facturado antes de cobrar (lo que el cliente todavía no paga).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, FileCheck2, Info } from 'lucide-react';
import FaltaSQL from '@/components/FaltaSQL';
import { Chip, Cifra, Cifras, Fila, Vacio } from '@/components/Piezas';
import { folioIV } from '@/components/cobranza/CuentaTrabajo';
import { enlaceTrabajo } from '@/lib/enlaces';
import { estadoFacturacion, mesDeFecha, resumenMes, type EstadoFacturacion } from '@/lib/facturacion';
import { mesDe, nombreMes } from '@/lib/meses';
import { cobranzaService, type Abono, type TrabajoCobranza } from '@/services/cobranza';
import { documentosService, faltaFase36, type DocumentoVenta } from '@/services/documentosVenta';
import { usePermisos } from '@/hooks/usePermisos';
import { useToast } from '@/hooks/useToast';
import { fechaLocal, formatCLP, formatDate } from '@/utils';
import EmitirDocumento from './EmitirDocumento';
import s from './Facturacion.module.css';

type AbonoCorto = Pick<Abono, 'id' | 'cotizacion_id' | 'fecha' | 'monto'>;
const tono = (color: string) => ({ '--tono': color }) as React.CSSProperties;

export default function PorFacturar({ onCambio }: { onCambio?: () => void }) {
  const { puede } = usePermisos();
  const { error: toastError } = useToast();
  const puedeEmitir = puede('facturacion.gestionar');
  const [datos, setDatos] = useState<{ trabajos: TrabajoCobranza[]; abonos: AbonoCorto[]; docs: DocumentoVenta[] } | null>(null);
  const [falta, setFalta] = useState(false);
  const [abierto, setAbierto] = useState<{ t: TrabajoCobranza; e: EstadoFacturacion } | null>(null);
  const [porque, setPorque] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const [trabajos, abonos, docs, fuera] = await Promise.all([cobranzaService.trabajos(), cobranzaService.abonos(), documentosService.listar(), cobranzaService.fuera()]);
      setDatos({ trabajos: trabajos.filter(t => !fuera.has(t.id)), abonos: abonos.filter(a => !fuera.has(a.cotizacion_id)), docs });
    } catch (e) {
      if (faltaFase36(e)) setFalta(true);
      else { toastError(e instanceof Error ? e.message : 'No se pudo cargar lo por facturar'); setDatos({ trabajos: [], abonos: [], docs: [] }); }
    }
  }, [toastError]);
  useEffect(() => { cargar(); }, [cargar]);

  const hoy = fechaLocal();
  const mes = mesDe(hoy);
  const filas = useMemo(() => (datos ? datos.trabajos.map(t => ({
    t, e: estadoFacturacion(datos.abonos.filter(a => a.cotizacion_id === t.id), datos.docs.filter(d => d.cotizacion_id === t.id), mes),
  })) : []), [datos, mes]);

  if (falta) return <FaltaSQL archivo="supabase_fase36_facturacion.sql" />;
  if (!datos) return <div className="skeleton" style={{ height: 200 }} />;

  const r = resumenMes({ hoy, abonos: datos.abonos, docs: datos.docs, estados: filas.map(f => f.e) });
  const porFacturar = filas.filter(f => f.e.pendiente > 0)
    .sort((a, b) => b.e.atrasado - a.e.atrasado || (a.e.desde || '').localeCompare(b.e.desde || ''));
  const adelantados = filas.filter(f => f.e.adelantado > 0);
  const nombre = nombreMes(mes);
  const listo = () => { setAbierto(null); cargar(); onCambio?.(); };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {abierto && <EmitirDocumento cotId={abierto.t.id} monto={abierto.e.pendiente} pendiente={abierto.e.pendiente} onCerrar={() => setAbierto(null)} onListo={listo} />}

      <Cifras>
        <Cifra titulo={`Cobrado en ${nombre}`} valor={formatCLP(r.cobrado)} />
        <Cifra titulo={`Facturado en ${nombre}`} valor={formatCLP(r.facturado)} />
        <Cifra titulo="Falta facturar" valor={formatCLP(r.pendiente)}
          color={r.atrasado > 0 || r.aviso ? 'var(--danger)' : r.pendiente > 0 ? 'var(--warning)' : 'var(--success)'}
          detalle={r.atrasado > 0 ? `${formatCLP(r.atrasado)} de meses anteriores` : r.pendiente > 0 ? (r.diasQuedan === 0 ? 'hoy cierra el mes' : `quedan ${r.diasQuedan} días del mes`) : 'todo al día'} />
      </Cifras>

      {r.atrasado > 0 && (
        <div className={s.aviso} style={tono('var(--danger)')}><AlertTriangle size={15} aria-hidden />
          <span>Hay <b>{formatCLP(r.atrasado)}</b> cobrados en meses anteriores sin factura. Factúralos hoy y avísale a tu contador: ese IVA era del mes en que llegó la plata.</span></div>
      )}
      {r.aviso === 'ultimo_dia' && (
        <div className={s.aviso} style={tono('var(--danger)')}><AlertTriangle size={15} aria-hidden />
          <span>Hoy es el último día de {nombre}: factura hoy lo cobrado este mes, para que su IVA quede en el mes que corresponde.</span></div>
      )}
      {r.aviso === 'pronto' && (
        <div className={s.aviso}><AlertTriangle size={15} aria-hidden />
          <span>{r.diasQuedan === 1 ? 'Queda 1 día' : `Quedan ${r.diasQuedan} días`} de {nombre}: factura lo cobrado este mes antes de que termine.</span></div>
      )}

      <section className="panel-y">
        {porFacturar.length === 0
          ? <Vacio icono={CheckCircle2} titulo="Todo lo cobrado está facturado">Cuando anotes un abono, aquí aparece para facturarlo en su mes.</Vacio>
          : porFacturar.map(({ t, e }) => (
            <Fila key={t.id} folio={folioIV(t.folio)} titulo={t.titulo || 'Trabajo'}
              onClick={puedeEmitir ? () => setAbierto({ t, e }) : undefined} href={puedeEmitir ? undefined : enlaceTrabajo(t.id, 'cobranza')}
              detalle={`${t.clientes?.nombre_cliente || 'Sin cliente'} · cobrado sin factura desde el ${formatDate(e.desde!)}`}
              lado={<><b>{formatCLP(e.pendiente)}</b>
                {e.atrasado > 0 ? <Chip color="var(--danger)">Atrasado · {mesDeFecha(e.desde!)}</Chip> : <Chip color="var(--warning)">Este mes</Chip>}</>} />
          ))}
      </section>

      {adelantados.length > 0 && (
        <section className="panel-y">
          <p className="label-muted" style={{ margin: 0, padding: '0.7rem 1rem 0.2rem' }}>Facturado antes de que el cliente pague</p>
          {adelantados.map(({ t, e }) => (
            <Fila key={t.id} folio={folioIV(t.folio)} titulo={t.titulo || 'Trabajo'} href={enlaceTrabajo(t.id, 'cobranza')}
              icono={<FileCheck2 size={15} color="var(--info)" aria-hidden />}
              detalle={`${t.clientes?.nombre_cliente || 'Sin cliente'} · facturado ${formatCLP(e.facturado)}, pagado ${formatCLP(e.cobrado)}`}
              lado={<><b>{formatCLP(e.adelantado)}</b><Chip color="var(--info)">Por cobrar</Chip></>} />
          ))}
        </section>
      )}

      <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} aria-expanded={porque} onClick={() => setPorque(v => !v)}>
        <Info size={13} /> ¿Por qué se factura así? <ChevronDown size={13} style={{ transform: porque ? 'rotate(180deg)' : undefined }} /></button>
      {porque && (
        <ul style={{ margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
          <li>En las instalaciones y los servicios, la factura se emite cuando el cliente paga, o paga una parte: cada abono se factura en el mes en que llega, por lo que llegó.</li>
          <li>Así el IVA se paga cuando entra la plata, no antes. No es un ahorro: es pagarlo a tiempo.</li>
          <li>Dejar la factura de un abono para otro mes no se puede (multa). Facturar antes de cobrar sí se puede, pero adelantas el IVA.</li>
          <li>La venta de productos sin instalación se factura al entregarlos.</li>
          <li>A una persona se le da boleta; a una empresa, factura. Si te equivocas, se corrige con una nota de crédito.</li>
        </ul>
      )}
    </div>
  );
}
