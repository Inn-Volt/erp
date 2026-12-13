-- ════════════════════════════════════════════════════════════════════════════
-- Fase 26: costos de la empresa, una sola fuente de verdad.
-- Las horas de los socios y del personal interno que se cobra (facturables) pagan sus sueldos y los
-- gastos fijos. De ahí sale la tarifa de equilibrio: (costo del equipo facturable + gastos fijos) ÷
-- horas facturables del mes, y la meta del mes (lo que hay que generar para cubrirlos).
-- La utilidad NO se configura aquí: se decide en cada cotización (por partida o por ítem).
--   1. trabajadores.facturable y horas_facturables_mes (vacío = las horas por omisión del modelo).
--   2. Costo mensual de un interno (trabajador_costo_mensual), igual que lib/costosEmpresa.ts.
--   3. modelo_costos(): la tarifa de equilibrio y la meta SIN sueldos, para quien cotiza o ve costos.
--   4. equipo_para_cotizar(): el costo del día de cada persona para la cuadrilla, sin sueldos
--      (lo propio a tarifa de equilibrio; lo externo con su boleta de honorarios).
--   5. guardar_parametros_costos(): horas facturables por omisión y operación por día en terreno
--      (dentro de ajustes_cotizacion.estructura_costos), para quien ve los sueldos.
-- Requiere las fases 13, 15 y 20. Idempotente. Las columnas nuevas siguen el RLS de trabajadores
-- (los sueldos solo los ve quien los ve hoy).
-- ════════════════════════════════════════════════════════════════════════════

-- ─── 1. Quién se cobra ───────────────────────────────────────────────────────
ALTER TABLE public.trabajadores ADD COLUMN IF NOT EXISTS facturable BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.trabajadores ADD COLUMN IF NOT EXISTS horas_facturables_mes NUMERIC(5,1)
  CHECK (horas_facturables_mes IS NULL OR (horas_facturables_mes > 0 AND horas_facturables_mes <= 300));

-- ─── 2. Costo mensual de un interno ─────────────────────────────────────────
-- bruto × (1 + aportes %) + (colación + movilización + otros por día) × días del mes.
CREATE OR REPLACE FUNCTION public.trabajador_costo_mensual(t public.trabajadores)
RETURNS NUMERIC LANGUAGE sql IMMUTABLE AS $$
  SELECT round(public.trabajador_sueldo_bruto(t) * (1 + t.aportes_pct / 100) + (t.colacion_dia + t.movilizacion_dia + t.otros_dia) * t.dias_mes);
$$;

-- Las horas facturables al mes por omisión (estructura_costos.horas_facturables o 120).
CREATE OR REPLACE FUNCTION public._horas_facturables_omision()
RETURNS NUMERIC LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT NULLIF(NULLIF(a.estructura_costos->>'horas_facturables', ''), '0')::NUMERIC
                   FROM public.ajustes_cotizacion a WHERE a.id = 1), 120);
$$;
REVOKE EXECUTE ON FUNCTION public._horas_facturables_omision() FROM PUBLIC, anon, authenticated;

-- ─── 3. El modelo, sin sueldos ───────────────────────────────────────────────
-- Para quien cotiza viendo costos, quien ve el tablero o quien ve los sueldos. Sin personas
-- facturables o sin horas, la tarifa queda vacía (sin dividir por cero).
CREATE OR REPLACE FUNCTION public.modelo_costos()
RETURNS TABLE (personas INT, horas_facturables NUMERIC, costo_equipo NUMERIC, gastos_fijos NUMERIC, meta_mes NUMERIC,
               tarifa_equilibrio NUMERIC, operacion_dia NUMERIC)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_est JSONB; v_horas NUMERIC := public._horas_facturables_omision();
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
      SELECT COALESCE(SUM(COALESCE(NULLIF(x->>'monto', '')::NUMERIC, 0)), 0) AS fijos
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_est->'gastos') = 'array' THEN v_est->'gastos' ELSE '[]'::JSONB END) x
    )
    SELECT tot.n, tot.horas, tot.costo, g.fijos, tot.costo + g.fijos,
           CASE WHEN tot.horas > 0 THEN round((tot.costo + g.fijos) / tot.horas) END,
           COALESCE(NULLIF(NULLIF(v_est->>'operacion_dia', ''), '0')::NUMERIC, 30000)
    FROM tot, g;
END $$;
GRANT EXECUTE ON FUNCTION public.modelo_costos() TO authenticated;

-- ─── 4. El costo del día de cada persona, para cotizar (sin sueldos) ────────
-- Interno facturable: tarifa de equilibrio × sus horas del día (sus horas pagan los fijos).
-- Interno no facturable: su costo real del día. Externo: su jornada con la retención si da boleta.
CREATE OR REPLACE FUNCTION public.equipo_para_cotizar()
RETURNS TABLE (id UUID, tipo TEXT, nombre TEXT, oficio TEXT, usuario_id UUID, facturable BOOLEAN, horas_dia NUMERIC, costo_dia NUMERIC)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_equilibrio NUMERIC; v_ret NUMERIC;
BEGIN
  IF NOT public.tiene_alguno(ARRAY['cotizaciones.ver_costos','gastos.aprobar','configuracion.gestionar','hh.configurar']) THEN
    RETURN;
  END IF;
  SELECT m.tarifa_equilibrio INTO v_equilibrio FROM public.modelo_costos() m;
  SELECT COALESCE(a.retencion_honorarios, 15.25) INTO v_ret FROM public.ajustes_cotizacion a WHERE a.id = 1;
  RETURN QUERY
    SELECT t.id, t.tipo, t.nombre, t.oficio, t.usuario_id, t.facturable, t.horas_dia,
           CASE
             WHEN t.tipo = 'interno' AND t.facturable AND v_equilibrio IS NOT NULL THEN round(v_equilibrio * t.horas_dia)
             WHEN t.tipo = 'interno' THEN public.trabajador_costo_dia(t)
             WHEN t.honorarios THEN round(t.valor_jornada / (1 - COALESCE(v_ret, 15.25) / 100))
             ELSE t.valor_jornada
           END
    FROM public.trabajadores t
    WHERE t.activo
    ORDER BY t.tipo, t.facturable DESC, t.nombre;
END $$;
GRANT EXECUTE ON FUNCTION public.equipo_para_cotizar() TO authenticated;

-- ─── 5. Parámetros del modelo (dentro de estructura_costos) ──────────────────
CREATE OR REPLACE FUNCTION public.guardar_parametros_costos(p_horas_facturables NUMERIC, p_operacion_dia NUMERIC)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.tiene_alguno(ARRAY['gastos.aprobar','configuracion.gestionar','cotizaciones.aprobar']) THEN
    RAISE EXCEPTION 'No tienes permiso para cambiar los costos de la empresa.' USING ERRCODE = '42501';
  END IF;
  IF p_horas_facturables IS NULL OR p_horas_facturables <= 0 OR p_horas_facturables > 300 THEN
    RAISE EXCEPTION 'Las horas facturables al mes van entre 1 y 300.' USING ERRCODE = '23514';
  END IF;
  IF p_operacion_dia IS NULL OR p_operacion_dia < 0 THEN
    RAISE EXCEPTION 'La operación por día no puede ser negativa.' USING ERRCODE = '23514';
  END IF;
  UPDATE public.ajustes_cotizacion
     SET estructura_costos = COALESCE(estructura_costos, '{}'::JSONB)
                             || jsonb_build_object('horas_facturables', p_horas_facturables, 'operacion_dia', round(p_operacion_dia))
   WHERE id = 1;
END $$;
GRANT EXECUTE ON FUNCTION public.guardar_parametros_costos(NUMERIC, NUMERIC) TO authenticated;
