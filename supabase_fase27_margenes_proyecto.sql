-- ════════════════════════════════════════════════════════════════════════════
-- Fase 27: márgenes por proyecto y tipo de trabajo.
-- La utilidad se decide en cada cotización (varía según el cliente), no en la configuración:
--   1. cotizaciones.utilidades: la utilidad del proyecto por tipo ({"material":20,"mano_obra":40,…}).
--      Con ella entra todo lo nuevo (también lo del catálogo); después se cambia por partida o ítem.
--      Una cotización nueva propone la del último trabajo con el mismo cliente.
--   2. cotizaciones.tipo_trabajo: las categorías de la Calculadora HH (Electricidad, Solar,
--      Electromovilidad, CCTV y acceso, Redes, Domótica, Pantallas LED, Software, Otro), para el
--      análisis y el tablero.
-- Las líneas ganan campos opcionales en su JSON (recurso propio/externo y horas por unidad): no
-- necesitan SQL. Al copiar una cotización (cot_clonar) estas columnas se copian solas.
-- Requiere la fase 4. Idempotente.
-- ════════════════════════════════════════════════════════════════════════════

ALTER TABLE public.cotizaciones ADD COLUMN IF NOT EXISTS utilidades JSONB
  CHECK (utilidades IS NULL OR jsonb_typeof(utilidades) = 'object');
ALTER TABLE public.cotizaciones ADD COLUMN IF NOT EXISTS tipo_trabajo TEXT
  CHECK (tipo_trabajo IS NULL OR length(trim(tipo_trabajo)) BETWEEN 1 AND 60);
CREATE INDEX IF NOT EXISTS idx_cotizaciones_cliente_creada ON public.cotizaciones(cliente_id, created_at DESC);
