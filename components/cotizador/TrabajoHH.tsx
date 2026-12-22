'use client';

/**
 * Trabajo con tarifa HH, desde el cotizador: el mismo «Agregar trabajo» de la Calculadora HH (trabajo
 * tipo, quién lo hace y cuánto). Entra como una línea de mano de obra con su precio de tarifa y lo que
 * vale la hora de quien lo hace (Mano de obra y costos): la utilidad que muestra el cotizador es la de verdad.
 */

import { useEffect, useState } from 'react';
import AgregarTrabajo from '@/components/hh/AgregarTrabajo';
import { Hoja } from '@/components/hh/comun';
import { ayudasCatalogo } from '@/components/hh/catalogo';
import FaltaSQL from '@/components/FaltaSQL';
import { trabajoParaCotizar, type HorasDelEquipo, type TrabajoCotizado } from '@/lib/hh/aCotizacion';
import type { Indicadores } from '@/lib/hh/calculo';
import { respaldoDia } from '@/lib/hh/indicadores';
import { totalesDe } from '@/lib/hh/lineas';
import { faltaFase23, hhService, mensajeHH, type CatalogoHH } from '@/services/hh';

export default function TrabajoHH({ miId, onAgregar, onCerrar }: {
  miId: string | null; onAgregar: (t: TrabajoCotizado) => void; onCerrar: () => void;
}) {
  const [datos, setDatos] = useState<{ cat: CatalogoHH; ind: Indicadores; horaDe?: HorasDelEquipo } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [falta, setFalta] = useState(false);

  useEffect(() => {
    let vigente = true;
    Promise.all([hhService.catalogo(), hhService.indicadores().catch(() => null)])
      .then(async ([cat, dia]) => {
        const d = dia ?? respaldoDia(cat.parametros);
        const horaDe = await hhService.horasDelEquipo(cat.personas);
        if (vigente) setDatos({ cat, ind: { uf: d.uf.valor, usd: d.usd.valor }, horaDe });
      })
      .catch(e => { if (!vigente) return; if (faltaFase23(e)) setFalta(true); else setError(mensajeHH(e, 'No se pudieron cargar las tarifas.')); });
    return () => { vigente = false; };
  }, []);

  if (!datos) {
    return (
      <Hoja titulo="Trabajo con tarifa HH" onCerrar={onCerrar}>
        {falta ? <FaltaSQL archivo="supabase_fase23_calculo_hh.sql" /> : error ? <p style={{ color: 'var(--danger)' }}>{error}</p> : <div className="skeleton" style={{ height: 220 }} />}
      </Hoja>
    );
  }
  const { cat, ind, horaDe } = datos;
  const p = cat.parametros;
  const ay = ayudasCatalogo(cat, miId);
  return (
    <AgregarTrabajo ay={ay} trabajos={cat.trabajos.filter(t => t.activo)} inicial={null} ind={ind} p={p} conUrgencia onCerrar={onCerrar}
      onGuardar={(l, urgente) => onAgregar(trabajoParaCotizar(
        { ...l, horas_reales: l.horas_reales || 0, subtotal: totalesDe([l], { urgencia: false, materiales_clp: 0, margen_materiales: 0, operacion: [], gestion_pct: 0 }, ind, p).lineas[0].subtotal },
        urgente ? 1 + p.recargo_urgencia : 1, id => ay.cargo.get(id)?.sueldo_mercado_clp ?? null, p, horaDe,
      ))} />
  );
}
