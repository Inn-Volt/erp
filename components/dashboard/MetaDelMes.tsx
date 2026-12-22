'use client';

/**
 * Tablero del mes (fase 30): ¿alcanza el mes para los sueldos y los gastos fijos?, cómo vienen los
 * próximos 3 meses y qué trabajos dejaron más. Solo con permiso de ver costos (cifras internas).
 * La cuenta está en lib/metaMensual.ts; los datos, en services/metaMensual.ts.
 */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Bar, BarChart, CartesianGrid, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarRange, Target, Trophy } from 'lucide-react';
import { mesActual, mesLocal, proximosMeses, rankings, type CotMeta, type Modelo, type Terminado } from '@/lib/metaMensual';
import { nombreMes } from '@/lib/meses';
import { sueldosDelMes, type ModeloCostos } from '@/lib/costosEmpresa';
import { costosEmpresaService } from '@/services/costosEmpresa';
import { metaMensualService } from '@/services/metaMensual';
import { useOscuro } from '@/hooks/useOscuro';
import { formatCLP, formatFolio } from '@/utils';
import s from './MetaDelMes.module.css';
import TablaAdaptable from '@/components/TablaAdaptable';

// Los mismos dos colores del flujo de caja (validados para daltonismo en claro y oscuro).
const SERIES = {
  claro: { aprobado: '#2a78d6', pipeline: '#eb6834', grilla: '#e7e3d9', eje: '#77705f' },
  oscuro: { aprobado: '#3987e5', pipeline: '#d95926', grilla: '#38352d', eje: '#a39d8e' },
};
const millones = (v: number) => (Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(1).replace('.', ',')} M` : `$${Math.round(v / 1000)} mil`);
const pct = (v: number | null) => (v === null ? '—' : `${String(v).replace('.', ',')} %`);
const horas = (v: number) => `${String(Math.round(v * 10) / 10).replace('.', ',')} h`;
const NOMBRE_SERIE: Record<string, string> = { aprobado: 'Aprobado por ejecutar', pipeline: 'Pipeline ponderado' };

interface Datos {
  modelo: Modelo | null; detalle: ModeloCostos | null; aprobadas: CotMeta[]; pendientes: CotMeta[];
  cobranza: { cobrado: number; sii: number; porCobrar: number } | null; terminados: Terminado[];
}

export default function MetaDelMes({ ventaMesKpi, tasaCierre }: {
  /** «Ventas del mes» de los KPI, para mostrar que cuadra. */
  ventaMesKpi: number; tasaCierre: number | null;
}) {
  const oscuro = useOscuro();
  const col = oscuro ? SERIES.oscuro : SERIES.claro;
  const [d, setD] = useState<Datos | null>(null);
  const [fallo, setFallo] = useState(false);
  useEffect(() => {
    Promise.all([costosEmpresaService.modelo(), costosEmpresaService.detalle(), metaMensualService.cotizaciones(), metaMensualService.cobranza(), metaMensualService.terminados()])
      .then(([m, detalle, c, cob, ter]) => setD({ modelo: m, detalle, ...c, cobranza: cob, terminados: ter }))
      .catch(() => setFallo(true));
  }, []);
  const mes = mesLocal(new Date().toISOString());
  const calc = useMemo(() => d && {
    actual: mesActual({ aprobadas: d.aprobadas, mes, modelo: d.modelo }),
    proximos: proximosMeses({ aprobadas: d.aprobadas, pendientes: d.pendientes, tasaCierre, mes, modelo: d.modelo }),
    rank: rankings(d.terminados),
  }, [d, mes, tasaCierre]);

  if (fallo) return <section className={`panel-y ${s.panel}`}><p className={s.nota}>No se pudo cargar la meta del mes.</p></section>;
  if (!d || !calc) return <section className={`panel-y ${s.panel}`}><div className={`skeleton ${s.cargando}`} /></section>;
  const { actual: a, proximos, rank } = calc;
  const sinModelo = !d.modelo || d.modelo.metaMes <= 0;
  const difVenta = ventaMesKpi - a.venta;
  const sueldos = d.detalle && a.metaReal !== null ? sueldosDelMes(a.contribucion, d.detalle) : null;

  return (
    <section className={`panel-y ${s.panel}`} aria-label="Meta del mes">
      <div className={s.cabeza}>
        <p className="section-label"><Target size={12} /> Meta del mes · {nombreMes(mes)}</p>
        <Link href="/equipo" className="btn btn-ghost btn-xs">Mano de obra y costos</Link>
      </div>

      {sinModelo ? (
        <p className={s.nota}>Para ver la meta del mes (sueldos + gastos fijos), agrega a las personas y los gastos en <Link href="/equipo">Mano de obra y costos</Link>.</p>
      ) : (
        <div className={s.tarjetas}>
          <div className={s.tarjeta}>
            <span className={s.etiqueta}>Queda de lo aprobado, para sueldos y gastos fijos</span>
            <b className={s.valor}>{formatCLP(a.contribucion)}</b>
            <span className={s.sub}>de {formatCLP(a.meta)} · {pct(a.cumplido)}</span>
            <Barra v={a.contribucion} de={a.meta} />
            {a.metaReal !== null && <span className={s.sub}>Mínimo del mes ({formatCLP(a.metaReal)}): {a.faltaReal > 0 ? <>faltan <b className={s.falta}>{formatCLP(a.faltaReal)}</b></> : <b className={s.cubierto}>cubierto</b>}</span>}
            <span className={s.sub}>{a.metaReal !== null && 'Con los sueldos presupuestados: '}{a.falta > 0 ? <>faltan <b className={s.falta}>{formatCLP(a.falta)}</b></> : <b className={s.cubierto}>meta cubierta</b>}</span>
          </div>
          {sueldos && (
            <div className={s.tarjeta}>
              <span className={s.etiqueta}>Con eso, este mes alcanza para (líquido)</span>
              {sueldos.nivel === 'pierde' ? <span className={s.sub}>Todavía no alcanza a los sueldos reales.</span>
                : sueldos.personas.map(p => <span key={p.id} className={s.sueldo}><span>{p.nombre}</span><b>{formatCLP(p.alcanza)}</b></span>)}
            </div>
          )}
          <div className={s.tarjeta}>
            <span className={s.etiqueta}>Horas propias vendidas</span>
            <b className={s.valor}>{horas(a.horasVendidas)}</b>
            <span className={s.sub}>de {horas(a.horasDisponibles)} disponibles</span>
            <Barra v={a.horasVendidas} de={a.horasDisponibles} />
            {a.sinDato > 0 && <span className={s.sub}>{a.sinDato} {a.sinDato === 1 ? 'cotización' : 'cotizaciones'} sin dato (de antes, sin propio/externo)</span>}
          </div>
          {d.cobranza && (
            <div className={s.tarjeta}>
              <span className={s.etiqueta}>Cobrado en el mes</span>
              <b className={s.valor}>{formatCLP(d.cobranza.cobrado)}</b>
              <span className={s.sub}>por cobrar {formatCLP(d.cobranza.porCobrar)}</span>
              <span className={s.sub}>aparta para el SII <b>{formatCLP(d.cobranza.sii)}</b></span>
            </div>
          )}
        </div>
      )}
      <p className={s.nota}>
        {a.trabajos} trabajo{a.trabajos === 1 ? '' : 's'} aprobado{a.trabajos === 1 ? '' : 's'} en el mes, venta neta {formatCLP(a.venta)}
        {Math.abs(difVenta) <= 1 ? ' (igual a «Ventas del mes»).' : ` (difiere de «Ventas del mes» en ${formatCLP(difVenta)}: hubo cambios entre las dos lecturas; recarga).`}
        {' '}Lo que queda es la venta menos materiales, externos y gastos de terreno cotizados.
      </p>

      {!sinModelo && (
        <>
          <p className={`section-label ${s.subtitulo}`}><CalendarRange size={12} /> Próximos 3 meses</p>
          <div className={s.grafico} role="img" aria-label="Próximos 3 meses: aprobado por ejecutar y pipeline ponderado contra la meta">
            <ResponsiveContainer>
              <BarChart data={proximos.map(p => ({ ...p, nombre: nombreMes(p.mes) }))} margin={{ top: 16, right: 8, bottom: 0, left: 8 }}>
                <CartesianGrid stroke={col.grilla} vertical={false} />
                <XAxis dataKey="nombre" tick={{ fontSize: 11, fill: col.eje }} axisLine={{ stroke: col.grilla }} tickLine={false} />
                <YAxis tickFormatter={millones} tick={{ fontSize: 11, fill: col.eje }} axisLine={false} tickLine={false} width={64}
                  domain={[0, (max: number) => Math.max(max, a.meta * 1.1)]} />
                <Tooltip formatter={(v: number, n: string) => [formatCLP(Number(v)), NOMBRE_SERIE[n] || n]}
                  contentStyle={{ background: 'var(--bg2)', border: '1px solid var(--border2)', borderRadius: 8, fontSize: 12, color: 'var(--text)' }}
                  labelStyle={{ color: 'var(--muted)' }} cursor={{ fill: col.grilla, opacity: 0.4 }} />
                <Legend formatter={(n: string) => <span className={s.leyenda}>{NOMBRE_SERIE[n] || n}</span>} />
                <ReferenceLine y={a.meta} stroke={col.eje} strokeDasharray="6 4"
                  label={{ value: `Meta ${millones(a.meta)}`, position: 'insideTopRight', fontSize: 11, fill: col.eje }} />
                <Bar dataKey="aprobado" stackId="m" fill={col.aprobado} maxBarSize={56} isAnimationActive={false} />
                <Bar dataKey="pipeline" stackId="m" fill={col.pipeline} maxBarSize={56} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <TablaAdaptable corte="chico">
            <table className={`iv-table ${s.tabla}`}>
              <thead><tr><th>Mes</th><th>Aprobado</th><th>Pipeline ponderado</th><th>Meta</th><th>Brecha</th><th>Horas propias por vender</th></tr></thead>
              <tbody>{proximos.map(p => (
                <tr key={p.mes}>
                  <td>{nombreMes(p.mes)}</td><td>{formatCLP(p.aprobado)}</td><td>{formatCLP(p.pipeline)}</td><td>{formatCLP(p.meta)}</td>
                  <td className={p.brecha > 0 ? s.falta : s.cubierto}>{p.brecha > 0 ? formatCLP(p.brecha) : 'Cubierta'}</td>
                  <td>{p.horasPorVender === null ? '—' : p.brecha > 0 ? `${p.horasPorVender} h` : '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          </TablaAdaptable>
          <p className={s.nota}>
            Aprobado: los trabajos por ejecutar que parten ese mes (fecha de inicio o de aprobación). Pipeline: lo que espera respuesta × la tasa de cierre
            ({tasaCierre === null ? 'sin historial' : `${tasaCierre} %`}), en el mes siguiente. Horas por vender: la brecha a la hora promedio
            {d.modelo?.tarifaEquilibrio ? ` (${formatCLP(d.modelo.tarifaEquilibrio)}/h)` : ''}.
          </p>
        </>
      )}

      {d.terminados.length > 0 && (
        <>
          <p className={`section-label ${s.subtitulo}`}><Trophy size={12} /> Trabajos terminados</p>
          <div className={s.rankings}>
            <Ranking titulo="Por valor de la hora propia" vacio="Sin cierres con horas propias (se cierran en los costos del trabajo)."
              filas={rank.porValorHora.map(t => ({ clave: t.id, nombre: `${formatFolio(t.folio)} ${t.titulo || ''}`, valor: `${formatCLP(t.valorHora || 0)}/h` }))} />
            <Ranking titulo="Por margen real" vacio="Sin trabajos terminados con costos cargados."
              filas={rank.porMargen.map(t => ({ clave: t.id, nombre: `${formatFolio(t.folio)} ${t.titulo || ''}`, valor: pct(t.margen) }))} />
            <Ranking titulo="Por tipo de trabajo" vacio="Sin trabajos terminados con costos cargados."
              filas={rank.porTipo.map(g => ({ clave: g.nombre, nombre: `${g.nombre} (${g.trabajos})`, valor: `${pct(g.margen)}${g.valorHora ? ` · ${formatCLP(g.valorHora)}/h` : ''}` }))} />
            <Ranking titulo="Por cliente" vacio="Sin trabajos terminados con costos cargados."
              filas={rank.porCliente.map(g => ({ clave: g.nombre, nombre: `${g.nombre} (${g.trabajos})`, valor: `${formatCLP(g.utilidad)} · ${pct(g.margen)}` }))} />
          </div>
        </>
      )}
    </section>
  );
}

function Barra({ v, de }: { v: number; de: number }) {
  const ancho = de > 0 ? Math.min(100, Math.max(0, (v / de) * 100)) : 0;
  return <span className={s.barra} aria-hidden><span className={ancho >= 100 ? s.rellenoOk : s.relleno} style={{ width: `${ancho}%` }} /></span>;
}

function Ranking({ titulo, filas, vacio }: { titulo: string; filas: { clave: string; nombre: string; valor: string }[]; vacio: string }) {
  return (
    <div className={s.ranking}>
      <span className={s.etiqueta}>{titulo}</span>
      {filas.length === 0 ? <p className={s.nota}>{vacio}</p> : (
        <ol className={s.lista}>{filas.map(f => <li key={f.clave}><span>{f.nombre}</span><b>{f.valor}</b></li>)}</ol>
      )}
    </div>
  );
}
