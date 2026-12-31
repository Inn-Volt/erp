'use client';

/**
 * ¿La base ya tiene una fase? Lo nuevo de cada fase se muestra solo cuando su SQL ya se
 * ejecutó: así la app sigue funcionando igual mientras tanto (nada se rompe ni pide columnas
 * que todavía no existen). Se revisa una vez por sesión.
 */

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

const MARCAS: Record<number, () => Promise<boolean>> = {
  // Fase 15 (supabase_fase15_revision.sql): compras, horas, aprobación, ficha tributaria…
  15: async () => !(await supabase.from('compras').select('id', { head: true, count: 'exact' }).limit(1)).error,
  // Fase 17 (supabase_fase17_descuentos.sql): descuento máximo por persona.
  17: async () => !(await supabase.from('descuentos_maximos').select('usuario_id', { head: true, count: 'exact' }).limit(1)).error,
  // Fase 19 (supabase_fase19_fondos.sql): fondos por persona (rendiciones 2.0).
  19: async () => !(await supabase.from('fondo_movimientos').select('id', { head: true, count: 'exact' }).limit(1)).error,
  // Fase 20 (supabase_fase20_control_proyecto.sql): partida en gastos/compras/horas y flujo de caja del trabajo.
  20: async () => !(await supabase.from('cotizaciones').select('flujo_plan', { head: true }).limit(1)).error,
  // Las fases 21 y 22 (presupuesto de ejecución, detalle de boletas y análisis de proyecto) son
  // requisito: no tienen marca, la app nueva no funciona sin ellas.
  // Fase 24 (supabase_fase24_forma_pago.sql): cobros en $, UF, dólares o «el resto». Sin ella la base
  // solo crea los cobros en %: la forma de pago no ofrece lo demás.
  24: async () => !(await supabase.from('por_facturar').select('moneda', { head: true }).limit(1)).error,
  // Fase 25 (supabase_fase25_cobranza.sql): cobranza con abonos libres; la facturación queda en pausa.
  25: async () => !(await supabase.from('abonos').select('id', { head: true, count: 'exact' }).limit(1)).error,
  // Fase 26 (supabase_fase26_costos_empresa.sql): personas facturables y el modelo de costos de la empresa.
  26: async () => !(await supabase.from('trabajadores').select('facturable', { head: true }).limit(1)).error,
  // Fase 27 (supabase_fase27_margenes_proyecto.sql): utilidad por proyecto y tipo de trabajo en la cotización.
  27: async () => !(await supabase.from('cotizaciones').select('utilidades', { head: true }).limit(1)).error,
  // Fase 29 (supabase_fase29_cierre_trabajo.sql): cierre del trabajo y lo aprendido al cotizar.
  29: async () => !(await supabase.from('cierres_trabajo').select('cotizacion_id', { head: true, count: 'exact' }).limit(1)).error,
  // Fase 32 (supabase_fase32_remuneraciones.sql): calculadora de remuneraciones en la ficha y gastos fijos en UF.
  32: async () => !(await supabase.from('trabajadores').select('costo_empresa_mes', { head: true }).limit(1)).error,
  // Fase 34 (supabase_fase34_informes_servicio.sql): informes de servicio para el cliente.
  34: async () => !(await supabase.from('informes_servicio').select('id', { head: true, count: 'exact' }).limit(1)).error,
  // Fase 36 (supabase_fase36_facturacion.sql): facturación por abono (facturas, boletas y notas de crédito).
  36: async () => !(await supabase.from('documentos_venta').select('id', { head: true, count: 'exact' }).limit(1)).error,
  // Fase 37 (supabase_fase37_informe_cotizacion.sql): la cotización recuerda de qué informe de servicio salió.
  37: async () => !(await supabase.from('cotizaciones').select('informe_id', { head: true }).limit(1)).error,
  // Fase 38 (supabase_fase38_sueldo_presupuestado.sql): sueldo real y presupuestado, y los costos en un solo módulo.
  38: async () => !(await supabase.from('trabajadores').select('costo_presupuestado_mes', { head: true }).limit(1)).error,
  // Fase 39 (supabase_fase39_propuesta_visita.sql): la propuesta de visita se acepta y se firma en línea.
  39: async () => !(await supabase.from('propuestas_visita').select('id', { head: true, count: 'exact' }).limit(1)).error,
  // Fase 40 (supabase_fase40_portal_cliente.sql): el cliente se registra desde el enlace de la propuesta.
  40: async () => !(await supabase.from('propuestas_visita').select('registrada_at', { head: true }).limit(1)).error,
  // Fase 41 (supabase_fase41_finanzas.sql): finanzas del mes (pagos, planes y tasas de impuestos).
  41: async () => !(await supabase.from('movimientos_empresa').select('id', { head: true, count: 'exact' }).limit(1)).error,
  // Fase 42 (supabase_fase42_finanzas_desde.sql): desde qué día se cuenta y qué queda fuera de Finanzas.
  42: async () => !(await supabase.from('ajustes_cotizacion').select('trabajos_fuera').limit(1)).error,
  // Fase 43 (supabase_fase43_en_vivo.sql): una cotización entre varios, en vivo.
  43: async () => !(await supabase.rpc('es_canal_de_cotizacion', { p_canal: '' })).error,
  // Fase 44 (supabase_fase44_gastos_informe_tarea.sql): un gasto se rinde también en un informe o una tarea.
  44: async () => !(await supabase.from('gastos').select('informe_id, tarea_id').limit(1)).error,
  // Fase 45 (supabase_fase45_gasto_con_factura.sql): un gasto con factura crea su compra.
  45: async () => !(await supabase.from('gastos').select('factura, compra_id').limit(1)).error,
  // Fase 46 (supabase_fase46_visita_a_solicitud.sql): la propuesta de visita con nombre, y el informe desde la solicitud.
  46: async () => !(await supabase.from('informes_servicio').select('solicitud_id', { head: true }).limit(1)).error,
  // Fase 47 (supabase_fase47_doble_factor.sql): el código del celular además de la contraseña.
  47: async () => !(await supabase.rpc('sesion_completa')).error,
};

const cache = new Map<number, Promise<boolean>>();

export function faseAplicada(n: number): Promise<boolean> {
  if (!cache.has(n)) {
    const p = (MARCAS[n]?.() ?? Promise.resolve(false)).catch(() => false);
    cache.set(n, p);
    // Si dio que no (SQL recién ejecutado), se vuelve a preguntar la próxima vez.
    p.then(ok => { if (!ok) setTimeout(() => cache.delete(n), 60_000); });
  }
  return cache.get(n)!;
}

/** `true` cuando la fase está aplicada; `false` mientras no (o mientras se revisa). */
export function useFase(n: number): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => { let vivo = true; faseAplicada(n).then(v => { if (vivo) setOk(v); }); return () => { vivo = false; }; }, [n]);
  return ok;
}
