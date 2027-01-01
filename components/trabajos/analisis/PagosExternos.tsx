'use client';

/**
 * Pagos a externos de un trabajo: lo acordado en la cotización (cómo se le paga y cuánto recibe) contra lo
 * registrado, lo pagado y lo que falta pagar. Las cuentas: pagosExternos() de lib/cotizador/pagoExterno.ts.
 */

import { Bloque } from '@/components/Piezas';
import TablaAdaptable from '@/components/TablaAdaptable';
import { cant, num } from '@/components/trabajos/analisis/comun';
import { NOMBRE_FORMA, type FilaPago } from '@/lib/cotizador/pagoExterno';
import { formatCLP } from '@/utils';

export default function PagosExternos({ filas }: { filas: FilaPago[] }) {
  if (!filas.length) return null;
  const suma = (k: 'acordado' | 'registrado' | 'pagado' | 'porPagar') => filas.reduce((s, f) => s + f[k], 0);
  return (
    <Bloque titulo="Pagos a externos: lo acordado y lo pagado" relleno>
      <TablaAdaptable corte="grande">
        <table className="iv-table" style={{ fontSize: 'var(--fs-sm)', width: '100%' }}>
          <thead><tr><th>Trabajo</th><th>Cómo se le paga</th><th style={num}>Recibe</th><th style={num}>Te cuesta</th><th style={num}>Registrado</th><th style={num}>Pagado</th><th style={num}>Por pagar</th></tr></thead>
          <tbody>
            {filas.map(f => (
              <tr key={f.clave}>
                <td style={{ minWidth: 150 }}>{f.descripcion}</td>
                <td>{f.forma ? NOMBRE_FORMA[f.forma] : 'Sin definir'}</td>
                <td style={num}>{f.recibe ? `${formatCLP(f.recibe)}${f.porDia ? ` (${cant(f.dias)} × ${formatCLP(f.porDia)})` : ''}` : '—'}</td>
                <td style={num}>{formatCLP(f.acordado)}</td>
                <td style={{ ...num, color: f.registrado > f.acordado + 1 ? 'var(--danger)' : undefined }}>{formatCLP(f.registrado)}</td>
                <td style={num}>{formatCLP(f.pagado)}</td>
                <td style={{ ...num, color: f.porPagar > 0 ? 'var(--warning)' : undefined }}>{formatCLP(f.porPagar)}</td>
              </tr>
            ))}
            {filas.length > 1 && <tr style={{ fontWeight: 700 }}><td>Total</td><td /><td /><td style={num}>{formatCLP(suma('acordado'))}</td><td style={num}>{formatCLP(suma('registrado'))}</td>
              <td style={num}>{formatCLP(suma('pagado'))}</td><td style={num}>{formatCLP(suma('porPagar'))}</td></tr>}
          </tbody>
        </table>
      </TablaAdaptable>
      <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>
        Registra los días en «Mano de obra» para que lo pagado se compare con lo acordado. «Por pagar» es lo registrado que todavía no se marca como pagado.</p>
    </Bloque>
  );
}
