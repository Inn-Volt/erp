'use client';

/**
 * «¿Quién hace la mano de obra?» dentro de «¿Vamos bien?»: línea por línea, el equipo (con sus horas) o alguien
 * de afuera. Si es de afuera, calcula lo que cuesta según cómo se le paga: boleta de honorarios, contrato por
 * el trabajo o factura. Cambia la cotización abierta. Las cuentas: lib/cotizador/quienHace.ts.
 */

import { useEffect, useState } from 'react';
import NumeroInput from '@/components/NumeroInput';
import { aMoneda, formatMonto } from '@/lib/cotizador/calculo';
import { costoTercero, type FormaPago } from '@/lib/cotizador/quienHace';
import { horasDeUnidad } from '@/lib/cotizador/rentabilidad';
import type { Linea, Moneda } from '@/lib/cotizador/tipos';
import { RETENCION_HONORARIOS } from '@/lib/manoObra';
import { PARAMETROS_VIGENTES } from '@/lib/remuneraciones';
import { manoObraService } from '@/services/manoObra';
import { remuneracionesService } from '@/services/remuneraciones';
import { formatCLP } from '@/utils';
import { Segmentos } from '@/components/Piezas';
import s from './VamosBien.module.css';

type Quien = 'propio' | 'externo';
const QUIEN: { clave: Quien; texto: string }[] = [{ clave: 'propio', texto: 'Nosotros' }, { clave: 'externo', texto: 'Alguien de afuera' }];
const FORMAS: { clave: FormaPago; texto: string; monto: string }[] = [
  { clave: 'honorarios', texto: 'Boleta de honorarios', monto: 'Líquido total que recibe' },
  { clave: 'contrato', texto: 'Contrato por el trabajo', monto: 'Líquido por día' },
  { clave: 'factura', texto: 'Factura', monto: 'Total que cobra (neto)' },
];

export interface CambiosQuien {
  cambiar: (id: string, patch: Partial<Linea>) => void;
  /** Cambia el costo manteniendo la utilidad: el precio se recalcula. */
  costo: (id: string, patch: Partial<Linea> & { costo: number }) => void;
  todasPropias: () => void;
}

export default function QuienHace({ lineas, moneda, valorUf, cambios }: {
  lineas: Linea[]; moneda: Moneda; valorUf?: number | null; cambios: CambiosQuien;
}) {
  const [retencionPct, setRetencion] = useState(RETENCION_HONORARIOS);
  const [parametros, setParametros] = useState(PARAMETROS_VIGENTES);
  useEffect(() => {
    manoObraService.retencion().then(v => { if (v !== null) setRetencion(v); }).catch(() => {});
    remuneracionesService.parametros().then(x => setParametros(x.p)).catch(() => {});
  }, []);
  const sinDecir = lineas.filter(l => !l.recurso).length;
  return (
    <section className={s.seccion}>
      <h3>¿Quién hace la mano de obra?</h3>
      {sinDecir > 1 && <div><button type="button" className="btn btn-ghost btn-xs" onClick={cambios.todasPropias}>Las {sinDecir} sin marcar las hacemos nosotros</button></div>}
      {lineas.map(l => (
        <div key={l.id} className={s.quien}>
          <div className={s.quienCabeza}>
            <span>{l.descripcion || 'Sin nombre'}<small>{String(l.cantidad).replace('.', ',')} {l.unidad}{l.recurso === 'externo' ? ` · cuesta ${formatMonto(l.costo, moneda, true)} c/u` : ''}</small></span>
            <Segmentos<Quien | ''> etiqueta={`Quién hace ${l.descripcion}`} valor={l.recurso || ''} opciones={QUIEN}
              onCambio={v => cambios.cambiar(l.id, v === 'propio' ? { recurso: 'propio', horasPorUnidad: l.horasPorUnidad ?? horasDeUnidad(l.unidad) } : { recurso: 'externo', trabajadorId: null })} />
          </div>
          {l.recurso === 'propio' && (
            <label className={s.campo}><span>Horas del equipo por cada {l.unidad || 'unidad'}</span>
              <NumeroInput className="input input-sm" min={0} decimales={2} sufijo="h" value={l.horasPorUnidad ?? null} ariaLabel={`Horas de ${l.descripcion}`}
                onChange={v => cambios.cambiar(l.id, { horasPorUnidad: v > 0 ? v : null })} /></label>
          )}
          {l.recurso === 'externo' && <Pago l={l} retencionPct={retencionPct} parametros={parametros}
            onUsar={total => cambios.costo(l.id, { costo: aMoneda(total / (Number(l.cantidad) || 1), moneda, valorUf, true) })} />}
        </div>
      ))}
    </section>
  );
}

function Pago({ l, retencionPct, parametros, onUsar }: {
  l: Linea; retencionPct: number; parametros: typeof PARAMETROS_VIGENTES; onUsar: (total: number) => void;
}) {
  const [forma, setForma] = useState<FormaPago>('honorarios');
  const [monto, setMonto] = useState(0);
  const [dias, setDias] = useState(/^(d[ií]as?|jornadas?)$/i.test(l.unidad || '') ? Number(l.cantidad) || 1 : 1);
  const total = costoTercero({ forma, monto, dias, retencionPct, parametros });
  return (
    <div className={s.pago}>
      <label className={s.campo}><span>Cómo se le paga</span>
        <select className="input input-sm" value={forma} onChange={e => { setForma(e.target.value as FormaPago); setMonto(0); }}>
          {FORMAS.map(f => <option key={f.clave} value={f.clave}>{f.texto}</option>)}
        </select></label>
      <label className={s.campo}><span>{FORMAS.find(f => f.clave === forma)!.monto}</span>
        <NumeroInput key={forma} className="input input-sm" prefijo="$" min={0} value={monto} onChange={setMonto} /></label>
      {forma === 'contrato' && <label className={s.campo}><span>Días en total</span>
        <NumeroInput className="input input-sm" min={0} decimales={1} value={dias} onChange={setDias} /></label>}
      {total > 0 && <>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => onUsar(total)}>Usar {formatCLP(total)}</button>
        <p className={s.nota}>{forma === 'honorarios' ? `Incluye ${formatCLP(total - monto)} de retención (${String(retencionPct).replace('.', ',')} %). `
          : forma === 'contrato' ? 'Estimado a plazo fijo: incluye cotizaciones, aportes, gratificación y vacaciones. ' : ''}El precio se recalcula con la misma utilidad.</p>
      </>}
    </div>
  );
}
