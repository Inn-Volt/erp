-- ════════════════════════════════════════════════════════════════════════════
-- Fase 35: tarifas de mano de obra, mercado vs InnVolt (Calculadora HH).
--   1. hh_trabajos_tipo: el precio de mercado de cada trabajo en pesos (mínimo y máximo), de dónde
--      sale y la fecha en que se consultó. precio_mercado_ref (texto) queda como estaba.
--   2. hh_parametros: el mínimo por salida a terreno, en UF. La calculadora avisa si la mano de obra
--      queda bajo ese mínimo; nunca lo suma sola.
--   3. hh_aplicar_tarifas(): aplica de una vez las horas facturables, las tarifas de los cargos y las
--      horas y el mercado de los trabajos que la persona confirmó en «Mercado vs InnVolt». Es una sola
--      transacción: si algo falla, no queda nada a medias. Exige hh.configurar y queda en la auditoría
--      (los triggers de la fase 23).
-- Este archivo NO cambia tarifas, horas ni parámetros: los valores recomendados los trae la app
-- (lib/hh/recomendados.ts) y se aplican solo desde la pantalla. Los cálculos guardados no cambian:
-- cada uno tiene la foto de sus tarifas y parámetros.
-- Requiere la fase 23. Idempotente.
-- ════════════════════════════════════════════════════════════════════════════

-- ─── 1. El mercado de cada trabajo ───────────────────────────────────────────
ALTER TABLE public.hh_trabajos_tipo ADD COLUMN IF NOT EXISTS mercado_min_clp NUMERIC(12,0) CHECK (mercado_min_clp >= 0);
ALTER TABLE public.hh_trabajos_tipo ADD COLUMN IF NOT EXISTS mercado_max_clp NUMERIC(12,0) CHECK (mercado_max_clp >= 0);
ALTER TABLE public.hh_trabajos_tipo ADD COLUMN IF NOT EXISTS mercado_fuente  TEXT;
ALTER TABLE public.hh_trabajos_tipo ADD COLUMN IF NOT EXISTS mercado_fecha   DATE;
ALTER TABLE public.hh_trabajos_tipo DROP CONSTRAINT IF EXISTS hh_trabajos_tipo_mercado_rango;
ALTER TABLE public.hh_trabajos_tipo ADD CONSTRAINT hh_trabajos_tipo_mercado_rango
  CHECK (mercado_min_clp IS NULL OR mercado_max_clp IS NULL OR mercado_min_clp <= mercado_max_clp);

-- ─── 2. Mínimo por salida ────────────────────────────────────────────────────
ALTER TABLE public.hh_parametros ADD COLUMN IF NOT EXISTS minimo_salida_uf NUMERIC(6,2) NOT NULL DEFAULT 1.5
  CHECK (minimo_salida_uf >= 0);   -- 0 = sin mínimo

-- ─── 3. Aplicar lo confirmado, todo junto ────────────────────────────────────
/**
 * p = { horas_facturables_mes?: n,
 *       cargos?:   [{ id, tarifa_base }],
 *       trabajos?: [{ id, hh_referencia, hh_apoyo, cargo_apoyo_id, mercado_min_clp, mercado_max_clp, mercado_fuente, mercado_fecha }],
 *       nuevos?:   [{ categoria, nombre, unidad, hh_referencia, cargo_principal_id, cargo_apoyo_id, hh_apoyo,
 *                     tipo_tarea_clave, notas, mercado_… }] }
 * Devuelve cuántos cambió: { cargos, trabajos, nuevos }.
 */
CREATE OR REPLACE FUNCTION public.hh_aplicar_tarifas(p JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  x JSONB;
  t public.hh_trabajos_tipo;
  n_cargos INT := 0; n_trabajos INT := 0; n_nuevos INT := 0;
BEGIN
  IF NOT public.tiene_permiso('hh.configurar') THEN
    RAISE EXCEPTION 'No tienes permiso para cambiar las tarifas de mano de obra.' USING ERRCODE = '42501';
  END IF;

  IF NULLIF(p->>'horas_facturables_mes', '') IS NOT NULL THEN
    UPDATE public.hh_parametros SET horas_facturables_mes = (p->>'horas_facturables_mes')::NUMERIC WHERE id = 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'No se encontraron los parámetros de la calculadora.'; END IF;
  END IF;

  FOR x IN SELECT * FROM jsonb_array_elements(COALESCE(p->'cargos', '[]'::JSONB)) LOOP
    UPDATE public.hh_cargos SET tarifa_base = (x->>'tarifa_base')::NUMERIC WHERE id = (x->>'id')::UUID;
    IF NOT FOUND THEN RAISE EXCEPTION 'Uno de los cargos ya no existe: vuelve a cargar la página.'; END IF;
    n_cargos := n_cargos + 1;
  END LOOP;

  FOR x IN SELECT * FROM jsonb_array_elements(COALESCE(p->'trabajos', '[]'::JSONB)) LOOP
    t := jsonb_populate_record(NULL::public.hh_trabajos_tipo, x);
    UPDATE public.hh_trabajos_tipo SET hh_referencia = t.hh_referencia, hh_apoyo = COALESCE(t.hh_apoyo, 0), cargo_apoyo_id = t.cargo_apoyo_id,
      mercado_min_clp = t.mercado_min_clp, mercado_max_clp = t.mercado_max_clp, mercado_fuente = t.mercado_fuente, mercado_fecha = t.mercado_fecha
     WHERE id = t.id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Uno de los trabajos ya no existe: vuelve a cargar la página.'; END IF;
    n_trabajos := n_trabajos + 1;
  END LOOP;

  FOR x IN SELECT * FROM jsonb_array_elements(COALESCE(p->'nuevos', '[]'::JSONB)) LOOP
    t := jsonb_populate_record(NULL::public.hh_trabajos_tipo, x);
    INSERT INTO public.hh_trabajos_tipo (categoria, nombre, unidad, hh_referencia, cargo_principal_id, cargo_apoyo_id, hh_apoyo,
      tipo_tarea_clave, notas, mercado_min_clp, mercado_max_clp, mercado_fuente, mercado_fecha, orden)
    VALUES (t.categoria, t.nombre, t.unidad, t.hh_referencia, t.cargo_principal_id, t.cargo_apoyo_id, COALESCE(t.hh_apoyo, 0),
      t.tipo_tarea_clave, t.notas, t.mercado_min_clp, t.mercado_max_clp, t.mercado_fuente, t.mercado_fecha,
      (SELECT COALESCE(max(o.orden), 0) + 1 FROM public.hh_trabajos_tipo o));
    n_nuevos := n_nuevos + 1;
  END LOOP;

  RETURN jsonb_build_object('cargos', n_cargos, 'trabajos', n_trabajos, 'nuevos', n_nuevos);
END $$;
REVOKE EXECUTE ON FUNCTION public.hh_aplicar_tarifas(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hh_aplicar_tarifas(JSONB) TO authenticated;
