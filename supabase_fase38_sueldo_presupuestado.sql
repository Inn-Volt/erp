-- ════════════════════════════════════════════════════════════════════════════
-- Fase 38: sueldo real y sueldo presupuestado, y todos los costos en un solo módulo.
--   1. trabajadores: el líquido que la persona debería ganar cada mes (liquido_presupuestado) y lo que
--      le cuesta a la empresa (costo_presupuestado_mes, lo calcula la app como el sueldo real). Vacíos =
--      igual al real. Lo que se paga y lo que se registra en cada trabajo sigue siendo lo REAL.
--   2. modelo_costos(): la meta del mes y la hora promedio, ahora con los sueldos PRESUPUESTADOS (con
--      eso se cotiza). base_real_empresa(): lo mismo con los sueldos REALES: el costo base de la
--      empresa, menos que eso es perder plata.
--      En las dos cuentan todos los que tienen contrato: el sueldo de quien no cobra horas se reparte en
--      la hora de los demás, como un gasto fijo.
--   3. equipo_para_cotizar(): cada persona con el valor de SU hora (su sueldo presupuestado ÷ sus horas
--      + su parte de lo común). Quien no ve los sueldos recibe la hora promedio, como antes.
--   4. guardar_costos_empresa(): gastos fijos, horas al mes, gastos de cada día en terreno, valor del
--      km y utilidad por tipo, de una vez y sin pisar lo demás.
-- Requiere las fases 13, 26 y 32. Idempotente. Si se vuelve a correr la 26 o la 32, correr esta después.
-- Para volver atrás: correr de nuevo la fase 32 y la función equipo_para_cotizar() de la 26.
-- ════════════════════════════════════════════════════════════════════════════

-- ─── 1. La ficha ─────────────────────────────────────────────────────────────
ALTER TABLE public.trabajadores ADD COLUMN IF NOT EXISTS liquido_presupuestado NUMERIC(12,0)
  CHECK (liquido_presupuestado IS NULL OR liquido_presupuestado > 0);
ALTER TABLE public.trabajadores ADD COLUMN IF NOT EXISTS costo_presupuestado_mes NUMERIC(12,0)
  CHECK (costo_presupuestado_mes IS NULL OR costo_presupuestado_mes > 0);

/** Lo que costaría un interno al mes con su sueldo presupuestado. Igual que costoPresupuestado() de lib/costosEmpresa.ts. */
CREATE OR REPLACE FUNCTION public.trabajador_costo_presupuestado(t public.trabajadores)
RETURNS NUMERIC LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN t.costo_presupuestado_mes IS NULL THEN public.trabajador_costo_mensual(t)
              ELSE round(t.costo_presupuestado_mes + t.otros_dia * t.dias_mes) END;
$$;

-- ─── 2. El modelo ────────────────────────────────────────────────────────────
/** Los gastos fijos del mes en pesos (los en UF, con la última UF guardada). */
CREATE OR REPLACE FUNCTION public._gastos_fijos_mes()
RETURNS NUMERIC LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT round(COALESCE(SUM(CASE WHEN x->>'moneda' = 'UF'
                                 THEN round(COALESCE(NULLIF(x->>'monto', '')::NUMERIC, 0) * COALESCE(public._uf_referencia(), 0))
                                 ELSE COALESCE(NULLIF(x->>'monto', '')::NUMERIC, 0) END), 0))
  FROM public.ajustes_cotizacion a
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(a.estructura_costos->'gastos') = 'array' THEN a.estructura_costos->'gastos' ELSE '[]'::JSONB END) x
  WHERE a.id = 1;
$$;
REVOKE EXECUTE ON FUNCTION public._gastos_fijos_mes() FROM PUBLIC, anon, authenticated;

/** Los que tienen contrato: las horas que cobran al mes (0 = no cobra horas) y lo que cuestan con el sueldo real y con el presupuestado. */
CREATE OR REPLACE FUNCTION public._equipo_costos()
RETURNS TABLE (trabajador_id UUID, horas NUMERIC, costo_real NUMERIC, costo_presupuestado NUMERIC)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id, CASE WHEN t.facturable THEN COALESCE(t.horas_facturables_mes, public._horas_facturables_omision()) ELSE 0 END,
         public.trabajador_costo_mensual(t), public.trabajador_costo_presupuestado(t)
  FROM public.trabajadores t WHERE t.activo AND t.tipo = 'interno';
$$;
REVOKE EXECUTE ON FUNCTION public._equipo_costos() FROM PUBLIC, anon, authenticated;

-- La misma de la fase 32, con los sueldos presupuestados.
CREATE OR REPLACE FUNCTION public.modelo_costos()
RETURNS TABLE (personas INT, horas_facturables NUMERIC, costo_equipo NUMERIC, gastos_fijos NUMERIC, meta_mes NUMERIC,
               tarifa_equilibrio NUMERIC, operacion_dia NUMERIC)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_fijos NUMERIC := public._gastos_fijos_mes(); v_operacion NUMERIC;
BEGIN
  IF NOT public.tiene_alguno(ARRAY['cotizaciones.ver_costos','gastos.aprobar','configuracion.gestionar','dashboard.ver','hh.configurar']) THEN
    RETURN;
  END IF;
  SELECT NULLIF(NULLIF(a.estructura_costos->>'operacion_dia', ''), '0')::NUMERIC INTO v_operacion FROM public.ajustes_cotizacion a WHERE a.id = 1;
  RETURN QUERY
    SELECT (count(*) FILTER (WHERE e.horas > 0))::INT, COALESCE(SUM(e.horas), 0), COALESCE(SUM(e.costo_presupuestado), 0), v_fijos,
           COALESCE(SUM(e.costo_presupuestado), 0) + v_fijos,
           CASE WHEN SUM(e.horas) > 0 THEN round((SUM(e.costo_presupuestado) + v_fijos) / SUM(e.horas)) END,
           COALESCE(v_operacion, 30000)
    FROM public._equipo_costos() e;
END $$;
GRANT EXECUTE ON FUNCTION public.modelo_costos() TO authenticated;

/** El costo base de la empresa: los sueldos que se pagan hoy + los gastos fijos, y la hora que lo cubre. Sin sueldos por persona. */
CREATE OR REPLACE FUNCTION public.base_real_empresa()
RETURNS TABLE (costo_equipo NUMERIC, meta_mes NUMERIC, tarifa NUMERIC)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_fijos NUMERIC := public._gastos_fijos_mes();
BEGIN
  IF NOT public.tiene_alguno(ARRAY['cotizaciones.ver_costos','gastos.aprobar','configuracion.gestionar','dashboard.ver','hh.configurar']) THEN
    RETURN;
  END IF;
  RETURN QUERY
    SELECT COALESCE(SUM(e.costo_real), 0), COALESCE(SUM(e.costo_real), 0) + v_fijos,
           CASE WHEN SUM(e.horas) > 0 THEN round((SUM(e.costo_real) + v_fijos) / SUM(e.horas)) END
    FROM public._equipo_costos() e;
END $$;
REVOKE EXECUTE ON FUNCTION public.base_real_empresa() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.base_real_empresa() TO authenticated;

-- ─── 3. El equipo para cotizar ───────────────────────────────────────────────
-- Quien cobra sus horas: el valor de su hora × las horas de su jornada. Para quien no ve los sueldos,
-- la hora promedio (con la de cada uno se podría sacar su sueldo). El resto, como en la fase 26.
CREATE OR REPLACE FUNCTION public.equipo_para_cotizar()
RETURNS TABLE (id UUID, tipo TEXT, nombre TEXT, oficio TEXT, usuario_id UUID, facturable BOOLEAN, horas_dia NUMERIC, costo_dia NUMERIC)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_promedio NUMERIC; v_comun NUMERIC; v_ret NUMERIC;
        v_ve_sueldos BOOLEAN := public.tiene_alguno(ARRAY['gastos.aprobar','configuracion.gestionar']);
BEGIN
  IF NOT public.tiene_alguno(ARRAY['cotizaciones.ver_costos','gastos.aprobar','configuracion.gestionar','hh.configurar']) THEN
    RETURN;
  END IF;
  -- Lo común de cada hora: los gastos fijos y los sueldos de quienes no cobran horas.
  SELECT m.tarifa_equilibrio, CASE WHEN m.horas_facturables > 0 THEN
           (m.gastos_fijos + (SELECT COALESCE(SUM(e.costo_presupuestado), 0) FROM public._equipo_costos() e WHERE e.horas = 0)) / m.horas_facturables ELSE 0 END
    INTO v_promedio, v_comun FROM public.modelo_costos() m;
  SELECT COALESCE(a.retencion_honorarios, 15.25) INTO v_ret FROM public.ajustes_cotizacion a WHERE a.id = 1;
  RETURN QUERY
    SELECT t.id, t.tipo, t.nombre, t.oficio, t.usuario_id, t.facturable, t.horas_dia,
           CASE
             WHEN e.trabajador_id IS NOT NULL AND v_ve_sueldos THEN round(round(e.costo_presupuestado / e.horas + v_comun) * t.horas_dia)
             WHEN e.trabajador_id IS NOT NULL AND v_promedio IS NOT NULL THEN round(v_promedio * t.horas_dia)
             WHEN t.tipo = 'interno' THEN public.trabajador_costo_dia(t)
             WHEN t.honorarios THEN round(t.valor_jornada / (1 - COALESCE(v_ret, 15.25) / 100))
             ELSE t.valor_jornada
           END
    FROM public.trabajadores t
    LEFT JOIN public._equipo_costos() e ON e.trabajador_id = t.id AND e.horas > 0
    WHERE t.activo
    ORDER BY t.tipo, t.facturable DESC, t.nombre;
END $$;
GRANT EXECUTE ON FUNCTION public.equipo_para_cotizar() TO authenticated;

-- ─── 4. Guardar todo junto ───────────────────────────────────────────────────
/** `p`: lo que cambió de estructura_costos (gastos, horas_facturables, operacion, operacion_dia, valor_km); lo demás no se toca. */
CREATE OR REPLACE FUNCTION public.guardar_costos_empresa(p JSONB, p_utilidades JSONB DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v JSONB;
BEGIN
  IF NOT public.tiene_alguno(ARRAY['gastos.aprobar','configuracion.gestionar','cotizaciones.aprobar']) THEN
    RAISE EXCEPTION 'No tienes permiso para cambiar los costos de la empresa.' USING ERRCODE = '42501';
  END IF;
  SELECT COALESCE(jsonb_object_agg(k, x), '{}'::JSONB) INTO v
    FROM jsonb_each(COALESCE(p, '{}'::JSONB)) AS c(k, x)
   WHERE k IN ('gastos', 'horas_facturables', 'operacion', 'operacion_dia', 'valor_km');
  IF (v ? 'gastos' AND jsonb_typeof(v->'gastos') <> 'array') OR (v ? 'operacion' AND jsonb_typeof(v->'operacion') <> 'array') THEN
    RAISE EXCEPTION 'Los gastos vienen con un formato que no corresponde.' USING ERRCODE = '23514';
  END IF;
  IF v ? 'horas_facturables' AND NOT COALESCE((v->>'horas_facturables')::NUMERIC BETWEEN 1 AND 300, FALSE) THEN
    RAISE EXCEPTION 'Las horas que se cobran al mes van entre 1 y 300.' USING ERRCODE = '23514';
  END IF;
  IF COALESCE((v->>'operacion_dia')::NUMERIC, 0) < 0 OR COALESCE((v->>'valor_km')::NUMERIC, 0) < 0
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(v->'gastos', '[]'::JSONB) || COALESCE(v->'operacion', '[]'::JSONB)) g
                WHERE COALESCE(NULLIF(g->>'monto', '')::NUMERIC, 0) < 0) THEN
    RAISE EXCEPTION 'Los gastos no pueden ser negativos.' USING ERRCODE = '23514';
  END IF;
  UPDATE public.ajustes_cotizacion SET estructura_costos = COALESCE(estructura_costos, '{}'::JSONB) || v WHERE id = 1;

  IF p_utilidades IS NOT NULL THEN
    IF NOT public.tiene_alguno(ARRAY['configuracion.gestionar','cotizaciones.aprobar']) THEN
      RAISE EXCEPTION 'No tienes permiso para cambiar la utilidad.' USING ERRCODE = '42501';
    END IF;
    IF jsonb_typeof(p_utilidades) <> 'object'
       OR EXISTS (SELECT 1 FROM jsonb_each_text(p_utilidades) u WHERE NOT COALESCE(u.value::NUMERIC BETWEEN 0 AND 95, FALSE)) THEN
      RAISE EXCEPTION 'La utilidad va entre 0 y 95 %%.' USING ERRCODE = '23514';
    END IF;
    UPDATE public.ajustes_cotizacion SET utilidad_por_tipo = COALESCE(utilidad_por_tipo, '{}'::JSONB) || p_utilidades WHERE id = 1;
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.guardar_costos_empresa(JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guardar_costos_empresa(JSONB, JSONB) TO authenticated;
