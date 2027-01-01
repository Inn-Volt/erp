-- ════════════════════════════════════════════════════════════════════════════
-- Fase 47: la gente de un proyecto, para «¿Vamos bien?».
--   cotizaciones.gente: las personas externas (cuántas, cómo y cuánto se les paga, qué días y cuántas horas)
--   y los días del equipo propio. Interno: no cambia el precio ni sale en el PDF o en el enlace del cliente.
--   Al copiar una cotización (cot_clonar) esta columna se copia sola.
-- Requiere la fase 4. Idempotente.
-- ════════════════════════════════════════════════════════════════════════════

ALTER TABLE public.cotizaciones ADD COLUMN IF NOT EXISTS gente JSONB
  CHECK (gente IS NULL OR jsonb_typeof(gente) = 'object');

NOTIFY pgrst, 'reload schema';
