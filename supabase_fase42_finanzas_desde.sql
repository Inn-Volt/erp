-- ═══════════════════════════════════════════════════════════════════════════
-- Fase 42: Finanzas desde cero. Qué se cuenta en las finanzas de la empresa y qué queda fuera.
-- No borra nada: los trabajos, los abonos y las compras siguen en sus pantallas con toda su historia.
--   1. contabilidad_desde pasa a ser un día (antes, un mes): lo de antes de ese día no se suma.
--   2. fijos_desde: el mes en que parten los sueldos y los gastos fijos. Antes de ese mes solo cuenta lo
--      que se registre a mano.
--   3. trabajos_fuera: trabajos que no entran en las cuentas ni en los avisos de lo que falta facturar.
-- La primera vez deja InnVolt partiendo el 24 de diciembre de 2026, con los sueldos y los gastos fijos desde
-- enero de 2027. Después se cambia en Finanzas → Tasas; volver a correr este archivo no lo pisa.
-- Requiere la fase 41. Idempotente.
-- ═══════════════════════════════════════════════════════════════════════════

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'ajustes_cotizacion' AND column_name = 'trabajos_fuera') THEN
    ALTER TABLE public.ajustes_cotizacion
      ADD COLUMN fijos_desde DATE NOT NULL DEFAULT DATE '2027-01-01',
      ADD COLUMN trabajos_fuera UUID[] NOT NULL DEFAULT '{}';
    -- Solo si nadie había elegido otro mes.
    UPDATE public.ajustes_cotizacion SET contabilidad_desde = DATE '2026-12-24' WHERE id = 1 AND contabilidad_desde = DATE '2026-12-01';
  END IF;
END $$;

-- La de la fase 41 guardaba solo el mes.
DROP FUNCTION IF EXISTS public.guardar_ajustes_finanzas(NUMERIC, NUMERIC, DATE);
CREATE OR REPLACE FUNCTION public.guardar_ajustes_finanzas(p_ppm NUMERIC, p_tasa NUMERIC, p_desde DATE, p_fijos_desde DATE, p_fuera UUID[])
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.tiene_alguno(ARRAY['gastos.aprobar','configuracion.gestionar']) THEN
    RAISE EXCEPTION 'No tienes permiso para cambiar los ajustes de Finanzas.' USING ERRCODE = '42501';
  END IF;
  IF NOT COALESCE(p_ppm BETWEEN 0 AND 5, FALSE) OR NOT COALESCE(p_tasa BETWEEN 0 AND 50, FALSE) THEN
    RAISE EXCEPTION 'Revisa los valores: el PPM va entre 0 y 5 %% y el impuesto anual entre 0 y 50 %%.' USING ERRCODE = '23514';
  END IF;
  IF p_desde IS NULL OR p_fijos_desde IS NULL THEN
    RAISE EXCEPTION 'Indica desde cuándo se lleva la cuenta.' USING ERRCODE = '23514';
  END IF;
  IF date_trunc('month', p_desde) > date_trunc('month', NOW() AT TIME ZONE 'America/Santiago') THEN
    RAISE EXCEPTION 'La cuenta no puede partir en un mes que todavía no llega.' USING ERRCODE = '23514';
  END IF;
  UPDATE public.ajustes_cotizacion
     SET ppm_pct = p_ppm, tasa_renta_pct = p_tasa, contabilidad_desde = p_desde,
         fijos_desde = GREATEST(date_trunc('month', p_fijos_desde), date_trunc('month', p_desde))::DATE,
         trabajos_fuera = ARRAY(SELECT c.id FROM public.cotizaciones c WHERE c.id = ANY(COALESCE(p_fuera, '{}')) ORDER BY c.id)
   WHERE id = 1;
END $$;
REVOKE EXECUTE ON FUNCTION public.guardar_ajustes_finanzas(NUMERIC, NUMERIC, DATE, DATE, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guardar_ajustes_finanzas(NUMERIC, NUMERIC, DATE, DATE, UUID[]) TO authenticated;
