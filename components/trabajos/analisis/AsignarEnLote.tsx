'use client';

/**
 * Asignar en lote (fase 29): varios registros de mano de obra o servicios «sin línea» a una línea del
 * presupuesto de una vez (por ejemplo, los días de un socio que quedaron sueltos). Solo los registros
 * de mano de obra (las horas de antes no tienen línea). Cambia la línea y la partida del registro;
 * no cambia su costo.
 */

import { useState } from 'react';
import { Link2, Loader2 } from 'lucide-react';
import type { LineaAnalisis, SinLinea } from '@/lib/analisisProyecto';
import { formatCLP } from '@/utils';

export default function AsignarEnLote({ sueltas, lineas, onAsignar }: {
  sueltas: SinLinea[]; lineas: LineaAnalisis[];
  onAsignar: (ids: string[], linea: { id: string; partida_id: string | null }) => Promise<void>;
}) {
  const asignables = sueltas.filter(s => s.movimientos.some(m => m.origen === 'mano_obra'));
  const destinos = lineas.filter(x => x.linea.id);
  const [elegidas, setElegidas] = useState<Set<string>>(new Set());
  const [destino, setDestino] = useState('');
  const [ocupado, setOcupado] = useState(false);
  if (!asignables.length || !destinos.length) return null;

  const alternar = (clave: string) => setElegidas(x => { const y = new Set(x); if (y.has(clave)) y.delete(clave); else y.add(clave); return y; });
  const asignar = async () => {
    const l = destinos.find(x => x.linea.id === destino)?.linea;
    if (!l?.id) return;
    const ids = asignables.filter(s => elegidas.has(s.clave)).flatMap(s => s.movimientos.filter(m => m.origen === 'mano_obra').map(m => m.id));
    setOcupado(true);
    try { await onAsignar(ids, { id: l.id, partida_id: l.partida_id ?? null }); setElegidas(new Set()); setDestino(''); }
    finally { setOcupado(false); }
  };

  return (
    <div className="panel-y" style={{ padding: '0.7rem 0.8rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span className="label-muted">Asignar lo sin línea a una línea del presupuesto</span>
      {asignables.map(s => (
        <label key={s.clave} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.82rem', color: 'var(--text)' }}>
          <input type="checkbox" checked={elegidas.has(s.clave)} onChange={() => alternar(s.clave)} style={{ accentColor: 'var(--y-brand)' }} />
          <span style={{ flex: 1 }}>{s.etiqueta}</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatCLP(s.gastado)}</span>
        </label>
      ))}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="input input-sm" style={{ flex: '1 1 220px' }} value={destino} onChange={e => setDestino(e.target.value)} aria-label="Línea del presupuesto">
          <option value="">Elegir la línea…</option>
          {destinos.map(x => <option key={x.linea.clave} value={x.linea.id}>{x.linea.descripcion}</option>)}
        </select>
        <button type="button" className="btn btn-primary btn-xs" disabled={!elegidas.size || !destino || ocupado} onClick={asignar}>
          {ocupado ? <Loader2 size={12} className="iv-spin" /> : <Link2 size={12} />} Asignar {elegidas.size || ''}</button>
      </div>
    </div>
  );
}
