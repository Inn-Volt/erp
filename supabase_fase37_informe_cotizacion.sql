-- ════════════════════════════════════════════════════════════════════════════
-- Fase 37: del informe de servicio a la cotización.
--   La cotización recuerda de qué informe técnico salió (cotizaciones.informe_id). Con eso el
--   informe muestra las cotizaciones que salieron de él, y la cotización enlaza al informe y puede
--   llevar sus fotos en el PDF. Si se borra el informe (solo se borran borradores), la cotización
--   queda igual, sin el enlace.
-- No es lo mismo que informes_servicio.cotizacion_id: ese es el trabajo al que pertenece el informe.
-- Requiere la fase 34. Idempotente.
-- ════════════════════════════════════════════════════════════════════════════

ALTER TABLE public.cotizaciones ADD COLUMN IF NOT EXISTS informe_id UUID REFERENCES public.informes_servicio(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_cotizaciones_informe ON public.cotizaciones(informe_id) WHERE informe_id IS NOT NULL;
