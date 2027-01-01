-- ════════════════════════════════════════════════════════════════════════════
-- Fase 47: la gente de un proyecto, para «¿Vamos bien?».
--   cotizaciones.gente: la gente externa (cuántas personas, qué hacen, cómo y cuánto se les paga, qué días y
--   cuántas horas). Interno: no cambia el precio ni sale en el PDF o en el enlace del cliente.
--   Al copiar una cotización (cot_clonar) esta columna se copia sola.
-- Requiere la fase 4. Idempotente.
-- ════════════════════════════════════════════════════════════════════════════

ALTER TABLE public.cotizaciones ADD COLUMN IF NOT EXISTS gente JSONB
  CHECK (gente IS NULL OR jsonb_typeof(gente) = 'object');

NOTIFY pgrst, 'reload schema';
