'use client';

/**
 * Pagos a externos de un trabajo: lo acordado en «¿Vamos bien?» (o en el presupuesto) contra lo registrado, lo
 * pagado y lo que falta pagar. Las cuentas: pagosExternos() de lib/cotizador/gente.ts.
 */

import { Bloque } from '@/components/Piezas';
import TablaAdaptable from '@/components/TablaAdaptable';
import { cant, num } from '@/components/trabajos/analisis/comun';
import { nombrePartida } from '@/components/trabajos/analisis/Materiales';
import type { PartidaOpcion } from '@/lib/controlProyecto';
import type { FilaPago } from '@/lib/cotizador/gente';
import { formatCLP } from '@/utils';

export default function PagosExternos({ filas, partidas }: { filas: FilaPago[]; partidas: PartidaOpcion[] }) {
  if (!filas.length) return null;
  const suma = (k: 'personas' | 'recibe' | 'acordado' | 'registrado' | 'pagado' | 'porPagar') => filas.reduce((s, f) => s + f[k], 0);
  return (
    <Bloque titulo="Pagos a externos: lo acordado y lo pagado" relleno>
      <TablaAdaptable corte="grande">
        <table className="iv-table" style={{ fontSize: 'var(--fs-sm)', width: '100%' }}>
          <thead><tr><th>Quién</th><th>Partida</th><th style={num}>Personas</th><th>Acuerdo</th><th style={num}>Reciben</th><th style={num}>Te cuesta</th><th style={num}>Registrado</th><th style={num}>Pagado</th><th style={num}>Por pagar</th></tr></thead>
          <tbody>
            {filas.map(f => (
              <tr key={f.clave}>
                <td style={{ minWidth: 130 }}>{f.nombre}</td>
                <td>{f.partidaId ? nombrePartida(partidas, f.partidaId) : 'Todo el proyecto'}</td>
                <td style={num}>{cant(f.personas)}</td>
                <td>{f.detalle || '—'}</td>
                <td style={num}>{formatCLP(f.recibe)}</td>
                <td style={num}>{formatCLP(f.acordado)}</td>
                <td style={{ ...num, color: f.registrado > f.acordado + 1 ? 'var(--danger)' : undefined }}>{formatCLP(f.registrado)}</td>
                <td style={num}>{formatCLP(f.pagado)}</td>
                <td style={{ ...num, color: f.porPagar > 0 ? 'var(--warning)' : undefined }}>{formatCLP(f.porPagar)}</td>
              </tr>
            ))}
            {filas.length > 1 && <tr style={{ fontWeight: 700 }}><td>Total</td><td /><td style={num}>{cant(suma('personas'))}</td><td /><td style={num}>{formatCLP(suma('recibe'))}</td><td style={num}>{formatCLP(suma('acordado'))}</td>
              <td style={num}>{formatCLP(suma('registrado'))}</td><td style={num}>{formatCLP(suma('pagado'))}</td><td style={num}>{formatCLP(suma('porPagar'))}</td></tr>}
          </tbody>
        </table>
      </TablaAdaptable>
      <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>
        Registra los días en «Mano de obra» para que lo pagado se compare con lo acordado. «Por pagar» es lo registrado que todavía no se marca como pagado.</p>
    </Bloque>
  );
}
