-- ════════════════════════════════════════════════════════════════════════════
-- Fase 29: cierre del trabajo.
-- Al terminar un trabajo (o después) se guarda su foto: venta, costo real por tipo, utilidad real
-- contra la cotizada, horas propias cotizadas y reales, valor de la hora propia, desvío de
-- materiales y operación no presupuestada (resumen, congelado), la causa del desvío y lo aprendido.
-- Se puede recalcular; cerrar o recalcular no cambia ningún dato del trabajo. Lo aprendido de los
-- últimos cierres del mismo tipo de trabajo se muestra al cotizar (sin cambiar precios).
-- La ven y la escriben quienes ven los costos del trabajo. Requiere las fases 15 y 27. Idempotente.
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.cierres_trabajo (
  cotizacion_id UUID PRIMARY KEY REFERENCES public.cotizaciones(id) ON DELETE CASCADE,
  fecha         DATE NOT NULL DEFAULT ((NOW() AT TIME ZONE 'America/Santiago')::DATE),
  resumen       JSONB NOT NULL DEFAULT '{}'::JSONB CHECK (jsonb_typeof(resumen) = 'object'),
  causa         TEXT CHECK (causa IN ('precio','materiales','tiempo','alcance','cliente','ninguna')),
  aprendizaje   TEXT CHECK (aprendizaje IS NULL OR length(aprendizaje) <= 2000),
  created_by    UUID DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Solo de un trabajo aprobado; al recalcular queda quién lo cerró primero y la hora del cambio.
CREATE OR REPLACE FUNCTION public.cierres_trabajo_reglas()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.cotizaciones WHERE id = NEW.cotizacion_id AND estado = 'Aprobada') THEN
    RAISE EXCEPTION 'Solo se cierra un trabajo (cotización aprobada).' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' THEN NEW.created_by := OLD.created_by; NEW.created_at := OLD.created_at; END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.cierres_trabajo_reglas() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_cierres_trabajo_reglas ON public.cierres_trabajo;
CREATE TRIGGER trg_cierres_trabajo_reglas BEFORE INSERT OR UPDATE ON public.cierres_trabajo
  FOR EACH ROW EXECUTE FUNCTION public.cierres_trabajo_reglas();

ALTER TABLE public.cierres_trabajo ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cierres_trabajo FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cierres_trabajo TO authenticated;
DROP POLICY IF EXISTS cierres_ver ON public.cierres_trabajo;
CREATE POLICY cierres_ver ON public.cierres_trabajo FOR SELECT TO authenticated
  USING ((SELECT public.tiene_alguno(ARRAY['cotizaciones.ver_costos','gastos.aprobar'])));
DROP POLICY IF EXISTS cierres_crear ON public.cierres_trabajo;
CREATE POLICY cierres_crear ON public.cierres_trabajo FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.tiene_alguno(ARRAY['cotizaciones.ver_costos','gastos.aprobar'])));
DROP POLICY IF EXISTS cierres_cambiar ON public.cierres_trabajo;
CREATE POLICY cierres_cambiar ON public.cierres_trabajo FOR UPDATE TO authenticated
  USING ((SELECT public.tiene_alguno(ARRAY['cotizaciones.ver_costos','gastos.aprobar'])))
  WITH CHECK ((SELECT public.tiene_alguno(ARRAY['cotizaciones.ver_costos','gastos.aprobar'])));
DROP POLICY IF EXISTS cierres_borrar ON public.cierres_trabajo;
CREATE POLICY cierres_borrar ON public.cierres_trabajo FOR DELETE TO authenticated
  USING ((SELECT public.tiene_alguno(ARRAY['cotizaciones.ver_costos','gastos.aprobar'])));

DROP TRIGGER IF EXISTS trg_auditoria ON public.cierres_trabajo;
CREATE TRIGGER trg_auditoria AFTER INSERT OR UPDATE OR DELETE ON public.cierres_trabajo FOR EACH ROW EXECUTE FUNCTION public.auditar();
