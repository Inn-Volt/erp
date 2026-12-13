-- ════════════════════════════════════════════════════════════════════════════
-- Fase 32: remuneraciones chilenas en la ficha del personal interno, y gastos fijos en UF.
--   1. trabajadores: lo que se ingresó en la calculadora de sueldo (remuneracion), el costo de la
--      empresa al mes que dio (costo_empresa_mes: imponible con gratificación + colación y
--      movilización + aportes del empleador, con los topes y el impuesto de la ley) y si el costo del
--      día descuenta las vacaciones (15 días hábiles al año = 1,25 días al mes).
--      La cuenta la hace la app (lib/remuneraciones.ts, con pruebas) y la base guarda el resultado:
--      así el costo de un día no cambia solo cuando cambian la UF o la UTM.
--   2. El costo del día y del mes de un interno: con costo_empresa_mes, ese costo (÷ los días que de
--      verdad trabaja, para el día) + otros por día; sin él, la fórmula de las fases 20 y 26.
--   3. Los valores legales (UF, UTM, sueldo mínimo, tasas de AFP, tabla del impuesto…) que se
--      cambian en «Valores legales»: ajustes_cotizacion.parametros_remuneraciones. Los lee cualquiera
--      con sesión (son públicos); los cambia quien ve los sueldos.
--   4. modelo_costos(): los gastos fijos en UF se pasan a pesos con la última UF guardada.
-- Requiere las fases 20, 23 y 26. Idempotente. Si se vuelve a correr la 20 o la 26, correr esta después.
-- ════════════════════════════════════════════════════════════════════════════

-- ─── 1. La ficha ─────────────────────────────────────────────────────────────
ALTER TABLE public.trabajadores ADD COLUMN IF NOT EXISTS remuneracion JSONB
  CHECK (remuneracion IS NULL OR jsonb_typeof(remuneracion) = 'object');
ALTER TABLE public.trabajadores ADD COLUMN IF NOT EXISTS costo_empresa_mes NUMERIC(12,0)
  CHECK (costo_empresa_mes IS NULL OR costo_empresa_mes >= 0);
ALTER TABLE public.trabajadores ADD COLUMN IF NOT EXISTS descuenta_vacaciones BOOLEAN NOT NULL DEFAULT FALSE;

-- ─── 2. Costo del día y del mes ─────────────────────────────────────────────
/** Los días del mes en que se reparte el costo del interno (al menos 1). */
CREATE OR REPLACE FUNCTION public.trabajador_dias_costo(t public.trabajadores)
RETURNS NUMERIC LANGUAGE sql IMMUTABLE AS $$
  SELECT GREATEST(t.dias_mes - CASE WHEN t.descuenta_vacaciones THEN 1.25 ELSE 0 END, 1);
$$;

/** Costo de un día del interno (en pesos). Igual que costoDia() de lib/manoObra.ts. */
CREATE OR REPLACE FUNCTION public.trabajador_costo_dia(t public.trabajadores)
RETURNS NUMERIC LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN t.costo_empresa_mes IS NOT NULL THEN round(t.costo_empresa_mes / public.trabajador_dias_costo(t) + t.otros_dia)
    ELSE round(public.trabajador_sueldo_bruto(t) * (1 + t.aportes_pct / 100) / public.trabajador_dias_costo(t)
               + t.colacion_dia + t.movilizacion_dia + t.otros_dia)
  END;
$$;

/** Costo de un interno al mes. Igual que costoMensual() de lib/costosEmpresa.ts. */
CREATE OR REPLACE FUNCTION public.trabajador_costo_mensual(t public.trabajadores)
RETURNS NUMERIC LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN t.costo_empresa_mes IS NOT NULL THEN round(t.costo_empresa_mes + t.otros_dia * t.dias_mes)
    ELSE round(public.trabajador_sueldo_bruto(t) * (1 + t.aportes_pct / 100) + (t.colacion_dia + t.movilizacion_dia + t.otros_dia) * t.dias_mes)
  END;
$$;

-- ─── 3. Valores legales ──────────────────────────────────────────────────────
ALTER TABLE public.ajustes_cotizacion ADD COLUMN IF NOT EXISTS parametros_remuneraciones JSONB
  CHECK (parametros_remuneraciones IS NULL OR jsonb_typeof(parametros_remuneraciones) = 'object');

/** Los valores legales guardados (null = los que trae la app). */
CREATE OR REPLACE FUNCTION public.parametros_remuneraciones()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.parametros_remuneraciones FROM public.ajustes_cotizacion a WHERE a.id = 1 AND auth.uid() IS NOT NULL;
$$;
REVOKE EXECUTE ON FUNCTION public.parametros_remuneraciones() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parametros_remuneraciones() TO authenticated;

CREATE OR REPLACE FUNCTION public.guardar_parametros_remuneraciones(p JSONB)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.tiene_alguno(ARRAY['gastos.aprobar','configuracion.gestionar']) THEN
    RAISE EXCEPTION 'No tienes permiso para cambiar los valores legales de las remuneraciones.' USING ERRCODE = '42501';
  END IF;
  IF p IS NULL OR jsonb_typeof(p) <> 'object' OR COALESCE(p->>'vigencia', '') !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Los valores legales vienen incompletos (falta el mes).' USING ERRCODE = '23514';
  END IF;
  IF COALESCE(NULLIF(p->>'uf', '')::NUMERIC, 0) <= 0 OR COALESCE(NULLIF(p->>'utm', '')::NUMERIC, 0) <= 0
     OR COALESCE(NULLIF(p->>'sueldo_minimo', '')::NUMERIC, 0) <= 0 THEN
    RAISE EXCEPTION 'La UF, la UTM y el sueldo mínimo tienen que ser mayores que cero.' USING ERRCODE = '23514';
  END IF;
  UPDATE public.ajustes_cotizacion SET parametros_remuneraciones = p WHERE id = 1;
END $$;
REVOKE EXECUTE ON FUNCTION public.guardar_parametros_remuneraciones(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guardar_parametros_remuneraciones(JSONB) TO authenticated;

-- ─── 4. Gastos fijos en UF ───────────────────────────────────────────────────
/** La UF para pasar a pesos: la última guardada del día (Calculadora HH), o la de respaldo. */
CREATE OR REPLACE FUNCTION public._uf_referencia()
RETURNS NUMERIC LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT i.uf FROM public.hh_indicadores i ORDER BY i.fecha DESC LIMIT 1),
                  (SELECT h.uf_respaldo FROM public.hh_parametros h WHERE h.id = 1));
$$;
REVOKE EXECUTE ON FUNCTION public._uf_referencia() FROM PUBLIC, anon, authenticated;

-- Igual que en la fase 26, con los gastos en UF pasados a pesos (sin UF, esos gastos quedan en $0).
CREATE OR REPLACE FUNCTION public.modelo_costos()
RETURNS TABLE (personas INT, horas_facturables NUMERIC, costo_equipo NUMERIC, gastos_fijos NUMERIC, meta_mes NUMERIC,
               tarifa_equilibrio NUMERIC, operacion_dia NUMERIC)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_est JSONB; v_horas NUMERIC := public._horas_facturables_omision(); v_uf NUMERIC := COALESCE(public._uf_referencia(), 0);
BEGIN
  IF NOT public.tiene_alguno(ARRAY['cotizaciones.ver_costos','gastos.aprobar','configuracion.gestionar','dashboard.ver','hh.configurar']) THEN
    RETURN;
  END IF;
  SELECT a.estructura_costos INTO v_est FROM public.ajustes_cotizacion a WHERE a.id = 1;
  RETURN QUERY
    WITH p AS (
      SELECT public.trabajador_costo_mensual(t) AS costo, COALESCE(t.horas_facturables_mes, v_horas) AS horas
      FROM public.trabajadores t WHERE t.activo AND t.facturable AND t.tipo = 'interno'
    ), tot AS (
      SELECT count(*)::INT AS n, COALESCE(SUM(p.horas), 0) AS horas, COALESCE(SUM(p.costo), 0) AS costo FROM p
    ), g AS (
      SELECT COALESCE(SUM(CASE WHEN x->>'moneda' = 'UF' THEN round(COALESCE(NULLIF(x->>'monto', '')::NUMERIC, 0) * v_uf)
                               ELSE COALESCE(NULLIF(x->>'monto', '')::NUMERIC, 0) END), 0) AS fijos
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_est->'gastos') = 'array' THEN v_est->'gastos' ELSE '[]'::JSONB END) x
    )
    SELECT tot.n, tot.horas, tot.costo, g.fijos, tot.costo + g.fijos,
           CASE WHEN tot.horas > 0 THEN round((tot.costo + g.fijos) / tot.horas) END,
           COALESCE(NULLIF(NULLIF(v_est->>'operacion_dia', ''), '0')::NUMERIC, 30000)
    FROM tot, g;
END $$;
GRANT EXECUTE ON FUNCTION public.modelo_costos() TO authenticated;
