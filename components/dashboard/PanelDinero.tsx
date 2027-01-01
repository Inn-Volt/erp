'use client';

/**
 * El dinero en Resultados (fase 15): lo que pregunta el gerente.
 * - Cobrado este mes, por cobrar y vencido (con su antigüedad). Con la cobranza de la fase 25, de
 *   los abonos: por cobrar = los saldos; vencido = lo que el plan de cobro ya esperaba.
 * - Costos del mes: gastos rendidos + compras a proveedores.
 * - Caja de los próximos 30 días: lo que debería entrar menos lo que hay que pagar.
 * - Margen real de los trabajos terminados (solo los que tienen costos cargados) y por cliente.
 * - Mínimo a facturar: cuánto hay que vender al mes para cubrir los sueldos y los gastos fijos (Mano de obra y costos).
 * Cada bloque se muestra solo si la persona tiene el permiso y la tabla existe.
 */

import { useEffect, useState } from 'react';
import NoCargo from '@/components/NoCargo';
import { Bloque, Cifra, Cifras } from '@/components/Piezas';
import { sinFactura } from '@/lib/facturaGasto';
import { noDisponible } from '@/lib/faltaEnBase';
import { supabase } from '@/lib/supabase';
import { leerTodo } from '@/lib/leerTodo';
import { finDeMes, mesDe } from '@/lib/meses';
import { cobroAbierto, saldoCobro as saldo } from '@/lib/cobros';
import { cuentaTrabajo, resumenCobranza } from '@/lib/cobranza';
import { enMonedaExtranjera } from '@/lib/cotizador/planCobro';
import { faseAplicada } from '@/lib/fases';
import { cobranzaService, ivaRatio, planDeTrabajo, totalPesos } from '@/services/cobranza';
import { indicadoresDelDia } from '@/hooks/useValoresDia';
import { costosEmpresaService, type MinimoMes } from '@/services/costosEmpresa';
import { costoReal, type ResultadoTrabajo } from '@/services/trabajos';
import { totalGastosFijos, type GastoFijo } from '@/lib/cotizador/utilidad';
import { PARAMETROS_VIGENTES } from '@/lib/remuneraciones';
import { usePermisos } from '@/hooks/usePermisos';
import { fechaLocal, formatCLP, sumarDias } from '@/utils';

interface Datos {
  cobradoMes: number; porCobrar: number; vencido: number; tramos: [number, number, number];
  gastosMes: number; comprasMes: number | null;
  entra30: number; sale30: number | null;
  margen: { venta: number; costo: number; trabajos: number; sinCostos: number } | null;
  porCliente: { cliente: string; venta: number; costo: number }[];
  gastosFijos: number; ventaNetaMes: number; minimo: MinimoMes | null; margenContribucion: number | null;
}

const pct = (v: number | null) => (v === null ? '—' : `${v.toFixed(1).replace('.', ',')} %`);

export default function PanelDinero({ ventaNetaMes }: { ventaNetaMes: number }) {
  const { puede, cargando } = usePermisos();
  const [d, setD] = useState<Datos | null>(null);
  const [fallo, setFallo] = useState(false);
  const [vuelta, setVuelta] = useState(0);
  const verCobros = puede('facturacion.ver') || puede('facturacion.gestionar');
  const verCostos = puede('cotizaciones.ver_costos');

  useEffect(() => {
    if (cargando || (!verCobros && !verCostos)) return;
    const hoy = fechaLocal(), mes = mesDe(hoy), desde = `${mes}-01`, hasta = finDeMes(mes), en30 = sumarDias(hoy, 30);
    (async () => {
      const [pf, gastos, compras, comprasImpagas, res, ajustes] = await Promise.all([
        verCobros ? leerTodo((a, b) => supabase.from('por_facturar').select('etapa, monto, monto_pagado, fecha_pago, fecha_factura, vencimiento, created_at').order('id').range(a, b)) : Promise.resolve({ data: null }),
        verCostos ? supabase.from('gastos').select('*').gte('fecha', desde).lte('fecha', hasta).neq('estado', 'rechazado') : Promise.resolve({ data: null }),
        supabase.from('compras').select('tipo_doc, neto, exento, total').gte('fecha', desde).lte('fecha', hasta),
        supabase.from('compras').select('total, vencimiento').eq('pagada', false).neq('tipo_doc', 'nota_credito'),
        verCostos ? leerTodo((a, b) => supabase.from('cotizacion_resultado').select('*').order('cotizacion_id').range(a, b)) : Promise.resolve({ data: null }),
        verCostos ? supabase.from('ajustes_cotizacion').select('estructura_costos').eq('id', 1).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      // Un corte de internet no son $0: mejor avisar que mostrar un total falso.
      for (const r of [pf, gastos, compras, comprasImpagas, res, ajustes] as { error?: unknown }[]) if (r.error && !noDisponible(r.error)) throw r.error;
      type PF = { etapa: string; monto: number; monto_pagado: number | null; fecha_pago: string | null; fecha_factura: string | null; vencimiento: string | null; created_at: string };
      const filas = (pf.data || []) as PF[];
      // Por cobrar: lo que falta pagar, tenga o no factura (un anticipo se cobra antes de facturar).
      const abiertas = filas.filter(cobroAbierto);
      const dias = (p: PF) => Math.floor((Date.parse(hoy) - Date.parse(p.fecha_factura || p.created_at.slice(0, 10))) / 864e5);
      const tramos: [number, number, number] = [0, 0, 0];
      for (const p of abiertas) tramos[dias(p) <= 30 ? 0 : dias(p) <= 60 ? 1 : 2] += saldo(p);
      let cobros = {
        cobradoMes: filas.filter(p => p.fecha_pago && p.fecha_pago >= desde && p.fecha_pago <= hasta).reduce((s, p) => s + Number(p.monto_pagado || 0), 0),
        porCobrar: abiertas.reduce((s, p) => s + saldo(p), 0),
        vencido: abiertas.filter(p => p.vencimiento && p.vencimiento < hoy).reduce((s, p) => s + saldo(p), 0),
        tramos,
        entra30: abiertas.filter(p => !p.vencimiento || p.vencimiento <= en30).reduce((s, p) => s + saldo(p), 0),
      };
      // Fase 25: de los abonos de cada trabajo (por cobrar = los saldos; vencido = lo que el plan ya esperaba).
      if (verCobros && await faseAplicada(25)) {
        try {
          const [trabajos, abonos, aj] = await Promise.all([cobranzaService.trabajos(), cobranzaService.abonos(), cobranzaService.ajustes()]);
          const ind = trabajos.some(t => planDeTrabajo(t, aj.plan).some(enMonedaExtranjera)) ? await indicadoresDelDia() : null;
          const valores = ind ? { uf: ind.uf.valor, usd: ind.usd.valor } : undefined;
          const r = resumenCobranza(trabajos.map(t => {
            const terminado = t.trabajo_estado === 'terminado';
            return {
              cuenta: cuentaTrabajo({
                total: totalPesos(t), ivaRatio: ivaRatio(t), plan: planDeTrabajo(t, aj.plan), valores, terminado, ppmPct: aj.ppmPct,
                abonos: abonos.filter(a => a.cotizacion_id === t.id),
              }),
              desde: (terminado && t.trabajo_termino ? t.trabajo_termino : t.aceptada_at)?.slice(0, 10) ?? null,
            };
          }), hoy);
          cobros = {
            cobradoMes: abonos.filter(a => a.fecha >= desde && a.fecha <= hasta).reduce((s, a) => s + a.monto, 0),
            porCobrar: r.porCobrar, vencido: r.atrasado, tramos: r.tramos, entra30: r.atrasado,
          };
        } catch (e) { if (!noDisponible(e)) throw e; /* sin permiso o sin la fase: queda lo de «Por facturar» */ }
      }

      const costoCompra = (c: { tipo_doc: string; neto: number; exento: number; total: number }) =>
        (c.tipo_doc === 'nota_credito' ? -1 : 1) * (['factura', 'factura_exenta', 'nota_credito'].includes(c.tipo_doc) ? Number(c.neto) + Number(c.exento) : Number(c.total));

      // Margen real: trabajos terminados con costos cargados.
      let margen: Datos['margen'] = null;
      let porCliente: Datos['porCliente'] = [];
      if (res.data) {
        const resultados = res.data as ResultadoTrabajo[];
        const { data: terminados, error: sinTerminados } = await supabase.from('cotizaciones').select('id, clientes(nombre_cliente)').eq('estado', 'Aprobada').eq('trabajo_estado', 'terminado');
        if (sinTerminados) throw sinTerminados;
        const term = (terminados || []) as unknown as { id: string; clientes?: { nombre_cliente: string } | null }[];
        const mapa = new Map(resultados.map(r => [r.cotizacion_id, r]));
        const conCostos = term.filter(t => costoReal(mapa.get(t.id)) > 0);
        margen = {
          venta: conCostos.reduce((s, t) => s + Number(mapa.get(t.id)?.venta_neta || 0), 0),
          costo: conCostos.reduce((s, t) => s + costoReal(mapa.get(t.id)), 0),
          trabajos: conCostos.length, sinCostos: term.length - conCostos.length,
        };
        const agrupado = new Map<string, { venta: number; costo: number }>();
        for (const t of conCostos) {
          const k = t.clientes?.nombre_cliente || 'Sin cliente';
          const a = agrupado.get(k) || { venta: 0, costo: 0 };
          a.venta += Number(mapa.get(t.id)?.venta_neta || 0); a.costo += costoReal(mapa.get(t.id));
          agrupado.set(k, a);
        }
        porCliente = [...agrupado.entries()].map(([cliente, v]) => ({ cliente, ...v })).sort((a, b) => b.venta - a.venta).slice(0, 5);
      }
      const est = (ajustes.data as { estructura_costos?: { gastos?: GastoFijo[] } | null } | null)?.estructura_costos;
      const ufDia = est?.gastos?.some(g => g.moneda === 'UF') ? (await indicadoresDelDia())?.uf.valor : null;
      const gastosFijos = totalGastosFijos(est?.gastos, ufDia ?? PARAMETROS_VIGENTES.uf);

      const minimo = verCostos ? await costosEmpresaService.minimoFacturar() : null;

      setD({
        ...cobros, minimo,
        gastosMes: sinFactura((gastos.data || []) as { monto: number; compra_id?: string | null }[]).reduce((s, g) => s + Number(g.monto), 0),
        comprasMes: compras.error ? null : ((compras.data || []) as { tipo_doc: string; neto: number; exento: number; total: number }[]).reduce((s, c) => s + costoCompra(c), 0),
        sale30: comprasImpagas.error ? null : ((comprasImpagas.data || []) as { total: number; vencimiento: string | null }[])
          .filter(c => !c.vencimiento || c.vencimiento <= en30).reduce((s, c) => s + Number(c.total), 0) + gastosFijos,
        margen, porCliente, gastosFijos, ventaNetaMes,
        margenContribucion: margen && margen.venta > 0 ? (margen.venta - margen.costo) / margen.venta : null,
      });
    })().then(() => setFallo(false), () => { setD(null); setFallo(true); });
  }, [cargando, verCobros, verCostos, ventaNetaMes, vuelta]);

  if (fallo) return <NoCargo titulo="No se pudo cargar el dinero" onReintentar={() => { setFallo(false); setVuelta(v => v + 1); }} />;
  if (!d || (!verCobros && !verCostos)) return null;
  const minimo = d.minimo?.real ?? d.minimo?.presupuestado ?? null;
  const caja = d.sale30 === null ? null : d.entra30 - d.sale30;
  const falta = minimo ? minimo - d.ventaNetaMes : 0;

  return (
    <>
      <h2 className="section-label">Dinero</h2>
      <Cifras>
        {verCobros && <Cifra href="/facturacion" titulo="Cobrado este mes" valor={formatCLP(d.cobradoMes)} />}
        {verCobros && (
          <Cifra href="/facturacion" titulo="Por cobrar" valor={formatCLP(d.porCobrar)}
            title={`De 0 a 30 días ${formatCLP(d.tramos[0])} · de 31 a 60 ${formatCLP(d.tramos[1])} · más de 60 ${formatCLP(d.tramos[2])}`}
            detalle={d.vencido > 0 ? <span style={{ color: 'var(--danger)' }}>{formatCLP(d.vencido)} atrasado</span> : 'Nada atrasado'} />
        )}
        {verCostos && (
          <Cifra href={d.comprasMes !== null ? '/compras' : '/gastos'} titulo="Costos del mes" valor={formatCLP(d.gastosMes + (d.comprasMes || 0))}
            detalle={`rendiciones ${formatCLP(d.gastosMes)}${d.comprasMes !== null ? ` · compras ${formatCLP(d.comprasMes)}` : ''}`} />
        )}
        {verCobros && caja !== null && (
          <Cifra titulo="Caja, próximos 30 días" valor={`${caja >= 0 ? '+' : '−'}${formatCLP(Math.abs(caja))}`} color={caja >= 0 ? undefined : 'var(--danger)'}
            title="Lo por cobrar que ya se esperaba o vence en 30 días menos las compras impagas que vencen en 30 días y los gastos fijos del mes"
            detalle={`entra ${formatCLP(d.entra30)} · sale ${formatCLP(d.sale30 || 0)}${d.gastosFijos ? ' (con gastos fijos)' : ''}`} />
        )}
        {verCostos && d.margen && (
          <Cifra href="/trabajos" titulo="Margen real" valor={pct(d.margenContribucion === null ? null : d.margenContribucion * 100)}
            detalle={`${d.margen.trabajos} terminado${d.margen.trabajos === 1 ? '' : 's'} con costos${d.margen.sinCostos ? ` · ${d.margen.sinCostos} sin costos` : ''}`} />
        )}
        {verCostos && (
          <Cifra href="/equipo" titulo="Mínimo a facturar al mes" valor={minimo ? formatCLP(minimo) : '—'}
            title={d.minimo?.real ? `Neto. Para ganar los sueldos presupuestados: ${formatCLP(d.minimo.presupuestado)}` : 'Neto, sin IVA'}
            detalle={minimo ? (falta <= 0 ? <span style={{ color: 'var(--success)' }}>Cubierto este mes</span> : `faltan ${formatCLP(falta)} de venta neta`) : 'Agrega sueldos y gastos fijos'} />
        )}
      </Cifras>
      {d.porCliente.length > 1 && (
        <div className="mb-4"><Bloque titulo="Margen real por cliente" relleno>
          {d.porCliente.map(c => {
            const m = c.venta > 0 ? ((c.venta - c.costo) / c.venta) * 100 : null;
            return (
              <div key={c.cliente} className="flex items-center gap-3 border-t border-line py-2 text-sm first:border-t-0">
                <span className="min-w-0 flex-1 truncate">{c.cliente}</span>
                <span className="tabular-nums text-content-muted">{formatCLP(c.venta)}</span>
                <b className="min-w-16 text-right tabular-nums" style={{ color: m !== null && m < 20 ? 'var(--danger)' : undefined }}>{pct(m)}</b>
              </div>
            );
          })}
        </Bloque></div>
      )}
    </>
  );
}
