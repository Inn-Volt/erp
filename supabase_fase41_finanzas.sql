-- ═══════════════════════════════════════════════════════════════════════════
-- Fase 41: Finanzas. Todo lo que entra, lo que sale y los impuestos de cada mes, en una pantalla.
-- Lo que ya se anota en otra parte (abonos, facturas, compras, gastos rendidos, externos) se lee de ahí;
-- aquí queda solo lo que no tenía dónde anotarse:
--   1. movimientos_empresa: sueldos, bonos, Previred, impuestos, gastos fijos, retiros y aportes de los
--      socios y otros pagos («hecho»), y lo que se planea: una venta que va a entrar, una compra que se
--      está pensando («previsto»).
--   2. Reglas: qué se puede prever, fechas no futuras en lo hecho y un monto en cero solo para decir
--      «este mes no se paga».
--   3. Permisos: los mismos de los sueldos (gastos.aprobar o configuracion.gestionar).
--   4. Ajustes: desde qué mes se lleva la cuenta, la tasa del impuesto anual y el PPM. Se parte con las del
--      régimen Pro Pyme general (14 D N°3) para 2025-2027, Circular 53 de 2025 del SII: 12,5 % y 0,125 %.
--      Las confirma el contador; si se cambian, volver a correr este archivo no las pisa.
-- Requiere las fases 15, 20 y 25. Idempotente.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. Los movimientos ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.movimientos_empresa (
  id            UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  tipo          TEXT NOT NULL CHECK (tipo IN ('sueldo','bono','previred','impuesto','renta','gasto_fijo','otro','retiro','aporte','venta','compra')),
  estado        TEXT NOT NULL DEFAULT 'hecho' CHECK (estado IN ('hecho','previsto')),
  periodo       DATE NOT NULL,                       -- el mes al que corresponde (su primer día)
  fecha         DATE,                                -- hecho: cuándo se pagó · previsto: cuándo se espera
  monto         NUMERIC(14,0) NOT NULL CHECK (monto >= 0),   -- lo que se mueve en la cuenta (con IVA)
  con_iva       BOOLEAN NOT NULL DEFAULT FALSE,      -- venta o compra prevista con factura
  completo      BOOLEAN NOT NULL DEFAULT TRUE,       -- con esto queda pagado el mes (FALSE = es una parte)
  concepto      TEXT,                                -- qué o a quién
  trabajador_id UUID REFERENCES public.trabajadores(id) ON DELETE SET NULL,
  cotizacion_id UUID REFERENCES public.cotizaciones(id) ON DELETE SET NULL,   -- venta prevista: de qué trabajo
  compra_id     UUID REFERENCES public.compras(id) ON DELETE CASCADE,         -- gasto fijo que llegó con factura
  nota          TEXT,
  created_by    UUID DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_movimientos_empresa_periodo ON public.movimientos_empresa(periodo);

-- ─── 2. Reglas ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.movimientos_empresa_reglas()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_hoy DATE := (NOW() AT TIME ZONE 'America/Santiago')::DATE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.created_by := OLD.created_by; NEW.created_at := OLD.created_at;
  END IF;
  NEW.periodo := date_trunc('month', NEW.periodo)::DATE;
  NEW.nota := NULLIF(btrim(NEW.nota), '');
  -- El nombre queda guardado: si después se borra la ficha, el pago sigue diciendo de quién era.
  NEW.concepto := COALESCE(NULLIF(btrim(NEW.concepto), ''), (SELECT nombre FROM public.trabajadores WHERE id = NEW.trabajador_id));

  IF NEW.concepto IS NULL AND NEW.tipo NOT IN ('previred','impuesto','renta') THEN
    RAISE EXCEPTION '%', CASE WHEN NEW.tipo IN ('sueldo','bono','retiro','aporte') THEN 'Indica de quién es.' ELSE 'Indica qué es.' END USING ERRCODE = '23514';
  END IF;
  IF NEW.tipo IN ('venta','compra') AND NEW.estado <> 'previsto' THEN
    RAISE EXCEPTION 'Lo que ya entró se anota en Cobranza y lo que ya se compró, en Compras.' USING ERRCODE = '23514';
  END IF;
  IF NEW.estado = 'previsto' AND NEW.tipo NOT IN ('venta','compra','bono','otro','retiro','aporte') THEN
    RAISE EXCEPTION 'Los sueldos, Previred, los impuestos y los gastos fijos se calculan solos: no hace falta planificarlos.' USING ERRCODE = '23514';
  END IF;
  IF NEW.estado = 'hecho' THEN
    NEW.fecha := COALESCE(NEW.fecha, v_hoy);
    IF NEW.fecha > v_hoy THEN
      RAISE EXCEPTION 'La fecha del pago no puede ser futura.' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NEW.monto = 0 AND NOT (NEW.estado = 'hecho' AND NEW.tipo IN ('sueldo','previred','impuesto','gasto_fijo')) THEN
    RAISE EXCEPTION 'Indica el monto.' USING ERRCODE = '23514';
  END IF;
  NEW.con_iva := NEW.con_iva AND NEW.tipo IN ('venta','compra');
  IF NEW.compra_id IS NOT NULL AND NEW.tipo <> 'gasto_fijo' THEN
    RAISE EXCEPTION 'Solo un gasto fijo se enlaza con su compra.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.movimientos_empresa_reglas() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_movimientos_empresa_reglas ON public.movimientos_empresa;
CREATE TRIGGER trg_movimientos_empresa_reglas BEFORE INSERT OR UPDATE ON public.movimientos_empresa
  FOR EACH ROW EXECUTE FUNCTION public.movimientos_empresa_reglas();

-- ─── 3. Permisos: quien ve los sueldos ──────────────────────────────────────
-- Sin auditoría, igual que las fichas de sueldo: quien puede ver la auditoría no siempre puede ver los sueldos.
ALTER TABLE public.movimientos_empresa ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.movimientos_empresa FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.movimientos_empresa TO authenticated;
DROP POLICY IF EXISTS movimientos_empresa_todo ON public.movimientos_empresa;
CREATE POLICY movimientos_empresa_todo ON public.movimientos_empresa FOR ALL TO authenticated
  USING ((SELECT public.tiene_alguno(ARRAY['gastos.aprobar','configuracion.gestionar'])))
  WITH CHECK ((SELECT public.tiene_alguno(ARRAY['gastos.aprobar','configuracion.gestionar'])));

-- ─── 4. Ajustes ─────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'ajustes_cotizacion' AND column_name = 'tasa_renta_pct') THEN
    ALTER TABLE public.ajustes_cotizacion
      ADD COLUMN tasa_renta_pct NUMERIC(5,2) NOT NULL DEFAULT 12.5 CHECK (tasa_renta_pct >= 0 AND tasa_renta_pct <= 50),
      ADD COLUMN contabilidad_desde DATE NOT NULL DEFAULT DATE '2026-12-01';   -- InnVolt SpA se constituyó ese mes
    -- Solo la primera vez y solo si nadie lo había puesto.
    UPDATE public.ajustes_cotizacion SET ppm_pct = 0.125 WHERE id = 1 AND ppm_pct = 0;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.guardar_ajustes_finanzas(p_ppm NUMERIC, p_tasa NUMERIC, p_desde DATE)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.tiene_alguno(ARRAY['gastos.aprobar','configuracion.gestionar']) THEN
    RAISE EXCEPTION 'No tienes permiso para cambiar los impuestos.' USING ERRCODE = '42501';
  END IF;
  IF NOT COALESCE(p_ppm BETWEEN 0 AND 5, FALSE) OR NOT COALESCE(p_tasa BETWEEN 0 AND 50, FALSE) OR p_desde IS NULL THEN
    RAISE EXCEPTION 'Revisa los valores: el PPM va entre 0 y 5 %% y el impuesto anual entre 0 y 50 %%.' USING ERRCODE = '23514';
  END IF;
  UPDATE public.ajustes_cotizacion
     SET ppm_pct = p_ppm, tasa_renta_pct = p_tasa, contabilidad_desde = date_trunc('month', p_desde)::DATE WHERE id = 1;
END $$;
REVOKE EXECUTE ON FUNCTION public.guardar_ajustes_finanzas(NUMERIC, NUMERIC, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guardar_ajustes_finanzas(NUMERIC, NUMERIC, DATE) TO authenticated;
