'use client';

/**
 * Resultados: cómo va el negocio. Lo vendido, el dinero, la meta del mes, de la solicitud a la venta y
 * por qué se pierden. Lo que hay que hacer hoy está en Inicio.
 */

import { useEffect, useState } from 'react';
import MetaDelMes from '@/components/dashboard/MetaDelMes';
import PanelDinero from '@/components/dashboard/PanelDinero';
import NoCargo from '@/components/NoCargo';
import PageHeader from '@/components/PageHeader';
import { Avance, Bloque, Cifra, Cifras } from '@/components/Piezas';
import { usePermisos } from '@/hooks/usePermisos';
import { useToast } from '@/hooks/useToast';
import { agendaService } from '@/services/agenda';
import { cotizacionesService } from '@/services/cotizaciones';
import { solicitudesService } from '@/services/solicitudes';
import type { KpiData } from '@/types';
import { fechaLocal, formatCLP } from '@/utils';

const CERRADAS = ['CERRADA', 'CANCELADA', 'NO_VIABLE', 'COTIZACION_GENERADA'];

export default function ResultadosPage() {
  // La meta del mes son cifras internas (costos).
  const { puede } = usePermisos();
  const { error: toastError } = useToast();
  const verMeta = puede('cotizaciones.ver_costos') || puede('gastos.aprobar');
  const [k, setK] = useState<KpiData | null>(null);
  const [fallo, setFallo] = useState(false);
  const [vuelta, setVuelta] = useState(0);
  const [antes, setAntes] = useState<{ solicitudes: number | null; visitas: number | null }>({ solicitudes: null, visitas: null });
  const [motivos, setMotivos] = useState<[string, number][]>([]);

  useEffect(() => {
    cotizacionesService.getKpis().then(setK).catch(() => { setFallo(true); toastError('No se pudieron cargar los resultados'); });
    cotizacionesService.getMotivosPerdida().then(m => setMotivos(Object.entries(m).sort((a, b) => b[1] - a[1]))).catch(() => {});
    const hoy = fechaLocal();
    Promise.all([
      solicitudesService.getAll().then(l => l.filter(x => !CERRADAS.includes(x.estado)).length).catch(() => null),
      agendaService.getAll().then(l => l.filter(a => a.fecha >= hoy && !['Cancelada', 'Realizada'].includes(a.estado)).length).catch(() => null),
    ]).then(([solicitudes, visitas]) => setAntes({ solicitudes, visitas }));
  }, [toastError, vuelta]);

  const perdidas = motivos.reduce((s, [, n]) => s + n, 0);
  return (
    <div className="anim-in">
      <PageHeader title="Resultados" subtitle="Cómo va el negocio: ventas, dinero y meta del mes. Los montos van sin IVA salvo los cobros." />
      {fallo ? <NoCargo titulo="No se pudieron cargar los resultados" onReintentar={() => { setFallo(false); setVuelta(v => v + 1); }} /> : !k ? <div className="skeleton" style={{ height: 260 }} /> : <>
        <Cifras>
          <Cifra titulo="Ventas del mes" valor={formatCLP(k.venta_mes || 0)} detalle={`${formatCLP(k.venta_acumulada || 0)} en total`} />
          <Cifra href="/cotizador/historial?ver=Enviada" titulo="Esperan respuesta" valor={formatCLP(k.pendiente_pipeline || 0)} detalle={`${k.pendientes || 0} cotizaciones`} />
          <Cifra titulo="Tasa de cierre" valor={k.tasa_cierre != null ? `${k.tasa_cierre} %` : '—'} detalle={`${k.aceptadas || 0} ganadas · ${k.rechazadas || 0} perdidas`} />
          <Cifra titulo="Venta promedio" valor={formatCLP(k.ticket_promedio || 0)} detalle={`${k.total_cotizaciones || 0} cotizaciones hechas`} />
        </Cifras>

        <PanelDinero ventaNetaMes={k.venta_mes || 0} />
        {verMeta && <MetaDelMes ventaMesKpi={k.venta_mes || 0} tasaCierre={k.tasa_cierre ?? null} />}

        <h2 className="section-label">De la solicitud a la venta</h2>
        <Cifras>
          <Cifra href="/solicitudes" titulo="Solicitudes abiertas" valor={antes.solicitudes ?? '—'} />
          <Cifra href="/agenda" titulo="Visitas agendadas" valor={antes.visitas ?? '—'} />
          <Cifra href="/cotizador/historial?ver=Enviada" titulo="Cotizaciones enviadas" valor={k.pendientes || 0} />
          <Cifra href="/cotizador/historial?ver=Aprobada" titulo="Ventas concretadas" valor={k.aceptadas || 0} />
        </Cifras>

        {motivos.length > 0 && (
          <Bloque titulo="Por qué se pierden ventas" relleno>
            <div className="flex flex-col gap-3">
              {motivos.map(([m, n]) => (
                <div key={m}>
                  <div className="mb-1 flex justify-between gap-3 text-sm"><span>{m}</span><span className="text-content-muted">{n} · {Math.round((n / perdidas) * 100)} %</span></div>
                  <Avance pct={(n / perdidas) * 100} color="var(--danger)" />
                </div>
              ))}
            </div>
          </Bloque>
        )}
      </>}
    </div>
  );
}
